const mongoose = require('mongoose')
const { generateRefreshToken, hashToken } = require('../utilities/tokenUtils')
const { parseUserAgent } = require('../utilities/parseUserAgent')

function createRefreshSession(req, userId, refreshToken = generateRefreshToken({ _id: userId }), authMethod = 'password') {
  const parsed = parseUserAgent(req.headers?.['user-agent'] || '')
  const now = new Date()
  return {
    _id: new mongoose.Types.ObjectId(),
    token: hashToken(refreshToken),
    authMethod,
    device: parsed.device,
    browser: parsed.browser,
    os: parsed.os,
    ipAddress: req.ip || req.headers?.['x-forwarded-for'] || '',
    createdAt: now,
    lastActiveAt: now,
  }
}

function findCurrentSession(user, tokenPayload) {
  if (!tokenPayload?.sessionId) return null
  return (user.refreshTokens || []).find((session) => String(session._id) === String(tokenPayload.sessionId)) || null
}

function isSessionIdle(session, sessionConfig, now = Date.now()) {
  if (!sessionConfig.enforceSessionTimeout) return false
  const lastActiveAt = new Date(session.lastActiveAt || session.createdAt || 0).getTime()
  return now - lastActiveAt > sessionConfig.idleTimeoutMinutes * 60 * 1000
}

function revokeOtherSessions(user, currentSessionId) {
  if (!currentSessionId) {
    user.refreshTokens = []
    return
  }
  user.refreshTokens = (user.refreshTokens || []).filter((session) => {
    return String(session._id) === String(currentSessionId)
  })
}

module.exports = {
  createRefreshSession,
  findCurrentSession,
  isSessionIdle,
  revokeOtherSessions,
}
