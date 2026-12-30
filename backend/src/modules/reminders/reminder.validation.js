const { z } = require('zod')
const mongoose = require('mongoose')
const { REMINDER_TYPES } = require('./reminder.constants')
const { DEFAULT_TIMEZONE, isValidTimezone, parseLocalDateTimeToUtc } = require('../assistant/utils/timezone')

function createReminderValidationError(message, code = 'REMINDER_VALIDATION_ERROR', status = 400) {
  const err = new Error(message)
  err.code = code
  err.status = status
  return err
}

function validateReminderCreate(payload = {}, { referenceNow = new Date() } = {}) {
  const schema = z.object({
    title: z.string({ required_error: 'Reminder title is required.' }).trim().min(1, 'Reminder title is required.').max(200),
    description: z.string().trim().max(2000).optional().default(''),
    type: z.enum(REMINDER_TYPES).default('custom'),
    priority: z.enum(['normal', 'important']).optional().default('normal'),
    scheduledAt: z.union([z.string(), z.date()]).optional(),
    scheduledTime: z.union([z.string(), z.date()]).optional(),
    timezone: z.string().trim().optional().default(DEFAULT_TIMEZONE),
    advanceMinutes: z.number().int().min(0).max(10080).optional().default(0),
    linkedScheduleId: z.string().trim().nullable().optional(),
    linkedTaskId: z.string().trim().nullable().optional(),
    recurrence: z.object({
      type: z.enum(['none', 'daily', 'weekly', 'monthly']).default('none'),
      interval: z.number().int().min(1).max(365).default(1),
      weekdays: z.array(z.number().int().min(1).max(7)).optional().default([]),
      dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
      endDate: z.union([z.string(), z.date(), z.null()]).optional(),
    }).optional(),
  })

  const parsed = schema.safeParse(payload)
  if (!parsed.success) {
    throw createReminderValidationError(parsed.error.issues[0]?.message || 'Invalid reminder payload.')
  }

  const data = parsed.data
  const timezone = data.timezone || DEFAULT_TIMEZONE
  if (!isValidTimezone(timezone)) {
    throw createReminderValidationError(`Invalid timezone: "${timezone}".`)
  }

  const rawTime = data.scheduledAt ?? data.scheduledTime
  if (!rawTime) {
    throw createReminderValidationError('Scheduled reminder time is required.')
  }

  const timeRes = parseLocalDateTimeToUtc(rawTime, timezone)
  if (!timeRes.valid) {
    throw createReminderValidationError(`Invalid reminder time: ${timeRes.error}`)
  }

  if (timeRes.utcDate.getTime() <= referenceNow.getTime() - 5000) {
    throw createReminderValidationError('Reminder cannot be scheduled in the past.', 'REMINDER_IN_PAST', 400)
  }

  if (data.linkedScheduleId && !mongoose.Types.ObjectId.isValid(data.linkedScheduleId)) {
    throw createReminderValidationError('Invalid linkedScheduleId.')
  }
  if (data.linkedTaskId && !mongoose.Types.ObjectId.isValid(data.linkedTaskId)) {
    throw createReminderValidationError('Invalid linkedTaskId.')
  }

  let recurrence = {
    type: 'none',
    interval: 1,
    weekdays: [],
    dayOfMonth: null,
    endDate: null,
  }

  if (data.recurrence && data.recurrence.type !== 'none') {
    const rec = data.recurrence
    let endDate = null
    if (rec.endDate) {
      const endRes = parseLocalDateTimeToUtc(rec.endDate, timezone)
      if (!endRes.valid) throw createReminderValidationError(`Invalid recurrence endDate: ${endRes.error}`)
      if (endRes.utcDate < timeRes.utcDate) {
        throw createReminderValidationError('Recurrence endDate cannot be earlier than scheduledAt.')
      }
      endDate = endRes.utcDate
    }
    recurrence = {
      type: rec.type,
      interval: rec.interval,
      weekdays: rec.type === 'weekly'
        ? [...new Set(rec.weekdays.length > 0 ? rec.weekdays : [timeRes.localDateTime.weekday])].sort((a, b) => a - b)
        : [],
      dayOfMonth: rec.type === 'monthly' ? (rec.dayOfMonth ?? timeRes.localDateTime.day) : null,
      endDate,
    }
  } else if (data.type === 'morning_briefing' || data.type === 'evening_report') {
    recurrence = { type: 'daily', interval: 1, weekdays: [], dayOfMonth: null, endDate: null }
  }

  return {
    title: data.title,
    description: data.description,
    type: data.type,
    priority: data.priority,
    scheduledAt: timeRes.utcDate,
    timezone,
    advanceMinutes: data.advanceMinutes,
    linkedScheduleId: data.linkedScheduleId || null,
    linkedTaskId: data.linkedTaskId || null,
    recurrence,
  }
}

module.exports = {
  validateReminderCreate,
  createReminderValidationError,
}
