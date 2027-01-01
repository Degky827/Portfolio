const { DateTime } = require('luxon')
const { escapeTelegramHtml } = require('../../infrastructure/telegram/telegramBot.service')
const { DEFAULT_TIMEZONE, toLocalDateTime } = require('../assistant/utils/timezone')
const scheduleService = require('../assistant/schedule/schedule.service')
const taskService = require('../assistant/tasks/task.service')
const AssistantReminder = require('./reminder.model')
const { enqueueJobForReminder, cancelPendingJobsForReminder } = require('./reminder.scheduler')
const { assertAuthorizedTelegramId } = require('../assistant/assistant.repository')

async function buildMorningBriefingMessage(telegramUserId, { referenceDate = new Date(), timezone = DEFAULT_TIMEZONE } = {}) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  const localNow = toLocalDateTime(referenceDate, timezone)
  const todayStr = localNow.toFormat('yyyy-MM-dd')
  const humanDate = localNow.toFormat('d MMMM yyyy')

  const [todaySchedules, taskResult] = await Promise.all([
    scheduleService.getSchedulesForDate(verifiedId, todayStr, timezone),
    taskService.listTasks(verifiedId, { limit: 200 }),
  ])

  const tasks = taskResult.items || []
  const activeTasks = tasks.filter((t) => t.status === 'pending' || t.status === 'in_progress')
  const pendingCount = tasks.filter((t) => t.status === 'pending').length
  const highPriorityCount = activeTasks.filter((t) => t.priority === 'high').length
  const dueTodayCount = activeTasks.filter((t) => t.dueDateLocal === todayStr).length
  const overdueCount = activeTasks.filter((t) => t.isOverdue).length

  const lines = [
    '<b>☀️ GOOD MORNING</b>',
    '',
    `Your daily overview — <b>${escapeTelegramHtml(humanDate)}</b>`,
    '',
    "<b>Today's Schedule:</b>",
  ]

  if (todaySchedules.occurrences.length === 0) {
    lines.push('• No events scheduled for today.')
  } else {
    todaySchedules.occurrences.forEach((occ, idx) => {
      const startTime = toLocalDateTime(occ.startAt, timezone).toFormat('h:mm a')
      const endTime = toLocalDateTime(occ.endAt, timezone).toFormat('h:mm a')
      const loc = occ.location ? ` (${escapeTelegramHtml(occ.location)})` : ''
      lines.push(`${idx + 1}. <b>${escapeTelegramHtml(occ.title)}</b> — ${escapeTelegramHtml(startTime)} – ${escapeTelegramHtml(endTime)}${loc}`)
    })
  }

  lines.push('', '<b>Task Overview:</b>')
  lines.push(`• ${pendingCount} pending task(s)`)
  lines.push(`• ${highPriorityCount} high-priority task(s)`)
  lines.push(`• ${dueTodayCount} task(s) due today`)
  lines.push(`• ${overdueCount} overdue task(s)`)
  lines.push('', 'Have a productive day!')

  return lines.join('\n')
}

async function buildEveningReportMessage(telegramUserId, { referenceDate = new Date(), timezone = DEFAULT_TIMEZONE } = {}) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  const localNow = toLocalDateTime(referenceDate, timezone)
  const todayStr = localNow.toFormat('yyyy-MM-dd')
  const tomorrowStr = localNow.plus({ days: 1 }).toFormat('yyyy-MM-dd')
  const humanDate = localNow.toFormat('d MMMM yyyy')

  const [todaySchedules, tomorrowSchedules, taskResult] = await Promise.all([
    scheduleService.getSchedulesForDate(verifiedId, todayStr, timezone),
    scheduleService.getSchedulesForDate(verifiedId, tomorrowStr, timezone),
    taskService.listTasks(verifiedId, { limit: 200 }),
  ])

  const tasks = taskResult.items || []
  const nonCancelled = tasks.filter((t) => t.status !== 'cancelled')
  const totalTasks = nonCancelled.length
  const completedCount = nonCancelled.filter((t) => t.status === 'completed').length
  const inProgressCount = nonCancelled.filter((t) => t.status === 'in_progress').length
  const pendingCount = nonCancelled.filter((t) => t.status === 'pending').length
  const overdueCount = nonCancelled.filter((t) => t.isOverdue).length
  const remainingCount = inProgressCount + pendingCount
  const completionRate = totalTasks > 0 ? Math.round((completedCount / totalTasks) * 100) : 0

  const endedToday = todaySchedules.occurrences.filter((o) => new Date(o.endAt) <= referenceDate).length

  const lines = [
    '<b>🌙 EVENING PRODUCTIVITY REPORT</b>',
    '',
    `<b>Date:</b> ${escapeTelegramHtml(humanDate)}`,
    '',
    "<b>Today's Progress:</b>",
    `• Total tasks: ${totalTasks}`,
    `• Completed: ${completedCount}`,
    `• In progress: ${inProgressCount}`,
    `• Pending: ${pendingCount}`,
    `• Remaining: ${remainingCount}`,
    overdueCount > 0 ? `• Overdue: ${overdueCount}` : null,
    `<b>Completion rate:</b> ${completionRate}%`,
    '',
    `<b>Today's Schedule:</b> ${todaySchedules.occurrences.length} scheduled (${endedToday} ended)`,
    '',
    '<b>Tomorrow:</b>',
  ].filter((l) => l !== null)

  if (tomorrowSchedules.occurrences.length === 0) {
    lines.push('• No events scheduled for tomorrow.')
  } else {
    tomorrowSchedules.occurrences.forEach((occ) => {
      const startTime = toLocalDateTime(occ.startAt, timezone).toFormat('h:mm a')
      lines.push(`• <b>${escapeTelegramHtml(occ.title)}</b> — ${escapeTelegramHtml(startTime)}`)
    })
  }

  lines.push('', 'Great work today. Rest well!')
  return lines.join('\n')
}

