const { DateTime } = require('luxon')
const { escapeTelegramHtml } = require('../../../infrastructure/telegram/telegramBot.service')
const { DEFAULT_TIMEZONE, toLocalDateTime } = require('../utils/timezone')

function formatHumanDate(dateOrStr, tz = DEFAULT_TIMEZONE) {
  const dt = typeof dateOrStr === 'string'
    ? DateTime.fromISO(dateOrStr, { zone: tz })
    : toLocalDateTime(dateOrStr, tz)
  return dt.isValid ? dt.toFormat('d MMMM yyyy') : String(dateOrStr || '')
}

function formatHumanWeekdayDate(dateStr, tz = DEFAULT_TIMEZONE) {
  const dt = DateTime.fromISO(dateStr, { zone: tz })
  return dt.isValid ? dt.toFormat('cccc, d MMMM yyyy') : dateStr
}

function formatHumanTime(utcDate, tz = DEFAULT_TIMEZONE) {
  const dt = toLocalDateTime(utcDate, tz)
  return dt.isValid ? dt.toFormat('h:mm a') : ''
}

function formatRecurrenceLabel(rec) {
  if (!rec || !rec.type || rec.type === 'none') return 'One-Time'
  const map = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' }
  return map[rec.type] || rec.type
}

function formatDashboardMessage() {
  return [
    '<b>📅 Schedule Management</b>',
    '',
    'Manage your daily, weekly, and recurring schedules in <b>Africa/Addis_Ababa</b> time.',
    '',
    'Select an action below:',
  ].join('\n')
}

function formatTodayMessage({ date, timezone = DEFAULT_TIMEZONE, occurrences = [] }) {
  const lines = [
    "<b>📅 TODAY'S SCHEDULE</b>",
    '',
    `<b>Date:</b> ${escapeTelegramHtml(formatHumanDate(date, timezone))}`,
  ]

  if (occurrences.length === 0) {
    lines.push('', 'No schedules found for today.')
    return lines.join('\n')
  }

  occurrences.forEach((occ, idx) => {
    const startStr = formatHumanTime(occ.startAt, timezone)
    const endStr = formatHumanTime(occ.endAt, timezone)
    const recBadge = occ.recurrenceType && occ.recurrenceType !== 'none'
      ? ` <i>(${escapeTelegramHtml(formatRecurrenceLabel({ type: occ.recurrenceType }))})</i>`
      : ''
    lines.push('')
    lines.push(`${idx + 1}. <b>${escapeTelegramHtml(occ.title)}</b>${recBadge}`)
    lines.push(`   Time: ${escapeTelegramHtml(startStr)} – ${escapeTelegramHtml(endStr)}`)
    if (occ.location) {
      lines.push(`   Location: ${escapeTelegramHtml(occ.location)}`)
    }
  })

  return lines.join('\n')
}

function formatWeekMessage({ weekStart, weekEnd, timezone = DEFAULT_TIMEZONE, occurrences = [] }) {
  const lines = [
    '<b>🗓️ THIS WEEK\'S SCHEDULE</b>',
    `<i>${escapeTelegramHtml(formatHumanDate(weekStart, timezone))} – ${escapeTelegramHtml(formatHumanDate(weekEnd, timezone))}</i>`,
  ]

  if (occurrences.length === 0) {
    lines.push('', 'No scheduled activities for this week.')
    return lines.join('\n')
  }

  const grouped = new Map()
  for (const occ of occurrences) {
    if (!grouped.has(occ.localDate)) grouped.set(occ.localDate, [])
    grouped.get(occ.localDate).push(occ)
  }

  for (const [dateStr, dayOccs] of grouped.entries()) {
    lines.push('')
    lines.push(`<b>${escapeTelegramHtml(formatHumanWeekdayDate(dateStr, timezone))}</b>`)
    for (const occ of dayOccs) {
      const startStr = formatHumanTime(occ.startAt, timezone)
      const endStr = formatHumanTime(occ.endAt, timezone)
      const recTag = occ.recurrenceType && occ.recurrenceType !== 'none'
        ? ` [${escapeTelegramHtml(formatRecurrenceLabel({ type: occ.recurrenceType }))}]`
        : ''
      const locTag = occ.location ? ` · ${escapeTelegramHtml(occ.location)}` : ''
      lines.push(`• ${escapeTelegramHtml(startStr)} – ${escapeTelegramHtml(endStr)}: <b>${escapeTelegramHtml(occ.title)}</b>${recTag}${locTag}`)
    }
  }

  return lines.join('\n').slice(0, 4000)
}

