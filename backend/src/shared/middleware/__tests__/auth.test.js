const jwt = require('jsonwebtoken')

jest.mock('../../../infrastructure/config', () => ({
  jwtSecret: 'test-secret-key-12345678901234567890',
}))
jest.mock('../../models/User', () => ({
  findById: jest.fn(),
  updateOne: jest.fn(),
}))
jest.mock('../../services/securityPolicyService', () => ({
  getAccessRequirements: jest.fn(async () => ({
    settings: { sessionConfig: { enforceSessionTimeout: true, idleTimeoutMinutes: 30 } },
    passwordChangeRequired: false,
    twoFactorSetupRequired: false,
  })),
}))

const User = require('../../models/User')
const { authenticateToken } = require('../auth')

const secret = 'test-secret-key-12345678901234567890'

function response() {
  const res = { statusCode: null, body: null }
  res.status = jest.fn((code) => { res.statusCode = code; return res })
  res.json = jest.fn((body) => { res.body = body; return res })
  return res
}

function request(token) {
  return { cookies: { token }, headers: {}, method: 'GET', originalUrl: '/api/security/settings' }
}

describe('authenticateToken', () => {
  it('rejects temporary 2FA tokens before accessing protected APIs', async () => {
    const token = jwt.sign({ id: 'user-1', purpose: '2fa-verify' }, secret)
    const res = response()
    const next = jest.fn()

    await authenticateToken(request(token), res, next)

    expect(res.statusCode).toBe(401)
    expect(res.body.code).toBe('INVALID_TOKEN')
    expect(User.findById).not.toHaveBeenCalled()
    expect(next).not.toHaveBeenCalled()
  })

  it('rejects refresh tokens as access tokens', async () => {
    const token = jwt.sign({ id: 'user-1', type: 'refresh' }, secret)
    const res = response()
    const next = jest.fn()

    await authenticateToken(request(token), res, next)

    expect(res.statusCode).toBe(401)
    expect(res.body.code).toBe('INVALID_TOKEN')
    expect(User.findById).not.toHaveBeenCalled()
  })

  it('rejects access tokens without a live session', async () => {
    const token = jwt.sign({ id: 'user-1', type: 'access', sessionId: 'revoked-session' }, secret)
    User.findById.mockReturnValue({
      select: jest.fn().mockResolvedValue({
        _id: 'user-1',
        isActive: true,
        lockedUntil: null,
        refreshTokens: [],
      }),
    })
    const res = response()
    const next = jest.fn()

    await authenticateToken(request(token), res, next)

    expect(res.statusCode).toBe(401)
    expect(res.body.code).toBe('SESSION_REVOKED')
    expect(next).not.toHaveBeenCalled()
  })

  it('accepts access tokens bound to an active session', async () => {
    const token = jwt.sign({ id: 'user-1', type: 'access', sessionId: 'session-1' }, secret)
    const user = {
      _id: 'user-1',
      isActive: true,
      lockedUntil: null,
      refreshTokens: [{ _id: 'session-1', lastActiveAt: new Date() }],
    }
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(user) })
    const req = request(token)
    const res = response()
    const next = jest.fn()

    await authenticateToken(req, res, next)

    expect(next).toHaveBeenCalled()
    expect(req.user).toBe(user)
  })
})
