const crypto = require('crypto')
const axios = require('axios')
const jwt = require('jsonwebtoken')
const config = require('../../infrastructure/config')
const User = require('../../shared/models/User')
const { getOidcMetadata, verifyTelegramIdToken, constantTimeEquals } = require('./telegram-token.service')

const TX_COOKIE_NAME = 'tg_oidc_tx'
const TX_TTL_MS = 10 * 60 * 1000
const MAX_STATE_REPLAY_ENTRIES = 1000
const consumedStates = new Map()

function createAuthError(code, message, status = 401) {
  const err = new Error(message)
  err.code = code
  err.status = status
  return err
}

function getMissingTelegramAuthVars() {
  const missing = []
  if (!config.telegramClientId) missing.push('TELEGRAM_CLIENT_ID')
  if (!config.telegramClientSecret) missing.push('TELEGRAM_CLIENT_SECRET')
  if (!config.adminTelegramId) missing.push('ADMIN_TELEGRAM_ID')
  return missing
}

function pruneConsumedStates(now = Date.now()) {
  for (const [key, expiresAt] of consumedStates.entries()) {
    if (expiresAt <= now) consumedStates.delete(key)
  }
  while (consumedStates.size > MAX_STATE_REPLAY_ENTRIES) {
    const oldest = consumedStates.keys().next().value
    consumedStates.delete(oldest)
  }
}

function resolveFrontendBaseUrl(req, preferredOrigin = '') {
  const allowed = [
    ...(Array.isArray(config.corsOrigins) ? config.corsOrigins : []),
    config.frontendUrl,
    ...(config.nodeEnv !== 'production'
      ? ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://[::1]:5173', 'http://localhost:3000']
      : []),
  ]
    .filter(Boolean)
    .map((o) => String(o).trim().replace(/\/+$/, ''))

  const candidates = [preferredOrigin, req?.headers?.origin, req?.headers?.referer]
    .filter((v) => typeof v === 'string' && v.trim())
    .map((raw) => {
      try {
        return new URL(raw).origin.replace(/\/+$/, '')
      } catch {
        return raw.trim().replace(/\/+$/, '')
      }
    })

  for (const candidate of candidates) {
    if (allowed.includes(candidate)) return candidate
  }
  return (config.frontendUrl || 'http://localhost:5173').replace(/\/+$/, '')
}

function resolveTelegramRedirectUri(req) {
  if (config.telegramRedirectUri) {
    return config.telegramRedirectUri
  }
  if (config.renderExternalUrl) {
    return `${config.renderExternalUrl.replace(/\/+$/, '')}/api/auth/telegram/callback`
  }
  const forwardedProto = typeof req?.headers?.['x-forwarded-proto'] === 'string'
    ? req.headers['x-forwarded-proto'].split(',')[0].trim()
    : ''
  const protocol = forwardedProto || req?.protocol || (config.nodeEnv === 'production' ? 'https' : 'http')
  const host = (typeof req?.get === 'function' ? req.get('host') : req?.headers?.host) || `localhost:${config.port || 5000}`
  return `${protocol}://${host}/api/auth/telegram/callback`
}

async function createAuthorizationRequest({ req, rememberMe = true } = {}) {
  const missing = getMissingTelegramAuthVars()
  if (missing.length > 0) {
    throw createAuthError(
      'TELEGRAM_NOT_CONFIGURED',
      `Telegram authentication is not configured on the server. Missing: ${missing.join(', ')}`,
      503,
    )
  }

  const metadata = await getOidcMetadata()
  const state = crypto.randomBytes(32).toString('hex')
  const nonce = crypto.randomBytes(32).toString('hex')
  const codeVerifier = crypto.randomBytes(32).toString('base64url')
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url')
  const redirectUri = resolveTelegramRedirectUri(req)
  const frontendOrigin = resolveFrontendBaseUrl(req)

  const txToken = jwt.sign(
    {
      type: 'tg_oidc_tx',
      state,
      nonce,
      codeVerifier,
      redirectUri,
      rememberMe: Boolean(rememberMe),
      frontendOrigin,
    },
    config.jwtSecret,
    { expiresIn: '10m' },
  )

  const authUrl = new URL(metadata.authorization_endpoint)
  authUrl.searchParams.set('client_id', config.telegramClientId)
  authUrl.searchParams.set('redirect_uri', redirectUri)
  authUrl.searchParams.set('response_type', 'code')
  authUrl.searchParams.set('scope', 'openid profile')
  authUrl.searchParams.set('state', state)
  authUrl.searchParams.set('nonce', nonce)
  authUrl.searchParams.set('code_challenge', codeChallenge)
  authUrl.searchParams.set('code_challenge_method', 'S256')

  return {
    authorizationUrl: authUrl.toString(),
    txToken,
    state,
    redirectUri,
    frontendOrigin,
  }
}

