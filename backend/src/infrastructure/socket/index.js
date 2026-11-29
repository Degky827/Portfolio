const { Server } = require('socket.io')
const jwt = require('jsonwebtoken')
const config = require('../config')
const User = require('../../shared/models/User')
const { getAccessRequirements } = require('../../shared/services/securityPolicyService')
const { findCurrentSession, isSessionIdle } = require('../../shared/services/sessionService')

let io = null

function getCookieToken(cookieHeader = '') {
  const entry = cookieHeader.split(';').find((part) => part.trim().startsWith('token='))
  return entry ? entry.trim().slice('token='.length) : ''
}

function initSocket(server) {
  const allowedOrigins = [
    ...config.corsOrigins,
    config.frontendUrl,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ].filter(Boolean)

  io = new Server(server, {
    cors: {
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin) || origin.includes('localhost') || origin.includes('127.0.0.1')) {
          callback(null, true)
        } else {
          console.warn(`[socket:cors] Allowed wildcard/origin: ${origin}`)
          callback(null, true)
        }
      },
      credentials: true,
    },
  })

  io.use(async (socket, next) => {
    const tokens = [
      socket.handshake.auth?.token,
      getCookieToken(socket.handshake.headers?.cookie),
    ].filter(Boolean)

    for (const token of tokens) {
      try {
        const decoded = jwt.verify(token, config.jwtSecret)
        if (decoded.type !== 'access' || !decoded.sessionId) continue

        const user = await User.findById(decoded.id).select(
          '+password +twoFactorEnabled +passwordChangedAt +failedLoginAttempts +lockedUntil +refreshTokens',
        )
        if (!user || !user.isActive || (user.lockedUntil && user.lockedUntil > new Date())) continue

        const requirements = await getAccessRequirements(user)
        if (requirements.passwordChangeRequired || requirements.twoFactorSetupRequired) continue

        const session = findCurrentSession(user, decoded)
        if (!session || isSessionIdle(session, requirements.settings.sessionConfig)) continue

        socket.adminUser = { id: decoded.id, email: decoded.email, role: decoded.role }
        socket.isAdmin = true
        return next()
      } catch {
        // Try the next credential source before falling back to public access.
      }
    }

    socket.isAdmin = false
    next()
  })

  io.on('connection', (socket) => {
    if (socket.isAdmin) {
      socket.join('admin')
    } else {
      socket.join('public')
    }

    socket.on('disconnect', () => {
    })
  })

  return io
}

function getIO() {
  if (!io) {
    throw new Error('Socket.io not initialized')
  }
  return io
}

function emitToAdmin(event, data) {
  if (!io) return
  io.to('admin').emit(event, data)
}

function emitToAll(event, data) {
  if (!io) return
  io.emit(event, data)
}

function emitToPublic(event, data) {
  if (!io) return
  io.to('public').emit(event, data)
}

module.exports = { initSocket, getIO, emitToAdmin, emitToAll, emitToPublic }
