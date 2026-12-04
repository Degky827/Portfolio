const crypto = require('crypto')
const jwt = require('jsonwebtoken')
const speakeasy = require('speakeasy')
const qrcode = require('qrcode')
const User = require('../../shared/models/User')
const config = require('../../infrastructure/config')
const { generateAccessToken, generateRefreshToken, hashToken } = require('../../shared/utilities/tokenUtils')
const { parseUserAgent } = require('../../shared/utilities/parseUserAgent')
const { auditLog } = require('../../shared/utilities/auditLogger')
const { escapeRegex } = require('../../shared/utilities/escapeRegex')
const { sendPasswordResetEmail } = require('../../infrastructure/email/emailService')
const { notifyAdminLogin, notifyBackendError } = require('../../infrastructure/telegram/telegramBot.service')
const {
  getPolicySettings,
  isPasswordExpired,
  getPasswordChangeErrors,
  buildUserPayload,
} = require('../../shared/services/securityPolicyService')
const {
  createRefreshSession,
  isSessionIdle,
  revokeOtherSessions,
} = require('../../shared/services/sessionService')

const createAuditLog = auditLog

function generate2FASecret(email) {
  const secret = speakeasy.generateSecret({
    name: `Portfolio (${email})`,
  })
  return {
    base32: secret.base32,
    otpauthUrl: secret.otpauth_url,
  }
}

async function generateQRCodeDataURL(otpauthUrl) {
  try {
    return await qrcode.toDataURL(otpauthUrl)
  } catch {
    return ''
  }
}

async function logLoginFailure(req, { user, email, method, reason, details = {} }) {
  await createAuditLog({
    user,
    actorEmail: email || user?.email || '',
    action: 'LOGIN_FAILED',
    resource: 'AdminAuthentication',
    details: { method, reason, ...details },
    req,
    success: false,
  })
}

async function logAccountLocked(req, { user, email, method, loginSecurity }) {
  await createAuditLog({
    user,
    actorEmail: email || user?.email || '',
    action: 'ACCOUNT_LOCKED',
    resource: 'AdminAuthentication',
    details: {
      method,
      failedLoginAttempts: loginSecurity.maxFailedAttempts,
      lockDurationMinutes: loginSecurity.lockDurationMinutes,
    },
    req,
  })
}

function getCooldownSeconds(user, loginSecurity) {
  if (!loginSecurity.cooldownBetweenAttempts || !user.lastFailedLoginAt) return 0
  const elapsed = Date.now() - new Date(user.lastFailedLoginAt).getTime()
  return Math.max(0, Math.ceil((loginSecurity.cooldownBetweenAttempts * 1000 - elapsed) / 1000))
}

async function registerFailedAttempt(req, { user, email, method, reason, loginSecurity, details = {} }) {
  const now = new Date()
  const updatedUser = await User.findOneAndUpdate(
    { _id: user._id },
    {
      $inc: { failedLoginAttempts: 1 },
      $set: { lastFailedLoginAt: now },
    },
    { new: true },
  )
  const newFailed = updatedUser?.failedLoginAttempts || (user.failedLoginAttempts || 0) + 1
  const shouldLock = newFailed >= loginSecurity.maxFailedAttempts

  if (shouldLock) {
    await User.updateOne(
      { _id: user._id, $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }] },
      { $set: { lockedUntil: new Date(now.getTime() + loginSecurity.lockDurationMinutes * 60 * 1000) } },
    )
  }

  await logLoginFailure(req, {
    user,
    email,
    method,
    reason,
    details: { failedLoginAttempts: newFailed, ...details },
  })

  if (shouldLock) {
    await logAccountLocked(req, { user, email, method, loginSecurity })
  }

  return { newFailed, shouldLock }
}

function getRequirements(user, settings) {
  return {
    passwordChangeRequired: isPasswordExpired(user, settings.passwordPolicy),
    twoFactorSetupRequired: Boolean(config.twoFactorEnabled === true && settings.twoFactorConfig.enforceForAll && !user.twoFactorEnabled),
  }
}

