const { sendTelegramMessage, escapeTelegramHtml } = require('../../infrastructure/telegram/telegramBot.service')
const config = require('../../infrastructure/config')
const { isDbConnected } = require('../assistant/assistant.repository')
const AssistantSettings = require('../assistant/models/AssistantSettings')
const { DEFAULT_TIMEZONE, formatUtcToLocal } = require('../assistant/utils/timezone')
const { buildMorningBriefingMessage, buildEveningReportMessage } = require('./reminder.briefing')
const { isVoiceDeliveryEnabledForReminder } = require('./reminder.scheduler')
const { stripHtmlForSpeech } = require('../voice/voice.formatter')
const { deliverVoiceNote } = require('../voice/voice.telegram')

function buildDeliveredReminderKeyboard(reminder) {
  if (reminder.type === 'morning_briefing' || reminder.type === 'evening_report') {
    return undefined
  }
  const id = String(reminder._id || reminder.id)
  return {
    inline_keyboard: [
      [
        { text: '💤 5m', callback_data: `ast:rem:snz:${id}:5` },
        { text: '💤 15m', callback_data: `ast:rem:snz:${id}:15` },
        { text: '💤 30m', callback_data: `ast:rem:snz:${id}:30` },
        { text: '💤 1h', callback_data: `ast:rem:snz:${id}:60` },
      ],
      [
        { text: '✅ Mark as Done', callback_data: `ast:rem:done:${id}` },
      ],
    ],
  }
}

function formatAdvancePhrase(advanceMinutes) {
  const mins = Number(advanceMinutes) || 0
  if (mins <= 0) return 'now'
  if (mins === 60) return 'in 1 hour'
  return `in ${mins} minutes`
}

function formatReminderDeliveryText(reminder) {
  const tz = reminder.timezone || DEFAULT_TIMEZONE
  const eventTimeUtc = reminder.advanceMinutes > 0
    ? new Date(new Date(reminder.scheduledAt).getTime() + reminder.advanceMinutes * 60_000)
    : new Date(reminder.nextExecutionAt || reminder.scheduledAt)
  const dateStr = formatUtcToLocal(eventTimeUtc, tz, 'd MMMM yyyy')
  const timeStr = formatUtcToLocal(eventTimeUtc, tz, 'h:mm a')
  const cleanTitle = String(reminder.title || '').replace(/^(Upcoming:\s*|Task Due:\s*)/i, '')

  if (reminder.type === 'schedule_reminder') {
    const lines = [
      '<b>📅 PERSONAL REMINDER</b>',
      '',
      `<b>${escapeTelegramHtml(cleanTitle)}</b>`,
      '',
      `Your scheduled event starts ${escapeTelegramHtml(formatAdvancePhrase(reminder.advanceMinutes))}.`,
      '',
      `<b>Date:</b> ${escapeTelegramHtml(dateStr)}`,
      `<b>Time:</b> ${escapeTelegramHtml(timeStr)} (${escapeTelegramHtml(tz)})`,
    ]
    if (reminder.description) {
      lines.push(`<b>Details:</b> ${escapeTelegramHtml(reminder.description)}`)
    }
    lines.push('', '<i>Source: My Schedule</i>')
    return lines.join('\n')
  }

  if (reminder.type === 'task_deadline') {
    const lines = [
      '<b>✅ TASK DEADLINE REMINDER</b>',
      '',
      `<b>${escapeTelegramHtml(cleanTitle)}</b>`,
      '',
      reminder.advanceMinutes > 0
        ? `This task is due ${escapeTelegramHtml(formatAdvancePhrase(reminder.advanceMinutes))}.`
        : 'This task deadline is due now.',
      '',
      `<b>Due Date:</b> ${escapeTelegramHtml(dateStr)}`,
      `<b>Time:</b> ${escapeTelegramHtml(timeStr)} (${escapeTelegramHtml(tz)})`,
    ]
    if (reminder.description) {
      lines.push(`<b>Notes:</b> ${escapeTelegramHtml(reminder.description)}`)
    }
    lines.push('', '<i>Source: My Tasks</i>')
    return lines.join('\n')
  }

  const headerMap = {
    morning_briefing: '☀️ MORNING BRIEFING',
    evening_report: '🌙 EVENING PRODUCTIVITY REPORT',
    recurring: '🔁 RECURRING REMINDER',
    custom: '🔔 PERSONAL REMINDER',
  }

  const lines = [
    `<b>${escapeTelegramHtml(headerMap[reminder.type] || '🔔 PERSONAL REMINDER')}</b>`,
    '',
    `<b>${escapeTelegramHtml(reminder.title)}</b>`,
    '',
    `<b>Date:</b> ${escapeTelegramHtml(dateStr)}`,
    `<b>Time:</b> ${escapeTelegramHtml(timeStr)} (${escapeTelegramHtml(tz)})`,
  ]
  if (reminder.description) {
    lines.push(`<b>Details:</b> ${escapeTelegramHtml(reminder.description)}`)
  }
  return lines.join('\n')
}

