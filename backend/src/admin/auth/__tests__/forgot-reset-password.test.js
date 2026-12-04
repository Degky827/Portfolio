jest.mock('../../../infrastructure/config', () => ({
  nodeEnv: 'test',
  jwtSecret: 'test-secret-key-12345678901234567890',
  frontendUrl: 'https://portfolio.example.com',
  corsOrigins: ['http://localhost:5173', 'https://portfolio.example.com'],
  twoFactorEnabled: false,
}))

jest.mock('../../../shared/utilities/auditLogger', () => ({ auditLog: jest.fn(async () => {}) }))
jest.mock('../../../infrastructure/email/emailService', () => ({
  sendPasswordResetEmail: jest.fn(async () => ({ sent: true, messageId: 'msg-1' })),
}))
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
const { sendPasswordResetEmail } = require('../../../infrastructure/email/emailService')
const { hashToken } = require('../../../shared/utilities/tokenUtils')
const { forgotPassword, resetPassword, loginStep1 } = require('../auth.controller')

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

describe('forgotPassword, resetPassword, and rememberMe cookie behavior', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('validates email and avoids leaking unknown accounts in forgotPassword', async () => {
    const badRes = createRes()
    await forgotPassword({ body: { email: 'not-an-email' }, headers: {} }, badRes)
    expect(badRes.statusCode).toBe(400)

    jest.spyOn(User, 'findOne').mockReturnValue({ select: jest.fn().mockResolvedValue(null) })
    const unknownRes = createRes()
    await forgotPassword({ body: { email: 'nobody@example.com' }, headers: {} }, unknownRes)
    expect(unknownRes.statusCode).toBe(200)
    expect(unknownRes.body.success).toBe(true)
    expect(sendPasswordResetEmail).not.toHaveBeenCalled()
  })

  it('sends a reset link, resets password, clears lockouts, and allows credential login', async () => {
    const userDoc = new User({
      name: 'Owner',
      email: 'owner@example.com',
      password: 'OldPassword!123',
      role: 'super_admin',
      isActive: true,
      failedLoginAttempts: 4,
      lockedUntil: new Date(Date.now() + 60_000),
      refreshTokens: [{ _id: '507f1f77bcf86cd799439011', token: 'old-session' }],
    })
    userDoc.isNew = false
    attachSaveHook(userDoc)
    await userDoc.save()

    jest.spyOn(User, 'findOne').mockImplementation((query) => ({
      select: jest.fn().mockImplementation(async () => {
        if (query.resetPasswordTokenHash) {
          return query.resetPasswordTokenHash === userDoc.resetPasswordTokenHash &&
            userDoc.resetPasswordExpiresAt &&
            userDoc.resetPasswordExpiresAt > new Date()
            ? userDoc
            : null
        }
        if (query.email === 'owner@example.com' || query.email?.$regex?.test('owner@example.com')) {
          return userDoc
        }
        return null
      }),
    }))

    jest.spyOn(User, 'updateOne').mockImplementation(async (_filter, update) => {
      if (update?.$set) Object.assign(userDoc, update.$set)
      return { modifiedCount: 1 }
    })

    // Step 1: Request password reset from local frontend origin
    const forgotRes = createRes()
    await forgotPassword({
      body: { email: 'Owner@Example.com' },
      headers: { origin: 'http://localhost:5173', 'user-agent': 'Jest' },
      ip: '127.0.0.1',
    }, forgotRes)

    expect(forgotRes.statusCode).toBe(200)
    expect(forgotRes.body.success).toBe(true)
    expect(sendPasswordResetEmail).toHaveBeenCalledTimes(1)

    const { resetUrl } = sendPasswordResetEmail.mock.calls[0][0]
    expect(resetUrl).toMatch(/^http:\/\/localhost:5173\/#\/reset-password\?token=/)
    const rawToken = decodeURIComponent(resetUrl.split('token=')[1])
    expect(userDoc.resetPasswordTokenHash).toBe(hashToken(rawToken))

    // Step 2: Reset password with weak password -> rejected
    const weakRes = createRes()
    await resetPassword({ body: { token: rawToken, password: 'weak' }, headers: {} }, weakRes)
    expect(weakRes.statusCode).toBe(400)

    // Step 3: Reset password with valid strong password -> succeeds
    const resetRes = createRes()
    await resetPassword({
      body: { token: rawToken, password: 'BrandNewPass!2026' },
      headers: { 'user-agent': 'Jest' },
      ip: '127.0.0.1',
    }, resetRes)

    expect(resetRes.statusCode).toBe(200)
    expect(resetRes.body.success).toBe(true)
    expect(resetRes.body.email).toBe('owner@example.com')
    expect(userDoc.resetPasswordTokenHash).toBe('')
    expect(userDoc.resetPasswordExpiresAt).toBeNull()
    expect(userDoc.failedLoginAttempts).toBe(0)
    expect(userDoc.lockedUntil).toBeNull()
    expect(userDoc.refreshTokens).toEqual([])

    // Token cannot be reused
    const reuseRes = createRes()
    await resetPassword({ body: { token: rawToken, password: 'AnotherPass!2026' }, headers: {} }, reuseRes)
    expect(reuseRes.statusCode).toBe(400)

    // Step 4: Sign in with new password and rememberMe = false (session cookie)
    const loginSessionRes = createRes()
    await loginStep1({
      body: { email: 'owner@example.com', password: 'BrandNewPass!2026', rememberMe: false },
      headers: { 'user-agent': 'Jest' },
      ip: '127.0.0.1',
    }, loginSessionRes)

    expect(loginSessionRes.statusCode).toBe(200)
    expect(loginSessionRes.cookie).toHaveBeenCalledWith(
      'token',
      expect.any(String),
      expect.not.objectContaining({ maxAge: expect.anything() }),
    )

    // Step 5: Sign in with rememberMe = true (7-day persistent cookie)
    const loginRememberRes = createRes()
    await loginStep1({
      body: { email: 'owner@example.com', password: 'BrandNewPass!2026', rememberMe: true },
      headers: { 'user-agent': 'Jest' },
      ip: '127.0.0.1',
    }, loginRememberRes)

    expect(loginRememberRes.statusCode).toBe(200)
    expect(loginRememberRes.cookie).toHaveBeenCalledWith(
      'token',
      expect.any(String),
      expect.objectContaining({ maxAge: 7 * 24 * 60 * 60 * 1000 }),
    )

    // Step 6: Even if user.twoFactorEnabled is true, 2FA is bypassed while disabled globally
    userDoc.twoFactorEnabled = true
    const loginNo2FARes = createRes()
    await loginStep1({
      body: { email: 'owner@example.com', password: 'BrandNewPass!2026', rememberMe: true },
      headers: { 'user-agent': 'Jest' },
      ip: '127.0.0.1',
    }, loginNo2FARes)

    expect(loginNo2FARes.statusCode).toBe(200)
    expect(loginNo2FARes.body.require2FA).toBe(false)
    expect(loginNo2FARes.body.accessToken).toEqual(expect.any(String))
  })
})
