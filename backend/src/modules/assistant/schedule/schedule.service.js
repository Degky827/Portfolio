const { DateTime } = require('luxon')
const scheduleRepo = require('./schedule.repository')
const {
  validateScheduleCreate,
  validateScheduleUpdate,
  createValidationError,
} = require('./schedule.validation')
const {
  DEFAULT_TIMEZONE,
  toLocalDateTime,
  formatUtcToLocal,
  getLocalDayRangeUtc,
  getLocalWeekRangeUtc,
  getTodayLocalDateStr,
} = require('../utils/timezone')
const { logAssistantOperation } = require('../utils/assistantLogger')

const MAX_OCCURRENCE_ITERATIONS = 1000

function formatScheduleView(schedule, timezoneOverride) {
  const tz = timezoneOverride || schedule.timezone || DEFAULT_TIMEZONE
  return {
    ...schedule,
    id: String(schedule._id),
    localStart: formatUtcToLocal(schedule.startAt, tz),
    localEnd: formatUtcToLocal(schedule.endAt, tz),
    timezone: tz,
  }
}

function buildOccurrence(schedule, occStartDt, durationMs, tz) {
  const occStartUtc = occStartDt.toUTC().toJSDate()
  const occEndUtc = new Date(occStartUtc.getTime() + durationMs)
  const localDate = occStartDt.toFormat('yyyy-MM-dd')

  return {
    occurrenceId: `${schedule._id}:${localDate}`,
    scheduleId: String(schedule._id),
    title: schedule.title,
    description: schedule.description || '',
    location: schedule.location || '',
    status: schedule.status,
    timezone: tz,
    recurrenceType: schedule.recurrence?.type || 'none',
    localDate,
    startAt: occStartUtc,
    endAt: occEndUtc,
    localStart: occStartDt.toFormat('yyyy-MM-dd HH:mm'),
    localEnd: toLocalDateTime(occEndUtc, tz).toFormat('yyyy-MM-dd HH:mm'),
  }
}

/**
 * Expands a schedule (one-time or recurring) into concrete occurrences overlapping [rangeStartUtc, rangeEndUtc].
 * Does not create duplicate DB rows; calculates occurrences deterministically from series metadata.
 */
