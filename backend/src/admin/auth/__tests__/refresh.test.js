jest.mock('../../../shared/models/User', () => ({
  findById: jest.fn(),
  findOneAndUpdate: jest.fn(),
  updateOne: jest.fn(),
}))
jest.mock('../../../shared/utilities/auditLogger', () => ({ auditLog: jest.fn() }))
jest.mock('../../../infrastructure/config', () => ({
  nodeEnv: 'test',
  jwtSecret: 'test-secret-key-12345678901234567890',
}))
jest.mock('../../../shared/services/securityPolicyService', () => ({
  getPolicySettings: jest.fn(async () => ({
    passwordPolicy: { maxAgeDays: 90 },
    sessionConfig: { enforceSessionTimeout: true, idleTimeoutMinutes: 30 },
    twoFactorConfig: { enforceForAll: false },
  })),
  isPasswordExpired: jest.fn(() => false),
}))

const User = require('../../../shared/models/User')
const { generateRefreshToken, hashToken } = require('../../../shared/utilities/tokenUtils')
const { refresh } = require('../auth.controller')

function response() {
  const res = { statusCode: null, body: null }
  res.status = jest.fn((code) => { res.statusCode = code; return res })
  res.json = jest.fn((body) => { res.body = body; return res })
  res.cookie = jest.fn(() => res)
  return res
}

function request(refreshToken) {
  return {
    body: { refreshToken },
    headers: { 'user-agent': 'Jest' },
    ip: '127.0.0.1',
  }
}

describe('refresh token rotation', () => {
  it('rotates the matching token hash atomically and renews the access cookie', async () => {
    const oldRefreshToken = generateRefreshToken({ _id: 'user-1' }, true)
    const oldHash = hashToken(oldRefreshToken)
    const user = {
      _id: 'user-1',
      isActive: true,
      lockedUntil: null,
      twoFactorEnabled: true,
      password: 'hashed-password',
      refreshTokens: [{ _id: 'session-1', token: oldHash, lastActiveAt: new Date() }],
    }
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(user) })
    User.findOneAndUpdate.mockResolvedValue(user)
    const res = response()

    await refresh(request(oldRefreshToken), res)

    expect(res.body.success).toBe(true)
    expect(res.body.refreshToken).not.toBe(oldRefreshToken)
    expect(res.cookie).toHaveBeenCalledWith('token', expect.any(String), expect.objectContaining({ httpOnly: true }))
    expect(User.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'user-1', isActive: true, 'refreshTokens.token': oldHash },
      expect.objectContaining({ $set: expect.objectContaining({ 'refreshTokens.$[session].token': expect.any(String) }) }),
      expect.objectContaining({ arrayFilters: [{ 'session.token': oldHash }] }),
    )
  })

  it('rejects a token that lost the compare-and-swap race', async () => {
    const oldRefreshToken = generateRefreshToken({ _id: 'user-1' }, true)
    const user = {
      _id: 'user-1',
      isActive: true,
      lockedUntil: null,
      twoFactorEnabled: true,
      password: 'hashed-password',
      refreshTokens: [{ _id: 'session-1', token: hashToken(oldRefreshToken), lastActiveAt: new Date() }],
    }
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(user) })
    User.findOneAndUpdate.mockResolvedValue(null)
    const res = response()

    await refresh(request(oldRefreshToken), res)

    expect(res.statusCode).toBe(401)
    expect(res.body.code).toBe('SESSION_REVOKED')
    expect(res.cookie).not.toHaveBeenCalled()
  })
})
