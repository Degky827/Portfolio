const { z } = require('zod')
const {
  DEFAULT_TIMEZONE,
  isValidTimezone,
  parseLocalDateTimeToUtc,
} = require('../utils/timezone')

const RECURRENCE_TYPES = ['none', 'daily', 'weekly', 'monthly']
const SCHEDULE_STATUSES = ['scheduled', 'completed', 'cancelled']
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/

const recurrenceInputSchema = z.object({
  type: z.enum(RECURRENCE_TYPES).default('none'),
  interval: z.number().int().min(1).max(365).default(1),
  weekdays: z.array(z.number().int().min(1).max(7)).optional(),
  dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
  endDate: z.union([z.string(), z.date()]).nullable().optional(),
  excludedDates: z.array(z.string().regex(DATE_ONLY_REGEX, 'Excluded dates must be YYYY-MM-DD')).optional(),
}).strict()

function createValidationError(message, details = []) {
  const err = new Error(message)
  err.code = 'SCHEDULE_VALIDATION_ERROR'
  err.status = 400
  err.details = details
  return err
}

function normalizeRecurrence(recurrenceInput, startLocalDt, timezone) {
  if (!recurrenceInput || recurrenceInput.type === 'none') {
    return {
      type: 'none',
      interval: 1,
      weekdays: [],
      dayOfMonth: null,
      endDate: null,
      excludedDates: [],
    }
  }

  const parsedRec = recurrenceInputSchema.safeParse(recurrenceInput)
  if (!parsedRec.success) {
    throw createValidationError(
      parsedRec.error.issues[0]?.message || 'Invalid recurrence configuration.',
      parsedRec.error.issues,
    )
  }

  const rec = parsedRec.data
  let weekdays = []
  if (rec.type === 'weekly') {
    const rawDays = rec.weekdays && rec.weekdays.length > 0 ? rec.weekdays : [startLocalDt.weekday]
    weekdays = [...new Set(rawDays)].sort((a, b) => a - b)
  } else if (rec.weekdays && rec.weekdays.length > 0) {
    throw createValidationError('Weekdays can only be specified for weekly recurrence.')
  }

  let dayOfMonth = null
  if (rec.type === 'monthly') {
    dayOfMonth = rec.dayOfMonth ?? startLocalDt.day
  }

  let endDate = null
  if (rec.endDate !== undefined && rec.endDate !== null && rec.endDate !== '') {
    const parsedEnd = parseLocalDateTimeToUtc(rec.endDate, timezone)
    if (!parsedEnd.valid) {
      throw createValidationError(`Invalid recurrence endDate: ${parsedEnd.error}`)
    }
    // If date-only string like YYYY-MM-DD, include the entire end day in local timezone
    const endDt = typeof rec.endDate === 'string' && DATE_ONLY_REGEX.test(rec.endDate.trim())
      ? parsedEnd.localDateTime.endOf('day').toUTC().toJSDate()
      : parsedEnd.utcDate

    if (endDt < startLocalDt.toUTC().toJSDate()) {
      throw createValidationError('Recurrence endDate cannot be earlier than the schedule start time.')
    }
    endDate = endDt
  }

  return {
    type: rec.type,
    interval: rec.interval,
    weekdays,
    dayOfMonth,
    endDate,
    excludedDates: [...new Set(rec.excludedDates || [])],
  }
}

