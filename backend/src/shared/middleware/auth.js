const jwt = require('jsonwebtoken')
const config = require('../../infrastructure/config')
const User = require('../models/User')
const { getAccessRequirements } = require('../services/securityPolicyService')
const { findCurrentSession, isSessionIdle } = require('../services/sessionService')

function isPathAllowed(path, method, allowed) {
  return allowed.some(([allowedPath, allowedMethod]) => {
    return path === allowedPath && (!allowedMethod || method === allowedMethod)
  })
}

async function authenticateToken(req, res, next) {
  let token
  if (req.cookies?.token) {
    token = req.cookies.token
  } else if (req.headers.authorization?.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1]
  }

  if (!token) {
    return res.status(401).json({ success: false, message: 'Access denied. No token provided.' })
  }

  let decoded
  try {
    decoded = jwt.verify(token, config.jwtSecret)
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Token expired.', code: 'TOKEN_EXPIRED' })
    }
    return res.status(403).json({ success: false, message: 'Invalid or expired token.' })
  }

  if (decoded.type !== 'access' || !decoded.sessionId) {
    return res.status(401).json({ success: false, message: 'Invalid access token.', code: 'INVALID_TOKEN' })
  }

  try {
    const user = await User.findById(decoded.id).select(
      '+password +twoFactorEnabled +passwordChangedAt +failedLoginAttempts +lockedUntil +refreshTokens',
    )
    if (!user) {
      return res.status(401).json({ success: false, message: 'User not found.' })
    }
    if (!user.isActive) {
      return res.status(403).json({ success: false, message: 'Account has been disabled.' })
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      return res.status(423).json({ success: false, message: 'Account is temporarily locked. Try again later.' })
    }

    req.tokenPayload = decoded
    const requirements = await getAccessRequirements(user)
    const currentSession = findCurrentSession(user, decoded)

    if (!currentSession) {
      return res.status(401).json({ success: false, message: 'Session has been revoked.', code: 'SESSION_REVOKED' })
    }

    if (isSessionIdle(currentSession, requirements.settings.sessionConfig)) {
      await User.updateOne({ _id: user._id }, { $pull: { refreshTokens: { _id: currentSession._id } } })
      return res.status(401).json({ success: false, message: 'Session expired due to inactivity.', code: 'SESSION_EXPIRED' })
    }

    if (currentSession) {
      const lastActiveAt = new Date(currentSession.lastActiveAt || currentSession.createdAt || 0).getTime()
      if (Date.now() - lastActiveAt > 60 * 1000) {
        await User.updateOne(
          { _id: user._id },
          { $set: { 'refreshTokens.$[session].lastActiveAt': new Date() } },
          { arrayFilters: [{ 'session._id': currentSession._id }] },
        )
      }
    }

    const path = req.originalUrl?.split('?')[0] || req.path
    if (requirements.passwordChangeRequired && !isPathAllowed(path, req.method, [
      ['/api/auth/me', 'GET'],
      ['/api/auth/me', 'PATCH'],
      ['/api/auth/logout', 'POST'],
      ['/api/security/settings', 'GET'],
    ])) {
      return res.status(403).json({
        success: false,
        code: 'PASSWORD_EXPIRED',
        message: 'Your password has expired. Change it in Profile to continue.',
      })
    }

    if (requirements.twoFactorSetupRequired && !isPathAllowed(path, req.method, [
      ['/api/auth/me', 'GET'],
      ['/api/auth/me', 'PATCH'],
      ['/api/auth/logout', 'POST'],
      ['/api/auth/setup-2fa', 'POST'],
      ['/api/auth/verify-2fa-setup', 'POST'],
      ['/api/security/settings', 'GET'],
    ])) {
      return res.status(403).json({
        success: false,
        code: '2FA_SETUP_REQUIRED',
        message: 'Two-factor authentication is required. Enable it in Security to continue.',
      })
    }

    req.user = user
    req.accessRequirements = requirements
    next()
  } catch (error) {
    next(error)
  }
}

module.exports = { authenticateToken }
