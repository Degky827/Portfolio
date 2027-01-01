const axios = require('axios')
const config = require('../../infrastructure/config')

const TELEGRAM_API_BASE = 'https://api.telegram.org'
const DEFAULT_TIMEOUT_MS = 5000
const MAX_RETRIES = 2

function escapeTelegramHtml(value) {
  return String(value ?? '').replace(/[&<>]/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
  })[ch])
}

function formatTimestamp(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date)
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString()
}

function getBotCredentials(chatIdOverride) {
  const token = config.telegramBotToken
  const chatId = String(chatIdOverride || config.adminTelegramId || '').trim()
  const missing = []
  if (!token) missing.push('TELEGRAM_BOT_TOKEN')
  if (!chatId) missing.push('ADMIN_TELEGRAM_ID')
  return { token, chatId, missing }
}

function isRetryableError(err) {
  const status = err?.response?.status
  if (status === 429 || (status >= 500 && status < 600)) return true
  const code = err?.code
  return ['ECONNABORTED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN'].includes(code)
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function callTelegramApi(method, payload, { chatId } = {}) {
  const { token, chatId: resolvedChatId, missing } = getBotCredentials(chatId)
  if (missing.length > 0 && method !== 'answerCallbackQuery') {
    console.warn(`[telegram-bot] Notification skipped. Missing env: ${missing.join(', ')}`)
    return { sent: false, reason: 'missing_configuration', missing }
  }
  if (!token) {
    console.warn('[telegram-bot] API call skipped. Missing env: TELEGRAM_BOT_TOKEN')
    return { sent: false, reason: 'missing_configuration', missing: ['TELEGRAM_BOT_TOKEN'] }
  }

  const endpoint = `${TELEGRAM_API_BASE}/bot${token}/${method}`
  const body = method === 'answerCallbackQuery'
    ? payload
    : { chat_id: resolvedChatId, ...payload }

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      const response = await axios.post(endpoint, body, { timeout: DEFAULT_TIMEOUT_MS })
      if (response?.data?.ok) {
        return { sent: true, messageId: response.data.result?.message_id || null }
      }
      return { sent: false, reason: response?.data?.description || 'telegram_api_rejected' }
    } catch (err) {
      const status = err?.response?.status
      const description = err?.response?.data?.description || err?.message || 'request_failed'

      if (method === 'editMessageText' && status === 400 && /message is not modified/i.test(description)) {
        return { sent: true, notModified: true }
      }

      const retryable = attempt < MAX_RETRIES && isRetryableError(err)
      if (retryable) {
        const retryAfterSec = Number(err?.response?.data?.parameters?.retry_after || 0)
        const delayMs = retryAfterSec > 0 ? Math.min(retryAfterSec * 1000, 1500) : 250 * (attempt + 1)
        await sleep(delayMs)
        continue
      }

      // Note: never log endpoint URL containing bot token
      if (status === 403 || /chat not found|bot was blocked/i.test(description)) {
        console.warn('[telegram-bot] Cannot message admin yet — administrator must start the bot with /start.')
      } else {
        console.error(`[telegram-bot] Failed to call ${method}:`, { status: status || null, reason: description })
      }
      return { sent: false, status: status || null, reason: description }
    }
  }

  return { sent: false, reason: 'max_retries_exceeded' }
}

async function sendTelegramMessage(text, { chatId, parseMode = 'HTML', disableWebPagePreview = true, replyMarkup } = {}) {
  const payload = {
    text: String(text || '').slice(0, 4096),
    parse_mode: parseMode,
    disable_web_page_preview: disableWebPagePreview,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  }
  return callTelegramApi('sendMessage', payload, { chatId })
}

async function editTelegramMessage(chatId, messageId, text, { parseMode = 'HTML', disableWebPagePreview = true, replyMarkup } = {}) {
  const payload = {
    message_id: messageId,
    text: String(text || '').slice(0, 4096),
    parse_mode: parseMode,
    disable_web_page_preview: disableWebPagePreview,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  }
  return callTelegramApi('editMessageText', payload, { chatId })
}

async function answerTelegramCallbackQuery(callbackQueryId, { text, showAlert = false } = {}) {
  const payload = {
    callback_query_id: String(callbackQueryId || ''),
    ...(text ? { text: String(text).slice(0, 200) } : {}),
    ...(showAlert ? { show_alert: true } : {}),
  }
  return callTelegramApi('answerCallbackQuery', payload)
}

const SUPPORTED_VOICE_EXTENSIONS = new Set(['.ogg', '.mp3', '.m4a'])

