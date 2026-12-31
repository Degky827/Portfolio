const path = require('path')

if (process.env.NODE_ENV !== 'production') {
  require('dotenv').config({ path: path.resolve(__dirname, '..', '..', '..', '.env') })
}

const REQUIRED_VARS = ['JWT_SECRET']
const GOOGLE_REQUIRED_VARS = ['GOOGLE_CLIENT_ID']
const TELEGRAM_AUTH_VARS = ['TELEGRAM_CLIENT_ID', 'TELEGRAM_CLIENT_SECRET', 'ADMIN_TELEGRAM_ID']
const TELEGRAM_BOT_VARS = ['TELEGRAM_BOT_TOKEN', 'ADMIN_TELEGRAM_ID']
const TELEGRAM_PROD_VARS = ['TELEGRAM_REDIRECT_URI', 'TELEGRAM_WEBHOOK_SECRET']

const config = {
  port: parseInt(process.env.PORT, 10) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongoUri:
    process.env.MONGO_URI || 'mongodb://localhost:27017/portfolio',
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  frontendUrl: process.env.FRONTEND_URL,
  corsOrigins: parseCorsOrigins(
    process.env.CORS_ORIGINS ||
      process.env.CORS_ORIGIN ||
      'http://localhost:5173',
  ),
  googleClientId: process.env.GOOGLE_CLIENT_ID,
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
  adminEmail: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
  twoFactorEnabled: process.env.ENABLE_2FA === 'true',
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || '',
  telegramClientId: (process.env.TELEGRAM_CLIENT_ID || '').trim(),
  telegramClientSecret: process.env.TELEGRAM_CLIENT_SECRET || '',
  adminTelegramId: (process.env.ADMIN_TELEGRAM_ID || '').trim(),
  telegramAssistantAllowedUserId: (process.env.TELEGRAM_ASSISTANT_ALLOWED_USER_ID || '').trim(),
  telegramRedirectUri: (process.env.TELEGRAM_REDIRECT_URI || '').trim(),
  telegramWebhookSecret: process.env.TELEGRAM_WEBHOOK_SECRET || '',
  renderExternalUrl: (process.env.RENDER_EXTERNAL_URL || '').trim(),
  voiceProvider: (process.env.VOICE_PROVIDER || 'edge_tts').trim().toLowerCase(),
  edgeTtsPythonBin: (process.env.EDGE_TTS_PYTHON_BIN || 'python').trim(),
  edgeTtsTimeoutMs: parseInt(process.env.EDGE_TTS_TIMEOUT_MS, 10) || 20000,
  edgeTtsMaxRetries: parseInt(process.env.EDGE_TTS_MAX_RETRIES, 10) || 2,
  voiceMaxChars: parseInt(process.env.VOICE_MAX_CHARS, 10) || 1500,
  voiceRateLimitPerHour: parseInt(process.env.VOICE_RATE_LIMIT_PER_HOUR, 10) || 30,
  windowsVoiceWorkerMode: (process.env.WINDOWS_VOICE_WORKER_MODE || 'all').trim().toLowerCase(),
  windowsVoiceWorkerConcurrency: Math.min(3, Math.max(1, parseInt(process.env.WINDOWS_VOICE_WORKER_CONCURRENCY, 10) || 1)),
  windowsVoiceWorkerPollMs: Math.max(1000, parseInt(process.env.WINDOWS_VOICE_WORKER_POLL_MS, 10) || 5000),
}

const missing = REQUIRED_VARS.filter((name) => !process.env[name])
if (missing.length > 0) {
  console.error(
    `[config] Missing required environment variables: ${missing.join(', ')}` +
      '\n  Set them in backend/.env or in your deployment environment.' +
      '\n  See backend/.env.example for documentation.',
  )
  if (process.env.NODE_ENV === 'production') {
    process.exit(1)
  }
}

const googleMissing = GOOGLE_REQUIRED_VARS.filter((name) => !process.env[name])
if (googleMissing.length > 0) {
  console.warn(
    `[config] Google OAuth will be DISABLED. Missing: ${googleMissing.join(', ')}` +
      '\n  Set them in backend/.env or in your deployment environment to enable Google sign-in.',
  )
}

const telegramMissing = [...new Set([...TELEGRAM_AUTH_VARS, ...TELEGRAM_BOT_VARS])]
  .filter((name) => !process.env[name])
if (telegramMissing.length > 0) {
  console.warn(
    `[config] Telegram features partially disabled. Missing: ${telegramMissing.join(', ')}`,
  )
}

if (config.telegramBotToken && !config.telegramAssistantAllowedUserId) {
  console.warn(
    '[config] Telegram Personal Assistant disabled. Missing: TELEGRAM_ASSISTANT_ALLOWED_USER_ID',
  )
}

if (process.env.NODE_ENV === 'production') {
  const telegramProdMissing = TELEGRAM_PROD_VARS.filter((name) => !process.env[name])
  if (telegramProdMissing.length > 0) {
    console.warn(
      `[config] Recommended Telegram production variables missing: ${telegramProdMissing.join(', ')}`,
    )
  }
}

function parseCorsOrigins(raw) {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

module.exports = config
