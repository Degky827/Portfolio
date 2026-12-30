const { z } = require('zod')
const mongoose = require('mongoose')
const { DateTime } = require('luxon')
const { DEFAULT_TIMEZONE, isValidTimezone } = require('../utils/timezone')

const TASK_STATUSES = ['pending', 'in_progress', 'completed', 'cancelled']
const TASK_PRIORITIES = ['low', 'medium', 'high']

function createTaskValidationError(message, details = []) {
  const err = new Error(message)
  err.code = 'TASK_VALIDATION_ERROR'
  err.status = 400
  err.details = details
  return err
}

function parseDueDateInput(raw, timezone = DEFAULT_TIMEZONE) {
  if (raw === null || raw === undefined || raw === '') {
    return { valid: true, utcDate: null }
  }
  if (!isValidTimezone(timezone)) {
    return { valid: false, error: `Invalid timezone: "${timezone}".` }
  }

  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) {
      return { valid: false, error: 'Invalid due date.' }
    }
    return { valid: true, utcDate: raw }
  }

  const input = String(raw).trim()
  if (!input) return { valid: true, utcDate: null }

  const lower = input.toLowerCase()
  if (lower === 'today') {
    return { valid: true, utcDate: DateTime.now().setZone(timezone).endOf('day').toUTC().toJSDate() }
  }
  if (lower === 'tomorrow') {
    return { valid: true, utcDate: DateTime.now().setZone(timezone).plus({ days: 1 }).endOf('day').toUTC().toJSDate() }
  }

  let dt = DateTime.fromISO(input, { zone: timezone })
  let isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(input)

  if (!dt.isValid) {
    const dateFormats = ['d MMMM yyyy', 'd MMM yyyy', 'MMMM d yyyy', 'MMM d yyyy', 'yyyy/MM/dd']
    for (const fmt of dateFormats) {
      dt = DateTime.fromFormat(input, fmt, { zone: timezone })
      if (dt.isValid) {
        isDateOnly = true
        break
      }
    }
  }

  if (!dt.isValid) {
    const dtFormats = ['yyyy-MM-dd HH:mm', 'yyyy-MM-dd H:mm']
    for (const fmt of dtFormats) {
      dt = DateTime.fromFormat(input, fmt, { zone: timezone })
      if (dt.isValid) break
    }
  }

  if (!dt.isValid) {
    return { valid: false, error: `Invalid due date "${input}". Try e.g. 2027-01-05 or 5 January 2027.` }
  }

  const resolved = isDateOnly ? dt.endOf('day') : dt
  return { valid: true, utcDate: resolved.toUTC().toJSDate() }
}

function validateTaskCreate(payload = {}) {
  const schema = z.object({
    title: z.string({ required_error: 'Task title is required.' }).trim().min(1, 'Task title is required.').max(200),
    description: z.string().trim().max(2000).optional().default(''),
    status: z.enum(TASK_STATUSES).optional().default('pending'),
    priority: z.enum(TASK_PRIORITIES).optional().default('medium'),
    dueDate: z.union([z.string(), z.date(), z.null()]).optional(),
    category: z.string().trim().max(80).optional().default(''),
    linkedScheduleId: z.string().trim().nullable().optional(),
    timezone: z.string().trim().optional().default(DEFAULT_TIMEZONE),
  })

  const parsed = schema.safeParse(payload)
  if (!parsed.success) {
    throw createTaskValidationError(
      parsed.error.issues[0]?.message || 'Invalid task payload.',
      parsed.error.issues,
    )
  }

  const data = parsed.data
  const dueRes = parseDueDateInput(data.dueDate, data.timezone)
  if (!dueRes.valid) {
    throw createTaskValidationError(dueRes.error)
  }

  if (data.linkedScheduleId && !mongoose.Types.ObjectId.isValid(data.linkedScheduleId)) {
    throw createTaskValidationError('Invalid linkedScheduleId.')
  }

  return {
    title: data.title,
    description: data.description,
    status: data.status,
    priority: data.priority,
    dueDate: dueRes.utcDate,
    category: data.category,
    linkedScheduleId: data.linkedScheduleId || null,
    completedAt: data.status === 'completed' ? new Date() : null,
  }
}

function validateTaskUpdate(payload = {}) {
  const schema = z.object({
    title: z.string().trim().min(1, 'Task title cannot be empty.').max(200).optional(),
    description: z.string().trim().max(2000).optional(),
    status: z.enum(TASK_STATUSES).optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    dueDate: z.union([z.string(), z.date(), z.null()]).optional(),
    category: z.string().trim().max(80).optional(),
    linkedScheduleId: z.string().trim().nullable().optional(),
    timezone: z.string().trim().optional().default(DEFAULT_TIMEZONE),
  })

  const parsed = schema.safeParse(payload)
  if (!parsed.success) {
    throw createTaskValidationError(
      parsed.error.issues[0]?.message || 'Invalid task update payload.',
      parsed.error.issues,
    )
  }

  const data = parsed.data
  const updates = {}

  if (data.title !== undefined) updates.title = data.title
  if (data.description !== undefined) updates.description = data.description
  if (data.status !== undefined) updates.status = data.status
  if (data.priority !== undefined) updates.priority = data.priority
  if (data.category !== undefined) updates.category = data.category
  if (data.linkedScheduleId !== undefined) {
    if (data.linkedScheduleId !== null && data.linkedScheduleId !== '' && !mongoose.Types.ObjectId.isValid(data.linkedScheduleId)) {
      throw createTaskValidationError('Invalid linkedScheduleId.')
    }
    updates.linkedScheduleId = data.linkedScheduleId || null
  }
  if (data.dueDate !== undefined) {
    const dueRes = parseDueDateInput(data.dueDate, data.timezone)
    if (!dueRes.valid) {
      throw createTaskValidationError(dueRes.error)
    }
    updates.dueDate = dueRes.utcDate
  }

  return updates
}

module.exports = {
  TASK_STATUSES,
  TASK_PRIORITIES,
  parseDueDateInput,
  validateTaskCreate,
  validateTaskUpdate,
  createTaskValidationError,
}
