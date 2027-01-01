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
let activeTickPromise = null

function generateWorkerId(prefix = 'worker') {
  return `${prefix}-${process.pid}-${crypto.randomBytes(4).toString('hex')}`
}

function buildScopeFilter({ workerMode = 'all', authorizedUserId = '' } = {}) {
  const filter = {}
  if (workerMode === 'voice') {
    filter.deliveryChannel = 'voice'
  } else if (workerMode === 'text') {
    filter.deliveryChannel = { $ne: 'voice' }
  }
  if (authorizedUserId) {
    filter.telegramUserId = String(authorizedUserId)
  }
  return filter
}

async function recoverAbandonedJobs(now = new Date(), options = {}) {
  if (!isDbConnected()) return { recovered: 0, failed: 0 }

  const scope = buildScopeFilter(options)

  const retryRes = await ReminderJob.updateMany(
    {
      ...scope,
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
      ...scope,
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

async function claimNextDueJob(workerId, now = new Date(), options = {}) {
  if (!isDbConnected()) return null

  const scope = buildScopeFilter(options)
  const leaseUntil = new Date(now.getTime() + LEASE_TIMEOUT_MS)
  return ReminderJob.findOneAndUpdate(
    {
      ...scope,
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

async function processJob(
  job,
  workerId,
  { now = new Date(), deliveryFn = deliverReminder, authorizedUserId = '', workerRole = '', settingsCache = null } = {},
) {
  const locked = await ReminderJob.findOneAndUpdate(
    { _id: job._id, status: 'claimed', workerId },
    { $set: { status: 'processing' } },
    { returnDocument: 'after' },
  ).lean()

  if (!locked) {
    return { status: 'skipped_lost_lock' }
  }

  if (authorizedUserId && String(locked.telegramUserId) !== String(authorizedUserId)) {
    await ReminderJob.updateOne(
      { _id: locked._id },
      { $set: { status: 'failed', lockedUntil: null, lastError: 'Unauthorized telegramUserId for worker scope' } },
    )
    return { status: 'failed', reason: 'unauthorized_user_scope' }
  }

  let settings
  const userKey = String(locked.telegramUserId)
  if (settingsCache && settingsCache.has(userKey)) {
    settings = settingsCache.get(userKey)
  } else {
    settings = await AssistantSettings.findOne({ telegramUserId: locked.telegramUserId }).lean()
    if (settingsCache) {
      settingsCache.set(userKey, settings)
    }
  }

  if (locked.jobKind === 'voice_test') {
    const testReminder = {
      _id: locked._id,
      telegramUserId: locked.telegramUserId,
      type: 'voice_test',
      title: 'Voice Test',
      voiceTest: locked.voiceTest || {},
    }
    const isFinalAttempt = locked.attempts >= locked.maxAttempts
    let delivery
    try {
      delivery = await deliveryFn(testReminder, {
        settings,
        job: locked,
        isFinalAttempt,
      })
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
            deliveryResult: {
              messageId: delivery.messageId || null,
              channel: delivery.channel || 'voice',
              fallbackUsed: Boolean(delivery.fallbackUsed),
              ...(delivery.ttsErrorCode ? { ttsErrorCode: delivery.ttsErrorCode } : {}),
              ...(delivery.voiceId ? { voiceId: delivery.voiceId } : {}),
              ...(delivery.language ? { language: delivery.language } : {}),
              ...(workerRole ? { workerRole } : {}),
            },
            lastError: '',
          },
        },
      )
      return {
        status: 'delivered',
        channel: delivery.channel || 'voice',
        fallbackUsed: Boolean(delivery.fallbackUsed),
        reminderType: 'voice_test',
      }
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
      return { status: 'retry_pending', nextRunAt, attempts: locked.attempts, reminderType: 'voice_test' }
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
    return { status: 'failed', attempts: locked.attempts, reminderType: 'voice_test' }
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

  const isFinalAttempt = locked.attempts >= locked.maxAttempts
  let delivery
  try {
    delivery = await deliveryFn(reminder, {
      settings,
      job: locked,
      isFinalAttempt,
    })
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
          deliveryResult: {
            messageId: delivery.messageId || null,
            channel: delivery.channel || 'text',
            fallbackUsed: Boolean(delivery.fallbackUsed),
            ...(delivery.ttsErrorCode ? { ttsErrorCode: delivery.ttsErrorCode } : {}),
            ...(delivery.voiceId ? { voiceId: delivery.voiceId } : {}),
            ...(delivery.language ? { language: delivery.language } : {}),
            ...(workerRole ? { workerRole } : {}),
          },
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
      await enqueueJobForReminder(reminder, nextExec, { settings })
    } else {
      await AssistantReminder.updateOne(
        { _id: reminder._id },
        { $set: { status: 'completed', lastExecutionAt: now, nextExecutionAt: null, snoozedUntil: null } },
      )
    }
    return {
      status: 'delivered',
      channel: delivery.channel || 'text',
      fallbackUsed: Boolean(delivery.fallbackUsed),
      nextExecutionAt: nextExec,
      reminderType: reminder.type,
    }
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
    return { status: 'retry_pending', nextRunAt, attempts: locked.attempts, reminderType: reminder.type }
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
  return { status: 'failed', attempts: locked.attempts, reminderType: reminder.type }
}

const RECOVERY_INTERVAL_MS = 60 * 1000

async function runWorkerTick({
  workerId = generateWorkerId(),
  now = new Date(),
  maxJobs = 10,
  concurrency = 1,
  workerMode = 'all',
  authorizedUserId = '',
  workerRole = '',
  deliveryFn = deliverReminder,
  skipRecovery = false,
} = {}) {
  if (!isDbConnected()) return { recovered: 0, failedOnRecovery: 0, processed: 0, durationMs: 0, results: [] }

  const tickStarted = Date.now()
  const scope = { workerMode, authorizedUserId }
  const recovery = skipRecovery ? { recovered: 0, failed: 0 } : await recoverAbandonedJobs(now, scope)
  const settingsCache = new Map()
  const results = []
  const safeMaxJobs = Math.max(1, Number(maxJobs) || 10)
  const safeConcurrency = Math.min(Math.max(1, Number(concurrency) || 1), safeMaxJobs)

  let remaining = safeMaxJobs

  while (remaining > 0) {
    const batchSize = Math.min(safeConcurrency, remaining)
    const claimedJobs = []
    for (let i = 0; i < batchSize; i += 1) {
      const job = await claimNextDueJob(workerId, now, scope)
      if (!job) break
      claimedJobs.push(job)
    }

    if (claimedJobs.length === 0) break
    remaining -= claimedJobs.length

    if (claimedJobs.length === 1) {
      const outcome = await processJob(claimedJobs[0], workerId, {
        now,
        deliveryFn,
        authorizedUserId,
        workerRole,
        settingsCache,
      })
      results.push({ jobId: String(claimedJobs[0]._id), reminderId: String(claimedJobs[0].reminderId), ...outcome })
    } else {
      const batchOutcomes = await Promise.all(
        claimedJobs.map(async (job) => {
          const outcome = await processJob(job, workerId, {
            now,
            deliveryFn,
            authorizedUserId,
            workerRole,
            settingsCache,
          })
          return { jobId: String(job._id), reminderId: String(job.reminderId), ...outcome }
        }),
      )
      results.push(...batchOutcomes)
    }
  }

  return {
    recovered: recovery.recovered,
    failedOnRecovery: recovery.failed,
    processed: results.length,
    durationMs: Date.now() - tickStarted,
    results,
  }
}

function startWorkerLoop({
  intervalMs = WORKER_POLL_INTERVAL_MS,
  recoveryIntervalMs = RECOVERY_INTERVAL_MS,
  workerId = generateWorkerId(),
  maxJobs = 10,
  concurrency = 1,
  workerMode = 'all',
  authorizedUserId = '',
  workerRole = '',
  deliveryFn = deliverReminder,
  onTickResult = null,
} = {}) {
  if (workerRunning) return workerId
  workerRunning = true
  let lastRecoveryAt = 0
  console.log(`[reminder-worker] Started (${workerId}, mode: ${workerMode}, concurrency: ${concurrency}, interval: ${intervalMs}ms)`)

  const tick = async () => {
    if (!workerRunning) return
    const nowMs = Date.now()
    const skipRecovery = lastRecoveryAt > 0 && (nowMs - lastRecoveryAt) < recoveryIntervalMs
    if (!skipRecovery) {
      lastRecoveryAt = nowMs
    }
    const run = runWorkerTick({
      workerId,
      maxJobs,
      concurrency,
      workerMode,
      authorizedUserId,
      workerRole,
      deliveryFn,
      skipRecovery,
    })
      .then((res) => {
        if (typeof onTickResult === 'function') {
          onTickResult(res)
        }
        return res
      })
      .catch((err) => {
        console.error('[reminder-worker] Tick error:', err.message)
      })
      .finally(() => {
        if (activeTickPromise === run) {
          activeTickPromise = null
        }
      })

    activeTickPromise = run
    await run

    if (workerRunning) {
      workerTimer = setTimeout(tick, intervalMs)
    }
  }

  workerTimer = setTimeout(tick, 500)
  return workerId
}

async function stopWorkerLoop({ drainTimeoutMs = 10000 } = {}) {
  workerRunning = false
  if (workerTimer) {
    clearTimeout(workerTimer)
    workerTimer = null
  }
  if (activeTickPromise) {
    await Promise.race([
      activeTickPromise.catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, drainTimeoutMs)),
    ])
  }
  console.log('[reminder-worker] Stopped.')
}

module.exports = {
  generateWorkerId,
  buildScopeFilter,
  recoverAbandonedJobs,
  claimNextDueJob,
  processJob,
  runWorkerTick,
  startWorkerLoop,
  stopWorkerLoop,
}
