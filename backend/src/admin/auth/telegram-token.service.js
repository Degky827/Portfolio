const crypto = require('crypto')
const axios = require('axios')
const jwt = require('jsonwebtoken')
const config = require('../../infrastructure/config')

const TELEGRAM_ISSUER = 'https://oauth.telegram.org'
const TELEGRAM_DISCOVERY_URL = 'https://oauth.telegram.org/.well-known/openid-configuration'
const DEFAULT_METADATA = {
  issuer: TELEGRAM_ISSUER,
  authorization_endpoint: 'https://oauth.telegram.org/auth',
  token_endpoint: 'https://oauth.telegram.org/token',
  jwks_uri: 'https://oauth.telegram.org/jwks.json',
  token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
}

const ALLOWED_ALGORITHMS = ['RS256', 'RS384', 'RS512', 'ES256', 'ES384', 'ES512']
const METADATA_TTL_MS = 60 * 60 * 1000
const JWKS_TTL_MS = 60 * 60 * 1000
const MAX_REPLAY_ENTRIES = 1000

let cachedMetadata = null
let cachedMetadataAt = 0
let cachedJwks = null
let cachedJwksAt = 0
const consumedTokenReplayCache = new Map()

function createTokenError(code, message, status = 401) {
  const err = new Error(message)
  err.code = code
  err.status = status
  return err
}

