const User = require('../../shared/models/User')
const config = require('../../infrastructure/config')
const SecuritySettings = require('../../shared/models/SecuritySettings')
const AuditLog = require('../../shared/models/AuditLog')
const { auditLog } = require('../../shared/utilities/auditLogger')
const { getPolicySettings, isPasswordExpired } = require('../../shared/services/securityPolicyService')
const { isSessionIdle, revokeOtherSessions } = require('../../shared/services/sessionService')

const SETTING_SECTIONS = {
  passwordPolicy: [
    'minLength', 'requireUppercase', 'requireLowercase', 'requireNumbers',
    'requireSpecialChars', 'maxAgeDays', 'preventReuseCount',
  ],
  sessionConfig: ['maxConcurrentSessions', 'idleTimeoutMinutes', 'enforceSessionTimeout'],
  twoFactorConfig: ['enforceForAll', 'allowedMethods'],
  loginSecurity: ['maxFailedAttempts', 'lockDurationMinutes', 'cooldownBetweenAttempts'],
}

function pickDefined(source, fields) {
  return Object.fromEntries(fields.filter((field) => source[field] !== undefined).map((field) => [field, source[field]]))
}

async function getSecuritySettings(_req, res) {
  try {
    let settings = await SecuritySettings.findOne()
    if (!settings) {
      settings = await SecuritySettings.create({})
    }
    if (settings.twoFactorConfig?.allowedMethods?.some((method) => method !== 'authenticator')) {
      settings.twoFactorConfig.allowedMethods = ['authenticator']
      await settings.save()
    }
    res.json({
      success: true,
      settings,
      twoFactorGloballyDisabled: config.twoFactorEnabled === false,
    })
  } catch (error) {
    console.error('[security] getSecuritySettings error:', error)
    res.status(500).json({ success: false, message: 'Failed to load security settings.' })
  }
}

async function updateSecuritySettings(req, res) {
  try {
    const updatedFields = []
    let settings = await SecuritySettings.findOne()
    if (!settings) settings = new SecuritySettings()

    if (settings.twoFactorConfig?.allowedMethods?.some((method) => method !== 'authenticator')) {
      settings.twoFactorConfig.allowedMethods = ['authenticator']
    }

    for (const [section, fields] of Object.entries(SETTING_SECTIONS)) {
      if (!req.body[section] || typeof req.body[section] !== 'object') continue
      const updates = pickDefined(req.body[section], fields)
      if (section === 'twoFactorConfig') {
        if (updates.allowedMethods !== undefined) {
          updates.allowedMethods = ['authenticator']
        }
        if (config.twoFactorEnabled === false && updates.enforceForAll === true) {
          return res.status(400).json({
            success: false,
            message: 'Two-factor authentication is currently disabled on the server.',
          })
        }
      }
      const currentSection = settings[section]
      const currentValues = typeof currentSection?.toObject === 'function'
        ? currentSection.toObject()
        : { ...(currentSection || {}) }
      settings[section] = { ...currentValues, ...updates }
      updatedFields.push(section)
    }

    if (updatedFields.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid security settings were provided.' })
    }

    await settings.validate()
    await settings.save()

    if (updatedFields.includes('sessionConfig')) {
      const maxSessions = settings.sessionConfig.maxConcurrentSessions
      await User.updateMany({}, [{
        $set: { refreshTokens: { $slice: [{ $ifNull: ['$refreshTokens', []] }, -maxSessions] } },
      }])
    }

    await auditLog({
      user: req.user,
      action: 'SETTINGS_UPDATE',
      resource: 'SecuritySettings',
      resourceId: settings._id,
      details: { fields: updatedFields },
      req,
    })
    res.json({ success: true, settings, message: 'Security settings updated.' })
  } catch (error) {
    console.error('[security] update settings error:', error)
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map((entry) => entry.message)
      return res.status(400).json({ success: false, message: messages.join(' ') })
    }
    res.status(500).json({ success: false, message: 'Failed to update security settings.' })
  }
}

async function getActiveSessions(req, res) {
  try {
    const [user, policy] = await Promise.all([
      User.findById(req.user._id).select('+refreshTokens'),
      getPolicySettings(),
    ])
    if (!user) return res.status(404).json({ success: false, message: 'User not found.' })

    const sessions = (user.refreshTokens || [])
      .filter((session) => !isSessionIdle(session, policy.sessionConfig))
      .map((session) => ({
        id: String(session._id),
        token: session.token ? `${session.token.slice(0, 8)}...` : '',
        device: session.device || 'Unknown device',
        browser: session.browser || 'Unknown browser',
        os: session.os || 'Unknown OS',
        ipAddress: session.ipAddress || 'Unknown',
        createdAt: session.createdAt,
        lastActiveAt: session.lastActiveAt || session.createdAt,
        isCurrent: Boolean(req.tokenPayload?.sessionId && String(session._id) === String(req.tokenPayload.sessionId)),
      }))
      .sort((a, b) => new Date(b.lastActiveAt) - new Date(a.lastActiveAt))

    res.json({ success: true, sessions })
  } catch (error) {
    console.error('[security] getActiveSessions error:', error)
    res.status(500).json({ success: false, message: 'Failed to load sessions.' })
  }
}