function expandScheduleOccurrences(schedule, rangeStartUtc, rangeEndUtc) {
  const tz = schedule.timezone || DEFAULT_TIMEZONE
  const startUtc = new Date(schedule.startAt)
  const endUtc = new Date(schedule.endAt)
  const durationMs = Math.max(60_000, endUtc.getTime() - startUtc.getTime())
  const rec = schedule.recurrence || { type: 'none' }
  const recType = rec.type || 'none'

  if (recType === 'none') {
    if (startUtc <= rangeEndUtc && endUtc >= rangeStartUtc) {
      const startDt = toLocalDateTime(startUtc, tz)
      return [buildOccurrence(schedule, startDt, durationMs, tz)]
    }
    return []
  }

  const interval = Math.max(1, Number(rec.interval) || 1)
  const excludedSet = new Set(Array.isArray(rec.excludedDates) ? rec.excludedDates : [])
  const seriesStartDt = toLocalDateTime(startUtc, tz)
  const recEndUtc = rec.endDate ? new Date(rec.endDate) : null
  const effectiveEndUtc = recEndUtc && recEndUtc < rangeEndUtc ? recEndUtc : rangeEndUtc
  const rangeStartDt = toLocalDateTime(rangeStartUtc, tz).startOf('day')
  const effectiveEndDt = toLocalDateTime(effectiveEndUtc, tz)

  if (effectiveEndUtc < startUtc) {
    return []
  }

  const occurrences = []
  const pushIfInRange = (candidateStartDt) => {
    const candidateStartUtc = candidateStartDt.toUTC().toJSDate()
    const candidateEndUtc = new Date(candidateStartUtc.getTime() + durationMs)
    if (recEndUtc && candidateStartUtc > recEndUtc) return false
    if (candidateStartUtc > rangeEndUtc) return false
    const dateKey = candidateStartDt.toFormat('yyyy-MM-dd')
    if (!excludedSet.has(dateKey) && candidateEndUtc >= rangeStartUtc) {
      occurrences.push(buildOccurrence(schedule, candidateStartDt, durationMs, tz))
    }
    return true
  }

  if (recType === 'daily') {
    const daysDiff = Math.floor(rangeStartDt.diff(seriesStartDt.startOf('day'), 'days').days)
    const startStep = daysDiff > 0 ? Math.floor(daysDiff / interval) : 0
    let cursor = seriesStartDt.plus({ days: startStep * interval })

    for (let i = 0; i < MAX_OCCURRENCE_ITERATIONS && cursor <= effectiveEndDt; i += 1) {
      if (!pushIfInRange(cursor)) break
      cursor = cursor.plus({ days: interval })
    }
    return occurrences
  }

  if (recType === 'weekly') {
    const weekdays = Array.isArray(rec.weekdays) && rec.weekdays.length > 0
      ? rec.weekdays
      : [seriesStartDt.weekday]
    const weekdaySet = new Set(weekdays)
    const seriesWeekStart = seriesStartDt.startOf('week')
    const rangeWeekStart = rangeStartDt.startOf('week')
    const weeksDiff = Math.floor(rangeWeekStart.diff(seriesWeekStart, 'weeks').weeks)
    const startWeekStep = weeksDiff > 0 ? Math.floor(weeksDiff / interval) : 0
    let weekCursor = seriesWeekStart.plus({ weeks: startWeekStep * interval })

    for (let w = 0; w < MAX_OCCURRENCE_ITERATIONS && weekCursor <= effectiveEndDt; w += 1) {
      for (let d = 0; d < 7; d += 1) {
        const dayDt = weekCursor.plus({ days: d }).set({
          hour: seriesStartDt.hour,
          minute: seriesStartDt.minute,
          second: seriesStartDt.second,
          millisecond: seriesStartDt.millisecond,
        })
        if (dayDt < seriesStartDt) continue
        if (!weekdaySet.has(dayDt.weekday)) continue
        if (dayDt > effectiveEndDt) break
        pushIfInRange(dayDt)
      }
      weekCursor = weekCursor.plus({ weeks: interval })
    }
    return occurrences
  }

  if (recType === 'monthly') {
    const targetDay = rec.dayOfMonth || seriesStartDt.day
    const seriesMonthStart = seriesStartDt.startOf('month')
    const rangeMonthStart = rangeStartDt.startOf('month')
    const monthsDiff = Math.floor(rangeMonthStart.diff(seriesMonthStart, 'months').months)
    const startMonthStep = monthsDiff > 0 ? Math.floor(monthsDiff / interval) : 0
    let monthCursor = seriesMonthStart.plus({ months: startMonthStep * interval })

    for (let m = 0; m < MAX_OCCURRENCE_ITERATIONS && monthCursor <= effectiveEndDt; m += 1) {
      // Clamp dayOfMonth safely (e.g. 31st becomes Feb 28/29 or Apr 30)
      const clampedDay = Math.min(targetDay, monthCursor.daysInMonth)
      const candidateDt = monthCursor.set({
        day: clampedDay,
        hour: seriesStartDt.hour,
        minute: seriesStartDt.minute,
        second: seriesStartDt.second,
        millisecond: seriesStartDt.millisecond,
      })

      if (candidateDt >= seriesStartDt) {
        if (!pushIfInRange(candidateDt)) break
      }
      monthCursor = monthCursor.plus({ months: interval })
    }
    return occurrences
  }

  return occurrences
}

async function detectScheduleConflicts(telegramUserId, { startAt, endAt, excludeScheduleId = null } = {}) {
  const windowStart = new Date(startAt.getTime() - 24 * 60 * 60 * 1000)
  const windowEnd = new Date(endAt.getTime() + 24 * 60 * 60 * 1000)
  const candidates = await scheduleRepo.findCandidateSchedulesInRange(telegramUserId, windowStart, windowEnd)

  const conflicts = []
  for (const cand of candidates) {
    if (excludeScheduleId && String(cand._id) === String(excludeScheduleId)) continue
    const occs = expandScheduleOccurrences(cand, windowStart, windowEnd)
    for (const occ of occs) {
      if (occ.startAt < endAt && occ.endAt > startAt) {
        conflicts.push(occ)
      }
    }
  }

  return conflicts
}

async function createSchedule(telegramUserId, payload) {
  const validated = validateScheduleCreate(payload)

  const duplicate = await scheduleRepo.findDuplicateSchedule(telegramUserId, {
    title: validated.title,
    startAt: validated.startAt,
    endAt: validated.endAt,
  })
  if (duplicate) {
    const err = new Error('An identical schedule already exists for this time slot.')
    err.code = 'DUPLICATE_SCHEDULE'
    err.status = 409
    throw err
  }

  const conflicts = await detectScheduleConflicts(telegramUserId, {
    startAt: validated.startAt,
    endAt: validated.endAt,
  })

  const created = await scheduleRepo.createSchedule(telegramUserId, validated)
  logAssistantOperation('schedule', 'created', {
    id: String(created._id),
    recurrence: created.recurrence?.type || 'none',
    conflictCount: conflicts.length,
  })
  return {
    schedule: formatScheduleView(created),
    hasConflict: conflicts.length > 0,
    conflicts,
  }
}

async function getScheduleById(telegramUserId, scheduleId) {
  const schedule = await scheduleRepo.findScheduleById(telegramUserId, scheduleId)
  if (!schedule) {
    const err = new Error('Schedule not found.')
    err.code = 'SCHEDULE_NOT_FOUND'
    err.status = 404
    throw err
  }
  return formatScheduleView(schedule)
}

