const mongoose = require('mongoose')
const AssistantReminder = require('./reminder.model')
const ReminderJob = require('./reminderJob.model')
const { assertAuthorizedTelegramId, isDbConnected, getOrCreateAssistantSettings } = require('../assistant/assistant.repository')
const scheduleService = require('../assistant/schedule/schedule.service')
const taskService = require('../assistant/tasks/task.service')
const { validateReminderCreate, createReminderValidationError } = require('./reminder.validation')
const {
  enqueueJobForReminder,
  cancelPendingJobsForReminder,
  rescheduleSnoozedJob,
  computeNextExecutionAt,
} = require('./reminder.scheduler')
const { DEFAULT_TIMEZONE, formatUtcToLocal, parseLocalDateTimeToUtc } = require('../assistant/utils/timezone')
const { logAssistantOperation } = require('../assistant/utils/assistantLogger')

function ensureDbReady() {
  if (!isDbConnected()) {
    const err = new Error('Database connection is unavailable.')
    err.code = 'DB_UNAVAILABLE'
    err.status = 503
    throw err
  }
}

function formatReminderView(reminder, timezoneOverride) {
  const tz = timezoneOverride || reminder.timezone || DEFAULT_TIMEZONE
  return {
    ...reminder,
    id: String(reminder._id),
    localScheduledAt: formatUtcToLocal(reminder.scheduledAt, tz),
    localNextExecutionAt: reminder.nextExecutionAt ? formatUtcToLocal(reminder.nextExecutionAt, tz) : null,
  }
}

async function createReminder(telegramUserId, payload, { referenceNow = new Date(), settings = undefined, skipLinkedCheck = false } = {}) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()

  const validated = validateReminderCreate(payload, { referenceNow })

  if (!skipLinkedCheck && validated.linkedScheduleId) {
    await scheduleService.getScheduleById(verifiedId, validated.linkedScheduleId)
  }
  if (!skipLinkedCheck && validated.linkedTaskId) {
    await taskService.getTaskById(verifiedId, validated.linkedTaskId)
  }

  const doc = await AssistantReminder.create({
    ...validated,
    telegramUserId: verifiedId,
    status: 'active',
    nextExecutionAt: validated.scheduledAt,
  })
  const reminder = typeof doc.toObject === 'function' ? doc.toObject() : doc

  await enqueueJobForReminder(reminder, reminder.nextExecutionAt, { settings })
  logAssistantOperation('reminder', 'created', {
    id: String(reminder._id),
    type: reminder.type,
    advanceMinutes: reminder.advanceMinutes,
  })
  return formatReminderView(reminder)
}

async function createScheduleReminder(telegramUserId, { scheduleId, advanceMinutes = 15, occurrenceDate, referenceNow = new Date(), schedule: preloadedSchedule = null, settings = undefined } = {}) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()

  const schedule = preloadedSchedule || await scheduleService.getScheduleById(verifiedId, scheduleId)
  if (schedule.status === 'cancelled') {
    throw createReminderValidationError('Cannot create a reminder for a cancelled schedule.')
  }

  let targetStartUtc = new Date(schedule.startAt)
  if (occurrenceDate) {
    const dayData = await scheduleService.getSchedulesForDate(verifiedId, occurrenceDate, schedule.timezone || DEFAULT_TIMEZONE)
    const match = dayData.occurrences.find((o) => o.scheduleId === String(schedule._id))
    if (!match) {
      throw createReminderValidationError(`No occurrence found for schedule on ${occurrenceDate}.`)
    }
    targetStartUtc = new Date(match.startAt)
  }

  const adv = Math.max(0, Number(advanceMinutes) || 0)
  const scheduledAt = new Date(targetStartUtc.getTime() - adv * 60_000)

  return createReminder(verifiedId, {
    title: `Upcoming: ${schedule.title}`,
    description: schedule.location ? `Location: ${schedule.location}` : (schedule.description || ''),
    type: 'schedule_reminder',
    linkedScheduleId: String(schedule._id),
    scheduledAt,
    timezone: schedule.timezone || DEFAULT_TIMEZONE,
    advanceMinutes: adv,
  }, { referenceNow, settings, skipLinkedCheck: true })
}

