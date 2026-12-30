#!/usr/bin/env node

const path = require('path')
const axios = require('axios')

if (process.env.NODE_ENV !== 'production') {
  require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') })
}

const DEFAULT_WEBHOOK_BASE_URL = 'https://portfolio-backend-lgvk.onrender.com'
const TELEGRAM_API_BASE = 'https://api.telegram.org'

function sanitizeTelegramText(raw) {
  return String(raw || '')
    .replace(/bot[0-9]+:[A-Za-z0-9_-]+/gi, 'bot[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
}

function resolveWebhookUrl(env = process.env) {
  const explicit = String(env.TELEGRAM_WEBHOOK_URL || '').trim()
  if (explicit) return explicit

  const renderBase = String(env.RENDER_EXTERNAL_URL || '').trim().replace(/\/+$/, '')
  const base = renderBase || DEFAULT_WEBHOOK_BASE_URL
  return `${base}/api/telegram/webhook`
}

function validateWebhookUrl(webhookUrl) {
  let parsed
  try {
    parsed = new URL(webhookUrl)
  } catch {
    throw new Error('TELEGRAM_WEBHOOK_URL must be a valid URL.')
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Telegram requires an HTTPS webhook URL.')
  }
  return parsed.toString()
}

async function getWebhookInfo({ env = process.env, httpClient = axios } = {}) {
  const botToken = String(env.TELEGRAM_BOT_TOKEN || '').trim()
  if (!botToken) {
    throw new Error('Missing required environment variable: TELEGRAM_BOT_TOKEN')
  }

  try {
    const { data } = await httpClient.get(`${TELEGRAM_API_BASE}/bot${botToken}/getWebhookInfo`, {
      timeout: 10000,
    })
    if (!data?.ok) {
      throw new Error(sanitizeTelegramText(data?.description || 'Telegram getWebhookInfo rejected request.'))
    }
    const info = data.result || {}
    return {
      ok: true,
      url: info.url || '',
      hasCustomCertificate: Boolean(info.has_custom_certificate),
      pendingUpdateCount: Number(info.pending_update_count || 0),
      lastErrorDate: info.last_error_date ? new Date(info.last_error_date * 1000).toISOString() : null,
      lastErrorMessage: info.last_error_message ? sanitizeTelegramText(info.last_error_message) : null,
      maxConnections: info.max_connections || null,
      allowedUpdates: Array.isArray(info.allowed_updates) ? info.allowed_updates : [],
    }
  } catch (err) {
    const desc = err?.response?.data?.description || err.message || 'Request failed'
    throw new Error(sanitizeTelegramText(desc))
  }
}

async function registerWebhook({ env = process.env, httpClient = axios, dropPendingUpdates = false } = {}) {
  const botToken = String(env.TELEGRAM_BOT_TOKEN || '').trim()
  const webhookSecret = String(env.TELEGRAM_WEBHOOK_SECRET || '').trim()
  const missing = []
  if (!botToken) missing.push('TELEGRAM_BOT_TOKEN')
  if (!webhookSecret) missing.push('TELEGRAM_WEBHOOK_SECRET')
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`)
  }

  const webhookUrl = validateWebhookUrl(resolveWebhookUrl(env))

  try {
    const { data } = await httpClient.post(
      `${TELEGRAM_API_BASE}/bot${botToken}/setWebhook`,
      {
        url: webhookUrl,
        secret_token: webhookSecret,
        allowed_updates: ['message', 'callback_query'],
        drop_pending_updates: Boolean(dropPendingUpdates),
      },
      { timeout: 10000 },
    )

    if (!data?.ok) {
      throw new Error(sanitizeTelegramText(data?.description || 'Telegram setWebhook rejected request.'))
    }

    return {
      ok: true,
      webhookUrl,
      secretConfigured: true,
      description: sanitizeTelegramText(data.description || 'Webhook registered successfully.'),
    }
  } catch (err) {
    const desc = err?.response?.data?.description || err.message || 'Request failed'
    throw new Error(sanitizeTelegramText(desc))
  }
}

async function runCli(argv = process.argv.slice(2)) {
  const isInfo = argv.includes('--info')
  const dropPendingUpdates = argv.includes('--drop-pending')

  try {
    if (isInfo) {
      const info = await getWebhookInfo()
      console.log(JSON.stringify(info, null, 2))
      return 0
    }

    const result = await registerWebhook({ dropPendingUpdates })
    console.log(JSON.stringify(result, null, 2))
    return 0
  } catch (err) {
    console.error(`[telegram-webhook] ${sanitizeTelegramText(err.message)}`)
    return 1
  }
}

if (require.main === module) {
  runCli().then((code) => process.exit(code))
}

module.exports = {
  DEFAULT_WEBHOOK_BASE_URL,
  sanitizeTelegramText,
  resolveWebhookUrl,
  validateWebhookUrl,
  getWebhookInfo,
  registerWebhook,
  runCli,
}
