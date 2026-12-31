const mongoose = require('mongoose')
const config = require('../config')

async function connectDB() {
  const opts = {
    serverSelectionTimeoutMS: 30000,
    socketTimeoutMS: 45000,
  }

  try {
    const conn = await mongoose.connect(config.mongoUri, opts)
    console.log(`MongoDB connected: ${conn.connection.host}`)
  } catch (error) {
    console.error(`MongoDB connection error: ${error.message}`)
    process.exit(1)
  }
}

function sanitizeDbErrorMessage(error) {
  return String(error?.message || 'MongoDB connection failed')
    .replace(/mongodb(\+srv)?:\/\/[^\s'"]+/gi, 'mongodb://[REDACTED]')
    .slice(0, 200)
}

async function connectDBWithRetry({
  mongoUri = config.mongoUri,
  dbName,
  maxAttempts = 0, // 0 = retry indefinitely until connected or stopped
  initialDelayMs = 2000,
  maxDelayMs = 30000,
  shouldStop = () => false,
} = {}) {
  const opts = {
    serverSelectionTimeoutMS: 15000,
    socketTimeoutMS: 45000,
    ...(dbName ? { dbName } : {}),
  }

  let attempt = 0
  while (!shouldStop()) {
    attempt += 1
    try {
      const conn = await mongoose.connect(mongoUri, opts)
      console.log(`[db] MongoDB connected: ${conn.connection.host}`)
      return conn
    } catch (error) {
      const safeMsg = sanitizeDbErrorMessage(error)
      if (maxAttempts > 0 && attempt >= maxAttempts) {
        const err = new Error(`MongoDB connection failed after ${attempt} attempts: ${safeMsg}`)
        err.code = 'DB_CONNECTION_FAILED'
        throw err
      }
      const delay = Math.min(maxDelayMs, initialDelayMs * Math.pow(2, Math.min(attempt - 1, 5)))
      console.warn(`[db] MongoDB connection attempt ${attempt} failed (${safeMsg}). Retrying in ${delay}ms...`)
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }
  return null
}

module.exports = connectDB
module.exports.connectDB = connectDB
module.exports.connectDBWithRetry = connectDBWithRetry
module.exports.sanitizeDbErrorMessage = sanitizeDbErrorMessage
