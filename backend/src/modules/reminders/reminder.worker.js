const crypto = require('crypto')
const AssistantReminder = require('./reminder.model')
const ReminderJob = require('./reminderJob.model')
const AssistantSchedule = require('../assistant/models/AssistantSchedule')
const AssistantTask = require('../assistant/models/AssistantTask')
const AssistantSettings = require('../assistant/models/AssistantSettings')
const { isDbConnected } = require('../assistant/assistant.repository')
const {
  BASE_BACKOFF_MS,
  LEASE_TIMEOUT_MS,
  WORKER_POLL_INTERVAL_MS,
} = require('./reminder.constants')
const { computeNextExecutionAt, enqueueJobForReminder } = require('./reminder.scheduler')
const { deliverReminder } = require('./reminder.delivery')
const { shouldDeferForQuietHours } = require('./reminder.quietHours')

let workerTimer = null
let workerRunning = false

function generateWorkerId() {
  return `worker-${process.pid}-${crypto.randomBytes(4).toString('hex')}`
}

async function recoverAbandonedJobs(now = new Date()) {
  if (!isDbConnected()) return { recovered: 0, failed: 0 }

  const retryRes = await ReminderJob.updateMany(
    {
      status: { $in: ['claimed', 'processing'] },
      lockedUntil: { $lt: now },
      $expr: { $lt: ['$attempts', '$maxAttempts'] },
    },
    {
      $set: {
        status: 'retry_pending',
        lockedUntil: null,
        runAt: now,
        lastError: 'Recovered from abandoned worker lease',
      },
    },
  )

  const failRes = await ReminderJob.updateMany(
    {
      status: { $in: ['claimed', 'processing'] },
      lockedUntil: { $lt: now },
      $expr: { $gte: ['$attempts', '$maxAttempts'] },
    },
    {
      $set: {
        status: 'failed',
        lockedUntil: null,
        lastError: 'Max attempts exceeded after worker crash',
      },
    },
  )

  return {
    recovered: retryRes.modifiedCount || 0,
    failed: failRes.modifiedCount || 0,
  }
}

async function claimNextDueJob(workerId, now = new Date()) {
  if (!isDbConnected()) return null

  const leaseUntil = new Date(now.getTime() + LEASE_TIMEOUT_MS)
  return ReminderJob.findOneAndUpdate(
    {
      status: { $in: ['pending', 'retry_pending'] },
      runAt: { $lte: now },
    },
    {
      $set: {
        status: 'claimed',
        workerId,
        lockedUntil: leaseUntil,
      },
      $inc: { attempts: 1 },
    },
    {
      sort: { runAt: 1 },
      returnDocument: 'after',
    },
  ).lean()
}

async function verifyLinkedEntitiesActive(reminder) {
  if (reminder.linkedScheduleId) {
    const sch = await AssistantSchedule.findOne({
      _id: reminder.linkedScheduleId,
      telegramUserId: reminder.telegramUserId,
    }).select('status').lean()
    if (!sch || sch.status === 'cancelled') return false
  }
  if (reminder.linkedTaskId) {
    const tsk = await AssistantTask.findOne({
      _id: reminder.linkedTaskId,
      telegramUserId: reminder.telegramUserId,
    }).select('status').lean()
    if (!tsk || tsk.status === 'completed' || tsk.status === 'cancelled') return false
  }
  return true
}