async function findUserByEmail(normalizedEmail, selectFields) {
  let user = await User.findOne({ email: normalizedEmail }).select(selectFields)
  if (!user) {
    user = await User.findOne({
      email: { $regex: new RegExp(`^${escapeRegex(normalizedEmail)}$`, 'i') },
    }).select(selectFields)
  }
  return user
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

function resolveResetBaseUrl(req) {
  const allowed = [
    ...(Array.isArray(config.corsOrigins) ? config.corsOrigins : []),
    config.frontendUrl,
    ...(config.nodeEnv !== 'production'
      ? ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://[::1]:5173', 'http://localhost:3000']
      : []),
  ]
    .filter(Boolean)
    .map((origin) => origin.replace(/\/+$/, ''))

  const requestOrigin = typeof req.headers?.origin === 'string'
    ? req.headers.origin.trim().replace(/\/+$/, '')
    : ''
  if (requestOrigin && allowed.includes(requestOrigin)) {
    return requestOrigin
  }
  return (config.frontendUrl || 'http://localhost:5173').replace(/\/+$/, '')
}

async function completeLogin(req, res, user, settings, method) {
  const rememberMe = req.body.rememberMe !== false
  const authMethod = method === 'google' ? 'google' : 'password'
  const refreshToken = generateRefreshToken(user, rememberMe)
  const session = createRefreshSession(req, user._id, refreshToken, authMethod)
  const maxSessions = settings.sessionConfig.maxConcurrentSessions

  user.failedLoginAttempts = 0
  user.lockedUntil = null
  user.lastFailedLoginAt = null
  user.lastLogin = new Date()

  await User.updateOne(
    { _id: user._id },
    {
      $set: { failedLoginAttempts: 0, lockedUntil: null, lastFailedLoginAt: null, lastLogin: user.lastLogin },
      $push: {
        refreshTokens: {
          $each: [session],
          $slice: -maxSessions,
        },
      },
    },
  )

  const accessToken = generateAccessToken(user, session._id, authMethod)
  const requirements = { ...getRequirements(user, settings), authMethod }

  res.cookie('token', accessToken, buildAuthCookieOptions(rememberMe))
  res.cookie('refreshToken', refreshToken, buildAuthCookieOptions(rememberMe))

  await createAuditLog({
    user,
    action: 'LOGIN_SUCCESS',
    resource: 'AdminAuthentication',
    details: { method },
    req,
  })

  void notifyAdminLogin({
    method: authMethod,
    displayName: user.displayName || user.name || '',
    telegramUsername: user.telegramUsername || '',
    ipAddress: req.ip || req.headers?.['x-forwarded-for'] || '',
  }).catch((telegramErr) => {
    console.error('[auth] Telegram login notification failed:', telegramErr.message)
  })

  return res.status(200).json({
    success: true,
    require2FA: false,
    user: buildUserPayload(user, requirements),
    accessToken,
    refreshToken,
    message: 'Authentication successful. Welcome back!',
  })
}

async function loginStep1(req, res) {
  try {
    const { email, password } = req.body
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : ''

    if (!normalizedEmail || !password) {
      await logLoginFailure(req, {
        email: normalizedEmail,
        method: 'password',
        reason: 'missing_credentials',
      })
      return res.status(400).json({
        success: false,
        message: 'Email and password are required.',
      })
    }

    const settings = await getPolicySettings()
    const selectFields = '+password +twoFactorEnabled +twoFactorSecret +failedLoginAttempts +lockedUntil +lastFailedLoginAt +passwordChangedAt'
    const user = await findUserByEmail(normalizedEmail, selectFields)
    if (!user) {
      await logLoginFailure(req, {
        email: normalizedEmail,
        method: 'password',
        reason: 'account_not_found',
      })
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      })
    }

    if (!user.isActive) {
      await logLoginFailure(req, {
        user,
        email: normalizedEmail,
        method: 'password',
        reason: 'account_disabled',
      })
      return res.status(403).json({
        success: false,
        message: 'This account has been disabled. Contact an administrator.',
      })
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const remainingMinutes = Math.ceil((user.lockedUntil - new Date()) / 60000)
      await logLoginFailure(req, {
        user,
        email: normalizedEmail,
        method: 'password',
        reason: 'account_locked',
        details: { remainingMinutes },
      })
      return res.status(423).json({
        success: false,
        message: `Account is locked. Try again in ${remainingMinutes} minute(s).`,
      })
    }

    if (user.lockedUntil) {
      user.failedLoginAttempts = 0
      user.lockedUntil = null
      await User.updateOne({ _id: user._id }, { $set: { failedLoginAttempts: 0, lockedUntil: null } })
    }

    const cooldownSeconds = getCooldownSeconds(user, settings.loginSecurity)
    if (cooldownSeconds > 0) {
      res.set('Retry-After', String(cooldownSeconds))
      return res.status(429).json({
        success: false,
        message: `Wait ${cooldownSeconds} second(s) before trying again.`,
      })
    }

    const isMatch = await user.comparePassword(password)

    if (!isMatch) {
      const { newFailed, shouldLock } = await registerFailedAttempt(req, {
        user,
        email: normalizedEmail,
        method: 'password',
        reason: 'invalid_password',
        loginSecurity: settings.loginSecurity,
      })

      if (shouldLock) {
        return res.status(423).json({
          success: false,
          message: `Account locked due to ${settings.loginSecurity.maxFailedAttempts} failed attempts. Try again in ${settings.loginSecurity.lockDurationMinutes} minutes.`,
        })
      }

      const remaining = settings.loginSecurity.maxFailedAttempts - newFailed
      return res.status(401).json({
        success: false,
        message: `Invalid email or password. ${remaining} attempt(s) remaining.`,
      })
    }

    if (config.twoFactorEnabled !== true || !user.twoFactorEnabled) {
      return completeLogin(req, res, user, settings, 'password')
    }

    const tempToken = jwt.sign(
      { id: user._id, email: user.email, purpose: '2fa-verify', rememberMe: req.body.rememberMe !== false },
      config.jwtSecret,
      { expiresIn: '15m' },
    )

    return res.status(200).json({
      success: true,
      require2FA: true,
      tempToken,
      message: 'Password verified. Enter your authenticator code to continue.',
    })
  } catch (error) {
    console.error('CRITICAL LOGIN ERROR:', error)
    void notifyBackendError({
      source: 'auth.loginStep1',
      message: error.message || 'Unhandled login error',
      statusCode: 500,
      path: '/api/auth/login',
    }).catch(() => {})
    return res.status(500).json({
      success: false,
      message: 'Server error during login',
    })
  }
}

