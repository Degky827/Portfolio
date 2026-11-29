const jwt = require('jsonwebtoken')

jest.mock('../../../infrastructure/config', () => ({
  jwtSecret: 'test-secret-key-12345678901234567890',
}))

const { generateAccessToken, generateRefreshToken } = require('../tokenUtils')

describe('tokenUtils', () => {
  it('marks access tokens and binds them to a session', () => {
    const token = generateAccessToken({ _id: 'user-1', email: 'admin@example.com', role: 'super_admin' }, 'session-1')
    const decoded = jwt.verify(token, 'test-secret-key-12345678901234567890')

    expect(decoded.type).toBe('access')
    expect(decoded.sessionId).toBe('session-1')
  })

  it('creates unique refresh tokens with the requested lifetime', () => {
    const user = { _id: 'user-1' }
    const remembered = generateRefreshToken(user, true)
    const temporary = generateRefreshToken(user, false)
    const rememberedDecoded = jwt.verify(remembered, 'test-secret-key-12345678901234567890')
    const temporaryDecoded = jwt.verify(temporary, 'test-secret-key-12345678901234567890')

    expect(rememberedDecoded.type).toBe('refresh')
    expect(rememberedDecoded.rememberMe).toBe(true)
    expect(temporaryDecoded.rememberMe).toBe(false)
    expect(rememberedDecoded.jti).toBeDefined()
    expect(temporaryDecoded.jti).not.toBe(rememberedDecoded.jti)
    expect(rememberedDecoded.exp - rememberedDecoded.iat).toBe(7 * 24 * 60 * 60)
    expect(temporaryDecoded.exp - temporaryDecoded.iat).toBe(24 * 60 * 60)
  })
})