async function createTaskReminder(telegramUserId, { taskId, advanceMinutes = 60, referenceNow = new Date(), task: preloadedTask = null, settings = undefined } = {}) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()

  const task = preloadedTask || await taskService.getTaskById(verifiedId, taskId)
  if (!task.dueDate) {
    throw createReminderValidationError('Cannot create a deadline reminder for a task without a due date.')
  }
  if (task.status === 'completed' || task.status === 'cancelled') {
    throw createReminderValidationError('Cannot create a reminder for a completed or cancelled task.')
  }

  const adv = Math.max(0, Number(advanceMinutes) || 0)
  const scheduledAt = new Date(new Date(task.dueDate).getTime() - adv * 60_000)

  return createReminder(verifiedId, {
    title: `Task Due: ${task.title}`,
    description: task.description || '',
    type: 'task_deadline',
    linkedTaskId: String(task._id),
    scheduledAt,
    timezone: DEFAULT_TIMEZONE,
    advanceMinutes: adv,
  }, { referenceNow, settings, skipLinkedCheck: true })
}

async function createScheduleRemindersBatch(telegramUserId, { scheduleId, advanceMinutesList = [15], occurrenceDate, referenceNow = new Date() } = {}) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()
  const uniqueAdvances = [...new Set((Array.isArray(advanceMinutesList) ? advanceMinutesList : [15]).map((m) => Math.max(0, Number(m) || 0)))]
  const [schedule, settings] = await Promise.all([
    scheduleService.getScheduleById(verifiedId, scheduleId),
    getOrCreateAssistantSettings(verifiedId).catch(() => null),
  ])
  const created = []
  for (const adv of uniqueAdvances) {
    const rem = await createScheduleReminder(verifiedId, {
      scheduleId,
      advanceMinutes: adv,
      occurrenceDate,
      referenceNow,
      schedule,
      settings,
    })
    created.push(rem)
  }
  return created
}

async function createTaskRemindersBatch(telegramUserId, { taskId, advanceMinutesList = [60], referenceNow = new Date() } = {}) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()
  const uniqueAdvances = [...new Set((Array.isArray(advanceMinutesList) ? advanceMinutesList : [60]).map((m) => Math.max(0, Number(m) || 0)))]
  const [task, settings] = await Promise.all([
    taskService.getTaskById(verifiedId, taskId),
    getOrCreateAssistantSettings(verifiedId).catch(() => null),
  ])
  const created = []
  for (const adv of uniqueAdvances) {
    const rem = await createTaskReminder(verifiedId, {
      taskId,
      advanceMinutes: adv,
      referenceNow,
      task,
      settings,
    })
    created.push(rem)
  }
  return created
}

async function updateReminder(telegramUserId, reminderId, updates = {}, { referenceNow = new Date() } = {}) {
  const existing = await getReminderById(telegramUserId, reminderId)
  const setFields = {}
  const tz = updates.timezone || existing.timezone || DEFAULT_TIMEZONE

  if (typeof updates.title === 'string') {
    const trimmed = updates.title.trim()
    if (!trimmed || trimmed.length > 200) throw createReminderValidationError('Reminder title must be 1–200 characters.')
    setFields.title = trimmed
  }
  if (typeof updates.description === 'string') {
    setFields.description = updates.description.trim().slice(0, 2000)
  }
  if (updates.advanceMinutes !== undefined) {
    const adv = Math.max(0, Math.min(10080, Number(updates.advanceMinutes) || 0))
    setFields.advanceMinutes = adv
  }
  if (updates.scheduledAt !== undefined) {
    const res = parseLocalDateTimeToUtc(updates.scheduledAt, tz)
    if (!res.valid) throw createReminderValidationError(res.error)
    if (res.utcDate.getTime() <= referenceNow.getTime() - 5000) {
      throw createReminderValidationError('Reminder cannot be scheduled in the past.', 'REMINDER_IN_PAST', 400)
    }
    setFields.scheduledAt = res.utcDate
    setFields.nextExecutionAt = res.utcDate
  } else if (updates.advanceMinutes !== undefined) {
    const oldAdv = Math.max(0, Number(existing.advanceMinutes) || 0)
    const newAdv = setFields.advanceMinutes
    const eventTimeMs = new Date(existing.scheduledAt).getTime() + oldAdv * 60_000
    const nextScheduledAt = new Date(eventTimeMs - newAdv * 60_000)
    if (nextScheduledAt.getTime() <= referenceNow.getTime() - 5000) {
      throw createReminderValidationError('Updated advance time puts the reminder in the past.', 'REMINDER_IN_PAST', 400)
    }
    setFields.scheduledAt = nextScheduledAt
    setFields.nextExecutionAt = nextScheduledAt
  }

  const updated = await AssistantReminder.findOneAndUpdate(
    { _id: existing._id, telegramUserId: existing.telegramUserId },
    { $set: setFields },
    { returnDocument: 'after', runValidators: true },
  ).lean()

  if (setFields.scheduledAt && updated.status === 'active') {
    await cancelPendingJobsForReminder(existing._id)
    await enqueueJobForReminder(updated, setFields.scheduledAt)
  }

  return formatReminderView(updated)
}