async function verify2FA(req, res) {
  try {
    const totpCode = String(req.body.totpCode || '')
    const authorization = req.headers.authorization || ''

    if (!authorization.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'A valid temporary login token is required. Please login again.',
      })
    }

    let decoded
    try {
      decoded = jwt.verify(authorization.slice(7), config.jwtSecret)
    } catch {
      await logLoginFailure(req, { method: '2fa', reason: 'invalid_temp_token' })
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired temp token. Please login again.',
      })
    }

    if (decoded.purpose !== '2fa-verify' || !decoded.email) {
      return res.status(401).json({ success: false, message: 'Invalid temporary login token.' })
    }

    if (req.body.rememberMe === undefined && decoded.rememberMe !== undefined) {
      req.body.rememberMe = decoded.rememberMe
    }

    const normalizedEmail = decoded.email.trim().toLowerCase()
    if (!/^\d{6}$/.test(totpCode)) {
      return res.status(400).json({ success: false, message: 'A valid 6-digit 2FA code is required.' })
    }

    const settings = await getPolicySettings()
    const user = await findUserByEmail(
      normalizedEmail,
      '+password +twoFactorSecret +twoFactorEnabled +failedLoginAttempts +lockedUntil +lastFailedLoginAt +passwordChangedAt',
    )
    if (!user) {
      await logLoginFailure(req, {
        email: normalizedEmail,
        method: '2fa',
        reason: 'account_not_found',
      })
      return res.status(401).json({ success: false, message: 'User not found.' })
    }

    if (!user.isActive) {
      await logLoginFailure(req, {
        user,
        email: normalizedEmail,
        method: '2fa',
        reason: 'account_disabled',
      })
      return res.status(403).json({ success: false, message: 'This account has been disabled.' })
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const remainingMinutes = Math.ceil((user.lockedUntil - new Date()) / 60000)
      await logLoginFailure(req, {
        user,
        email: normalizedEmail,
        method: '2fa',
        reason: 'account_locked',
        details: { remainingMinutes },
      })
      return res.status(423).json({
        success: false,
        message: `Account is locked. Try again in ${remainingMinutes} minute(s).`,
      })
    }

    const cooldownSeconds = getCooldownSeconds(user, settings.loginSecurity)
    if (cooldownSeconds > 0) {
      res.set('Retry-After', String(cooldownSeconds))
      return res.status(429).json({
        success: false,
        message: `Wait ${cooldownSeconds} second(s) before trying again.`,
      })
    }

    if (!user.twoFactorEnabled || !user.twoFactorSecret) {
      await logLoginFailure(req, {
        user,
        email: normalizedEmail,
        method: '2fa',
        reason: '2fa_not_configured',
      })
      return res.status(400).json({ success: false, message: '2FA is not configured for this account.' })
    }

    const isVerified = speakeasy.totp.verify({
      secret: user.twoFactorSecret,
      encoding: 'base32',
      token: totpCode,
      window: 2,
    })

    if (!isVerified) {
      const { shouldLock } = await registerFailedAttempt(req, {
        user,
        email: normalizedEmail,
        method: '2fa',
        reason: 'invalid_code',
        loginSecurity: settings.loginSecurity,
      })

      if (shouldLock) {
        return res.status(423).json({
          success: false,
          message: `Account locked due to ${settings.loginSecurity.maxFailedAttempts} failed attempts. Try again in ${settings.loginSecurity.lockDurationMinutes} minutes.`,
        })
      }

      return res.status(400).json({ success: false, message: 'Invalid or expired 2FA code. Please try again.' })
    }

    return completeLogin(req, res, user, settings, decoded.method || '2fa')
  } catch (error) {
    console.error('CRITICAL 2FA VERIFICATION ERROR:', error)
    return res.status(500).json({ success: false, message: 'Server error during 2FA verification.' })
  }
}

