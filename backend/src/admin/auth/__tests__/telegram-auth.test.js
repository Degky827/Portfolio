const crypto = require('crypto')
const jwt = require('jsonwebtoken')

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
})
const { privateKey: wrongPrivateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
})

const testPublicJwk = {
  ...publicKey.export({ format: 'jwk' }),
  kid: 'tg-test-key-1',
  use: 'sig',
  alg: 'RS256',
}

jest.mock('axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
}))

jest.mock('../../../shared/models/User', () => ({
  findOne: jest.fn(),
  findById: jest.fn(),
  updateOne: jest.fn(),
  findOneAndUpdate: jest.fn(),
}))

jest.mock('../../../shared/utilities/auditLogger', () => ({
  auditLog: jest.fn(async () => {}),
}))

jest.mock('../../../shared/services/securityPolicyService', () => ({
  getPolicySettings: jest.fn(async () => ({
    sessionConfig: { maxConcurrentSessions: 5, idleTimeoutMinutes: 60 },
    passwordPolicy: { expirationDays: 0 },
    twoFactorConfig: { enforceForAll: false },
    loginSecurity: { maxFailedAttempts: 5, lockDurationMinutes: 15 },
  })),
  getAccessRequirements: jest.fn(async () => ({
    passwordChangeRequired: false,
    twoFactorSetupRequired: false,
    settings: { sessionConfig: { maxConcurrentSessions: 5, idleTimeoutMinutes: 60 } },
  })),
  isPasswordExpired: jest.fn(() => false),
  getPasswordChangeErrors: jest.fn(() => []),
  buildUserPayload: jest.fn((user) => ({ id: String(user._id), email: user.email, role: user.role })),
}))

jest.mock('../../../shared/services/sessionService', () => ({
  createRefreshSession: jest.fn(() => ({
    _id: 'session-tg-1',
    token: 'hashed-refresh-token',
    authMethod: 'telegram',
  })),
  findCurrentSession: jest.fn((user, decoded) => (user.refreshTokens || []).find((s) => String(s._id) === String(decoded.sessionId)) || null),
  isSessionIdle: jest.fn(() => false),
  revokeOtherSessions: jest.fn(),
}))

jest.mock('../../../infrastructure/telegram/telegramBot.service', () => ({
  notifyAdminLogin: jest.fn(async () => ({ sent: true })),
  notifyUnauthorizedTelegramAttempt: jest.fn(async () => ({ sent: true })),
  notifyBackendError: jest.fn(async () => ({ sent: true })),
}))

const axios = require('axios')
const config = require('../../../infrastructure/config')
const User = require('../../../shared/models/User')
const { hashToken } = require('../../../shared/utilities/tokenUtils')
const {
  notifyAdminLogin,
  notifyUnauthorizedTelegramAttempt,
} = require('../../../infrastructure/telegram/telegramBot.service')
const {
  verifyTelegramIdToken,
  resetTokenServiceCaches,
  TELEGRAM_ISSUER,
} = require('../telegram-token.service')
const {
  TX_COOKIE_NAME,
  getMissingTelegramAuthVars,
  resetTransactionReplayCache,
} = require('../telegram-auth.service')
const { telegramLoginStart, telegramCallback } = require('../telegram-auth.controller')
const { logout, refresh } = require('../auth.controller')
const { authenticateToken } = require('../../../shared/middleware/auth')

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    redirectUrl: null,
    cookiesSet: {},
    cookiesCleared: {},
    status: jest.fn(function setStatus(code) {
      res.statusCode = code
      return res
    }),
    json: jest.fn(function setBody(data) {
      res.body = data
      return res
    }),
    redirect: jest.fn(function doRedirect(codeOrUrl, maybeUrl) {
      if (typeof codeOrUrl === 'number') {
        res.statusCode = codeOrUrl
        res.redirectUrl = maybeUrl
      } else {
        res.statusCode = 302
        res.redirectUrl = codeOrUrl
      }
      return res
    }),
    cookie: jest.fn(function setCookie(name, val, opts) {
      res.cookiesSet[name] = { val, opts }
      return res
    }),
    clearCookie: jest.fn(function clearCookie(name, opts) {
      res.cookiesCleared[name] = opts
      return res
    }),
  }
  return res
}

