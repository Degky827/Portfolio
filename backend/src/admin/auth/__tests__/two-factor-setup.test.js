jest.mock('../../../shared/models/User', () => ({
  findById: jest.fn(),
}))
jest.mock('../../../shared/utilities/auditLogger', () => ({ auditLog: jest.fn() }))
jest.mock('../../../infrastructure/config', () => ({
  nodeEnv: 'test',
  jwtSecret: 'test-secret-key-12345678901234567890',
}))
jest.mock('speakeasy', () => ({
  totp: { verify: jest.fn(() => true) },
}))
jest.mock('../../../shared/services/securityPolicyService', () => {
  const actual = jest.requireActual('../../../shared/services/securityPolicyService')
  return {
    ...actual,
    getPolicySettings: jest.fn(async () => ({ passwordPolicy: { maxAgeDays: 90 } })),
    isPasswordExpired: jest.fn(() => false),
  }
})

const User = require('../../../shared/models/User')
const { verify2FASetup } = require('../auth.controller')

describe('verify2FASetup', () => {
  it('returns an up-to-date user payload after mandatory 2FA is enabled', async () => {
    const user = {
      _id: 'user-1',
      email: 'admin@example.com',
      password: 'hashed-password',
      twoFactorSecret: 'secret',
      twoFactorEnabled: false,
      refreshTokens: [{ _id: 'current-session' }, { _id: 'other-session' }],
      save: jest.fn().mockResolvedValue(undefined),
    }
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(user) })
    const req = { user: { _id: 'user-1' }, tokenPayload: { sessionId: 'current-session' }, body: { totpCode: '123456' }, headers: {}, ip: '127.0.0.1' }
    const res = { statusCode: null, body: null }
    res.status = jest.fn((code) => { res.statusCode = code; return res })
    res.json = jest.fn((body) => { res.body = body; return res })

    await verify2FASetup(req, res)

    expect(res.body.success).toBe(true)
    expect(res.body.user.twoFactorEnabled).toBe(true)
    expect(res.body.user.twoFactorSetupRequired).toBe(false)
    expect(res.body.user.hasPassword).toBe(true)
    expect(user.refreshTokens).toHaveLength(1)
    expect(String(user.refreshTokens[0]._id)).toBe('current-session')
  })
})