function formatScheduleListMessage({ items = [], page = 1, totalPages = 1, total = 0, filterLabel = 'All' }) {
  const lines = [
    '<b>📋 Schedules</b>',
    `<i>Filter: ${escapeTelegramHtml(filterLabel)} | Total: ${total} | Page ${page}/${totalPages}</i>`,
  ]

  if (items.length === 0) {
    lines.push('', 'No schedules match this filter.')
    return lines.join('\n')
  }

  lines.push('', 'Select a schedule below to view, edit, or delete:')
  return lines.join('\n')
}

function formatScheduleDetailMessage(schedule) {
  const tz = schedule.timezone || DEFAULT_TIMEZONE
  const lines = [
    `<b>📌 ${escapeTelegramHtml(schedule.title)}</b>`,
    '',
    `<b>Date:</b> ${escapeTelegramHtml(formatHumanDate(schedule.startAt, tz))}`,
    `<b>Time:</b> ${escapeTelegramHtml(formatHumanTime(schedule.startAt, tz))} – ${escapeTelegramHtml(formatHumanTime(schedule.endAt, tz))} (${escapeTelegramHtml(tz)})`,
    `<b>Repeat:</b> ${escapeTelegramHtml(formatRecurrenceLabel(schedule.recurrence))}`,
    `<b>Status:</b> ${escapeTelegramHtml(schedule.status || 'scheduled')}`,
  ]

  if (schedule.location) {
    lines.push(`<b>Location:</b> ${escapeTelegramHtml(schedule.location)}`)
  }
  if (schedule.description) {
    lines.push(`<b>Description:</b> ${escapeTelegramHtml(schedule.description)}`)
  }

  return lines.join('\n')
}

function formatDraftReviewMessage(draft, { isEdit = false, conflicts = [] } = {}) {
  const tz = draft.timezone || DEFAULT_TIMEZONE
  const lines = [
    isEdit ? '<b>Review Schedule Changes</b>' : '<b>Review New Schedule</b>',
    '',
    `<b>Title:</b> ${escapeTelegramHtml(draft.title)}`,
    `<b>Date:</b> ${escapeTelegramHtml(formatHumanDate(draft.dateStr, tz))}`,
    `<b>Time:</b> ${escapeTelegramHtml(draft.startTimeStr)} – ${escapeTelegramHtml(draft.endTimeStr)} (${escapeTelegramHtml(tz)})`,
    `<b>Location:</b> ${escapeTelegramHtml(draft.location || 'None')}`,
    `<b>Description:</b> ${escapeTelegramHtml(draft.description || 'None')}`,
    `<b>Repeat:</b> ${escapeTelegramHtml(formatRecurrenceLabel({ type: draft.recurrenceType || 'none' }))}`,
  ]

  if (conflicts.length > 0) {
    lines.push('')
    lines.push(`⚠️ <b>Conflict Warning:</b> Overlaps with ${conflicts.length} existing schedule(s):`)
    conflicts.slice(0, 3).forEach((c) => {
      lines.push(`• ${escapeTelegramHtml(c.title)} (${escapeTelegramHtml(formatHumanTime(c.startAt, tz))} – ${escapeTelegramHtml(formatHumanTime(c.endAt, tz))})`)
    })
  }

  return lines.join('\n')
}

module.exports = {
  formatHumanDate,
  formatHumanTime,
  formatDashboardMessage,
  formatTodayMessage,
  formatWeekMessage,
  formatScheduleListMessage,
  formatScheduleDetailMessage,
  formatDraftReviewMessage,
}
