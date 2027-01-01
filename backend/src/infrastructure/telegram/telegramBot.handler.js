const crypto = require('crypto')
const mongoose = require('mongoose')
const config = require('../../infrastructure/config')
const Visit = require('../../shared/models/Visit')
const Message = require('../../shared/models/Message')
const { sendTelegramMessage, escapeTelegramHtml } = require('./telegramBot.service')
const { isAssistantCommand } = require('../../modules/assistant/assistant.commands')
const { isAuthorizedAssistantUser } = require('../../modules/assistant/assistant.middleware')
const {
  handleAssistantMessage,
  handleAssistantCallback,
} = require('../../modules/assistant/assistant.controller')

const UPDATE_ID_TTL_MS = 15 * 60 * 1000
const MAX_PROCESSED_UPDATES = 1000
const PUBLIC_HUMAN_FILTER = { page: { $not: /^\/(admin|login|dashboard)/ }, isBot: false }
const processedUpdateIds = new Map()

function pruneProcessedUpdates(now = Date.now()) {
  for (const [id, expiresAt] of processedUpdateIds.entries()) {
    if (expiresAt <= now) processedUpdateIds.delete(id)
  }
  while (processedUpdateIds.size > MAX_PROCESSED_UPDATES) {
    const oldest = processedUpdateIds.keys().next().value
    processedUpdateIds.delete(oldest)
  }
}

function isDuplicateUpdate(updateId) {
  if (updateId === undefined || updateId === null) return false
  const key = String(updateId)
  const now = Date.now()
  pruneProcessedUpdates(now)
  if (processedUpdateIds.has(key)) return true
  processedUpdateIds.set(key, now + UPDATE_ID_TTL_MS)
  return false
}

function resetProcessedUpdates() {
  processedUpdateIds.clear()
}

