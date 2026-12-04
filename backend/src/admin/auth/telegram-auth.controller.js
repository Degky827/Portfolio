const config = require('../../infrastructure/config')
const User = require('../../shared/models/User')
const { generateAccessToken, generateRefreshToken } = require('../../shared/utilities/tokenUtils')
const { auditLog } = require('../../shared/utilities/auditLogger')
const { getPolicySettings } = require('../../shared/services/securityPolicyService')
const { createRefreshSession } = require('../../shared/services/sessionService')
const { notifyAdminLogin, notifyUnauthorizedTelegramAttempt, notifyBackendError } = require('../../infrastructure/telegram/telegramBot.service')
const {
  TX_COOKIE_NAME,
  TX_TTL_MS,
  createAuthorizationRequest,
  authenticateTelegramCallback,
  resolveFrontendBaseUrl,
} = require('./telegram-auth.service')

function wantsHtmlRedirect(req) {
  if (req.query?.format === 'json') return false
  const accept = String(req.headers?.accept || '')
  return accept.includes('text/html')
}

function getTxCookieOptions() {
  const isProduction = config.nodeEnv === 'production'
  return {
    httpOnly: true,
    secure: isProduction,
    // Top-level GET OAuth redirect stays first-party across privacy browsers with Lax
    sameSite: 'lax',
    maxAge: TX_TTL_MS,
    path: '/api/auth/telegram',
  }
}

function buildAuthCookieOptions(rememberMe) {
  const isProduction = config.nodeEnv === 'production'
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'lax',
    path: '/',
    ...(rememberMe ? { maxAge: 7 * 24 * 60 * 60 * 1000 } : {}),
  }
}

function mapErrorRedirectCode(err) {
  switch (err?.code) {
    case 'UNAUTHORIZED_TELEGRAM_ACCOUNT':
    case 'ADMIN_RECORD_NOT_FOUND':
      return 'unauthorized'
    case 'EXPIRED_ID_TOKEN':
      return 'expired_token'
    case 'INVALID_STATE':
    case 'MISSING_TX_COOKIE':
    case 'INVALID_TX_COOKIE':
    case 'STATE_REPLAYED':
      return 'invalid_state'
    case 'INVALID_NONCE':
    case 'TOKEN_REPLAYED':
    case 'INVALID_AUDIENCE':
    case 'INVALID_ID_TOKEN':
    case 'SIGNING_KEY_NOT_FOUND':
      return 'invalid_token'
    case 'TELEGRAM_NOT_CONFIGURED':
      return 'not_configured'
    default:
      return 'auth_failed'
  }
}

async function telegramLoginStart(req, res) {
  const rememberMe = req.query?.rememberMe !== 'false'
  try {
    const { authorizationUrl, txToken } = await createAuthorizationRequest({ req, rememberMe })
    res.cookie(TX_COOKIE_NAME, txToken, getTxCookieOptions())
    return res.redirect(302, authorizationUrl)
  } catch (err) {
    const status = err.status || 500
    if (status >= 500 && err.code !== 'TELEGRAM_NOT_CONFIGURED') {
      void notifyBackendError({
        source: 'telegramLoginStart',
        message: err.message,
        statusCode: status,
        path: req.originalUrl || '/api/auth/telegram/login',
      })
    }
    if (wantsHtmlRedirect(req)) {
      const frontendBase = resolveFrontendBaseUrl(req)
      return res.redirect(302, `${frontendBase}/#/login?telegram_error=${encodeURIComponent(mapErrorRedirectCode(err))}`)
    }
    return res.status(status).json({
      success: false,
      code: err.code || 'TELEGRAM_START_FAILED',
      message: err.message || 'Unable to start Telegram sign-in.',
    })
  }
}