async function logout(req, res) {
  try {
    const rawRefreshToken = req.body?.refreshToken || req.cookies?.refreshToken
    const currentSessionId = req.tokenPayload?.sessionId
    if (currentSessionId) {
      req.user.refreshTokens = (req.user.refreshTokens || []).filter((session) => {
        return String(session._id) !== String(currentSessionId)
      })
    } else if (rawRefreshToken) {
      const hashed = hashToken(rawRefreshToken)
      req.user.refreshTokens = (req.user.refreshTokens || []).filter((session) => {
        return session.token !== hashed && session.token !== rawRefreshToken
      })
    }
    await req.user.save()

    await createAuditLog({ user: req.user, action: 'LOGOUT', resource: 'AdminAuthentication', details: {}, req })

    const isProduction = config.nodeEnv === 'production'
    const clearCookieOptions = {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? 'none' : 'lax',
      path: '/',
      expires: new Date(0),
    }
    res.cookie('token', '', clearCookieOptions)
    res.cookie('refreshToken', '', clearCookieOptions)

    res.json({ success: true, message: 'Logged out successfully. Cookie cleared.' })
  } catch (error) {
    console.error('[auth] logout error:', error)
    res.status(500).json({ success: false, message: 'Server error during logout.' })
  }
}

async function refresh(req, res) {
  try {
    const refreshToken = req.body?.refreshToken || req.cookies?.refreshToken
    if (!refreshToken) {
      return res.status(400).json({ success: false, message: 'Refresh token is required.' })
    }

    let decoded
    try {
      decoded = jwt.verify(refreshToken, config.jwtSecret)
    } catch {
      return res.status(401).json({ success: false, message: 'Invalid or expired refresh token.' })
    }

    if (decoded.type !== 'refresh') {
      return res.status(401).json({ success: false, message: 'Invalid token type.' })
    }

    const user = await User.findById(decoded.id).select(
      '+password +twoFactorEnabled +passwordChangedAt +failedLoginAttempts +lockedUntil +refreshTokens',
    )
    if (!user || !user.isActive) {
      return res.status(401).json({ success: false, message: 'User not found or disabled.' })
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      return res.status(401).json({ success: false, message: 'Account is temporarily locked.', code: 'ACCOUNT_LOCKED' })
    }

    const settings = await getPolicySettings()
    if (isPasswordExpired(user, settings.passwordPolicy)) {
      return res.status(403).json({
        success: false,
        code: 'PASSWORD_EXPIRED',
        message: 'Your password has expired. Login to change it.',
      })
    }
    if (config.twoFactorEnabled === true && settings.twoFactorConfig.enforceForAll && !user.twoFactorEnabled) {
      return res.status(403).json({
        success: false,
        code: '2FA_SETUP_REQUIRED',
        message: 'Two-factor authentication is required. Enable it in Security to continue.',
      })
    }

    const hashed = hashToken(refreshToken)
    const storedToken = (user.refreshTokens || []).find((session) => session.token === hashed)
    if (!storedToken) {
      return res.status(401).json({ success: false, message: 'Refresh token not recognized.' })
    }

    if (isSessionIdle(storedToken, settings.sessionConfig)) {
      await User.updateOne({ _id: user._id }, { $pull: { refreshTokens: { token: hashed } } })
      return res.status(401).json({ success: false, code: 'SESSION_EXPIRED', message: 'Session expired due to inactivity.' })
    }

    const rememberMe = decoded.rememberMe !== false
    const newRefreshToken = generateRefreshToken(user, rememberMe)
    const parsed = parseUserAgent(req.headers?.['user-agent'] || '')
    const rotated = await User.findOneAndUpdate(
      { _id: user._id, isActive: true, 'refreshTokens.token': hashed },
      {
        $set: {
          'refreshTokens.$[session].token': hashToken(newRefreshToken),
          'refreshTokens.$[session].device': parsed.device,
          'refreshTokens.$[session].browser': parsed.browser,
          'refreshTokens.$[session].os': parsed.os,
          'refreshTokens.$[session].ipAddress': req.ip || req.headers?.['x-forwarded-for'] || '',
          'refreshTokens.$[session].lastActiveAt': new Date(),
        },
      },
      {
        arrayFilters: [{ 'session.token': hashed }],
        new: true,
      },
    )
    if (!rotated) {
      return res.status(401).json({ success: false, message: 'Refresh token is no longer active.', code: 'SESSION_REVOKED' })
    }

    const accessToken = generateAccessToken(user, storedToken._id, storedToken.authMethod || undefined)
    res.cookie('token', accessToken, buildAuthCookieOptions(rememberMe))
    res.cookie('refreshToken', newRefreshToken, buildAuthCookieOptions(rememberMe))

    await createAuditLog({ user, action: 'TOKEN_REFRESH', details: {}, req })

    res.json({ success: true, token: accessToken, refreshToken: newRefreshToken, rememberMe })
  } catch (error) {
    console.error('[auth] refresh error:', error)
    res.status(500).json({ success: false, message: 'Server error during token refresh.' })
  }
}

