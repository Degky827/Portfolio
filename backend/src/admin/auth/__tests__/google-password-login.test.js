jest.mock('google-auth-library', () => ({
  OAuth2Client: jest.fn().mockImplementation(() => ({ verifyIdToken: jest.fn() })),
}))
jest.mock('../../../infrastructure/config', () => ({
  nodeEnv: 'test',
  jwtSecret: 'test-secret-key-12345678901234567890',
  googleClientId: 'google-client-id',
  googleClientSecret: 'google-client-secret',
  adminEmail: 'owner@example.com',
}))

jest.mock('../../../shared/utilities/auditLogger', () => ({ auditLog: jest.fn(async () => {}) }))
jest.mock('../../../infrastructure/socket', () => ({ emitToAll: jest.fn() }))
jest.mock('../../../shared/models/HomeContent', () => ({ findOneAndUpdate: jest.fn() }))
jest.mock('../../../shared/models/AboutContent', () => ({ findOneAndUpdate: jest.fn() }))
jest.mock('../../../shared/models/SecuritySettings', () => ({
  findOne: jest.fn(() => ({
    lean: jest.fn(async () => ({
      passwordPolicy: {
        minLength: 8,
        requireUppercase: true,
        requireLowercase: true,
        requireNumbers: true,
        requireSpecialChars: true,
        maxAgeDays: 90,
        preventReuseCount: 5,
      },
      sessionConfig: { maxConcurrentSessions: 10, idleTimeoutMinutes: 30, enforceSessionTimeout: true },
      twoFactorConfig: { enforceForAll: false, allowedMethods: ['authenticator'] },
      loginSecurity: { maxFailedAttempts: 5, lockDurationMinutes: 15, cooldownBetweenAttempts: 0 },
    })),
  })),
}))

const jwt = require('jsonwebtoken')
const { OAuth2Client } = require('google-auth-library')
const User = require('../../../shared/models/User')
const { googleLogin } = require('../google-auth.controller')
const { updateMe } = require('../../users/users.controller')
const { loginStep1, getMe } = require('../auth.controller')

const verifyIdToken = OAuth2Client.mock.results[0].value.verifyIdToken

function createRes() {
  const res = { statusCode: 200, body: null }
  res.status = jest.fn((code) => { res.statusCode = code; return res })
  res.json = jest.fn((body) => { res.body = body; return res })
  res.cookie = jest.fn(() => res)
  return res
}

function attachSaveHook(userDoc) {
  return jest.spyOn(userDoc, 'save').mockImplementation(async function saveMock() {
    const preSaveHooks = User.schema.s.hooks._pres.get('save') || []
    for (const hook of preSaveHooks) {
      if (!hook.fn.toString().includes('built-in') && hook.fn.length === 0) {
        await hook.fn.call(this)
      }
    }
    return this
  })
}

