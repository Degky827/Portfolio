const crypto = require('crypto')
const config = require('../../infrastructure/config')
const { sendTelegramMessage, escapeTelegramHtml } = require('./telegramBot.service')

const UPDATE_ID_TTL_MS = 15 * 60 * 1000
const MAX_PROCESSED_UPDATES = 1000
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

function buildCommandReply(command, { isAdmin = false, firstName = 'there' } = {}) {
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

    case '/help':
      return [
        '<b>Available Commands</b>',
        '/start — Welcome message and bot introduction',
        '/help — Display available commands',
        '/status — Portfolio backend status (admin only)',
        '/admin — Secure admin login instructions (admin only)',
      ].join('\n')

    case '/status':
      if (!isAdmin) {
        return 'Unauthorized: only the portfolio administrator can access /status.'
      }
      return [
        '<b>Portfolio Backend Status</b>',
        '<b>State:</b> Operational',
        `<b>Uptime:</b> ${escapeTelegramHtml(formatUptime(process.uptime()))}`,
        `<b>Checked:</b> ${escapeTelegramHtml(new Date().toISOString())}`,
      ].join('\n')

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

async function processTelegramUpdate(update) {
  if (!update || typeof update !== 'object') {
    return { handled: false, reason: 'invalid_update' }
  }

  if (isDuplicateUpdate(update.update_id)) {
    return { handled: false, reason: 'duplicate_update', updateId: update.update_id }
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
    return { handled: false, reason: 'not_a_command' }
  }

  const isAdmin = isAuthorizedAdminTelegramId(fromId)
  const replyText = buildCommandReply(command, {
    isAdmin,
    firstName: msg.from?.first_name || 'there',
  })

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