function isPermanentDeliveryFailure(result) {
  if (!result) return false
  if (result.reason === 'missing_configuration') return true
  if (result.status === 400 || result.status === 403 || result.status === 404) return true
  if (/chat not found|bot was blocked|user is deactivated/i.test(String(result.reason || ''))) return true
  return false
}

function prepareVoiceSpeechText(reminder, htmlMessage) {
  const normalizedHtml = String(htmlMessage || '')
    .replace(/<br\s*\/?>/gi, '. ')
    .replace(/\n+/g, '. ')
    .replace(/•/g, '. ')
  let plain = stripHtmlForSpeech(normalizedHtml)
    // Strip common decorative emojis that Edge TTS reads awkwardly while keeping Latin, Ethiopic, digits, punctuation
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s*\.\s*\.\s*/g, '. ')
    .replace(/\s+/g, ' ')
    .trim()

  if (!plain) {
    plain = stripHtmlForSpeech(reminder?.title || 'Reminder')
  }

  const maxChars = Math.max(100, Number(config.voiceMaxChars) || 1500)
  if (plain.length > maxChars) {
    plain = `${plain.slice(0, maxChars - 3).trimEnd()}...`
  }
  return plain
}

function buildVoiceCaption(reminder, htmlMessage) {
  const text = String(htmlMessage || '').trim()
  if (text.length <= 1024) return text
  const tz = reminder.timezone || DEFAULT_TIMEZONE
  const dt = new Date(reminder.nextExecutionAt || reminder.scheduledAt || Date.now())
  const when = formatUtcToLocal(dt, tz, 'd MMM yyyy, h:mm a')
  const title = escapeTelegramHtml(reminder.title || 'Personal Assistant Update')
  return `<b>🎙️ ${title}</b>\n${escapeTelegramHtml(when)} (${escapeTelegramHtml(tz)})`.slice(0, 1024)
}

async function buildFormattedReminderContent(reminder) {
  if (reminder.type === 'morning_briefing') {
    return buildMorningBriefingMessage(reminder.telegramUserId, { timezone: reminder.timezone || DEFAULT_TIMEZONE })
  }
  if (reminder.type === 'evening_report') {
    return buildEveningReportMessage(reminder.telegramUserId, { timezone: reminder.timezone || DEFAULT_TIMEZONE })
  }
  return formatReminderDeliveryText(reminder)
}

async function deliverTextMessageForReminder(reminder, text, { channel = 'text', fallbackUsed = false, ttsErrorCode = null } = {}) {
  const replyMarkup = buildDeliveredReminderKeyboard(reminder)
  const result = await sendTelegramMessage(text, {
    chatId: String(reminder.telegramUserId),
    ...(replyMarkup ? { replyMarkup } : {}),
  })

  if (result && result.sent) {
    return {
      delivered: true,
      channel,
      fallbackUsed,
      ...(ttsErrorCode ? { ttsErrorCode } : {}),
      messageId: result.messageId || null,
    }
  }

  const isRateLimited = result?.status === 429
  return {
    delivered: false,
    channel,
    fallbackUsed,
    recoverable: !isPermanentDeliveryFailure(result),
    rateLimited: isRateLimited,
    retryAfterMs: isRateLimited ? 60_000 : 0,
    reason: String(result?.reason || 'delivery_failed').slice(0, 300),
    status: result?.status || null,
  }
}

async function deliverReminder(reminder) {
  const text = await buildFormattedReminderContent(reminder)
  return deliverTextMessageForReminder(reminder, text, { channel: 'text', fallbackUsed: false })
}

