const crypto = require('crypto')
const jwt = require('jsonwebtoken')
const config = require('../../infrastructure/config')

function hashToken(token) {
  if (!token) return ''
  return crypto.createHash('sha256').update(String(token)).digest('hex')
}

function generateAccessToken(user, sessionId, authMethod) {
  return jwt.sign(
    {
      id: user._id,
      email: user.email,
      role: user.role,
      type: 'access',
      ...(sessionId ? { sessionId: String(sessionId) } : {}),
      ...(authMethod ? { authMethod } : {}),
    },
    config.jwtSecret,
    { expiresIn: '24h' },
  )
}

function generateRefreshToken(user, rememberMe = true) {
  return jwt.sign(
    { id: user._id, type: 'refresh', rememberMe: Boolean(rememberMe) },
    config.jwtSecret,
    { expiresIn: rememberMe ? '7d' : '1d', jwtid: crypto.randomUUID() },
  )
}

module.exports = { generateAccessToken, generateRefreshToken, hashToken }