async function sendTelegramVoice({
  chatId,
  audioBuffer,
  filename = 'voice.ogg',
  mimeType = 'audio/ogg',
  caption,
  parseMode = 'HTML',
  replyMarkup,
} = {}) {
  const { token, chatId: resolvedChatId, missing } = getBotCredentials(chatId)
  if (missing.length > 0) {
    console.warn(`[telegram-bot] Voice send skipped. Missing env: ${missing.join(', ')}`)
    return { sent: false, reason: 'missing_configuration', missing }
  }
  if (!Buffer.isBuffer(audioBuffer) || audioBuffer.length === 0) {
    return { sent: false, reason: 'invalid_audio_buffer' }
  }
  const extMatch = /\.([a-z0-9]+)$/i.exec(String(filename || ''))
  const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : ''
  if (!SUPPORTED_VOICE_EXTENSIONS.has(ext)) {
    return { sent: false, reason: 'unsupported_voice_format' }
  }

  const endpoint = `${TELEGRAM_API_BASE}/bot${token}/sendVoice`

  for (let attempt = 0; attempt <= 1; attempt += 1) {
    const form = new FormData()
    form.append('chat_id', resolvedChatId)
    form.append('voice', new Blob([audioBuffer], { type: mimeType }), filename)
    if (caption) {
      form.append('caption', String(caption).slice(0, 1024))
      form.append('parse_mode', parseMode)
    }
    if (replyMarkup) {
      form.append('reply_markup', JSON.stringify(replyMarkup))
    }

    try {
      const response = await axios.post(endpoint, form, { timeout: 15000 })
      const resultObj = response?.data?.result
      if (response?.data?.ok === true && resultObj && typeof resultObj.message_id === 'number') {
        return { sent: true, confirmed: true, messageId: resultObj.message_id }
      }
      return { sent: false, confirmed: false, reason: response?.data?.description || 'telegram_api_unconfirmed' }
    } catch (err) {
      const status = err?.response?.status
      const description = err?.response?.data?.description || err?.message || 'request_failed'
      const retryAfterSec = Number(err?.response?.data?.parameters?.retry_after || 0)

      if (attempt < 1 && status !== 429 && isRetryableError(err)) {
        await sleep(400)
        continue
      }

      console.error('[telegram-bot] Failed to call sendVoice:', { status: status || null, reason: description })
      return {
        sent: false,
        confirmed: false,
        status: status || null,
        ...(retryAfterSec > 0 ? { retryAfterMs: retryAfterSec * 1000 } : {}),
        reason: description,
      }
    }
  }
}

function isProjectInquirySubmission({ subject = '', message = '' } = {}) {
  return /\b(project|hire|hiring|freelance|proposal|quote|build|website|web app|mobile app|collaboration|partnership|inquiry|budget|timeline)\b/i.test(
    `${subject} ${message}`,
  )
}

async function notifyContactSubmission({ name = 'Visitor', subject = '', message = '', createdAt, isProjectInquiry } = {}) {
  const projectInquiry = typeof isProjectInquiry === 'boolean'
    ? isProjectInquiry
    : isProjectInquirySubmission({ subject, message })
  const eventType = projectInquiry ? 'PROJECT_INQUIRY' : 'CONTACT_SUBMISSION'
  const header = projectInquiry ? 'New Project Inquiry' : 'New Contact Form Submission'
  const preview = String(message || '').trim().slice(0, 350)
  const lines = [
    `<b>${header}</b>`,
    `<b>Event:</b> <code>${eventType}</code>`,
    `<b>From:</b> ${escapeTelegramHtml(name)}`,
    subject ? `<b>Subject:</b> ${escapeTelegramHtml(subject)}` : null,
    preview ? `<b>Message:</b> ${escapeTelegramHtml(preview)}${String(message || '').length > 350 ? '...' : ''}` : null,
    `<b>Time:</b> ${escapeTelegramHtml(formatTimestamp(createdAt))}`,
  ].filter(Boolean)

  return sendTelegramMessage(lines.join('\n'))
}

async function notifyProjectInquiry(details) {
  return notifyContactSubmission({ ...details, isProjectInquiry: true })
}

async function notifyAdminLogin({ method = 'unknown', displayName = '', telegramUsername = '', ipAddress = '', timestamp } = {}) {
  const lines = [
    '<b>Admin Sign-In</b>',
    '<b>Event:</b> <code>ADMIN_LOGIN_SUCCESS</code>',
    `<b>Method:</b> ${escapeTelegramHtml(String(method).toUpperCase())}`,
    displayName ? `<b>Admin:</b> ${escapeTelegramHtml(displayName)}` : null,
    telegramUsername ? `<b>Telegram:</b> @${escapeTelegramHtml(String(telegramUsername).replace(/^@/, ''))}` : null,
    ipAddress ? `<b>IP:</b> <code>${escapeTelegramHtml(ipAddress)}</code>` : null,
    `<b>Time:</b> ${escapeTelegramHtml(formatTimestamp(timestamp))}`,
  ].filter(Boolean)

  return sendTelegramMessage(lines.join('\n'))
}