async function getMe(req, res) {
  try {
    const user = await User.findById(req.user._id).select('+password +twoFactorEnabled')
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' })
    }
    const json = user.toJSON()
    json.hasPassword = Boolean(user.password)
    json.twoFactorEnabled = config.twoFactorEnabled === false ? false : Boolean(user.twoFactorEnabled)
    json.authMethod = req.tokenPayload?.authMethod || (user.provider === 'google' && !user.password ? 'google' : 'password')
    json.passwordChangeRequired = req.accessRequirements?.passwordChangeRequired || false
    json.twoFactorSetupRequired = config.twoFactorEnabled === false ? false : (req.accessRequirements?.twoFactorSetupRequired || false)
    res.json({ success: true, user: json })
  } catch (error) {
    console.error('[auth] getMe error:', error)
    res.status(500).json({ success: false, message: 'Server error.' })
  }
}

async function setup2FA(req, res) {
  try {
    if (config.twoFactorEnabled === false) {
      return res.status(403).json({ success: false, message: 'Two-factor authentication is currently disabled.' })
    }
    const user = await User.findById(req.user._id).select('+twoFactorSecret +twoFactorEnabled')
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' })
    }
    if (user.twoFactorEnabled) {
      return res.status(409).json({ success: false, message: 'Two-factor authentication is already enabled.' })
    }

    const { base32, otpauthUrl } = generate2FASecret(user.email)
    user.twoFactorSecret = base32
    user.twoFactorEnabled = false
    await user.save()

    await createAuditLog({ user, action: 'UPDATE', resource: '2FA', details: { action: 'setup_started' }, req })

    res.json({
      success: true,
      secret: base32,
      otpauthUrl,
      qrCode: await generateQRCodeDataURL(otpauthUrl),
      message: 'Scan the QR code with your authenticator app, then verify the code.',
    })
  } catch (error) {
    console.error('[auth] setup2FA error:', error)
    res.status(500).json({ success: false, message: 'Server error during 2FA setup.' })
  }
}