async function deleteReminder(telegramUserId, reminderId) {
  const existing = await getReminderById(telegramUserId, reminderId)
  await cancelPendingJobsForReminder(existing._id)
  await ReminderJob.deleteMany({ reminderId: existing._id })
  await AssistantReminder.deleteOne({ _id: existing._id, telegramUserId: existing.telegramUserId })
  return existing
}

function sanitizeJobError(raw) {
  return String(raw || '')
    .replace(/bot[0-9]+:[A-Za-z0-9_-]+/gi, 'bot[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .slice(0, 160)
}

async function listReminderHistory(telegramUserId, { filter = 'delivered', page = 1, limit = 5 } = {}) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()

  const statusMap = {
    delivered: ['delivered'],
    failed: ['failed'],
    cancelled: ['cancelled'],
    upcoming: ['pending', 'retry_pending'],
  }
  const targetStatuses = statusMap[filter] || ['delivered']
  const query = { telegramUserId: verifiedId, status: { $in: targetStatuses } }

  const safeLimit = Math.min(20, Math.max(1, Number(limit) || 5))
  const total = await ReminderJob.countDocuments(query)
  const totalPages = Math.max(1, Math.ceil(total / safeLimit))
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages)
  const skip = (safePage - 1) * safeLimit

  const jobs = await ReminderJob.find(query)
    .sort(filter === 'upcoming' ? { runAt: 1 } : { updatedAt: -1 })
    .skip(skip)
    .limit(safeLimit)
    .populate('reminderId', 'title type timezone')
    .lean()

  const items = jobs.map((j) => ({
    jobId: String(j._id),
    reminderId: j.reminderId?._id ? String(j.reminderId._id) : String(j.reminderId || ''),
    title: j.reminderId?.title || 'Reminder',
    type: j.reminderId?.type || 'custom',
    status: j.status,
    scheduledForLocal: formatUtcToLocal(j.scheduledFor, j.reminderId?.timezone || DEFAULT_TIMEZONE),
    deliveredAtLocal: j.deliveredAt ? formatUtcToLocal(j.deliveredAt, j.reminderId?.timezone || DEFAULT_TIMEZONE) : null,
    attempts: j.attempts,
    lastError: sanitizeJobError(j.lastError),
  }))

  return { items, total, page: safePage, totalPages, filter }
}

async function onScheduleUpdated(telegramUserId, schedule) {
  if (!isDbConnected() || !schedule) return
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  if (schedule.status === 'cancelled') {
    return onScheduleDeleted(verifiedId, schedule._id)
  }
  const linked = await AssistantReminder.find({
    telegramUserId: verifiedId,
    linkedScheduleId: schedule._id,
    status: { $in: ['active', 'paused'] },
  }).lean()

  for (const rem of linked) {
    const adv = Math.max(0, Number(rem.advanceMinutes) || 0)
    const nextAt = new Date(new Date(schedule.startAt).getTime() - adv * 60_000)
    const updated = await AssistantReminder.findOneAndUpdate(
      { _id: rem._id },
      { $set: { scheduledAt: nextAt, nextExecutionAt: nextAt, title: `Upcoming: ${schedule.title}` } },
      { returnDocument: 'after' },
    ).lean()
    await cancelPendingJobsForReminder(rem._id)
    if (updated && updated.status === 'active' && nextAt > new Date()) {
      await enqueueJobForReminder(updated, nextAt)
    }
  }
}

async function onTaskUpdated(telegramUserId, task) {
  if (!isDbConnected() || !task) return
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  if (task.status === 'completed' || task.status === 'cancelled' || !task.dueDate) {
    return onTaskDeleted(verifiedId, task._id)
  }
  const linked = await AssistantReminder.find({
    telegramUserId: verifiedId,
    linkedTaskId: task._id,
    status: { $in: ['active', 'paused'] },
  }).lean()

  for (const rem of linked) {
    const adv = Math.max(0, Number(rem.advanceMinutes) || 0)
    const nextAt = new Date(new Date(task.dueDate).getTime() - adv * 60_000)
    const updated = await AssistantReminder.findOneAndUpdate(
      { _id: rem._id },
      { $set: { scheduledAt: nextAt, nextExecutionAt: nextAt, title: `Task Due: ${task.title}` } },
      { returnDocument: 'after' },
    ).lean()
    await cancelPendingJobsForReminder(rem._id)
    if (updated && updated.status === 'active' && nextAt > new Date()) {
      await enqueueJobForReminder(updated, nextAt)
    }
  }
}

