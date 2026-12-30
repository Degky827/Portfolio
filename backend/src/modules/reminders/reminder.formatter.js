const { escapeTelegramHtml } = require('../../infrastructure/telegram/telegramBot.service')
const { DEFAULT_TIMEZONE, formatUtcToLocal } = require('../assistant/utils/timezone')

function formatReminderDashboardMessage() {
  return [
    '<b>⏰ Reminder Management</b>',
    '',
    'Create and manage personal reminders, schedule alerts, task deadlines, and delivery history in <b>Africa/Addis_Ababa</b> time.',
  ].join('\n')
}

function formatReminderListMessage({ items = [], page = 1, totalPages = 1, total = 0, title = 'REMINDERS' }) {
  const lines = [
    `<b>⏰ ${escapeTelegramHtml(title)}</b>`,
    `<i>Total: ${total} | Page ${page}/${totalPages}</i>`,
  ]
  if (items.length === 0) {
    lines.push('', 'No reminders found.')
    return lines.join('\n')
  }
  items.forEach((r, i) => {
    const tz = r.timezone || DEFAULT_TIMEZONE
    const when = formatUtcToLocal(r.nextExecutionAt || r.scheduledAt, tz, 'd MMM yyyy, h:mm a')
    lines.push('')
    lines.push(`${i + 1}. <b>${escapeTelegramHtml(r.title)}</b> [${escapeTelegramHtml(r.status)}]`)
    lines.push(`   Time: ${escapeTelegramHtml(when)} (${escapeTelegramHtml(tz)})`)
  })
  return lines.join('\n')
}

function formatReminderDetailMessage(r) {
  const tz = r.timezone || DEFAULT_TIMEZONE
  const when = formatUtcToLocal(r.nextExecutionAt || r.scheduledAt, tz, 'd MMMM yyyy, h:mm a')
  const lines = [
    `<b>🔔 ${escapeTelegramHtml(r.title)}</b>`,
    '',
    `<b>Type:</b> ${escapeTelegramHtml(r.type)}`,
    `<b>Status:</b> ${escapeTelegramHtml(r.status)}`,
    `<b>Scheduled:</b> ${escapeTelegramHtml(when)} (${escapeTelegramHtml(tz)})`,
    `<b>Advance Notice:</b> ${r.advanceMinutes || 0} minute(s) before`,
    `<b>Repeat:</b> ${escapeTelegramHtml(r.recurrence?.type || 'none')}`,
  ]
  if (r.description) {
    lines.push(`<b>Description:</b> ${escapeTelegramHtml(r.description)}`)
  }
  return lines.join('\n')
}

function formatReminderReviewMessage(draft) {
  const advList = Array.isArray(draft.advanceMinutesList) && draft.advanceMinutesList.length > 0
    ? draft.advanceMinutesList.map((m) => (m === 0 ? 'At time' : `${m}m before`)).join(', ')
    : `${draft.advanceMinutes || 0}m before`

  return [
    '<b>Review New Reminder</b>',
    '',
    `<b>Title:</b> ${escapeTelegramHtml(draft.title)}`,
    `<b>Source:</b> ${escapeTelegramHtml(draft.source || 'custom')}`,
    draft.dateStr ? `<b>Date:</b> ${escapeTelegramHtml(draft.dateStr)}` : null,
    draft.timeStr ? `<b>Time:</b> ${escapeTelegramHtml(draft.timeStr)} (Africa/Addis_Ababa)` : null,
    `<b>Advance Notice:</b> ${escapeTelegramHtml(advList)}`,
    `<b>Repeat:</b> ${escapeTelegramHtml(draft.recurrenceType || 'none')}`,
  ].filter(Boolean).join('\n')
}

function formatReminderHistoryMessage({ items = [], page = 1, totalPages = 1, total = 0, filter = 'delivered' }) {
  const lines = [
    `<b>📜 Reminder History (${escapeTelegramHtml(filter.toUpperCase())})</b>`,
    `<i>Total: ${total} | Page ${page}/${totalPages}</i>`,
  ]
  if (items.length === 0) {
    lines.push('', `No ${escapeTelegramHtml(filter)} reminder records found.`)
    return lines.join('\n')
  }
  items.forEach((item, i) => {
    lines.push('')
    lines.push(`${i + 1}. <b>${escapeTelegramHtml(item.title)}</b> (${escapeTelegramHtml(item.status)})`)
    lines.push(`   Scheduled: ${escapeTelegramHtml(item.scheduledForLocal)}`)
    if (item.deliveredAtLocal) {
      lines.push(`   Delivered: ${escapeTelegramHtml(item.deliveredAtLocal)}`)
    }
    if (item.lastError) {
      lines.push(`   Note: ${escapeTelegramHtml(item.lastError)}`)
    }
  })
  return lines.join('\n')
}

function formatReminderSettingsMessage(settings) {
  return [
    '<b>⚙️ Reminder Settings</b>',
    '',
    `<b>Notifications:</b> ${settings?.notificationsEnabled ? 'Enabled' : 'Disabled'}`,
    `<b>Default Snooze:</b> ${settings?.defaultSnoozeMinutes || 15} minutes (Max: ${settings?.maxSnoozesPerReminder || 5})`,
    `<b>Morning Briefing:</b> ${settings?.dailyBriefingEnabled ? 'Enabled' : 'Disabled'} at ${escapeTelegramHtml(settings?.morningBriefingTime || '07:00')}`,
    `<b>Evening Report:</b> ${settings?.eveningReportEnabled ? 'Enabled' : 'Disabled'} at ${escapeTelegramHtml(settings?.eveningReportTime || '20:00')}`,
    `<b>Quiet Hours:</b> ${settings?.quietHoursEnabled ? 'Enabled' : 'Disabled'} (${escapeTelegramHtml(settings?.quietHoursStart || '22:00')} – ${escapeTelegramHtml(settings?.quietHoursEnd || '07:00')})`,
    `<b>Important Bypass Quiet:</b> ${settings?.quietHoursBypassImportant ? 'Enabled' : 'Disabled'}`,
    `<b>Timezone:</b> ${escapeTelegramHtml(settings?.timezone || DEFAULT_TIMEZONE)}`,
  ].join('\n')
}

module.exports = {
  formatReminderDashboardMessage,
  formatReminderListMessage,
  formatReminderDetailMessage,
  formatReminderReviewMessage,
  formatReminderHistoryMessage,
  formatReminderSettingsMessage,
}