async function listSchedules(telegramUserId, filters = {}) {
  const docs = await scheduleRepo.listSchedules(telegramUserId, filters)
  return docs.map((doc) => formatScheduleView(doc))
}

async function getSchedulesForDate(telegramUserId, dateInput, timezone = DEFAULT_TIMEZONE) {
  const range = getLocalDayRangeUtc(dateInput, timezone)
  if (!range.valid) {
    throw createValidationError(range.error)
  }

  const candidates = await scheduleRepo.findCandidateSchedulesInRange(
    telegramUserId,
    range.startUtc,
    range.endUtc,
  )

  const occurrences = []
  for (const cand of candidates) {
    occurrences.push(...expandScheduleOccurrences(cand, range.startUtc, range.endUtc))
  }

  occurrences.sort((a, b) => a.startAt.getTime() - b.startAt.getTime())
  return {
    date: range.localDateStr,
    timezone,
    occurrences,
  }
}

async function getTodaySchedules(telegramUserId, timezone = DEFAULT_TIMEZONE) {
  const todayStr = getTodayLocalDateStr(timezone)
  return getSchedulesForDate(telegramUserId, todayStr, timezone)
}

async function getThisWeekSchedules(telegramUserId, referenceDate = new Date(), timezone = DEFAULT_TIMEZONE) {
  const range = getLocalWeekRangeUtc(referenceDate, timezone)
  if (!range.valid) {
    throw createValidationError(range.error)
  }

  const candidates = await scheduleRepo.findCandidateSchedulesInRange(
    telegramUserId,
    range.startUtc,
    range.endUtc,
  )

  const occurrences = []
  for (const cand of candidates) {
    occurrences.push(...expandScheduleOccurrences(cand, range.startUtc, range.endUtc))
  }

  occurrences.sort((a, b) => a.startAt.getTime() - b.startAt.getTime())
  return {
    weekStart: range.weekStartStr,
    weekEnd: range.weekEndStr,
    timezone,
    occurrences,
  }
}

async function updateSchedule(telegramUserId, scheduleId, payload) {
  const existing = await scheduleRepo.findScheduleById(telegramUserId, scheduleId)
  if (!existing) {
    const err = new Error('Schedule not found.')
    err.code = 'SCHEDULE_NOT_FOUND'
    err.status = 404
    throw err
  }

  const updates = validateScheduleUpdate(payload, existing)
  const nextStart = updates.startAt || existing.startAt
  const nextEnd = updates.endAt || existing.endAt

  const conflicts = await detectScheduleConflicts(telegramUserId, {
    startAt: nextStart,
    endAt: nextEnd,
    excludeScheduleId: existing._id,
  })

  const updated = await scheduleRepo.updateScheduleById(telegramUserId, scheduleId, updates)
  const { onScheduleUpdated } = require('../../reminders/reminder.service')
  await onScheduleUpdated(telegramUserId, updated).catch((err) => {
    console.warn('[schedule-service] Linked reminder update skipped:', err.message)
  })
  return {
    schedule: formatScheduleView(updated),
    hasConflict: conflicts.length > 0,
    conflicts,
  }
}

async function excludeOccurrence(telegramUserId, scheduleId, localDateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(localDateStr || '').trim())) {
    throw createValidationError('Excluded occurrence date must be YYYY-MM-DD.')
  }

  const existing = await scheduleRepo.findScheduleById(telegramUserId, scheduleId)
  if (!existing) {
    const err = new Error('Schedule not found.')
    err.code = 'SCHEDULE_NOT_FOUND'
    err.status = 404
    throw err
  }

  const excluded = [...new Set([...(existing.recurrence?.excludedDates || []), localDateStr.trim()])]
  const updated = await scheduleRepo.updateScheduleById(telegramUserId, scheduleId, {
    'recurrence.excludedDates': excluded,
  })
  return formatScheduleView(updated)
}

async function deleteSchedule(telegramUserId, scheduleId) {
  const deleted = await scheduleRepo.deleteScheduleById(telegramUserId, scheduleId)
  if (!deleted) {
    const err = new Error('Schedule not found.')
    err.code = 'SCHEDULE_NOT_FOUND'
    err.status = 404
    throw err
  }
  const { onScheduleDeleted } = require('../../reminders/reminder.service')
  await onScheduleDeleted(telegramUserId, deleted._id).catch((err) => {
    console.warn('[schedule-service] Linked reminder cleanup skipped:', err.message)
  })
  return formatScheduleView(deleted)
}

module.exports = {
  createSchedule,
  getScheduleById,
  listSchedules,
  getSchedulesForDate,
  getTodaySchedules,
  getThisWeekSchedules,
  updateSchedule,
  excludeOccurrence,
  deleteSchedule,
  detectScheduleConflicts,
  expandScheduleOccurrences,
}
