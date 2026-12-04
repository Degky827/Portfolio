jest.mock('google-auth-library', () => ({
  OAuth2Client: jest.fn().mockImplementation(() => ({ verifyIdToken: jest.fn() })),
}))
jest.mock('../../../shared/models/User', () => ({
  findOne: jest.fn(),
  updateOne: jest.fn(),
}))
jest.mock('../../../shared/utilities/auditLogger', () => ({ auditLog: jest.fn(async () => {}) }))
jest.mock('../../../shared/utilities/tokenUtils', () => ({
  generateAccessToken: jest.fn(() => 'access-token'),
  generateRefreshToken: jest.fn(() => 'refresh-token'),
}))
jest.mock('../../../shared/services/securityPolicyService', () => ({
  getPolicySettings: jest.fn(async () => ({
    passwordPolicy: { maxAgeDays: 90 },
    sessionConfig: { maxConcurrentSessions: 10 },
    twoFactorConfig: { enforceForAll: false },
  })),
  isPasswordExpired: jest.fn(() => false),
  buildUserPayload: jest.fn((user) => ({ _id: user._id, email: user.email })),
}))
jest.mock('../../../shared/services/sessionService', () => ({
  createRefreshSession: jest.fn(() => ({ _id: 'session-1' })),
}))
jest.mock('../../../infrastructure/config', () => ({
  nodeEnv: 'test',
  jwtSecret: 'test-secret-key-12345678901234567890',
  googleClientId: 'google-client-id',
  googleClientSecret: 'google-client-secret',
  adminEmail: 'configured-admin@example.com',
  twoFactorEnabled: false,
}))

const { OAuth2Client } = require('google-auth-library')
const User = require('../../../shared/models/User')
const config = require('../../../infrastructure/config')
const { auditLog } = require('../../../shared/utilities/auditLogger')
const { googleLogin } = require('../google-auth.controller')

const verifyIdToken = OAuth2Client.mock.results[0].value.verifyIdToken

function response() {
  const res = { statusCode: null, body: null }
  res.status = jest.fn((code) => { res.statusCode = code; return res })
  res.json = jest.fn((body) => { res.body = body; return res })
  res.cookie = jest.fn(() => res)
  return res
}

function request() {
  return {
    body: { idToken: 'verified-google-token', rememberMe: true },
    headers: { 'user-agent': 'Jest' },
    ip: '127.0.0.1',
  }
}

function mockUser(user) {
  User.findOne.mockReturnValue({ select: jest.fn().mockResolvedValue(user) })
}

function mockGooglePayload(payload) {
  verifyIdToken.mockResolvedValue({ getPayload: jest.fn(() => payload) })
}

function adminUser(overrides = {}) {
  return {
    _id: 'user-1',
    name: 'Portfolio Owner',
    displayName: 'Portfolio Owner',
    email: 'owner@example.com',
    role: 'super_admin',
    avatar: '',
    isActive: true,
    lockedUntil: null,
    twoFactorEnabled: false,
    ...overrides,
  }
}

describe('Google administrator authorization', () => {
  beforeEach(() => {
    config.adminEmail = 'configured-admin@example.com'
    User.updateOne.mockResolvedValue({ modifiedCount: 1 })
    mockGooglePayload({
      sub: 'google-user-1',
      email: 'owner@example.com',
      email_verified: true,
      name: 'Portfolio Owner',
      picture: 'https://example.com/avatar.png',
    })
  })

  it('allows an existing active administrator whose email differs from ADMIN_EMAIL', async () => {
    const user = adminUser()
    mockUser(user)
    const res = response()

    await googleLogin(request(), res)

    expect(res.statusCode).toBe(200)
    expect(res.body.success).toBe(true)
    expect(User.updateOne).toHaveBeenCalledWith(
      { _id: user._id },
      expect.objectContaining({
        $set: expect.objectContaining({
          email: 'owner@example.com',
          googleId: 'google-user-1',
          provider: 'google',
        }),
      }),
    )
    expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({
      user,
      action: 'GOOGLE_LOGIN',
      success: true,
    }))
  })

  it('allows an existing administrator when ADMIN_EMAIL is not configured', async () => {
    config.adminEmail = ''
    mockUser(adminUser())
    const res = response()

    await googleLogin(request(), res)

    expect(res.statusCode).toBe(200)
    expect(res.body.success).toBe(true)
  })

  it('rejects an unknown account that is not on the configured allowlist', async () => {
    mockUser(null)
    const res = response()

    await googleLogin(request(), res)

    expect(res.statusCode).toBe(403)
    expect(res.body.message).toBe('This Google account is not authorized. Contact an administrator.')
    expect(User.updateOne).not.toHaveBeenCalled()
  })

  it('does not create an account for an allowlisted email without an administrator record', async () => {
    mockGooglePayload({
      sub: 'google-user-1',
      email: 'configured-admin@example.com',
      email_verified: true,
      name: 'Configured Admin',
    })
    mockUser(null)
    const res = response()

    await googleLogin(request(), res)

    expect(res.statusCode).toBe(403)
    expect(res.body.message).toBe('No account found with this email. Contact an administrator.')
    expect(User.updateOne).not.toHaveBeenCalled()
  })

  it('still rejects disabled administrator accounts', async () => {
    mockUser(adminUser({ isActive: false }))
    const res = response()

    await googleLogin(request(), res)

    expect(res.statusCode).toBe(403)
    expect(res.body.message).toBe('Your account has been disabled.')
    expect(User.updateOne).not.toHaveBeenCalled()
  })

  it('still rejects locked administrator accounts', async () => {
    mockUser(adminUser({ lockedUntil: new Date(Date.now() + 60_000) }))
    const res = response()

    await googleLogin(request(), res)

    expect(res.statusCode).toBe(423)
    expect(res.body.message).toBe('Account is temporarily locked. Try again later.')
    expect(User.updateOne).not.toHaveBeenCalled()
  })

  it('requires Google to verify the email address before looking up an account', async () => {
    mockGooglePayload({
      sub: 'google-user-1',
      email: 'owner@example.com',
      email_verified: false,
      name: 'Portfolio Owner',
    })
    const res = response()

    await googleLogin(request(), res)

    expect(res.statusCode).toBe(403)
    expect(res.body.message).toBe('A verified Google email address is required.')
    expect(User.findOne).not.toHaveBeenCalled()
  })

  it('bypasses 2FA challenge during Google login when twoFactorEnabled is disabled globally', async () => {
    mockUser(adminUser({ twoFactorEnabled: true }))
    const res = response()

    await googleLogin(request(), res)

    expect(res.statusCode).toBe(200)
    expect(res.body.success).toBe(true)
    expect(res.body.require2FA).toBeUndefined()
    expect(res.body.accessToken).toEqual(expect.any(String))
  })
})
