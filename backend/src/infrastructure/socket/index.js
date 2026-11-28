const { Server } = require('socket.io')
const jwt = require('jsonwebtoken')
const config = require('../config')

let io = null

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

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token
    if (!token) {
      socket.isAdmin = false
      return next()
    }
    try {
      const decoded = jwt.verify(token, config.jwtSecret)
      socket.adminUser = { id: decoded.id, email: decoded.email, role: decoded.role }
      socket.isAdmin = true
      next()
    } catch {
      socket.isAdmin = false
      next()
    }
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