describe('Google-authenticated user setting local password and logging in', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('logs in with Google, creates a password at profile without currentPassword, and logs in with Google email + created password', async () => {
    const userDoc = new User({
      name: 'Owner',
      email: 'owner@example.com',
      password: 'OldRandomPassword!999',
      role: 'super_admin',
      provider: 'local',
      isActive: true,
      failedLoginAttempts: 3,
      refreshTokens: [],
    })
    userDoc.isNew = false
    attachSaveHook(userDoc)
    // Hash initial unknown password so comparePassword works realistically
    await userDoc.save()

    verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        sub: 'google-123',
        email: 'Owner@Example.com',
        email_verified: true,
        name: 'Owner',
        picture: 'https://example.com/avatar.png',
      }),
    })

    jest.spyOn(User, 'findOne').mockImplementation((query) => ({
      select: jest.fn().mockResolvedValue(
        query.email === 'owner@example.com' || (query.email?.$regex && query.email.$regex.test('owner@example.com'))
          ? userDoc
          : null,
      ),
    }))
    jest.spyOn(User, 'updateOne').mockImplementation(async (_filter, update) => {
      if (update?.$push?.refreshTokens?.$each) {
        userDoc.refreshTokens.push(...update.$push.refreshTokens.$each)
      }
      return { modifiedCount: 1 }
    })

    // Step 1: First login with Google
    const googleReq = {
      body: { idToken: 'valid-google-id-token', rememberMe: true },
      headers: { 'user-agent': 'Jest' },
      ip: '127.0.0.1',
    }
    const googleRes = createRes()
    await googleLogin(googleReq, googleRes)

    expect(googleRes.statusCode).toBe(200)
    expect(googleRes.body.success).toBe(true)
    expect(googleRes.body.user.email).toBe('owner@example.com')
    expect(googleRes.body.user.authMethod).toBe('google')
    expect(googleRes.body.user.failedLoginAttempts).toBeUndefined()

    const decodedToken = jwt.verify(googleRes.body.accessToken, 'test-secret-key-12345678901234567890')
    expect(decodedToken.authMethod).toBe('google')

    // Step 2: Check /auth/me preserves Google email and authMethod
    jest.spyOn(User, 'findById').mockReturnValue({
      select: jest.fn().mockResolvedValue(userDoc),
    })
    const meRes = createRes()
    await getMe({ user: { _id: userDoc._id }, tokenPayload: decodedToken, accessRequirements: {} }, meRes)
    expect(meRes.statusCode).toBe(200)
    expect(meRes.body.user.email).toBe('owner@example.com')
    expect(meRes.body.user.authMethod).toBe('google')

    // Step 3: Create own password at Profile without needing old/unknown currentPassword
    const updateReq = {
      user: { _id: userDoc._id },
      tokenPayload: decodedToken,
      body: { password: 'NewCreatedPass!2026' },
      headers: { 'user-agent': 'Jest' },
      ip: '127.0.0.1',
    }
    const updateRes = createRes()
    await updateMe(updateReq, updateRes)

    expect(updateRes.statusCode).toBe(200)
    expect(updateRes.body.success).toBe(true)
    expect(updateRes.body.user.email).toBe('owner@example.com')
    expect(updateRes.body.user.hasPassword).toBe(true)
    expect(updateRes.body.user.authMethod).toBe('google')
    expect(updateRes.body.message).toContain('owner@example.com')

    // Step 4: Logout and login using that Google email + newly created password
    const loginReq = {
      body: { email: 'Owner@Example.com ', password: 'NewCreatedPass!2026', rememberMe: true },
      headers: { 'user-agent': 'Mobile Safari' },
      ip: '127.0.0.1',
    }
    const loginRes = createRes()
    await loginStep1(loginReq, loginRes)

    expect(loginRes.statusCode).toBe(200)
    expect(loginRes.body.success).toBe(true)
    expect(loginRes.body.user.email).toBe('owner@example.com')
    expect(loginRes.body.accessToken).toEqual(expect.any(String))
    expect(loginRes.body.refreshToken).toEqual(expect.any(String))
  })

  it('still requires currentPassword when updating password from a non-Google password session', async () => {
    const userDoc = new User({
      name: 'Owner',
      email: 'owner@example.com',
      password: 'ExistingPassword!123',
      role: 'super_admin',
      provider: 'local',
      isActive: true,
      lastLogin: new Date(),
      refreshTokens: [{ _id: '507f1f77bcf86cd799439011', token: 'hashed-refresh', authMethod: 'password', lastActiveAt: new Date() }],
    })
    userDoc.isNew = false
    attachSaveHook(userDoc)
    await userDoc.save()

    jest.spyOn(User, 'findById').mockReturnValue({
      select: jest.fn().mockResolvedValue(userDoc),
    })

    const updateRes = createRes()
    await updateMe({
      user: { _id: userDoc._id },
      tokenPayload: { sessionId: '507f1f77bcf86cd799439011', authMethod: 'password' },
      body: { password: 'AnotherStrongPass!456' },
      headers: { 'user-agent': 'Jest' },
      ip: '127.0.0.1',
    }, updateRes)

    expect(updateRes.statusCode).toBe(400)
    expect(updateRes.body.success).toBe(false)
    expect(updateRes.body.message).toBe('Current password is required to change your password.')
  })
})