async function processJob(job, workerId, { now = new Date(), deliveryFn = deliverReminder } = {}) {
  const locked = await ReminderJob.findOneAndUpdate(
    { _id: job._id, status: 'claimed', workerId },
    { $set: { status: 'processing' } },
    { returnDocument: 'after' },
  ).lean()

  if (!locked) {
    return { status: 'skipped_lost_lock' }
  }

  const reminder = await AssistantReminder.findById(locked.reminderId).lean()
  if (!reminder || reminder.status !== 'active') {
    await ReminderJob.updateOne(
      { _id: locked._id },
      { $set: { status: 'cancelled', lockedUntil: null, lastError: 'Parent reminder inactive or deleted' } },
    )
    return { status: 'cancelled' }
  }

  const linkedActive = await verifyLinkedEntitiesActive(reminder)
  if (!linkedActive) {
    await AssistantReminder.updateOne(
      { _id: reminder._id },
      { $set: { status: 'cancelled', nextExecutionAt: null } },
    )
    await ReminderJob.updateOne(
      { _id: locked._id },
      { $set: { status: 'cancelled', lockedUntil: null, lastError: 'Linked schedule or task no longer active' } },
    )
    return { status: 'cancelled' }
  }

  const settings = await AssistantSettings.findOne({ telegramUserId: reminder.telegramUserId }).lean()

  if (reminder.type === 'morning_briefing' || reminder.type === 'evening_report') {
    if (settings) {
      const enabled = reminder.type === 'morning_briefing'
        ? Boolean(settings.dailyBriefingEnabled)
        : Boolean(settings.eveningReportEnabled)
      if (!enabled) {
        await AssistantReminder.updateOne(
          { _id: reminder._id },
          { $set: { status: 'paused', nextExecutionAt: null } },
        )
        await ReminderJob.updateOne(
          { _id: locked._id },
          { $set: { status: 'cancelled', lockedUntil: null, lastError: 'Briefing disabled in settings' } },
        )
        return { status: 'cancelled' }
      }
    }
  }

  const quietCheck = shouldDeferForQuietHours(reminder, settings, now)
  if (quietCheck.defer) {
    await ReminderJob.updateOne(
      { _id: locked._id },
      {
        $set: {
          status: 'pending',
          runAt: quietCheck.deferUntil,
          lockedUntil: null,
          attempts: Math.max(0, locked.attempts - 1),
          lastError: 'Deferred due to quiet hours',
        },
      },
    )
    return { status: 'deferred_quiet_hours', deferUntil: quietCheck.deferUntil }
  }

  let delivery
  try {
    delivery = await deliveryFn(reminder)
  } catch (err) {
    delivery = { delivered: false, recoverable: true, reason: err?.message || 'unexpected_delivery_exception' }
  }

  if (delivery.delivered) {
    await ReminderJob.updateOne(
      { _id: locked._id },
      {
        $set: {
          status: 'delivered',
          deliveredAt: now,
          lockedUntil: null,
          deliveryResult: { messageId: delivery.messageId || null },
          lastError: '',
        },
      },
    )

    const nextExec = computeNextExecutionAt(reminder, locked.scheduledFor)
    if (nextExec) {
      await AssistantReminder.updateOne(
        { _id: reminder._id },
        { $set: { lastExecutionAt: now, nextExecutionAt: nextExec, snoozedUntil: null } },
      )
      await enqueueJobForReminder(reminder, nextExec)
    } else {
      await AssistantReminder.updateOne(
        { _id: reminder._id },
        { $set: { status: 'completed', lastExecutionAt: now, nextExecutionAt: null, snoozedUntil: null } },
      )
    }
    return { status: 'delivered', nextExecutionAt: nextExec }
  }

  const canRetry = delivery.recoverable && locked.attempts < locked.maxAttempts
  if (canRetry) {
    const expBackoffMs = BASE_BACKOFF_MS * Math.pow(2, Math.max(0, locked.attempts - 1))
    const backoffMs = Math.max(expBackoffMs, Number(delivery.retryAfterMs) || 0)
    const nextRunAt = new Date(now.getTime() + backoffMs)
    await ReminderJob.updateOne(
      { _id: locked._id },
      {
        $set: {
          status: 'retry_pending',
          runAt: nextRunAt,
          lockedUntil: null,
          lastError: String(delivery.reason || 'recoverable_failure').slice(0, 500),
        },
      },
    )
    return { status: 'retry_pending', nextRunAt, attempts: locked.attempts }
  }

  await ReminderJob.updateOne(
    { _id: locked._id },
    {
      $set: {
        status: 'failed',
        lockedUntil: null,
        lastError: String(delivery.reason || 'permanent_failure').slice(0, 500),
      },
    },
  )
  return { status: 'failed', attempts: locked.attempts }
}

async function runWorkerTick({ workerId = generateWorkerId(), now = new Date(), maxJobs = 10, deliveryFn = deliverReminder } = {}) {
  if (!isDbConnected()) return { recovered: 0, processed: 0, results: [] }

  const recovery = await recoverAbandonedJobs(now)
  const results = []

  for (let i = 0; i < maxJobs; i += 1) {
    const job = await claimNextDueJob(workerId, now)
    if (!job) break
    const outcome = await processJob(job, workerId, { now, deliveryFn })
    results.push({ jobId: String(job._id), ...outcome })
  }

  return {
    recovered: recovery.recovered,
    failedOnRecovery: recovery.failed,
    processed: results.length,
    results,
  }
}

function startWorkerLoop({ intervalMs = WORKER_POLL_INTERVAL_MS, workerId = generateWorkerId() } = {}) {
  if (workerRunning) return workerId
  workerRunning = true
  console.log(`[reminder-worker] Started (${workerId}, interval: ${intervalMs}ms)`)

  const tick = async () => {
    if (!workerRunning) return
    try {
      await runWorkerTick({ workerId })
    } catch (err) {
      console.error('[reminder-worker] Tick error:', err.message)
    }
    if (workerRunning) {
      workerTimer = setTimeout(tick, intervalMs)
    }
  }

  workerTimer = setTimeout(tick, 500)
  return workerId
}

function stopWorkerLoop() {
  workerRunning = false
  if (workerTimer) {
    clearTimeout(workerTimer)
    workerTimer = null
  }
  console.log('[reminder-worker] Stopped.')
}

module.exports = {
  generateWorkerId,
  recoverAbandonedJobs,
  claimNextDueJob,
  processJob,
  runWorkerTick,
  startWorkerLoop,
  stopWorkerLoop,
}