async function notifyUnauthorizedTelegramAttempt({ telegramId = '', username = '', name = '', reason = 'unauthorized_telegram_id', ipAddress = '', timestamp } = {}) {
  const lines = [
    '<b>Security Alert: Unauthorized Telegram Login</b>',
    '<b>Event:</b> <code>UNAUTHORIZED_TELEGRAM_LOGIN</code>',
    `<b>Reason:</b> ${escapeTelegramHtml(reason)}`,
    telegramId ? `<b>Telegram ID:</b> <code>${escapeTelegramHtml(telegramId)}</code>` : null,
    username ? `<b>Username:</b> @${escapeTelegramHtml(String(username).replace(/^@/, ''))}` : null,
    name ? `<b>Name:</b> ${escapeTelegramHtml(name)}` : null,
    ipAddress ? `<b>IP:</b> <code>${escapeTelegramHtml(ipAddress)}</code>` : null,
    `<b>Time:</b> ${escapeTelegramHtml(formatTimestamp(timestamp))}`,
  ].filter(Boolean)

  return sendTelegramMessage(lines.join('\n'))
}

function sanitizeErrorSummary(raw) {
  return String(raw || 'Unexpected backend error')
    .replace(/bot[0-9]+:[A-Za-z0-9_-]+/gi, '[REDACTED_BOT_TOKEN]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .slice(0, 300)
}

async function notifyBackendError({ source = 'backend', message = '', statusCode, path = '', timestamp } = {}) {
  const lines = [
    '<b>Backend Error Alert</b>',
    '<b>Event:</b> <code>BACKEND_ERROR</code>',
    `<b>Source:</b> ${escapeTelegramHtml(source)}`,
    statusCode ? `<b>Status:</b> ${escapeTelegramHtml(statusCode)}` : null,
    path ? `<b>Path:</b> <code>${escapeTelegramHtml(path)}</code>` : null,
    message ? `<b>Detail:</b> ${escapeTelegramHtml(sanitizeErrorSummary(message))}` : null,
    `<b>Time:</b> ${escapeTelegramHtml(formatTimestamp(timestamp))}`,
  ].filter(Boolean)

  return sendTelegramMessage(lines.join('\n'))
}

async function notifyPortfolioVisit({
  visitorName = 'Anonymous',
  visitorType = 'new',
  page = '/',
  location = null,
  deviceInfo = null,
  discoveryChannel = '',
  ipAddress = '',
  timestamp,
} = {}) {
  const header = visitorType === 'returning' ? 'Returning Portfolio Visitor' : 'New Portfolio Visitor'
  const locText = [location?.city, location?.region, location?.country].filter(Boolean).join(', ') || 'Unknown Location'
  const deviceText = [deviceInfo?.deviceType, deviceInfo?.browser, deviceInfo?.os].filter(Boolean).join(' · ') || 'Unknown Device'
  const whoText = `${visitorName || 'Anonymous'} (${visitorType === 'returning' ? 'Returning' : 'New'})`

  const lines = [
    `<b>${header}</b>`,
    '<b>Event:</b> <code>PORTFOLIO_VISIT</code>',
    `<b>Who:</b> ${escapeTelegramHtml(whoText)}`,
    `<b>Device:</b> ${escapeTelegramHtml(deviceText)}`,
    `<b>Where:</b> ${escapeTelegramHtml(locText)}${ipAddress ? ` (<code>${escapeTelegramHtml(ipAddress)}</code>)` : ''}`,
    discoveryChannel ? `<b>Source:</b> ${escapeTelegramHtml(discoveryChannel)}` : null,
    `<b>What Viewed:</b> <code>${escapeTelegramHtml(page || '/')}</code>`,
    `<b>Time:</b> ${escapeTelegramHtml(formatTimestamp(timestamp))}`,
  ].filter(Boolean)

  return sendTelegramMessage(lines.join('\n'))
}

module.exports = {
  sendTelegramMessage,
  editTelegramMessage,
  answerTelegramCallbackQuery,
  sendTelegramVoice,
  notifyContactSubmission,
  notifyProjectInquiry,
  notifyAdminLogin,
  notifyUnauthorizedTelegramAttempt,
  notifyBackendError,
  notifyPortfolioVisit,
  isProjectInquirySubmission,
  escapeTelegramHtml,
}
