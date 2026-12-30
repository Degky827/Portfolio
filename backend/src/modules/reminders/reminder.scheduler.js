const ReminderJob = require('./reminderJob.model')
const { DEFAULT_TIMEZONE, toLocalDateTime } = require('../assistant/utils/timezone')
const { DEFAULT_MAX_ATTEMPTS } = require('./reminder.constants')

function buildExecutionKey(reminderId, scheduledForDate, suffix = '') {
  const iso = new Date(scheduledForDate).toISOString()
  return suffix ? `${reminderId}:${suffix}:${iso}` : `${reminderId}:${iso}`
}

/**
 * Computes the next UTC execution timestamp for a recurring reminder, morning briefing, or evening report.
 * Returns null for one-time reminders or when recurrence.endDate has passed.
 */
function computeNextExecutionAt(reminder, fromUtcDate) {
  const rec = reminder.recurrence || { type: 'none' }
  const isDailyReport = reminder.type === 'morning_briefing' || reminder.type === 'evening_report'
  const recType = rec.type && rec.type !== 'none'
    ? rec.type
    : (isDailyReport ? 'daily' : 'none')

  if (recType === 'none') return null

  const tz = reminder.timezone || DEFAULT_TIMEZONE
  const interval = Math.max(1, Number(rec.interval) || 1)
  const currentLocal = toLocalDateTime(fromUtcDate, tz)
  let nextLocal = null

  if (recType === 'daily') {
    nextLocal = currentLocal.plus({ days: interval })
  } else if (recType === 'weekly') {
    const weekdays = Array.isArray(rec.weekdays) && rec.weekdays.length > 0
      ? [...rec.weekdays].sort((a, b) => a - b)
      : [currentLocal.weekday]
    const nextInSameWeek = weekdays.find((d) => d > currentLocal.weekday)
    if (nextInSameWeek !== undefined) {
      nextLocal = currentLocal.plus({ days: nextInSameWeek - currentLocal.weekday })
    } else {
      const firstDay = weekdays[0]
      const daysUntilNextWeek = (7 * interval) - (currentLocal.weekday - firstDay)
      nextLocal = currentLocal.plus({ days: daysUntilNextWeek })
    }
  } else if (recType === 'monthly') {
    const targetDay = rec.dayOfMonth || currentLocal.day
    const nextMonth = currentLocal.startOf('month').plus({ months: interval })
    const clampedDay = Math.min(targetDay, nextMonth.daysInMonth)
    nextLocal = nextMonth.set({
      day: clampedDay,
      hour: currentLocal.hour,
      minute: currentLocal.minute,
      second: currentLocal.second,
      millisecond: currentLocal.millisecond,
    })
  }

  if (!nextLocal || !nextLocal.isValid) return null
  const nextUtc = nextLocal.toUTC().toJSDate()
  if (rec.endDate && nextUtc > new Date(rec.endDate)) {
    return null
  }
  return nextUtc
}

async function enqueueJobForReminder(reminder, scheduledForDate, { runAtDate = null, suffix = '', reactivateCancelled = false } = {}) {
  const scheduledFor = new Date(scheduledForDate)
  const runAt = runAtDate ? new Date(runAtDate) : scheduledFor
  const executionKey = buildExecutionKey(reminder._id, scheduledFor, suffix)

  try {
    const doc = await ReminderJob.create({
      reminderId: reminder._id,
      telegramUserId: reminder.telegramUserId,
      executionKey,
      scheduledFor,
      runAt,
      status: 'pending',
      maxAttempts: DEFAULT_MAX_ATTEMPTS,
    })
    return typeof doc.toObject === 'function' ? doc.toObject() : doc
  } catch (err) {
    // Idempotent duplicate protection via unique executionKey index
    if (err && err.code === 11000) {
      if (reactivateCancelled) {
        const reactivated = await ReminderJob.findOneAndUpdate(
          { executionKey, status: 'cancelled' },
          { $set: { status: 'pending', runAt, lockedUntil: null, lastError: '' } },
          { returnDocument: 'after' },
        ).lean()
        if (reactivated) return reactivated
      }
      return ReminderJob.findOne({ executionKey }).lean()
    }
    throw err
  }
}

async function cancelPendingJobsForReminder(reminderId) {
  return ReminderJob.updateMany(
    {
      reminderId,
      status: { $in: ['pending', 'retry_pending'] },
    },
    {
      $set: { status: 'cancelled', lockedUntil: null },
    },
  )
}

async function rescheduleSnoozedJob(reminder, snoozedUntil) {
  await cancelPendingJobsForReminder(reminder._id)
  return enqueueJobForReminder(reminder, snoozedUntil, {
    runAtDate: snoozedUntil,
    suffix: 'snooze',
  })
}

module.exports = {
  buildExecutionKey,
  computeNextExecutionAt,
  enqueueJobForReminder,
  cancelPendingJobsForReminder,
  rescheduleSnoozedJob,
}