function parseBriefingTime(timeStr, timezone = DEFAULT_TIMEZONE, referenceNow = new Date()) {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(timeStr || '').trim())
  if (!match) {
    throw new Error('Briefing time must be in HH:mm 24-hour format (e.g. 07:00 or 20:00).')
  }
  const hour = parseInt(match[1], 10)
  const minute = parseInt(match[2], 10)

  const localNow = DateTime.fromJSDate(referenceNow, { zone: 'utc' }).setZone(timezone)
  let candidate = localNow.set({ hour, minute, second: 0, millisecond: 0 })
  if (candidate <= localNow) {
    candidate = candidate.plus({ days: 1 })
  }
  return candidate.toUTC().toJSDate()
}

async function syncBriefingSchedule(telegramUserId, type, { enabled, timeStr, timezone = DEFAULT_TIMEZONE, referenceNow = new Date() } = {}) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  if (!['morning_briefing', 'evening_report'].includes(type)) {
    throw new Error(`Invalid briefing type: ${type}`)
  }

  const existing = await AssistantReminder.findOne({ telegramUserId: verifiedId, type }).lean()

  if (!enabled) {
    if (existing) {
      await AssistantReminder.updateOne(
        { _id: existing._id },
        { $set: { status: 'paused', nextExecutionAt: null } },
      )
      await cancelPendingJobsForReminder(existing._id)
    }
    return { enabled: false, type }
  }

  const defaultTime = type === 'morning_briefing' ? '07:00' : '20:00'
  const nextUtc = parseBriefingTime(timeStr || defaultTime, timezone, referenceNow)
  const title = type === 'morning_briefing' ? 'Daily Morning Briefing' : 'Evening Productivity Report'

  let reminder
  if (existing) {
    const sameTarget = existing.status === 'active'
      && existing.nextExecutionAt
      && new Date(existing.nextExecutionAt).getTime() === nextUtc.getTime()
    if (!sameTarget) {
      await cancelPendingJobsForReminder(existing._id)
    }
    reminder = await AssistantReminder.findOneAndUpdate(
      { _id: existing._id },
      {
        $set: {
          title,
          timezone,
          scheduledAt: nextUtc,
          nextExecutionAt: nextUtc,
          status: 'active',
          recurrence: { type: 'daily', interval: 1, weekdays: [], dayOfMonth: null, endDate: null },
        },
      },
      { returnDocument: 'after' },
    ).lean()
  } else {
    const created = await AssistantReminder.create({
      telegramUserId: verifiedId,
      title,
      type,
      scheduledAt: nextUtc,
      nextExecutionAt: nextUtc,
      timezone,
      status: 'active',
      recurrence: { type: 'daily', interval: 1, weekdays: [], dayOfMonth: null, endDate: null },
    })
    reminder = typeof created.toObject === 'function' ? created.toObject() : created
  }

  await enqueueJobForReminder(reminder, nextUtc, { reactivateCancelled: true })
  return { enabled: true, type, nextExecutionAt: nextUtc, reminderId: String(reminder._id) }
}

module.exports = {
  buildMorningBriefingMessage,
  buildEveningReportMessage,
  parseBriefingTime,
  syncBriefingSchedule,
}