async function telegramCallback(req, res) {
  const frontendBase = resolveFrontendBaseUrl(req)
  const clearTxOpts = { ...getTxCookieOptions() }
  delete clearTxOpts.maxAge
  res.clearCookie(TX_COOKIE_NAME, clearTxOpts)

  if (req.query?.error) {
    const reason = String(req.query.error_description || req.query.error || 'access_denied')
    await auditLog({
      action: 'LOGIN_FAILED',
      resource: 'TelegramAuthentication',
      details: { method: 'telegram', reason },
      req,
      success: false,
    })
    if (wantsHtmlRedirect(req)) {
      return res.redirect(302, `${frontendBase}/#/login?telegram_error=cancelled`)
    }
    return res.status(401).json({ success: false, code: 'TELEGRAM_OAUTH_ERROR', message: 'Telegram authorization was cancelled or denied.' })
  }

  try {
    const txToken = req.cookies?.[TX_COOKIE_NAME]
    const { user, identity, tx } = await authenticateTelegramCallback({
      code: req.query?.code,
      state: req.query?.state,
      txToken,
    })

    if (!user.isActive) {
      await auditLog({
        user,
        actorEmail: user.email,
        action: 'LOGIN_FAILED',
        resource: 'TelegramAuthentication',
        details: { method: 'telegram', reason: 'account_disabled' },
        req,
        success: false,
      })
      if (wantsHtmlRedirect(req)) {
        return res.redirect(302, `${frontendBase}/#/login?telegram_error=disabled`)
      }
      return res.status(403).json({ success: false, message: 'This administrator account has been disabled.' })
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await auditLog({
        user,
        actorEmail: user.email,
        action: 'LOGIN_FAILED',
        resource: 'TelegramAuthentication',
        details: { method: 'telegram', reason: 'account_locked' },
        req,
        success: false,
      })
      if (wantsHtmlRedirect(req)) {
        return res.redirect(302, `${frontendBase}/#/login?telegram_error=locked`)
      }
      return res.status(423).json({ success: false, message: 'Account is temporarily locked. Try again later.' })
    }

    const rememberMe = tx.rememberMe !== false
    const settings = await getPolicySettings()
    const refreshToken = generateRefreshToken(user, rememberMe)
    const session = createRefreshSession(req, user._id, refreshToken, 'telegram')
    const maxSessions = settings.sessionConfig.maxConcurrentSessions

    const profileUpdates = {
      telegramId: identity.telegramId,
      ...(identity.username ? { telegramUsername: identity.username } : {}),
      lastLogin: new Date(),
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastFailedLoginAt: null,
    }

    await User.updateOne(
      { _id: user._id },
      {
        $set: profileUpdates,
        $push: {
          refreshTokens: {
            $each: [session],
            $slice: -maxSessions,
          },
        },
      },
    )

    const accessToken = generateAccessToken(user, session._id, 'telegram')
    const cookieOpts = buildAuthCookieOptions(rememberMe)
    res.cookie('token', accessToken, cookieOpts)
    res.cookie('refreshToken', refreshToken, cookieOpts)

    await auditLog({
      user,
      actorEmail: user.email,
      action: 'TELEGRAM_LOGIN',
      resource: 'TelegramAuthentication',
      details: {
        method: 'telegram',
        telegramId: identity.telegramId,
        username: identity.username || '',
      },
      req,
      success: true,
    })

    void notifyAdminLogin({
      method: 'telegram',
      displayName: user.displayName || user.name || identity.name,
      telegramUsername: identity.username,
      ipAddress: req.ip || req.headers?.['x-forwarded-for'] || '',
    })

    const redirectBase = tx.frontendOrigin || frontendBase
    if (wantsHtmlRedirect(req)) {
      return res.redirect(302, `${redirectBase}/#/login?telegram=success`)
    }

    return res.status(200).json({
      success: true,
      message: 'Telegram authentication successful.',
    })
  } catch (err) {
    const status = err.status || 500
    const isUnauthorized = err.code === 'UNAUTHORIZED_TELEGRAM_ACCOUNT' || err.code === 'ADMIN_RECORD_NOT_FOUND'
    const redirectOrigin = err.tx?.frontendOrigin || frontendBase

    await auditLog({
      actorEmail: '',
      actorName: err.identity?.name || err.identity?.username || 'Telegram User',
      action: 'LOGIN_FAILED',
      resource: 'TelegramAuthentication',
      details: {
        method: 'telegram',
        reason: err.code || 'callback_failed',
        telegramId: err.identity?.telegramId || '',
      },
      req,
      success: false,
    })

    if (isUnauthorized) {
      void notifyUnauthorizedTelegramAttempt({
        telegramId: err.identity?.telegramId || '',
        username: err.identity?.username || '',
        name: err.identity?.name || '',
        reason: err.code,
        ipAddress: req.ip || req.headers?.['x-forwarded-for'] || '',
      })
    } else if (status >= 500) {
      void notifyBackendError({
        source: 'telegramCallback',
        message: err.message,
        statusCode: status,
        path: req.originalUrl || '/api/auth/telegram/callback',
      })
    }

    if (wantsHtmlRedirect(req)) {
      return res.redirect(302, `${redirectOrigin}/#/login?telegram_error=${encodeURIComponent(mapErrorRedirectCode(err))}`)
    }

    return res.status(status).json({
      success: false,
      code: err.code || 'TELEGRAM_AUTH_FAILED',
      message: err.message || 'Telegram authentication failed.',
    })
  }
}

module.exports = {
  telegramLoginStart,
  telegramCallback,
}