function constantTimeEquals(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

function pruneReplayCache(now = Date.now()) {
  for (const [key, expiresAt] of consumedTokenReplayCache.entries()) {
    if (expiresAt <= now) consumedTokenReplayCache.delete(key)
  }
  while (consumedTokenReplayCache.size > MAX_REPLAY_ENTRIES) {
    const oldest = consumedTokenReplayCache.keys().next().value
    consumedTokenReplayCache.delete(oldest)
  }
}

function assertNotReplayed(replayKey, expSeconds) {
  const now = Date.now()
  pruneReplayCache(now)
  if (consumedTokenReplayCache.has(replayKey)) {
    throw createTokenError('TOKEN_REPLAYED', 'Telegram ID token has already been used.', 401)
  }
  const ttlMs = expSeconds ? Math.max(60_000, expSeconds * 1000 - now) : 15 * 60_000
  consumedTokenReplayCache.set(replayKey, now + ttlMs)
}

async function getOidcMetadata({ forceRefresh = false } = {}) {
  const now = Date.now()
  if (!forceRefresh && cachedMetadata && now - cachedMetadataAt < METADATA_TTL_MS) {
    return cachedMetadata
  }
  try {
    const { data } = await axios.get(TELEGRAM_DISCOVERY_URL, { timeout: 5000 })
    if (data && typeof data === 'object' && data.authorization_endpoint && data.token_endpoint && data.jwks_uri) {
      cachedMetadata = {
        ...DEFAULT_METADATA,
        ...data,
      }
      cachedMetadataAt = now
      return cachedMetadata
    }
  } catch (err) {
    console.warn('[telegram-oidc] Discovery fetch failed, using official defaults:', err.message)
  }
  return DEFAULT_METADATA
}

async function fetchJwks({ forceRefresh = false } = {}) {
  const now = Date.now()
  if (!forceRefresh && cachedJwks && now - cachedJwksAt < JWKS_TTL_MS) {
    return cachedJwks
  }
  const metadata = await getOidcMetadata()
  const jwksUri = metadata.jwks_uri || DEFAULT_METADATA.jwks_uri
  const { data } = await axios.get(jwksUri, { timeout: 5000 })
  if (!data || !Array.isArray(data.keys) || data.keys.length === 0) {
    throw createTokenError('JWKS_UNAVAILABLE', 'Telegram JWKS returned no signing keys.', 502)
  }
  cachedJwks = data.keys
  cachedJwksAt = now
  return cachedJwks
}

async function getSigningKey(header) {
  if (!header || typeof header !== 'object') {
    throw createTokenError('INVALID_TOKEN_HEADER', 'Invalid ID token header.', 401)
  }
  if (!header.alg || !ALLOWED_ALGORITHMS.includes(header.alg)) {
    throw createTokenError('UNSUPPORTED_ALGORITHM', 'Unsupported ID token signing algorithm.', 401)
  }

  let keys = await fetchJwks()
  let jwk = keys.find((k) => (!header.kid || k.kid === header.kid) && (!k.use || k.use === 'sig'))
  if (!jwk && header.kid) {
    keys = await fetchJwks({ forceRefresh: true })
    jwk = keys.find((k) => k.kid === header.kid && (!k.use || k.use === 'sig'))
  }
  if (!jwk) {
    throw createTokenError('SIGNING_KEY_NOT_FOUND', 'No matching Telegram JWKS signing key found.', 401)
  }

  try {
    return crypto.createPublicKey({ key: jwk, format: 'jwk' })
  } catch {
    throw createTokenError('INVALID_SIGNING_KEY', 'Telegram signing key could not be parsed.', 401)
  }
}

async function verifyTelegramIdToken(idToken, { expectedNonce, clientId = config.telegramClientId } = {}) {
  if (typeof idToken !== 'string' || !idToken.trim()) {
    throw createTokenError('MISSING_ID_TOKEN', 'Missing Telegram ID token.', 401)
  }
  if (!clientId) {
    throw createTokenError('MISSING_CONFIG', 'TELEGRAM_CLIENT_ID is not configured.', 500)
  }

  const decoded = jwt.decode(idToken, { complete: true })
  if (!decoded || !decoded.header || !decoded.payload) {
    throw createTokenError('INVALID_ID_TOKEN', 'Malformed Telegram ID token.', 401)
  }

  const publicKey = await getSigningKey(decoded.header)
  const metadata = await getOidcMetadata()
  const expectedIssuer = metadata.issuer || TELEGRAM_ISSUER

  let payload
  try {
    payload = jwt.verify(idToken, publicKey, {
      algorithms: ALLOWED_ALGORITHMS,
      issuer: expectedIssuer,
      audience: String(clientId),
      clockTolerance: 30,
    })
  } catch (verifyErr) {
    if (verifyErr.name === 'TokenExpiredError') {
      throw createTokenError('EXPIRED_ID_TOKEN', 'Telegram ID token has expired.', 401)
    }
    if (/audience/i.test(verifyErr.message)) {
      throw createTokenError('INVALID_AUDIENCE', 'Telegram ID token audience mismatch.', 401)
    }
    if (/issuer/i.test(verifyErr.message)) {
      throw createTokenError('INVALID_ISSUER', 'Telegram ID token issuer mismatch.', 401)
    }
    throw createTokenError('INVALID_ID_TOKEN', 'Telegram ID token signature verification failed.', 401)
  }

  if (expectedNonce) {
    if (!constantTimeEquals(String(payload.nonce || ''), String(expectedNonce))) {
      throw createTokenError('INVALID_NONCE', 'Telegram ID token nonce mismatch.', 401)
    }
  }

  const replayKey = payload.jti
    ? `jti:${payload.jti}`
    : `hash:${crypto.createHash('sha256').update(idToken).digest('hex')}`
  assertNotReplayed(replayKey, payload.exp)

  const telegramId = String(payload.id ?? payload.sub ?? '').trim()
  if (!telegramId) {
    throw createTokenError('MISSING_SUBJECT', 'Telegram ID token is missing user identity.', 401)
  }

  return {
    telegramId,
    sub: String(payload.sub || telegramId),
    username: String(payload.preferred_username || payload.username || '').replace(/^@/, ''),
    name: String(payload.name || [payload.given_name, payload.family_name].filter(Boolean).join(' ') || '').trim(),
    picture: String(payload.picture || payload.photo_url || ''),
    payload,
  }
}

function resetTokenServiceCaches() {
  cachedMetadata = null
  cachedMetadataAt = 0
  cachedJwks = null
  cachedJwksAt = 0
  consumedTokenReplayCache.clear()
}

module.exports = {
  TELEGRAM_ISSUER,
  TELEGRAM_DISCOVERY_URL,
  DEFAULT_METADATA,
  getOidcMetadata,
  fetchJwks,
  verifyTelegramIdToken,
  resetTokenServiceCaches,
  constantTimeEquals,
}