async function deliverReminderWithVoicePolicy(
  reminder,
  { settings = null, isFinalAttempt = false, forceText = false, voiceDeliverFn = deliverVoiceNote } = {},
) {
  let resolvedSettings = settings
  if (!resolvedSettings && isDbConnected() && reminder?.telegramUserId) {
    resolvedSettings = await AssistantSettings.findOne({ telegramUserId: String(reminder.telegramUserId) }).lean()
  }

  const isVoiceTest = reminder?.type === 'voice_test'
  const testLanguage = reminder?.voiceTest?.language || resolvedSettings?.voiceAnnouncementLanguage || resolvedSettings?.voiceLanguage || 'en'
  const testSpeechText = String(reminder?.voiceTest?.text || '').trim() || 'Your Personal AI Assistant voice test is active.'
  const htmlMessage = isVoiceTest
    ? `<b>🔊 Voice Test Fallback</b> (${escapeTelegramHtml(testLanguage)})\n\n${escapeTelegramHtml(testSpeechText)}`
    : await buildFormattedReminderContent(reminder)
  const voiceAllowed = isVoiceTest
    ? !forceText
    : (!forceText && isVoiceDeliveryEnabledForReminder(reminder, resolvedSettings))

  if (!voiceAllowed) {
    return deliverTextMessageForReminder(reminder, htmlMessage, { channel: 'text', fallbackUsed: false })
  }

  const speechText = isVoiceTest ? testSpeechText : prepareVoiceSpeechText(reminder, htmlMessage)
  const caption = isVoiceTest
    ? (reminder?.voiceTest?.caption || `<b>🔊 Voice Test</b> (${escapeTelegramHtml(testLanguage)})`)
    : buildVoiceCaption(reminder, htmlMessage)
  const replyMarkup = isVoiceTest ? undefined : buildDeliveredReminderKeyboard(reminder)
  const language = isVoiceTest
    ? testLanguage
    : (resolvedSettings.voiceAnnouncementLanguage || resolvedSettings.voiceLanguage || 'en')

  try {
    const voiceResult = await voiceDeliverFn(reminder.telegramUserId, {
      text: speechText,
      language,
      englishVoiceId: resolvedSettings?.voiceEnglishId,
      amharicVoiceId: resolvedSettings?.voiceAmharicId,
      speed: resolvedSettings?.voiceSpeed,
      caption,
      replyMarkup,
    })

    if (voiceResult && voiceResult.sent) {
      return {
        delivered: true,
        channel: 'voice',
        fallbackUsed: false,
        messageId: voiceResult.messageId || null,
        voiceId: voiceResult.voiceId || null,
        language: voiceResult.language || language,
        cached: Boolean(voiceResult.cached),
      }
    }

    if (voiceResult?.authorized === false) {
      return {
        delivered: false,
        channel: 'voice',
        recoverable: false,
        reason: 'unauthorized_assistant_user',
        status: 403,
      }
    }

    const reasonStr = String(voiceResult?.reason || '')
    if (/VOICE_MESSAGES_FORBIDDEN|voice messages/i.test(reasonStr)) {
      return deliverTextMessageForReminder(reminder, htmlMessage, {
        channel: 'text_fallback',
        fallbackUsed: true,
        ttsErrorCode: 'TELEGRAM_VOICE_FORBIDDEN',
      })
    }

    if (isPermanentDeliveryFailure(voiceResult)) {
      return {
        delivered: false,
        channel: 'voice',
        recoverable: false,
        reason: reasonStr.slice(0, 300) || 'voice_delivery_permanent_failure',
        status: voiceResult?.status || null,
      }
    }

    if (isFinalAttempt) {
      return deliverTextMessageForReminder(reminder, htmlMessage, {
        channel: 'text_fallback',
        fallbackUsed: true,
        ttsErrorCode: 'TELEGRAM_VOICE_RETRY_EXHAUSTED',
      })
    }

    const isRateLimited = voiceResult?.status === 429
    return {
      delivered: false,
      channel: 'voice',
      recoverable: true,
      ttsError: true,
      rateLimited: isRateLimited,
      retryAfterMs: isRateLimited ? 60_000 : 0,
      reason: reasonStr.slice(0, 300) || 'voice_delivery_failed',
      status: voiceResult?.status || null,
    }
  } catch (err) {
    if (err?.code === 'UNAUTHORIZED_ASSISTANT_DB_ACCESS' || err?.code === 'UNAUTHORIZED_ASSISTANT_ACCESS') {
      return {
        delivered: false,
        channel: 'voice',
        recoverable: false,
        reason: 'unauthorized_assistant_user',
        status: 403,
      }
    }

    const errorCode = String(err?.code || 'TTS_ERROR')
    if (err?.recoverable && !isFinalAttempt) {
      return {
        delivered: false,
        channel: 'voice',
        recoverable: true,
        ttsError: true,
        ttsErrorCode: errorCode,
        reason: `tts_recoverable:${errorCode}`.slice(0, 300),
      }
    }

    return deliverTextMessageForReminder(reminder, htmlMessage, {
      channel: 'text_fallback',
      fallbackUsed: true,
      ttsErrorCode: errorCode,
    })
  }
}

module.exports = {
  formatReminderDeliveryText,
  prepareVoiceSpeechText,
  buildVoiceCaption,
  isPermanentDeliveryFailure,
  deliverReminder,
  deliverReminderWithVoicePolicy,
}