function makeSelectQuery(result) {
  return { select: jest.fn().mockResolvedValue(result) }
}

function signTestIdToken(claims = {}, options = {}) {
  const signingKey = options.signingKey || privateKey
  const kid = options.kid !== undefined ? options.kid : 'tg-test-key-1'
  const header = kid ? { kid } : {}
  const nowSec = Math.floor(Date.now() / 1000)

  const payload = {
    iss: TELEGRAM_ISSUER,
    aud: config.telegramClientId,
    sub: String(config.adminTelegramId),
    id: Number(config.adminTelegramId),
    preferred_username: 'owner_admin',
    name: 'Portfolio Owner',
    jti: crypto.randomUUID(),
    iat: nowSec,
    exp: nowSec + 300,
    ...claims,
  }

  return jwt.sign(payload, signingKey, {
    algorithm: 'RS256',
    header,
  })
}

async function startAuthTransaction({ accept = 'text/html' } = {}) {
  const startReq = {
    query: { rememberMe: 'true' },
    headers: { host: 'api.example.com', 'x-forwarded-proto': 'https', accept },
    protocol: 'https',
    get: (h) => (h.toLowerCase() === 'host' ? 'api.example.com' : undefined),
  }
  const startRes = createMockRes()
  await telegramLoginStart(startReq, startRes)

  const redirect = new URL(startRes.redirectUrl)
  const txCookie = startRes.cookiesSet[TX_COOKIE_NAME]?.val
  const state = redirect.searchParams.get('state')
  const txPayload = jwt.verify(txCookie, config.jwtSecret)

  return { startRes, redirect, txCookie, state, txPayload }
}