function constantTimeIdEquals(a, b) {
  const strA = String(a || '').trim()
  const strB = String(b || '').trim()
  if (!strA || !strB) return false
  const bufA = Buffer.from(strA, 'utf8')
  const bufB = Buffer.from(strB, 'utf8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

function isAuthorizedAdminTelegramId(telegramUserId) {
  if (!config.adminTelegramId) return false
  return constantTimeIdEquals(telegramUserId, config.adminTelegramId)
}

function formatUptime(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  const hours = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  return `${hours}h ${mins}m ${secs}s`
}

function buildCommandReply(command, { isAdmin = false, isAssistantAuthorized = false, firstName = 'there' } = {}) {
  switch (command) {
    case '/start':
      return [
        `<b>Welcome, ${escapeTelegramHtml(firstName)}!</b>`,
        'I am the Portfolio Admin Notification Bot.',
        isAdmin
          ? 'Your Telegram account is authorized as the portfolio administrator. You will receive security, login, and contact alerts here.'
          : 'This bot is configured for private notifications to the portfolio administrator.',
        '',
        'Use /help to view available commands.',
      ].join('\n')

    case '/help': {
      const lines = [
        '<b>Available Commands</b>',
        '/start — Open Desalegn\'s Portfolio Desk',
        '/help — View available bot commands',
        '/status — Portfolio website & server health status (admin only)',
        '/health — Detailed system & database health check (admin only)',
        '/visitors — Public portfolio visitor stats & recent visitors (admin only)',
        '/admin — View administrator login instructions (admin only)',
      ]
      if (isAdmin || isAssistantAuthorized) {
        lines.push(
          '',
          '<b>Personal AI Assistant Commands</b>',
          '/assistant — Open Personal AI Assistant',
          '/today — Today\'s schedule (Africa/Addis_Ababa)',
          '/week — This week\'s schedule',
          '/tasks — View all personal tasks',
          '/pending — View pending tasks',
          '/completed — View completed tasks',
          '/reminders — Open reminder dashboard',
          '/upcoming — View upcoming reminders',
          '/remind — Create a custom reminder',
          '/reminder_settings — Configure reminders & daily briefings',
          '/voice — Voice Assistant & audio delivery settings',
          '/assistant_help — Show assistant-specific help',
          '/assistant_status — Display assistant integration status',
          '/assistant_back — Return to the Portfolio Desk',
        )
      }
      return lines.join('\n')
    }

    case '/status':
    case '/health':
      if (!isAdmin) {
        return `Unauthorized: only the portfolio administrator can access ${command}.`
      }
      return [
        '<b>Portfolio Backend Status</b>',
        '<b>State:</b> Operational',
        `<b>Uptime:</b> ${escapeTelegramHtml(formatUptime(process.uptime()))}`,
        `<b>Checked:</b> ${escapeTelegramHtml(new Date().toISOString())}`,
      ].join('\n')

    case '/visitors':
      if (!isAdmin) {
        return 'Unauthorized: only the portfolio administrator can access /visitors.'
      }
      return 'Fetching public portfolio visitor analytics...'

    case '/admin':
      if (!isAdmin) {
        return 'Unauthorized: only the portfolio administrator can access /admin.'
      }
      return [
        '<b>Secure Admin Sign-In Process</b>',
        '1. Open the portfolio admin login page.',
        '2. Click <b>Continue with Telegram</b>.',
        '3. Authorize the request in Telegram (OIDC with PKCE, state, and nonce).',
        '4. The backend cryptographically verifies your Telegram ID token and checks it against your authorized admin ID before issuing an HTTP-only session.',
      ].join('\n')

    default:
      return 'Unknown command. Send /help to see the supported commands.'
  }
}

async function buildLiveStatusReply() {
  const memMb = Math.round(process.memoryUsage().rss / (1024 * 1024))
  const dbReady = mongoose.connection?.readyState === 1
  let todayVisits = null
  let unreadMessages = null

  if (dbReady) {
    try {
      const startOfToday = new Date()
      startOfToday.setHours(0, 0, 0, 0)
      ;[todayVisits, unreadMessages] = await Promise.all([
        Visit.countDocuments({ ...PUBLIC_HUMAN_FILTER, timestamp: { $gte: startOfToday } }),
        Message.countDocuments({ isRead: false }),
      ])
    } catch {
      // Keep status resilient even if a query fails
    }
  }

  return [
    '<b>Portfolio Health &amp; Status</b>',
    '<b>State:</b> Operational',
    `<b>Database:</b> ${dbReady ? 'Connected' : 'Disconnected'}`,
    `<b>Uptime:</b> ${escapeTelegramHtml(formatUptime(process.uptime()))}`,
    `<b>Memory (RSS):</b> ${memMb} MB`,
    todayVisits !== null ? `<b>Today&apos;s Human Visits:</b> ${todayVisits}` : null,
    unreadMessages !== null ? `<b>Unread Contact Messages:</b> ${unreadMessages}` : null,
    `<b>Environment:</b> ${escapeTelegramHtml(config.nodeEnv || 'development')}`,
    `<b>Checked:</b> ${escapeTelegramHtml(new Date().toISOString())}`,
  ].filter(Boolean).join('\n')
}

async function buildVisitorsReply() {
  if (mongoose.connection?.readyState !== 1) {
    return '<b>Public Portfolio Visitors</b>\nDatabase is currently disconnected. Unable to load visitor data.'
  }

  try {
    const now = new Date()
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const startOf7Days = new Date(now)
    startOf7Days.setDate(now.getDate() - 6)
    startOf7Days.setHours(0, 0, 0, 0)

    const [totalViews, uniqueIds, todayViews, weekViews, topCountries, recentVisits] = await Promise.all([
      Visit.countDocuments(PUBLIC_HUMAN_FILTER),
      Visit.distinct('visitorId', PUBLIC_HUMAN_FILTER),
      Visit.countDocuments({ ...PUBLIC_HUMAN_FILTER, timestamp: { $gte: startOfToday } }),
      Visit.countDocuments({ ...PUBLIC_HUMAN_FILTER, timestamp: { $gte: startOf7Days } }),
      Visit.aggregate([
        { $match: PUBLIC_HUMAN_FILTER },
        { $group: { _id: '$location.country', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 5 },
      ]),
      Visit.find(PUBLIC_HUMAN_FILTER).sort({ timestamp: -1 }).limit(5).lean(),
    ])

    const uniqueCount = Array.isArray(uniqueIds) ? uniqueIds.filter(Boolean).length : 0
    const countriesText = topCountries.length > 0
      ? topCountries.map((c) => `${escapeTelegramHtml(c._id || 'Unknown')} (${c.count})`).join(', ')
      : 'No data yet'

    const recentLines = recentVisits.length > 0
      ? recentVisits.map((v, i) => {
          const loc = [v.location?.city, v.location?.country].filter(Boolean).join(', ') || 'Unknown Location'
          const device = [v.deviceInfo?.browser, v.deviceInfo?.deviceType].filter(Boolean).join(' · ') || 'Unknown Device'
          const who = v.visitorName && v.visitorName !== 'Anonymous' ? ` (${escapeTelegramHtml(v.visitorName)})` : ''
          const time = v.timestamp ? new Date(v.timestamp).toISOString().slice(0, 16).replace('T', ' ') : ''
          return `${i + 1}. <b>${escapeTelegramHtml(v.page || '/')}</b>${who} — ${escapeTelegramHtml(loc)} · ${escapeTelegramHtml(device)} (${escapeTelegramHtml(time)} UTC)`
        })
      : ['No recent visits recorded yet.']

    return [
      '<b>Public Portfolio Visitors</b>',
      `<b>Total Human Views:</b> ${totalViews}`,
      `<b>Unique Visitors:</b> ${uniqueCount}`,
      `<b>Today:</b> ${todayViews} | <b>Last 7 Days:</b> ${weekViews}`,
      `<b>Top Countries:</b> ${countriesText}`,
      '',
      '<b>Recent Visitors:</b>',
      ...recentLines,
    ].join('\n')
  } catch (err) {
    console.error('[telegram-bot] buildVisitorsReply error:', err.message)
    return '<b>Public Portfolio Visitors</b>\nFailed to load visitor analytics right now.'
  }
}

async function processTelegramUpdate(update) {
  if (!update || typeof update !== 'object') {
    return { handled: false, reason: 'invalid_update' }
  }

  if (isDuplicateUpdate(update.update_id)) {
    return { handled: false, reason: 'duplicate_update', updateId: update.update_id }
  }

  if (update.callback_query) {
    try {
      return await handleAssistantCallback(update.callback_query)
    } catch (err) {
      console.error('[telegram-bot] Callback query error:', err.message)
      return { handled: true, delivery: { sent: false, reason: 'callback_error' } }
    }
  }

  const msg = update.message
  if (!msg || typeof msg.text !== 'string') {
    return { handled: false, reason: 'no_text_message' }
  }

  const chatId = msg.chat?.id
  const fromId = msg.from?.id ?? chatId
  if (!chatId || !fromId) {
    return { handled: false, reason: 'missing_chat_or_sender' }
  }

  const rawCommand = msg.text.trim().split(/\s+/)[0].toLowerCase()
  const command = rawCommand.split('@')[0]
  if (!command.startsWith('/')) {
    try {
      const assistantRes = await handleAssistantMessage(msg)
      if (assistantRes.handled) return assistantRes
    } catch (err) {
      console.error('[telegram-bot] Assistant text input error:', err.message)
      return { handled: true, delivery: { sent: false, reason: 'assistant_error' } }
    }
    return { handled: false, reason: 'not_a_command' }
  }

  if (isAssistantCommand(command)) {
    try {
      return await handleAssistantMessage(msg)
    } catch (err) {
      console.error('[telegram-bot] Assistant command error:', err.message)
      return { handled: true, command, delivery: { sent: false, reason: 'assistant_error' } }
    }
  }

  const isAdmin = isAuthorizedAdminTelegramId(fromId)
  const isAssistantAuthorized = isAuthorizedAssistantUser(fromId)
  let replyText = buildCommandReply(command, {
    isAdmin,
    isAssistantAuthorized,
    firstName: msg.from?.first_name || 'there',
  })

  if (isAdmin && (command === '/status' || command === '/health')) {
    replyText = await buildLiveStatusReply()
  } else if (isAdmin && command === '/visitors') {
    replyText = await buildVisitorsReply()
  }

  try {
    const delivery = await sendTelegramMessage(replyText, { chatId: String(chatId) })
    return { handled: true, command, isAdmin, delivery }
  } catch (err) {
    console.error('[telegram-bot] Command reply error:', err.message)
    return { handled: true, command, isAdmin, delivery: { sent: false, reason: 'delivery_error' } }
  }
}

module.exports = {
  processTelegramUpdate,
  buildCommandReply,
  isAuthorizedAdminTelegramId,
  constantTimeIdEquals,
  resetProcessedUpdates,
}