function validateScheduleCreate(payload = {}) {
  const baseSchema = z.object({
    title: z.string({ required_error: 'Title is required.' }).trim().min(1, 'Title is required.').max(200),
    description: z.string().trim().max(2000).optional().default(''),
    location: z.string().trim().max(300).optional().default(''),
    timezone: z.string().trim().optional().default(DEFAULT_TIMEZONE),
    startTime: z.union([z.string(), z.date()]).optional(),
    startAt: z.union([z.string(), z.date()]).optional(),
    endTime: z.union([z.string(), z.date()]).optional(),
    endAt: z.union([z.string(), z.date()]).optional(),
    status: z.enum(SCHEDULE_STATUSES).optional().default('scheduled'),
    recurrence: z.any().optional(),
  })

  const parsed = baseSchema.safeParse(payload)
  if (!parsed.success) {
    throw createValidationError(
      parsed.error.issues[0]?.message || 'Invalid schedule payload.',
      parsed.error.issues,
    )
  }

  const data = parsed.data
  const timezone = data.timezone || DEFAULT_TIMEZONE
  if (!isValidTimezone(timezone)) {
    throw createValidationError(`Invalid timezone: "${timezone}".`)
  }

  const rawStart = data.startAt ?? data.startTime
  const rawEnd = data.endAt ?? data.endTime
  if (!rawStart || !rawEnd) {
    throw createValidationError('Both start time and end time are required.')
  }

  const parsedStart = parseLocalDateTimeToUtc(rawStart, timezone)
  if (!parsedStart.valid) {
    throw createValidationError(`Invalid start time: ${parsedStart.error}`)
  }

  const parsedEnd = parseLocalDateTimeToUtc(rawEnd, timezone)
  if (!parsedEnd.valid) {
    throw createValidationError(`Invalid end time: ${parsedEnd.error}`)
  }

  if (parsedEnd.utcDate <= parsedStart.utcDate) {
    throw createValidationError('End time must be after start time.')
  }

  const recurrence = normalizeRecurrence(data.recurrence, parsedStart.localDateTime, timezone)

  return {
    title: data.title,
    description: data.description,
    location: data.location,
    timezone,
    startAt: parsedStart.utcDate,
    endAt: parsedEnd.utcDate,
    status: data.status,
    recurrence,
  }
}

function validateScheduleUpdate(payload = {}, existingSchedule = {}) {
  const updateSchema = z.object({
    title: z.string().trim().min(1, 'Title cannot be empty.').max(200).optional(),
    description: z.string().trim().max(2000).optional(),
    location: z.string().trim().max(300).optional(),
    timezone: z.string().trim().optional(),
    startTime: z.union([z.string(), z.date()]).optional(),
    startAt: z.union([z.string(), z.date()]).optional(),
    endTime: z.union([z.string(), z.date()]).optional(),
    endAt: z.union([z.string(), z.date()]).optional(),
    status: z.enum(SCHEDULE_STATUSES).optional(),
    recurrence: z.any().optional(),
  })

  const parsed = updateSchema.safeParse(payload)
  if (!parsed.success) {
    throw createValidationError(
      parsed.error.issues[0]?.message || 'Invalid schedule update payload.',
      parsed.error.issues,
    )
  }

  const data = parsed.data
  const timezone = data.timezone || existingSchedule.timezone || DEFAULT_TIMEZONE
  if (!isValidTimezone(timezone)) {
    throw createValidationError(`Invalid timezone: "${timezone}".`)
  }

  const rawStart = data.startAt ?? data.startTime
  const rawEnd = data.endAt ?? data.endTime

  const startResult = rawStart !== undefined
    ? parseLocalDateTimeToUtc(rawStart, timezone)
    : parseLocalDateTimeToUtc(existingSchedule.startAt, timezone)
  if (!startResult.valid) {
    throw createValidationError(`Invalid start time: ${startResult.error}`)
  }

  const endResult = rawEnd !== undefined
    ? parseLocalDateTimeToUtc(rawEnd, timezone)
    : parseLocalDateTimeToUtc(existingSchedule.endAt, timezone)
  if (!endResult.valid) {
    throw createValidationError(`Invalid end time: ${endResult.error}`)
  }

  if (endResult.utcDate <= startResult.utcDate) {
    throw createValidationError('End time must be after start time.')
  }

  const updates = {}
  if (data.title !== undefined) updates.title = data.title
  if (data.description !== undefined) updates.description = data.description
  if (data.location !== undefined) updates.location = data.location
  if (data.timezone !== undefined) updates.timezone = timezone
  if (rawStart !== undefined) updates.startAt = startResult.utcDate
  if (rawEnd !== undefined) updates.endAt = endResult.utcDate
  if (data.status !== undefined) updates.status = data.status
  if (data.recurrence !== undefined) {
    updates.recurrence = normalizeRecurrence(data.recurrence, startResult.localDateTime, timezone)
  }

  return updates
}

module.exports = {
  RECURRENCE_TYPES,
  SCHEDULE_STATUSES,
  validateScheduleCreate,
  validateScheduleUpdate,
  createValidationError,
}
