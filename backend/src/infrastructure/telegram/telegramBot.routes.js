const crypto = require('crypto')
const express = require('express')
const rateLimit = require('express-rate-limit')
const config = require('../config')
const { processTelegramUpdate } = require('./telegramBot.handler')

const router = express.Router()

const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  message: { success: false, message: 'Too many webhook requests.' },
  standardHeaders: true,
  legacyHeaders: false,
})

function verifyWebhookSecret(req) {
  if (!config.telegramWebhookSecret) {
    return config.nodeEnv !== 'production'
  }
  const provided = req.headers['x-telegram-bot-api-secret-token']
  if (typeof provided !== 'string' || !provided) return false
  const bufA = Buffer.from(provided, 'utf8')
  const bufB = Buffer.from(config.telegramWebhookSecret, 'utf8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

async function handleWebhook(req, res) {
  if (config.nodeEnv === 'production' && !config.telegramWebhookSecret) {
    console.error('[telegram-webhook] TELEGRAM_WEBHOOK_SECRET is not configured in production.')
    return res.status(503).json({ success: false, message: 'Telegram webhook secret is not configured.' })
  }

  if (!verifyWebhookSecret(req)) {
    return res.status(403).json({ success: false, message: 'Invalid webhook secret token.' })
  }

  try {
    await processTelegramUpdate(req.body)
  } catch (error) {
    console.error('[telegram-webhook] Update processing failed:', error.message)
  }

  return res.status(200).json({ ok: true })
}

router.post('/webhook', webhookLimiter, handleWebhook)

module.exports = router
module.exports.handleWebhook = handleWebhook
module.exports.verifyWebhookSecret = verifyWebhookSecret