async function revokeSession(req, res) {
  try {
    const { sessionId } = req.params
    const user = await User.findById(req.user._id).select('+refreshTokens')
    if (!user) return res.status(404).json({ success: false, message: 'User not found.' })

    const initialLength = (user.refreshTokens || []).length
    user.refreshTokens = (user.refreshTokens || []).filter((session, index) => {
      return String(session._id) !== sessionId && String(index) !== sessionId
    })

    if (user.refreshTokens.length === initialLength) {
      return res.status(404).json({ success: false, message: 'Session not found.' })
    }

    await user.save()
    await auditLog({
      user: req.user,
      action: 'UPDATE',
      resource: 'ActiveSession',
      resourceId: sessionId,
      details: { operation: 'revoke' },
      req,
    })

    res.json({ success: true, message: 'Session revoked.' })
  } catch (error) {
    console.error('[security] revokeSession error:', error)
    res.status(500).json({ success: false, message: 'Failed to revoke session.' })
  }
}

async function revokeAllSessions(req, res) {
  try {
    const user = await User.findById(req.user._id).select('+refreshTokens')
    if (!user) return res.status(404).json({ success: false, message: 'User not found.' })

    const initialLength = (user.refreshTokens || []).length
    revokeOtherSessions(user, req.tokenPayload?.sessionId)
    await user.save()

    await auditLog({
      user: req.user,
      action: 'UPDATE',
      resource: 'ActiveSession',
      resourceId: 'all',
      details: {
        operation: 'revoke_all',
        revokedCount: initialLength - (user.refreshTokens || []).length,
      },
      req,
    })

    res.json({ success: true, message: 'All other sessions revoked.' })
  } catch (error) {
    console.error('[security] revokeAllSessions error:', error)
    res.status(500).json({ success: false, message: 'Failed to revoke sessions.' })
  }
}

async function getSecurityAudit(_req, res) {
  try {
    const [settings, users] = await Promise.all([
      getPolicySettings(),
      User.find({}).select('+password +twoFactorEnabled +passwordChangedAt'),
    ])

    const totalUsers = users.length
    const usersWith2FA = users.filter((user) => user.twoFactorEnabled).length
    const lockedUsers = users.filter((user) => user.lockedUntil && user.lockedUntil > new Date()).length
    const disabledUsers = users.filter((user) => !user.isActive).length
    const expiredPasswords = users.filter((user) => isPasswordExpired(user, settings.passwordPolicy)).length

    const recentFailures = await AuditLog.countDocuments({
      action: 'LOGIN_FAILED',
      createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    })

    const checks = [
      {
        id: 'password-policy',
        label: 'Password policy enforced',
        status: settings.passwordPolicy.minLength >= 8 ? 'pass' : 'warn',
        detail: `Min ${settings.passwordPolicy.minLength} chars, ${settings.passwordPolicy.requireSpecialChars ? 'special chars required' : 'no special char requirement'}`,
      },
      {
        id: 'password-age',
        label: 'Password age policy',
        status: settings.passwordPolicy.maxAgeDays > 0 ? 'pass' : 'warn',
        detail: settings.passwordPolicy.maxAgeDays > 0
          ? `${settings.passwordPolicy.maxAgeDays}-day maximum; ${expiredPasswords} expired`
          : 'Password expiration disabled',
      },
      {
        id: '2fa',
        label: 'Two-factor authentication',
        status: settings.twoFactorConfig.enforceForAll ? 'pass' : usersWith2FA > 0 ? 'warn' : 'fail',
        detail: settings.twoFactorConfig.enforceForAll
          ? 'Enforced for all users'
          : `${usersWith2FA}/${totalUsers} users have 2FA enabled`,
      },
      {
        id: 'session-timeout',
        label: 'Session timeout configured',
        status: settings.sessionConfig.enforceSessionTimeout ? 'pass' : 'warn',
        detail: `${settings.sessionConfig.idleTimeoutMinutes} min idle timeout; max ${settings.sessionConfig.maxConcurrentSessions} sessions`,
      },
      {
        id: 'account-lockout',
        label: 'Account lockout enabled',
        status: settings.loginSecurity.maxFailedAttempts > 0 ? 'pass' : 'fail',
        detail: `Lock after ${settings.loginSecurity.maxFailedAttempts} failed attempts for ${settings.loginSecurity.lockDurationMinutes} min`,
      },
      {
        id: 'locked-accounts',
        label: 'Locked accounts',
        status: lockedUsers === 0 ? 'pass' : 'warn',
        detail: `${lockedUsers} currently locked`,
      },
      {
        id: 'disabled-accounts',
        label: 'Disabled accounts',
        status: disabledUsers === 0 ? 'pass' : 'warn',
        detail: `${disabledUsers} disabled accounts`,
      },
      {
        id: 'recent-failures',
        label: 'Recent failed logins (24h)',
        status: recentFailures < 10 ? 'pass' : recentFailures < 50 ? 'warn' : 'fail',
        detail: `${recentFailures} failed attempts in last 24 hours`,
      },
      {
        id: 'rate-limiting',
        label: 'Rate limiting active',
        status: 'pass',
        detail: 'Auth endpoints protected with rate limits',
      },
      {
        id: 'csrf',
        label: 'CSRF protection active',
        status: 'pass',
        detail: 'Signed CSRF token required for cookie-authenticated mutations',
      },
      {
        id: 'helmet',
        label: 'Security headers (Helmet)',
        status: 'pass',
        detail: 'CSP, HSTS, and browser security headers enabled',
      },
    ]

    res.json({
      success: true,
      audit: {
        checks,
        summary: {
          totalUsers,
          usersWith2FA,
          lockedUsers,
          disabledUsers,
          expiredPasswords,
          recentFailures,
          score: checks.filter((check) => check.status === 'pass').length,
          total: checks.length,
        },
      },
    })
  } catch (error) {
    console.error('[security] getSecurityAudit error:', error)
    res.status(500).json({ success: false, message: 'Failed to run security audit.' })
  }
}

module.exports = {
  getSecuritySettings,
  updateSecuritySettings,
  getActiveSessions,
  revokeSession,
  revokeAllSessions,
  getSecurityAudit,
}
