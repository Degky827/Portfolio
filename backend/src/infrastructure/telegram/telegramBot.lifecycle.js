const axios = require('axios')
const config = require('../config')
const { processTelegramUpdate } = require('./telegramBot.handler')

const TELEGRAM_API_BASE = 'https://api.telegram.org'

const BOT_COMMANDS = [
  { command: 'start', description: "Open Desalegn's Portfolio Desk" },
  { command: 'help', description: 'View available bot commands' },
  { command: 'status', description: 'Check portfolio website & server status' },
  { command: 'health', description: 'Detailed system & database health check' },
  { command: 'visitors', description: 'View public portfolio visitor analytics' },
  { command: 'admin', description: 'View administrator login instructions' },
  { command: 'assistant', description: 'Open Personal AI Assistant' },
  { command: 'today', description: "View today's schedule" },
  { command: 'week', description: "View this week's schedule" },
  { command: 'tasks', description: 'View all personal tasks' },
  { command: 'pending', description: 'View pending tasks' },
  { command: 'completed', description: 'View completed tasks' },
  { command: 'reminders', description: 'Open reminder dashboard' },
  { command: 'upcoming', description: 'View upcoming reminders' },
  { command: 'remind', description: 'Create a custom reminder' },
  { command: 'reminder_settings', description: 'Configure reminder settings' },
  { command: 'assistant_help', description: 'View Personal Assistant commands' },
  { command: 'assistant_status', description: 'Check Personal Assistant status' },
  { command: 'assistant_back', description: 'Return to Portfolio Desk' },
  { command: 'voice', description: 'Voice Assistant & audio delivery settings' },
]

let pollingActive = false
let pollingTimer = null
let pollingOffset = 0

function resolveRuntimeWebhookUrl() {
  const explicit = String(process.env.TELEGRAM_WEBHOOK_URL || '').trim()
  if (explicit) return explicit
  const renderBase = String(config.renderExternalUrl || '').trim().replace(/\/+$/, '')
  if (renderBase.startsWith('https://')) {
    return `${renderBase}/api/telegram/webhook`
  }
  return ''
}

async function syncBotCommands(botToken) {
  try {
    await axios.post(
      `${TELEGRAM_API_BASE}/bot${botToken}/setMyCommands`,
      { commands: BOT_COMMANDS },
      { timeout: 8000 },
    )
  } catch (err) {
    console.warn('[telegram-bot] Failed to sync bot commands:', err.message)
  }
}

async function pollUpdatesLoop(botToken) {
  if (!pollingActive) return

  try {
    const { data } = await axios.get(`${TELEGRAM_API_BASE}/bot${botToken}/getUpdates`, {
      params: {
        offset: pollingOffset,
        timeout: 20,
        allowed_updates: JSON.stringify(['message', 'callback_query']),
      },
      timeout: 25000,
    })

    if (data?.ok && Array.isArray(data.result)) {
      for (const update of data.result) {
        if (typeof update.update_id === 'number') {
          pollingOffset = Math.max(pollingOffset, update.update_id + 1)
        }
        await processTelegramUpdate(update)
      }
    }
  } catch (err) {
    const status = err?.response?.status
    if (status === 409) {
      // Another instance or webhook is active; stop polling cleanly
      console.warn('[telegram-bot] Polling stopped (409 conflict with active webhook/instance).')
      pollingActive = false
      return
    }
    console.warn('[telegram-bot] Polling notice:', err.message)
  }

  if (pollingActive) {
    pollingTimer = setTimeout(() => pollUpdatesLoop(botToken), 1000)
  }
}

async function initializeTelegramBot() {
  const botToken = String(config.telegramBotToken || '').trim()
  if (!botToken) return

  await syncBotCommands(botToken)

  const webhookUrl = resolveRuntimeWebhookUrl()
  const webhookSecret = String(config.telegramWebhookSecret || '').trim()

  if (webhookUrl && webhookUrl.startsWith('https://') && webhookSecret) {
    try {
      const { data } = await axios.post(
        `${TELEGRAM_API_BASE}/bot${botToken}/setWebhook`,
        {
          url: webhookUrl,
          secret_token: webhookSecret,
          allowed_updates: ['message', 'callback_query'],
        },
        { timeout: 10000 },
      )
      if (data?.ok) {
        console.log('[telegram-bot] Webhook registered automatically.')
      }
      return
    } catch (err) {
      console.warn('[telegram-bot] Auto webhook registration failed:', err.message)
    }
  }

  // Fallback to polling if webhook URL/secret is not configured (e.g. local dev)
  if (config.nodeEnv !== 'production' || !webhookUrl || !webhookSecret) {
    try {
      await axios.post(
        `${TELEGRAM_API_BASE}/bot${botToken}/deleteWebhook`,
        { drop_pending_updates: false },
        { timeout: 8000 },
      )
      pollingActive = true
      pollUpdatesLoop(botToken)
      console.log('[telegram-bot] Started getUpdates polling fallback.')
    } catch (err) {
      console.warn('[telegram-bot] Failed to start polling fallback:', err.message)
    }
  }
}

function stopTelegramPolling() {
  pollingActive = false
  if (pollingTimer) {
    clearTimeout(pollingTimer)
    pollingTimer = null
  }
}

module.exports = {
  initializeTelegramBot,
  stopTelegramPolling,
  BOT_COMMANDS,
}
