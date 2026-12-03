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

const User = require('../../../shared/models/User')
const { updateMe } = require('../../users/users.controller')
const { loginStep1 } = require('../auth.controller')

function createRes() {
  const res = { statusCode: 200, body: null }
  res.status = jest.fn((code) => { res.statusCode = code; return res })
  res.json = jest.fn((body) => { res.body = body; return res })
  res.cookie = jest.fn(() => res)
  return res
}

describe('Google-authenticated user setting local password and logging in', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('hashes the newly created password in updateMe and verifies it in loginStep1', async () => {
    const userDoc = new User({
      name: 'Owner',
      email: 'owner@example.com',
      role: 'super_admin',
      provider: 'google',
      googleId: 'google-123',
      isActive: true,
      lastLogin: new Date(),
      refreshTokens: [{ _id: '507f1f77bcf86cd799439011', token: 'hashed-refresh', lastActiveAt: new Date() }],
    })
    userDoc.isNew = false

    // Simulate Mongoose pre('save') hashing and persisting on save()
    jest.spyOn(userDoc, 'save').mockImplementation(async function saveMock() {
      const preSaveHooks = User.schema.s.hooks._pres.get('save') || []
      for (const hook of preSaveHooks) {
        if (!hook.fn.toString().includes('built-in') && hook.fn.length === 0) {
          await hook.fn.call(this)
        }
      }
      return this
    })

    jest.spyOn(User, 'findById').mockReturnValue({
      select: jest.fn().mockResolvedValue(userDoc),
    })

    const updateReq = {
      user: { _id: userDoc._id },
      tokenPayload: { sessionId: '507f1f77bcf86cd799439011' },
      body: { password: 'StrongPassword!123' },
      headers: { 'user-agent': 'Jest' },
      ip: '127.0.0.1',
    }
    const updateRes = createRes()

    await updateMe(updateReq, updateRes)

    expect(updateRes.statusCode).toBe(200)
    expect(updateRes.body.success).toBe(true)
    expect(updateRes.body.user.hasPassword).toBe(true)
    expect(userDoc.password).not.toBe('StrongPassword!123')

    // Simulate logout -> subsequent password login
    jest.spyOn(User, 'findOne').mockImplementation((query) => ({
      select: jest.fn().mockResolvedValue(
        query.email === 'owner@example.com' || (query.email?.$regex && query.email.$regex.test('owner@example.com'))
          ? userDoc
          : null,
      ),
    }))
    jest.spyOn(User, 'updateOne').mockResolvedValue({ modifiedCount: 1 })

    const loginReq = {
      body: { email: 'Owner@Example.com ', password: 'StrongPassword!123', rememberMe: true },
      headers: { 'user-agent': 'Mobile Safari' },
      ip: '127.0.0.1',
    }
    const loginRes = createRes()

    await loginStep1(loginReq, loginRes)

    expect(loginRes.statusCode).toBe(200)
    expect(loginRes.body.success).toBe(true)
    expect(loginRes.body.accessToken).toEqual(expect.any(String))
    expect(loginRes.body.refreshToken).toEqual(expect.any(String))
  })
})
