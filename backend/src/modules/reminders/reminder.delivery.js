const { sendTelegramMessage, escapeTelegramHtml } = require('../../infrastructure/telegram/telegramBot.service')
const { DEFAULT_TIMEZONE, formatUtcToLocal } = require('../assistant/utils/timezone')
const { buildMorningBriefingMessage, buildEveningReportMessage } = require('./reminder.briefing')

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

async function deliverReminder(reminder) {
  let text
  if (reminder.type === 'morning_briefing') {
    text = await buildMorningBriefingMessage(reminder.telegramUserId, { timezone: reminder.timezone || DEFAULT_TIMEZONE })
  } else if (reminder.type === 'evening_report') {
    text = await buildEveningReportMessage(reminder.telegramUserId, { timezone: reminder.timezone || DEFAULT_TIMEZONE })
  } else {
    text = formatReminderDeliveryText(reminder)
  }

  const replyMarkup = buildDeliveredReminderKeyboard(reminder)
  const result = await sendTelegramMessage(text, {
    chatId: String(reminder.telegramUserId),
    ...(replyMarkup ? { replyMarkup } : {}),
  })

  if (result && result.sent) {
    return {
      delivered: true,
      messageId: result.messageId || null,
    }
  }

  const isRateLimited = result?.status === 429
  return {
    delivered: false,
    recoverable: !isPermanentDeliveryFailure(result),
    rateLimited: isRateLimited,
    retryAfterMs: isRateLimited ? 60_000 : 0,
    reason: String(result?.reason || 'delivery_failed').slice(0, 300),
    status: result?.status || null,
  }
}

module.exports = {
  formatReminderDeliveryText,
  isPermanentDeliveryFailure,
  deliverReminder,
}