async function getReminderById(telegramUserId, reminderId) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()
  if (!mongoose.Types.ObjectId.isValid(String(reminderId || ''))) {
    throw createReminderValidationError('Invalid reminder ID.')
  }
  const doc = await AssistantReminder.findOne({ _id: reminderId, telegramUserId: verifiedId }).lean()
  if (!doc) {
    throw createReminderValidationError('Reminder not found.', 'REMINDER_NOT_FOUND', 404)
  }
  return formatReminderView(doc)
}

async function listReminders(telegramUserId, { status, type, limit = 50 } = {}) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()

  const query = { telegramUserId: verifiedId }
  if (status && status !== 'all') query.status = status
  if (type && type !== 'all') query.type = type

  const docs = await AssistantReminder.find(query)
    .sort({ nextExecutionAt: 1, createdAt: -1 })
    .limit(Math.min(200, Math.max(1, Number(limit) || 50)))
    .lean()

  return docs.map((d) => formatReminderView(d))
}

async function pauseReminder(telegramUserId, reminderId) {
  const existing = await getReminderById(telegramUserId, reminderId)
  const updated = await AssistantReminder.findOneAndUpdate(
    { _id: existing._id, telegramUserId: existing.telegramUserId },
    { $set: { status: 'paused' } },
    { returnDocument: 'after' },
  ).lean()
  await cancelPendingJobsForReminder(existing._id)
  return formatReminderView(updated)
}

async function resumeReminder(telegramUserId, reminderId, { referenceNow = new Date() } = {}) {
  const existing = await getReminderById(telegramUserId, reminderId)
  let nextAt = existing.nextExecutionAt ? new Date(existing.nextExecutionAt) : new Date(existing.scheduledAt)
  if (nextAt <= referenceNow) {
    const computed = computeNextExecutionAt(existing, referenceNow)
    if (!computed) {
      throw createReminderValidationError('One-time reminder time has already passed.')
    }
    nextAt = computed
  }

  const updated = await AssistantReminder.findOneAndUpdate(
    { _id: existing._id, telegramUserId: existing.telegramUserId },
    { $set: { status: 'active', nextExecutionAt: nextAt, snoozedUntil: null } },
    { returnDocument: 'after' },
  ).lean()
  await enqueueJobForReminder(updated, nextAt)
  return formatReminderView(updated)
}

async function snoozeReminder(telegramUserId, reminderId, snoozeMinutes = 15, { referenceNow = new Date() } = {}) {
  const existing = await getReminderById(telegramUserId, reminderId)
  if (existing.status === 'cancelled') {
    throw createReminderValidationError('Cannot snooze a cancelled reminder.')
  }

  const settings = await getOrCreateAssistantSettings(existing.telegramUserId).catch(() => null)
  const maxSnoozes = settings?.maxSnoozesPerReminder || 5
  if ((existing.snoozeCount || 0) >= maxSnoozes) {
    throw createReminderValidationError(`Maximum snooze limit (${maxSnoozes}) reached for this reminder.`, 'SNOOZE_LIMIT_REACHED', 400)
  }

  const mins = Math.min(1440, Math.max(1, Number(snoozeMinutes) || 15))
  const snoozedUntil = new Date(referenceNow.getTime() + mins * 60_000)

  const updated = await AssistantReminder.findOneAndUpdate(
    { _id: existing._id, telegramUserId: existing.telegramUserId },
    {
      $set: { status: 'active', snoozedUntil, nextExecutionAt: snoozedUntil },
      $inc: { snoozeCount: 1 },
      $push: {
        snoozeHistory: {
          $each: [{ snoozedAt: referenceNow, snoozedUntil, minutes: mins }],
          $slice: -20,
        },
      },
    },
    { returnDocument: 'after' },
  ).lean()
  await rescheduleSnoozedJob(updated, snoozedUntil)
  logAssistantOperation('reminder', 'snoozed', { id: String(updated._id), minutes: mins })
  return formatReminderView(updated)
}