async function verify2FASetup(req, res) {
  try {
    const totpCode = String(req.body.totpCode || '')
    if (!/^\d{6}$/.test(totpCode)) {
      return res.status(400).json({ success: false, message: 'A valid 6-digit TOTP code is required.' })
    }

    const user = await User.findById(req.user._id).select('+password +twoFactorSecret +twoFactorEnabled +refreshTokens')
    if (!user || !user.twoFactorSecret) {
      return res.status(400).json({ success: false, message: '2FA not initialized. Start setup first.' })
    }

    const tokenValid = speakeasy.totp.verify({
      secret: user.twoFactorSecret,
      encoding: 'base32',
      token: totpCode,
      window: 2,
    })

    if (!tokenValid) {
      return res.status(400).json({ success: false, message: 'Invalid TOTP code. Check your authenticator app and try again.' })
    }

    user.twoFactorEnabled = true
    revokeOtherSessions(user, req.tokenPayload?.sessionId)
    await user.save()

    await createAuditLog({ user, action: 'UPDATE', resource: '2FA', details: { action: 'enabled' }, req })

    const settings = await getPolicySettings()
    res.json({
      success: true,
      message: '2FA has been enabled successfully.',
      user: buildUserPayload(user, {
        passwordChangeRequired: isPasswordExpired(user, settings.passwordPolicy),
        twoFactorSetupRequired: false,
      }),
    })
  } catch (error) {
    console.error('[auth] verify2FASetup error:', error)
    res.status(500).json({ success: false, message: 'Server error during 2FA verification.' })
  }
}

async function disable2FA(req, res) {
  try {
    const settings = await getPolicySettings()
    if (settings.twoFactorConfig.enforceForAll) {
      return res.status(403).json({ success: false, message: 'Two-factor authentication is required by the current security policy.' })
    }

    const totpCode = String(req.body.totpCode || '')
    if (!/^\d{6}$/.test(totpCode)) {
      return res.status(400).json({ success: false, message: 'Enter the 6-digit code from your authenticator app.' })
    }

    const user = await User.findById(req.user._id).select('+password +twoFactorSecret +twoFactorEnabled +refreshTokens')
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' })
    }
    if (!user.twoFactorEnabled || !user.twoFactorSecret) {
      return res.status(400).json({ success: false, message: 'Two-factor authentication is not enabled.' })
    }

    const tokenValid = speakeasy.totp.verify({
      secret: user.twoFactorSecret,
      encoding: 'base32',
      token: totpCode,
      window: 2,
    })
    if (!tokenValid) {
      return res.status(400).json({ success: false, message: 'Invalid authenticator code.' })
    }

    if (user.password) {
      if (!req.body.currentPassword) {
        return res.status(400).json({ success: false, message: 'Current password is required to disable 2FA.' })
      }
      const isMatch = await user.comparePassword(req.body.currentPassword)
      if (!isMatch) {
        return res.status(400).json({ success: false, message: 'Current password is incorrect.' })
      }
    }

    user.twoFactorSecret = ''
    user.twoFactorEnabled = false
    revokeOtherSessions(user, req.tokenPayload?.sessionId)
    await user.save()

    await createAuditLog({ user, action: 'UPDATE', resource: '2FA', details: { action: 'disabled' }, req })

    res.json({ success: true, message: '2FA has been disabled.' })
  } catch (error) {
    console.error('[auth] disable2FA error:', error)
    res.status(500).json({ success: false, message: 'Server error disabling 2FA.' })
  }
}

const RESET_TOKEN_TTL_MINUTES = 15

