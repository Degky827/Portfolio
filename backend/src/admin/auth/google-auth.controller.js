const { OAuth2Client } = require('google-auth-library')
const jwt = require('jsonwebtoken')
const User = require('../../shared/models/User')
const config = require('../../infrastructure/config')
const { generateAccessToken, generateRefreshToken } = require('../../shared/utilities/tokenUtils')
const { auditLog } = require('../../shared/utilities/auditLogger')
const { getPolicySettings, isPasswordExpired, buildUserPayload } = require('../../shared/services/securityPolicyService')
const { createRefreshSession } = require('../../shared/services/sessionService')
const { notifyAdminLogin, notifyBackendError } = require('../../infrastructure/telegram/telegramBot.service')

const googleClient = new OAuth2Client(
  config.googleClientId,
  config.googleClientSecret,
)

const createAuditLog = auditLog

async function logGoogleFailure(req, { user, email = '', name = '', reason }) {
  await createAuditLog({
    user,
    actorEmail: email || user?.email || '',
    actorName: name || user?.displayName || user?.name || '',
    action: 'LOGIN_FAILED',
    resource: 'GoogleAuthentication',
    details: { method: 'google', reason },
    req,
    success: false,
  })
}

async function googleLogin(req, res) {
  try {
    const { idToken, rememberMe = true } = req.body || {}

    if (typeof idToken !== 'string' || !idToken.trim()) {
      console.warn('[google-auth] Missing or invalid idToken in request body')
      await logGoogleFailure(req, { reason: 'missing_token' })
      return res.status(400).json({
        success: false,
        message: 'Missing Google ID token.',
      })
    }

    if (!config.googleClientId) {
      console.error('[google-auth] GOOGLE_CLIENT_ID not configured on server')
      await logGoogleFailure(req, { reason: 'provider_not_configured' })
      return res.status(500).json({
        success: false,
        message: 'Google authentication is not configured on the server.',
      })
    }

    let payload
    try {
      const ticket = await googleClient.verifyIdToken({
        idToken,
        audience: config.googleClientId,
      })
      payload = ticket.getPayload()

      if (!payload) {
        throw new Error('Token payload was empty after verification')
      }
      if (payload.email_verified !== true) {
        await logGoogleFailure(req, { email: payload.email || '', name: payload.name || '', reason: 'email_not_verified' })
        return res.status(403).json({
          success: false,
          message: 'A verified Google email address is required.',
        })
      }
    } catch (verifyError) {
      console.error('[google-auth] Token verification failed:', {
        message: verifyError.message,
        stack: config.nodeEnv !== 'production' ? verifyError.stack : undefined,
      })

      const isKeyError = verifyError.message?.includes('audience') ||
        verifyError.message?.includes('issuer') ||
        verifyError.message?.includes('kid')

      const errorMessage = isKeyError
        ? 'Google token verification failed: audience or key mismatch. Check that GOOGLE_CLIENT_ID matches between frontend and backend.'
        : 'Invalid Google ID token. Signature verification failed.'

      await logGoogleFailure(req, { reason: 'token_verification_failed' })
      return res.status(401).json({
        success: false,
        message: errorMessage,
      })
    }

    const incomingGoogleEmail = (payload.email || '').trim().toLowerCase()

    if (!incomingGoogleEmail) {
      await logGoogleFailure(req, { name: payload.name || '', reason: 'missing_email' })
      return res.status(400).json({
        success: false,
        message: 'Google account has no email address.',
      })
    }

    let user = await User.findOne({
      email: { $regex: new RegExp(`^${incomingGoogleEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
    }).select('+password +twoFactorEnabled +passwordChangedAt +refreshTokens')

    const isConfiguredAdministrator = Boolean(config.adminEmail && incomingGoogleEmail === config.adminEmail)
    const isExistingAdministrator = user?.role === 'super_admin'

    if (!isConfiguredAdministrator && !isExistingAdministrator) {
      await logGoogleFailure(req, {
        user,
        email: incomingGoogleEmail,
        name: payload.name || '',
        reason: 'unauthorized_account',
      })
      return res.status(403).json({
        success: false,
        message: 'This Google account is not authorized. Contact an administrator.',
      })
    }

    if (!user) {
      await logGoogleFailure(req, {
        email: incomingGoogleEmail,
        name: payload.name || '',
        reason: 'account_not_found',
      })
      return res.status(403).json({
        success: false,
        message: 'No account found with this email. Contact an administrator.',
      })
    }

    if (!user.isActive) {
      await logGoogleFailure(req, {
        user,
        email: incomingGoogleEmail,
        name: payload.name || '',
        reason: 'account_disabled',
      })
      return res.status(403).json({
        success: false,
        message: 'Your account has been disabled.',
      })
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await logGoogleFailure(req, {
        user,
        email: incomingGoogleEmail,
        name: payload.name || '',
        reason: 'account_locked',
      })
      return res.status(423).json({
        success: false,
        message: 'Account is temporarily locked. Try again later.',
      })
    }

    const profileUpdates = {
      googleId: payload.sub || '',
      provider: 'google',
      email: incomingGoogleEmail,
      avatar: payload.picture || user.avatar,
      displayName: user.displayName || payload.name || '',
    }
    Object.assign(user, profileUpdates)

    if (config.twoFactorEnabled === true && user.twoFactorEnabled) {
      await User.updateOne({ _id: user._id }, { $set: profileUpdates })
      const tempToken = jwt.sign(
        { id: user._id, email: user.email, purpose: '2fa-verify', method: 'google', rememberMe: rememberMe !== false },
        config.jwtSecret,
        { expiresIn: '15m' },
      )
      return res.status(200).json({
        success: true,
        require2FA: true,
        tempToken,
        message: 'Google account verified. Enter your authenticator code to continue.',
      })
    }

    const settings = await getPolicySettings()
    const refreshToken = generateRefreshToken(user, rememberMe !== false)
    const session = createRefreshSession(req, user._id, refreshToken, 'google')
    const maxSessions = settings.sessionConfig.maxConcurrentSessions

    user.lastLogin = new Date()
    user.failedLoginAttempts = 0
    user.lockedUntil = null
    user.lastFailedLoginAt = null

    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          ...profileUpdates,
          lastLogin: user.lastLogin,
          failedLoginAttempts: 0,
          lockedUntil: null,
          lastFailedLoginAt: null,
        },
        $push: {
          refreshTokens: {
            $each: [session],
            $slice: -maxSessions,
          },
        },
      },
    )

    const accessToken = generateAccessToken(user, session._id, 'google')
    const requirements = {
      passwordChangeRequired: isPasswordExpired(user, settings.passwordPolicy),
      twoFactorSetupRequired: Boolean(config.twoFactorEnabled === true && settings.twoFactorConfig.enforceForAll && !user.twoFactorEnabled),
      authMethod: 'google',
    }

    const isProduction = config.nodeEnv === 'production'
    const rememberSession = rememberMe !== false

    const cookieOpts = {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? 'none' : 'lax',
      ...(rememberSession ? { maxAge: 7 * 24 * 60 * 60 * 1000 } : {}),
      path: '/',
    }
    res.cookie('token', accessToken, cookieOpts)
    res.cookie('refreshToken', refreshToken, cookieOpts)

    const userPayload = buildUserPayload(user, requirements)

    await createAuditLog({
      user,
      action: 'GOOGLE_LOGIN',
      resource: 'GoogleAuthentication',
      details: { provider: 'google', email: incomingGoogleEmail },
      req,
      success: true,
    })

    void notifyAdminLogin({
      method: 'google',
      displayName: user.displayName || user.name || '',
      telegramUsername: user.telegramUsername || '',
      ipAddress: req.ip || req.headers?.['x-forwarded-for'] || '',
    }).catch((telegramErr) => {
      console.error('[google-auth] Telegram login notification failed:', telegramErr.message)
    })

    return res.status(200).json({
      success: true,
      user: userPayload,
      accessToken,
      refreshToken,
      message: 'Google authentication successful.',
    })
  } catch (error) {
    console.error('[google-auth] Unhandled error:', {
      message: error.message,
      stack: config.nodeEnv !== 'production' ? error.stack : undefined,
    })
    void notifyBackendError({
      source: 'auth.googleLogin',
      message: error.message || 'Google auth unhandled error',
      statusCode: 500,
      path: '/api/auth/google',
    }).catch(() => {})
    return res.status(500).json({
      success: false,
      message: 'Server error during Google authentication.',
    })
  }
}

module.exports = { googleLogin }
