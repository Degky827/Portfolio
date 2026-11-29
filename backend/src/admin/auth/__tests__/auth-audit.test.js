jest.mock('../../../shared/models/User', () => ({
  findOne: jest.fn(),
  findOneAndUpdate: jest.fn(),
  updateOne: jest.fn(),
}))
jest.mock('../../../shared/utilities/auditLogger', () => ({ auditLog: jest.fn() }))
jest.mock('../../../shared/utilities/tokenUtils', () => ({
  generateAccessToken: jest.fn(() => 'access-token'),
  generateRefreshToken: jest.fn(() => 'refresh-token'),
  hashToken: jest.fn(() => 'hashed-refresh-token'),
}))
jest.mock('../../../infrastructure/config', () => ({
  nodeEnv: 'test',
  jwtSecret: 'test-secret-key-12345678901234567890',
}))

jest.mock('../../../shared/services/securityPolicyService', () => ({
  getPolicySettings: jest.fn(async () => ({
    passwordPolicy: { minLength: 8, maxAgeDays: 90, preventReuseCount: 5 },
    sessionConfig: { maxConcurrentSessions: 10, idleTimeoutMinutes: 30, enforceSessionTimeout: true },
    twoFactorConfig: { enforceForAll: false, allowedMethods: ['authenticator'] },
    loginSecurity: { maxFailedAttempts: 5, lockDurationMinutes: 15, cooldownBetweenAttempts: 0 },
  })),
  isPasswordExpired: jest.fn(() => false),
  buildUserPayload: jest.fn((user) => ({ _id: user._id, email: user.email })),
}))

const User = require('../../../shared/models/User')
const { auditLog } = require('../../../shared/utilities/auditLogger')
const { loginStep1 } = require('../auth.controller')

function response() {
  const res = { statusCode: null, body: null }
  res.status = jest.fn((code) => { res.statusCode = code; return res })
  res.json = jest.fn((body) => { res.body = body; return res })
  res.cookie = jest.fn(() => res)
  return res
}

function userResult(user) {
  return { select: jest.fn().mockResolvedValue(user) }
}

function request(body) {
  return { body, headers: { 'user-agent': 'Jest' }, ip: '127.0.0.1' }
}

describe('admin login activity auditing', () => {
  it('records an unknown email without creating a fake user identity', async () => {
    User.findOne.mockReturnValue(userResult(null))
    const res = response()

    await loginStep1(request({ email: 'Unknown@Example.com', password: 'wrong' }), res)

    expect(res.statusCode).toBe(401)
    expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({
      actorEmail: 'unknown@example.com',
      action: 'LOGIN_FAILED',
      resource: 'AdminAuthentication',
      details: { method: 'password', reason: 'account_not_found' },
      success: false,
    }))
  })

  it('records invalid passwords with the real account identity', async () => {
    const user = {
      _id: 'user-1',
      name: 'Admin',
      displayName: 'Ada Admin',
      email: 'ada@example.com',
      role: 'super_admin',
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      comparePassword: jest.fn().mockResolvedValue(false),
    }
    User.findOne.mockReturnValue(userResult(user))
    User.findOneAndUpdate.mockResolvedValue({ failedLoginAttempts: 1 })
    User.updateOne.mockResolvedValue({ modifiedCount: 1 })
    const res = response()

    await loginStep1(request({ email: user.email, password: 'wrong' }), res)

    expect(res.statusCode).toBe(401)
    expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({
      user,
      actorEmail: user.email,
      action: 'LOGIN_FAILED',
      details: { method: 'password', reason: 'invalid_password', failedLoginAttempts: 1 },
      success: false,
    }))
  })

  it('records the lockout event when the failed-attempt threshold is reached', async () => {
    const user = {
      _id: 'user-1',
      email: 'ada@example.com',
      isActive: true,
      failedLoginAttempts: 4,
      lockedUntil: null,
      comparePassword: jest.fn().mockResolvedValue(false),
    }
    User.findOne.mockReturnValue(userResult(user))
    User.findOneAndUpdate.mockResolvedValue({ failedLoginAttempts: 5 })
    User.updateOne.mockResolvedValue({ modifiedCount: 1 })
    const res = response()

    await loginStep1(request({ email: user.email, password: 'wrong' }), res)

    expect(res.statusCode).toBe(423)
    expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({
      action: 'LOGIN_FAILED',
      success: false,
    }))
    expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({
      action: 'ACCOUNT_LOCKED',
      resource: 'AdminAuthentication',
      details: expect.objectContaining({ method: 'password', lockDurationMinutes: 15 }),
    }))
  })

  it('records a successful password login only after credentials are accepted', async () => {
    const user = {
      _id: 'user-1',
      name: 'Admin',
      displayName: 'Ada Admin',
      email: 'ada@example.com',
      role: 'super_admin',
      avatar: '',
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      twoFactorEnabled: false,
      comparePassword: jest.fn().mockResolvedValue(true),
    }
    User.findOne.mockReturnValue(userResult(user))
    User.updateOne.mockResolvedValue({ modifiedCount: 1 })
    const res = response()

    await loginStep1(request({ email: user.email, password: 'correct' }), res)

    expect(res.statusCode).toBe(200)
    expect(res.body.require2FA).toBe(false)
    expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({
      user,
      action: 'LOGIN_SUCCESS',
      resource: 'AdminAuthentication',
      details: { method: 'password' },
    }))
  })
})