async function forgotPassword(req, res) {
  try {
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid email address.',
      })
    }

    const user = await findUserByEmail(rawEmail, '+resetPasswordTokenHash +resetPasswordExpiresAt')
    if (!user || !user.isActive) {
      await createAuditLog({
        user: user || null,
        actorEmail: rawEmail,
        action: 'PASSWORD_RESET_REQUESTED',
        resource: 'AdminAuthentication',
        details: { reason: !user ? 'account_not_found' : 'account_disabled' },
        req,
        success: false,
      })
      return res.status(200).json({
        success: true,
        message: 'If an administrator account exists for that email, a password reset link has been sent.',
      })
    }

    const rawToken = crypto.randomBytes(32).toString('hex')
    const tokenHash = hashToken(rawToken)
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000)

    await User.updateOne(
      { _id: user._id },
      { $set: { resetPasswordTokenHash: tokenHash, resetPasswordExpiresAt: expiresAt } },
    )

    const baseUrl = resolveResetBaseUrl(req)
    const resetUrl = `${baseUrl}/#/reset-password?token=${encodeURIComponent(rawToken)}`

    let emailResult
    try {
      emailResult = await sendPasswordResetEmail({
        to: user.email,
        name: user.displayName || user.name,
        resetUrl,
        expiresMinutes: RESET_TOKEN_TTL_MINUTES,
      })
    } catch (mailError) {
      console.error('[auth] forgotPassword email error:', mailError)
      emailResult = { sent: false, reason: mailError.message }
    }

    if (!emailResult?.sent) {
      await User.updateOne(
        { _id: user._id },
        { $set: { resetPasswordTokenHash: '', resetPasswordExpiresAt: null } },
      )
      await createAuditLog({
        user,
        actorEmail: user.email,
        action: 'PASSWORD_RESET_REQUESTED',
        resource: 'AdminAuthentication',
        details: { reason: emailResult?.reason || 'email_send_failed' },
        req,
        success: false,
      })
      return res.status(503).json({
        success: false,
        message: 'Unable to send password reset email right now. Please try again later or sign in with Google.',
      })
    }

    await createAuditLog({
      user,
      actorEmail: user.email,
      action: 'PASSWORD_RESET_REQUESTED',
      resource: 'AdminAuthentication',
      details: { expiresMinutes: RESET_TOKEN_TTL_MINUTES },
      req,
      success: true,
    })

    return res.status(200).json({
      success: true,
      message: 'If an administrator account exists for that email, a password reset link has been sent.',
    })
  } catch (error) {
    console.error('[auth] forgotPassword error:', error)
    return res.status(500).json({
      success: false,
      message: 'Server error while processing password reset request.',
    })
  }
}

async function resetPassword(req, res) {
  try {
    const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : ''
    const password = req.body?.password

    if (!rawToken) {
      return res.status(400).json({
        success: false,
        message: 'A valid password reset token is required.',
      })
    }

    const tokenHash = hashToken(rawToken)
    const user = await User.findOne({
      resetPasswordTokenHash: tokenHash,
      resetPasswordExpiresAt: { $gt: new Date() },
    }).select('+password +passwordHistory +refreshTokens +resetPasswordTokenHash +resetPasswordExpiresAt')

    if (!user) {
      await createAuditLog({
        action: 'PASSWORD_RESET',
        resource: 'AdminAuthentication',
        details: { reason: 'invalid_or_expired_token' },
        req,
        success: false,
      })
      return res.status(400).json({
        success: false,
        message: 'This password reset link is invalid or has expired. Please request a new one.',
      })
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: 'This account has been disabled. Contact an administrator.',
      })
    }

    const passwordErrors = await getPasswordChangeErrors(user, password)
    if (passwordErrors.length > 0) {
      return res.status(400).json({
        success: false,
        message: passwordErrors.join(' '),
      })
    }

    user.password = password
    user.resetPasswordTokenHash = ''
    user.resetPasswordExpiresAt = null
    user.failedLoginAttempts = 0
    user.lockedUntil = null
    user.lastFailedLoginAt = null
    user.refreshTokens = []
    await user.save()

    await createAuditLog({
      user,
      actorEmail: user.email,
      action: 'PASSWORD_RESET',
      resource: 'AdminAuthentication',
      details: { email: user.email },
      req,
      success: true,
    })

    return res.status(200).json({
      success: true,
      email: user.email,
      message: 'Password reset successful! You can now sign in with your new password.',
    })
  } catch (error) {
    console.error('[auth] resetPassword error:', error)
    return res.status(500).json({
      success: false,
      message: 'Server error while resetting password.',
    })
  }
}

module.exports = {
  loginStep1,
  verify2FA,
  logout,
  refresh,
  getMe,
  setup2FA,
  verify2FASetup,
  disable2FA,
  forgotPassword,
  resetPassword,
  createAuditLog,
  generate2FASecret,
  generateQRCodeDataURL,
}