function verifyAndConsumeTransaction(txToken, callbackState) {
  if (typeof txToken !== 'string' || !txToken.trim()) {
    throw createAuthError('MISSING_TX_COOKIE', 'Missing or expired Telegram login session. Please try again.', 400)
  }
  if (typeof callbackState !== 'string' || !callbackState.trim()) {
    throw createAuthError('INVALID_STATE', 'Missing OAuth state parameter.', 400)
  }

  let tx
  try {
    tx = jwt.verify(txToken, config.jwtSecret)
  } catch {
    throw createAuthError('INVALID_TX_COOKIE', 'Expired or invalid Telegram login state. Please try again.', 401)
  }

  if (tx?.type !== 'tg_oidc_tx' || !tx.state || !tx.nonce || !tx.codeVerifier || !tx.redirectUri) {
    throw createAuthError('INVALID_TX_COOKIE', 'Invalid Telegram login transaction.', 401)
  }

  if (!constantTimeEquals(tx.state, callbackState.trim())) {
    throw createAuthError('INVALID_STATE', 'Telegram OAuth state mismatch.', 401)
  }

  const now = Date.now()
  pruneConsumedStates(now)
  if (consumedStates.has(tx.state)) {
    throw createAuthError('STATE_REPLAYED', 'Telegram login state has already been consumed.', 401)
  }
  consumedStates.set(tx.state, now + TX_TTL_MS)

  return tx
}

async function exchangeAuthorizationCode({ code, redirectUri, codeVerifier }) {
  if (typeof code !== 'string' || !code.trim()) {
    throw createAuthError('MISSING_CODE', 'Missing authorization code from Telegram.', 400)
  }

  const metadata = await getOidcMetadata()
  const tokenEndpoint = metadata.token_endpoint
  const authMethods = metadata.token_endpoint_auth_methods_supported || ['client_secret_post']
  const useBasicAuth = authMethods.includes('client_secret_basic')

  const params = new URLSearchParams({
    grant_type: 'authorization_code',
    code: code.trim(),
    redirect_uri: redirectUri,
    code_verifier: codeVerifier,
  })

  const headers = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'application/json',
  }

  if (useBasicAuth) {
    const basicCreds = Buffer.from(`${config.telegramClientId}:${config.telegramClientSecret}`, 'utf8').toString('base64')
    headers.Authorization = `Basic ${basicCreds}`
  } else {
    params.set('client_id', config.telegramClientId)
    params.set('client_secret', config.telegramClientSecret)
  }

  try {
    const { data } = await axios.post(tokenEndpoint, params.toString(), {
      headers,
      timeout: 10000,
    })

    if (!data || typeof data.id_token !== 'string' || !data.id_token.trim()) {
      throw createAuthError('MISSING_ID_TOKEN', 'Telegram token response did not contain an id_token.', 401)
    }

    return data
  } catch (err) {
    if (err.code && err.status) throw err
    const status = err?.response?.status
    const oauthErr = err?.response?.data?.error_description || err?.response?.data?.error || err.message
    console.error('[telegram-auth] Token exchange failed:', { status: status || null, reason: oauthErr })
    throw createAuthError('TOKEN_EXCHANGE_FAILED', 'Failed to exchange Telegram authorization code.', 401)
  }
}

function isAuthorizedAdminTelegram(verifiedTelegramId) {
  if (!config.adminTelegramId) return false
  return constantTimeEquals(String(verifiedTelegramId || '').trim(), String(config.adminTelegramId).trim())
}

async function findAuthorizedAdminUser(telegramId) {
  let user = await User.findOne({ telegramId: String(telegramId) })
    .select('+password +twoFactorEnabled +passwordChangedAt +refreshTokens')
  if (!user && config.adminEmail) {
    user = await User.findOne({ email: config.adminEmail })
      .select('+password +twoFactorEnabled +passwordChangedAt +refreshTokens')
  }
  if (!user) {
    user = await User.findOne({ role: 'super_admin', isActive: true })
      .select('+password +twoFactorEnabled +passwordChangedAt +refreshTokens')
  }
  return user
}

async function authenticateTelegramCallback({ code, state, txToken }) {
  const missing = getMissingTelegramAuthVars()
  if (missing.length > 0) {
    throw createAuthError(
      'TELEGRAM_NOT_CONFIGURED',
      `Telegram authentication is not configured on the server. Missing: ${missing.join(', ')}`,
      503,
    )
  }

  const tx = verifyAndConsumeTransaction(txToken, state)
  const tokenResponse = await exchangeAuthorizationCode({
    code,
    redirectUri: tx.redirectUri,
    codeVerifier: tx.codeVerifier,
  })

  const identity = await verifyTelegramIdToken(tokenResponse.id_token, {
    expectedNonce: tx.nonce,
    clientId: config.telegramClientId,
  })

  if (!isAuthorizedAdminTelegram(identity.telegramId)) {
    const err = createAuthError(
      'UNAUTHORIZED_TELEGRAM_ACCOUNT',
      'This Telegram account is not authorized to access the admin dashboard.',
      403,
    )
    err.identity = identity
    err.tx = tx
    throw err
  }

  const user = await findAuthorizedAdminUser(identity.telegramId)
  if (!user) {
    const err = createAuthError(
      'ADMIN_RECORD_NOT_FOUND',
      'No administrator account exists in the database.',
      403,
    )
    err.identity = identity
    err.tx = tx
    throw err
  }

  return { user, identity, tx }
}

function resetTransactionReplayCache() {
  consumedStates.clear()
}

module.exports = {
  TX_COOKIE_NAME,
  TX_TTL_MS,
  getMissingTelegramAuthVars,
  resolveFrontendBaseUrl,
  resolveTelegramRedirectUri,
  createAuthorizationRequest,
  verifyAndConsumeTransaction,
  exchangeAuthorizationCode,
  isAuthorizedAdminTelegram,
  findAuthorizedAdminUser,
  authenticateTelegramCallback,
  resetTransactionReplayCache,
}