describe('Telegram OIDC authentication, validation, session lifecycle & authorization', () => {
  const origEnv = {
    telegramClientId: config.telegramClientId,
    telegramClientSecret: config.telegramClientSecret,
    adminTelegramId: config.adminTelegramId,
    telegramRedirectUri: config.telegramRedirectUri,
    frontendUrl: config.frontendUrl,
    nodeEnv: config.nodeEnv,
  }

  beforeEach(() => {
    jest.clearAllMocks()
    resetTokenServiceCaches()
    resetTransactionReplayCache()

    config.telegramClientId = 'tg-client-test-123'
    config.telegramClientSecret = 'tg-secret-test-xyz'
    config.adminTelegramId = '987654321'
    config.telegramRedirectUri = 'https://portfolio-backend-lgvk.onrender.com/api/auth/telegram/callback'
    config.frontendUrl = 'https://modernize-portifo.vercel.app'
    config.nodeEnv = 'test'

    axios.get.mockImplementation(async (url) => {
      if (url.includes('openid-configuration')) {
        return {
          data: {
            issuer: TELEGRAM_ISSUER,
            authorization_endpoint: 'https://oauth.telegram.org/auth',
            token_endpoint: 'https://oauth.telegram.org/token',
            jwks_uri: 'https://oauth.telegram.org/jwks.json',
            token_endpoint_auth_methods_supported: ['client_secret_basic'],
          },
        }
      }
      if (url.includes('jwks.json')) {
        return { data: { keys: [testPublicJwk] } }
      }
      throw new Error(`Unexpected GET ${url}`)
    })
  })

  afterAll(() => {
    Object.assign(config, origEnv)
  })

  it('initiates OIDC authorization with PKCE S256, state, nonce, and httpOnly tx cookie', async () => {
    const { startRes, redirect, txCookie, txPayload } = await startAuthTransaction()

    expect(startRes.statusCode).toBe(302)
    expect(redirect.origin).toBe('https://oauth.telegram.org')
    expect(redirect.pathname).toBe('/auth')
    expect(redirect.searchParams.get('client_id')).toBe('tg-client-test-123')
    expect(redirect.searchParams.get('redirect_uri')).toBe('https://portfolio-backend-lgvk.onrender.com/api/auth/telegram/callback')
    expect(redirect.searchParams.get('response_type')).toBe('code')
    expect(redirect.searchParams.get('scope')).toBe('openid profile')
    expect(redirect.searchParams.get('code_challenge_method')).toBe('S256')
    expect(redirect.searchParams.get('code_challenge')).toBeTruthy()
    expect(redirect.searchParams.get('nonce')).toBe(txPayload.nonce)
    expect(txCookie).toBeTruthy()
    expect(startRes.cookiesSet[TX_COOKIE_NAME].opts.httpOnly).toBe(true)
  })

  it('completes authorized Telegram login, sets httpOnly session cookies, and sends login notification', async () => {
    const { txCookie, state, txPayload } = await startAuthTransaction()
    const validIdToken = signTestIdToken({ nonce: txPayload.nonce })

    axios.post.mockResolvedValue({ data: { id_token: validIdToken, token_type: 'Bearer' } })

    const adminUser = {
      _id: 'admin-1',
      email: 'owner@example.com',
      displayName: 'Desalegn',
      role: 'super_admin',
      isActive: true,
      refreshTokens: [],
    }
    User.findOne.mockReturnValue(makeSelectQuery(adminUser))
    User.updateOne.mockResolvedValue({ modifiedCount: 1 })

    const cbReq = {
      query: { code: 'tg-auth-code-1', state },
      cookies: { [TX_COOKIE_NAME]: txCookie },
      headers: { accept: 'text/html', 'user-agent': 'JestBrowser/1.0' },
      ip: '127.0.0.1',
    }
    const cbRes = createMockRes()

    await telegramCallback(cbReq, cbRes)

    expect(cbRes.statusCode).toBe(302)
    expect(cbRes.redirectUrl).toBe('https://modernize-portifo.vercel.app/#/login?telegram=success')
    expect(cbRes.cookiesSet.token.opts.httpOnly).toBe(true)
    expect(cbRes.cookiesSet.refreshToken.opts.httpOnly).toBe(true)
    expect(User.updateOne).toHaveBeenCalledTimes(1)
    expect(notifyAdminLogin).toHaveBeenCalledWith(expect.objectContaining({ method: 'telegram' }))
  })

  it('rejects unauthorized Telegram account with HTTP 403 and sends security alert', async () => {
    const { txCookie, state, txPayload } = await startAuthTransaction()
    const intruderIdToken = signTestIdToken({
      nonce: txPayload.nonce,
      sub: '111222333',
      id: 111222333,
      preferred_username: 'intruder',
    })

    axios.post.mockResolvedValue({ data: { id_token: intruderIdToken } })

    const cbReq = {
      query: { code: 'intruder-code', state },
      cookies: { [TX_COOKIE_NAME]: txCookie },
      headers: { accept: 'application/json' },
      ip: '203.0.113.9',
    }
    const cbRes = createMockRes()

    await telegramCallback(cbReq, cbRes)

    expect(cbRes.statusCode).toBe(403)
    expect(cbRes.body).toEqual(expect.objectContaining({
      success: false,
      code: 'UNAUTHORIZED_TELEGRAM_ACCOUNT',
    }))
    expect(cbRes.cookiesSet.token).toBeUndefined()
    expect(notifyUnauthorizedTelegramAttempt).toHaveBeenCalledWith(expect.objectContaining({
      telegramId: '111222333',
      username: 'intruder',
    }))
  })

  it('rejects ID token with invalid signature', async () => {
    const forgedToken = signTestIdToken({ nonce: 'nonce-1' }, { signingKey: wrongPrivateKey })
    await expect(verifyTelegramIdToken(forgedToken, { expectedNonce: 'nonce-1' }))
      .rejects.toMatchObject({ code: 'INVALID_ID_TOKEN', status: 401 })
  })

  it('rejects expired ID token', async () => {
    const expiredToken = signTestIdToken({
      nonce: 'nonce-exp',
      exp: Math.floor(Date.now() / 1000) - 120,
    })
    await expect(verifyTelegramIdToken(expiredToken, { expectedNonce: 'nonce-exp' }))
      .rejects.toMatchObject({ code: 'EXPIRED_ID_TOKEN', status: 401 })
  })

  it('rejects invalid or replayed OIDC state', async () => {
    const { txCookie, state, txPayload } = await startAuthTransaction()

    // State mismatch
    const badStateReq = {
      query: { code: 'c1', state: 'wrong-state-value' },
      cookies: { [TX_COOKIE_NAME]: txCookie },
      headers: { accept: 'application/json' },
    }
    const badStateRes = createMockRes()
    await telegramCallback(badStateReq, badStateRes)
    expect(badStateRes.statusCode).toBe(401)
    expect(badStateRes.body.code).toBe('INVALID_STATE')

    // Replay same state twice
    const validIdToken = signTestIdToken({ nonce: txPayload.nonce })
    axios.post.mockResolvedValue({ data: { id_token: validIdToken } })
    User.findOne.mockReturnValue(makeSelectQuery({
      _id: 'admin-1', email: 'owner@example.com', role: 'super_admin', isActive: true,
    }))
    User.updateOne.mockResolvedValue({ modifiedCount: 1 })

    const firstReq = {
      query: { code: 'c2', state },
      cookies: { [TX_COOKIE_NAME]: txCookie },
      headers: { accept: 'application/json' },
    }
    const firstRes = createMockRes()
    await telegramCallback(firstReq, firstRes)
    expect(firstRes.statusCode).toBe(200)

    const replayReq = {
      query: { code: 'c2', state },
      cookies: { [TX_COOKIE_NAME]: txCookie },
      headers: { accept: 'application/json' },
    }
    const replayRes = createMockRes()
    await telegramCallback(replayReq, replayRes)
    expect(replayRes.statusCode).toBe(401)
    expect(replayRes.body.code).toBe('STATE_REPLAYED')
  })

  it('rejects invalid ID token nonce', async () => {
    const badNonceToken = signTestIdToken({ nonce: 'attacker-nonce' })
    await expect(verifyTelegramIdToken(badNonceToken, { expectedNonce: 'expected-tx-nonce' }))
      .rejects.toMatchObject({ code: 'INVALID_NONCE', status: 401 })
  })

  it('rejects invalid ID token audience', async () => {
    const badAudToken = signTestIdToken({ aud: 'some-other-client-id', nonce: 'nonce-aud' })
    await expect(verifyTelegramIdToken(badAudToken, { expectedNonce: 'nonce-aud' }))
      .rejects.toMatchObject({ code: 'INVALID_AUDIENCE', status: 401 })
  })

  it('reports missing Telegram environment variables without exposing secrets', async () => {
    config.telegramClientId = ''
    config.telegramClientSecret = ''
    config.adminTelegramId = ''

    const missing = getMissingTelegramAuthVars()
    expect(missing).toEqual(['TELEGRAM_CLIENT_ID', 'TELEGRAM_CLIENT_SECRET', 'ADMIN_TELEGRAM_ID'])

    const startRes = createMockRes()
    await telegramLoginStart({ query: {}, headers: { accept: 'application/json' } }, startRes)
    expect(startRes.statusCode).toBe(503)
    expect(startRes.body.code).toBe('TELEGRAM_NOT_CONFIGURED')
    expect(startRes.body.message).toContain('TELEGRAM_CLIENT_ID')
  })

  it('rejects expired JWT cookie on protected admin routes and rejects expired/missing refresh tokens', async () => {
    const expiredAccessJwt = jwt.sign(
      { id: 'admin-1', role: 'super_admin' },
      config.jwtSecret,
      { expiresIn: -10 },
    )
    const req = { headers: {}, cookies: { token: expiredAccessJwt } }
    const res = createMockRes()
    const next = jest.fn()

    await authenticateToken(req, res, next)
    expect(res.statusCode).toBe(401)
    expect(res.body.code).toBe('TOKEN_EXPIRED')
    expect(next).not.toHaveBeenCalled()

    const expiredRefreshToken = jwt.sign(
      { id: 'admin-1', type: 'refresh' },
      config.jwtSecret,
      { expiresIn: -10 },
    )
    const refreshRes = createMockRes()
    await refresh({ body: {}, cookies: { refreshToken: expiredRefreshToken } }, refreshRes)
    expect(refreshRes.statusCode).toBe(401)
  })

  it('allows authenticated admin access with valid httpOnly token cookie and clears both cookies on logout', async () => {
    const activeRefresh = 'raw-refresh-token-123'
    const adminUser = {
      _id: 'admin-1',
      email: 'owner@example.com',
      role: 'super_admin',
      isActive: true,
      refreshTokens: [{ _id: 'session-tg-1', token: hashToken(activeRefresh), lastActiveAt: new Date() }],
      save: jest.fn(async () => {}),
    }

    const validJwt = jwt.sign(
      { id: 'admin-1', role: 'super_admin', type: 'access', sessionId: 'session-tg-1', authMethod: 'telegram' },
      config.jwtSecret,
      { expiresIn: '15m' },
    )
    User.findById.mockReturnValue(makeSelectQuery(adminUser))
    User.updateOne.mockResolvedValue({ modifiedCount: 1 })

    const adminReq = { headers: {}, cookies: { token: validJwt } }
    const adminRes = createMockRes()
    const next = jest.fn()

    await authenticateToken(adminReq, adminRes, next)
    expect(next).toHaveBeenCalledTimes(1)
    expect(adminReq.user._id).toBe('admin-1')

    const logoutReq = {
      user: adminUser,
      tokenPayload: { sessionId: 'session-tg-1' },
      body: {},
      cookies: { refreshToken: activeRefresh },
      headers: {},
    }
    const logoutRes = createMockRes()
    await logout(logoutReq, logoutRes)

    expect(logoutRes.statusCode).toBe(200)
    expect(logoutRes.body.success).toBe(true)
    expect(adminUser.refreshTokens).toHaveLength(0)
    expect(logoutRes.cookiesSet.token.val).toBe('')
    expect(logoutRes.cookiesSet.refreshToken.val).toBe('')
    expect(logoutRes.cookiesSet.token.opts.expires.getTime()).toBe(0)
    expect(logoutRes.cookiesSet.refreshToken.opts.expires.getTime()).toBe(0)
  })

  it('uses production Secure/SameSite cookie flags and exact Render callback redirect URI', async () => {
    config.nodeEnv = 'production'

    const { startRes, txCookie, state, txPayload } = await startAuthTransaction()
    expect(startRes.cookiesSet[TX_COOKIE_NAME].opts).toEqual(expect.objectContaining({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/api/auth/telegram',
    }))

    const validIdToken = signTestIdToken({ nonce: txPayload.nonce })
    axios.post.mockResolvedValue({ data: { id_token: validIdToken, token_type: 'Bearer' } })
    User.findOne.mockReturnValue(makeSelectQuery({
      _id: 'admin-1',
      email: 'owner@example.com',
      displayName: 'Desalegn',
      role: 'super_admin',
      isActive: true,
      refreshTokens: [],
    }))
    User.updateOne.mockResolvedValue({ modifiedCount: 1 })

    const cbRes = createMockRes()
    await telegramCallback({
      query: { code: 'prod-code-1', state },
      cookies: { [TX_COOKIE_NAME]: txCookie },
      headers: { accept: 'text/html', referer: 'https://modernize-portifo.vercel.app/#/login' },
      ip: '127.0.0.1',
    }, cbRes)

    expect(cbRes.statusCode).toBe(302)
    expect(cbRes.redirectUrl).toBe('https://modernize-portifo.vercel.app/#/login?telegram=success')
    expect(cbRes.cookiesSet.token.opts).toEqual(expect.objectContaining({
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
    }))
    expect(cbRes.cookiesSet.refreshToken.opts).toEqual(expect.objectContaining({
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
    }))
  })
})