async function updateReminderRecurrence(telegramUserId, reminderId, recurrenceInput = {}, { referenceNow = new Date() } = {}) {
  const existing = await getReminderById(telegramUserId, reminderId)
  const tz = existing.timezone || DEFAULT_TIMEZONE
  const recType = recurrenceInput.type || 'none'
  if (!['none', 'daily', 'weekly', 'monthly'].includes(recType)) {
    throw createReminderValidationError('Invalid recurrence type.')
  }

  let endDate = null
  if (recurrenceInput.endDate) {
    const parsedEnd = parseLocalDateTimeToUtc(recurrenceInput.endDate, tz)
    if (!parsedEnd.valid) throw createReminderValidationError(parsedEnd.error)
    endDate = parsedEnd.utcDate
  }

  const recurrence = {
    type: recType,
    interval: Math.max(1, Math.min(365, Number(recurrenceInput.interval) || 1)),
    weekdays: recType === 'weekly' && Array.isArray(recurrenceInput.weekdays)
      ? [...new Set(recurrenceInput.weekdays.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))].sort((a, b) => a - b)
      : [],
    dayOfMonth: recType === 'monthly' ? (recurrenceInput.dayOfMonth || null) : null,
    endDate,
  }

  const newType = recType === 'none'
    ? (existing.type === 'recurring' ? 'custom' : existing.type)
    : (['morning_briefing', 'evening_report'].includes(existing.type) ? existing.type : 'recurring')

  let nextAt = existing.nextExecutionAt ? new Date(existing.nextExecutionAt) : new Date(existing.scheduledAt)
  if (nextAt <= referenceNow && recType !== 'none') {
    nextAt = computeNextExecutionAt({ ...existing, recurrence }, referenceNow)
  }

  const updated = await AssistantReminder.findOneAndUpdate(
    { _id: existing._id, telegramUserId: existing.telegramUserId },
    { $set: { recurrence, type: newType, nextExecutionAt: nextAt } },
    { returnDocument: 'after' },
  ).lean()

  await cancelPendingJobsForReminder(existing._id)
  if (updated.status === 'active' && nextAt) {
    await enqueueJobForReminder(updated, nextAt)
  }
  return formatReminderView(updated)
}

async function markReminderDone(telegramUserId, reminderId) {
  const existing = await getReminderById(telegramUserId, reminderId)
  const updated = await AssistantReminder.findOneAndUpdate(
    { _id: existing._id, telegramUserId: existing.telegramUserId },
    { $set: { status: 'completed', nextExecutionAt: null, snoozedUntil: null } },
    { returnDocument: 'after' },
  ).lean()
  await cancelPendingJobsForReminder(existing._id)
  return formatReminderView(updated)
}

async function cancelReminder(telegramUserId, reminderId) {
  const existing = await getReminderById(telegramUserId, reminderId)
  const updated = await AssistantReminder.findOneAndUpdate(
    { _id: existing._id, telegramUserId: existing.telegramUserId },
    { $set: { status: 'cancelled', nextExecutionAt: null } },
    { returnDocument: 'after' },
  ).lean()
  await cancelPendingJobsForReminder(existing._id)
  return formatReminderView(updated)
}

async function cancelLinkedReminders(query) {
  if (!isDbConnected()) return
  const matching = await AssistantReminder.find({
    ...query,
    status: { $in: ['active', 'paused'] },
  }).select('_id').lean()

  if (matching.length === 0) return
  const ids = matching.map((r) => r._id)
  await AssistantReminder.updateMany(
    { _id: { $in: ids } },
    { $set: { status: 'cancelled', nextExecutionAt: null } },
  )
  await Promise.all(ids.map((id) => cancelPendingJobsForReminder(id)))
}

async function onScheduleDeleted(telegramUserId, scheduleId) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  await cancelLinkedReminders({ telegramUserId: verifiedId, linkedScheduleId: scheduleId })
}

async function onTaskDeleted(telegramUserId, taskId) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  await cancelLinkedReminders({ telegramUserId: verifiedId, linkedTaskId: taskId })
}

module.exports = {
  createReminder,
  createScheduleReminder,
  createScheduleRemindersBatch,
  createTaskReminder,
  createTaskRemindersBatch,
  updateReminder,
  deleteReminder,
  listReminderHistory,
  getReminderById,
  listReminders,
  pauseReminder,
  resumeReminder,
  snoozeReminder,
  updateReminderRecurrence,
  markReminderDone,
  cancelReminder,
  onScheduleDeleted,
  onScheduleUpdated,
  onTaskDeleted,
  onTaskUpdated,
}
