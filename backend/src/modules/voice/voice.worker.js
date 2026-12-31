const fs = require('fs')
const os = require('os')
const path = require('path')
const mongoose = require('mongoose')
const config = require('../../infrastructure/config')
const { connectDBWithRetry, sanitizeDbErrorMessage } = require('../../infrastructure/database/db')
const { getAllowedTelegramUserId } = require('../assistant/assistant.config')
const { isDbConnected } = require('../assistant/assistant.repository')
const AssistantSettings = require('../assistant/models/AssistantSettings')
const AssistantReminder = require('../reminders/reminder.model')
const ReminderJob = require('../reminders/reminderJob.model')
const { WORKER_POLL_INTERVAL_MS } = require('../reminders/reminder.constants')
const {
  generateWorkerId,
  startWorkerLoop,
  stopWorkerLoop,
  runWorkerTick,
} = require('../reminders/reminder.worker')
const { deliverReminderWithVoicePolicy } = require('../reminders/reminder.delivery')
const { listAvailableVoices } = require('./voice.provider')
const { resetVoiceServiceState } = require('./voice.service')
const { AVAILABLE_VOICES } = require('./voice.constants')

const ALLOWED_WORKER_MODES = new Set(['voice', 'all'])

function resolveWorkerMode(mode) {
  const normalized = String(mode || config.windowsVoiceWorkerMode || 'all').trim().toLowerCase()
  return ALLOWED_WORKER_MODES.has(normalized) ? normalized : 'all'
}

function isProcessAlive(pid) {
  const numPid = Number(pid)
  if (!Number.isInteger(numPid) || numPid <= 0) return false
  try {
    process.kill(numPid, 0)
    return true
  } catch (err) {
    return err?.code === 'EPERM'
  }
}

async function acquireWorkerLock(lockFilePath, { currentPid = process.pid } = {}) {
  if (!lockFilePath) return false
  await fs.promises.mkdir(path.dirname(lockFilePath), { recursive: true })

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const handle = await fs.promises.open(lockFilePath, 'wx')
      try {
        await handle.writeFile(JSON.stringify({
          pid: currentPid,
          startedAt: new Date().toISOString(),
        }), 'utf8')
      } finally {
        await handle.close()
      }
      return true
    } catch (err) {
      if (err?.code !== 'EEXIST') throw err

      let existingPid = null
      try {
        const raw = await fs.promises.readFile(lockFilePath, 'utf8')
        const parsed = JSON.parse(raw)
        existingPid = parsed?.pid
      } catch {
        existingPid = null
      }

      if (existingPid && existingPid !== currentPid && isProcessAlive(existingPid)) {
        const dupErr = new Error(`Windows voice worker is already running (PID ${existingPid}).`)
        dupErr.code = 'WORKER_ALREADY_RUNNING'
        throw dupErr
      }

      await fs.promises.rm(lockFilePath, { force: true }).catch(() => {})
    }
  }

  const err = new Error('Unable to acquire Windows voice worker lock.')
  err.code = 'WORKER_LOCK_FAILED'
  throw err
}

async function releaseWorkerLock(lockFilePath) {
  if (!lockFilePath) return
  try {
    const raw = await fs.promises.readFile(lockFilePath, 'utf8')
    const parsed = JSON.parse(raw)
    if (parsed?.pid && parsed.pid !== process.pid) return
  } catch {
    // Best-effort cleanup when file missing or unreadable
  }
  await fs.promises.rm(lockFilePath, { force: true }).catch(() => {})
}

let heartbeatWriteChain = Promise.resolve()

async function writeWorkerHeartbeat(heartbeatFilePath, payload) {
  if (!heartbeatFilePath) return
  const task = async () => {
    await fs.promises.mkdir(path.dirname(heartbeatFilePath), { recursive: true })
    const tmpPath = `${heartbeatFilePath}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`
    try {
      await fs.promises.writeFile(tmpPath, JSON.stringify({
        ...payload,
        updatedAt: new Date().toISOString(),
      }, null, 2), 'utf8')
      await fs.promises.rename(tmpPath, heartbeatFilePath)
    } finally {
      await fs.promises.rm(tmpPath, { force: true }).catch(() => {})
    }
  }
  heartbeatWriteChain = heartbeatWriteChain.then(task, task).catch(() => {})
  return heartbeatWriteChain
}

async function cleanupOrphanedEdgeTtsTempDirs({
  baseDir = os.tmpdir(),
  maxAgeMs = 15 * 60 * 1000,
  nowMs = Date.now(),
} = {}) {
  let removed = 0
  try {
    const entries = await fs.promises.readdir(baseDir, { withFileTypes: true })
    for (const entry of entries) {
      if (!entry.isDirectory() || !entry.name.startsWith('edge-tts-')) continue
      const fullPath = path.join(baseDir, entry.name)
      try {
        const stat = await fs.promises.stat(fullPath)
        if (nowMs - stat.mtimeMs >= maxAgeMs) {
          await fs.promises.rm(fullPath, { recursive: true, force: true })
          removed += 1
        }
      } catch {
        // Ignore transient cleanup race
      }
    }
  } catch {
    // Ignore tmpdir read failure
  }
  return removed
}

function logJobOutcomes(workerId, tickResult) {
  if (!tickResult || !Array.isArray(tickResult.results)) return
  if (tickResult.recovered > 0) {
    console.log(`[voice-worker:${workerId}] Recovered ${tickResult.recovered} abandoned job(s).`)
  }
  for (const item of tickResult.results) {
    const meta = [
      `jobId=${item.jobId}`,
      item.reminderId ? `reminderId=${item.reminderId}` : null,
      item.reminderType ? `type=${item.reminderType}` : null,
      `status=${item.status}`,
      item.channel ? `channel=${item.channel}` : null,
      item.fallbackUsed ? 'fallback=text' : null,
    ].filter(Boolean).join(' ')
    console.log(`[voice-worker:${workerId}] ${meta}`)
  }
}

async function validateWorkerPrerequisites({ checkVoices = true } = {}) {
  const allowedUserId = getAllowedTelegramUserId()
  const missing = []
  if (!allowedUserId) missing.push('TELEGRAM_ASSISTANT_ALLOWED_USER_ID')
  if (!config.telegramBotToken) missing.push('TELEGRAM_BOT_TOKEN')
  if (!config.mongoUri) missing.push('MONGO_URI')

  if (missing.length > 0) {
    const err = new Error(`Missing required voice worker configuration: ${missing.join(', ')}`)
    err.code = 'VOICE_WORKER_CONFIG_INVALID'
    err.missing = missing
    throw err
  }

  let verifiedVoices = []
  if (checkVoices) {
    const available = await listAvailableVoices({ forceRefresh: true })
    const expected = [...AVAILABLE_VOICES.en, ...AVAILABLE_VOICES.am]
    verifiedVoices = expected.filter((v) => available.has(v))
    if (verifiedVoices.length === 0 && available.size > 0) {
      const err = new Error('No expected English or Amharic Edge TTS voices were found.')
      err.code = 'VOICE_VOICES_MISSING'
      throw err
    }
  }

  return {
    allowedUserId,
    verifiedVoices,
  }
}

async function deliverVoiceWorkerJob(reminder, context = {}) {
  return deliverReminderWithVoicePolicy(reminder, context)
}

async function startWindowsVoiceWorker({
  workerId = generateWorkerId('win-voice'),
  workerMode = config.windowsVoiceWorkerMode,
  concurrency = config.windowsVoiceWorkerConcurrency,
  pollIntervalMs = config.windowsVoiceWorkerPollMs || WORKER_POLL_INTERVAL_MS,
  maxJobs = 10,
  lockFilePath = '',
  heartbeatFilePath = '',
  checkVoicesOnStart = true,
  connectDb = true,
  syncDbIndexes = true,
  disconnectOnStop = true,
  deliveryFn = deliverVoiceWorkerJob,
} = {}) {
  let shuttingDown = false
  const resolvedMode = resolveWorkerMode(workerMode)
  const prereqs = await validateWorkerPrerequisites({ checkVoices: checkVoicesOnStart })

  await acquireWorkerLock(lockFilePath)
  const cleanedTempDirs = await cleanupOrphanedEdgeTtsTempDirs()
  if (cleanedTempDirs > 0) {
    console.log(`[voice-worker:${workerId}] Cleaned ${cleanedTempDirs} orphaned temporary audio directory(ies).`)
  }

  const onDisconnected = () => {
    console.warn(`[voice-worker:${workerId}] MongoDB disconnected. Worker paused until reconnected.`)
  }
  const onReconnected = () => {
    console.log(`[voice-worker:${workerId}] MongoDB reconnected. Resuming polling.`)
  }
  const onError = (err) => {
    console.error(`[voice-worker:${workerId}] MongoDB error: ${sanitizeDbErrorMessage(err)}`)
  }

  try {
    if (connectDb && !isDbConnected()) {
      await connectDBWithRetry({
        mongoUri: config.mongoUri,
        shouldStop: () => shuttingDown,
      })
    }

    if (shuttingDown) {
      await releaseWorkerLock(lockFilePath)
      return null
    }

    if (syncDbIndexes && isDbConnected()) {
      await Promise.all([
        AssistantReminder.syncIndexes(),
        ReminderJob.syncIndexes(),
        AssistantSettings.syncIndexes(),
      ])
    }

    mongoose.connection.on('disconnected', onDisconnected)
    mongoose.connection.on('reconnected', onReconnected)
    mongoose.connection.on('error', onError)

    await writeWorkerHeartbeat(heartbeatFilePath, {
      status: 'running',
      workerId,
      pid: process.pid,
      mode: resolvedMode,
      concurrency,
      dbConnected: isDbConnected(),
      verifiedVoicesCount: prereqs.verifiedVoices.length,
    })

    const stats = { totalProcessed: 0, totalRecovered: 0, ticks: 0, lastTickDurationMs: 0 }

    startWorkerLoop({
      workerId,
      intervalMs: pollIntervalMs,
      maxJobs,
      concurrency,
      workerMode: resolvedMode,
      authorizedUserId: prereqs.allowedUserId,
      workerRole: 'windows_voice_worker',
      deliveryFn,
      onTickResult: (res) => {
        stats.ticks += 1
        stats.totalProcessed += res?.processed || 0
        stats.totalRecovered += res?.recovered || 0
        stats.lastTickDurationMs = res?.durationMs || 0
        logJobOutcomes(workerId, res)
        void writeWorkerHeartbeat(heartbeatFilePath, {
          status: shuttingDown ? 'stopping' : 'running',
          workerId,
          pid: process.pid,
          mode: resolvedMode,
          concurrency,
          dbConnected: isDbConnected(),
          memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
          stats,
        })
      },
    })

    return {
      workerId,
      workerMode: resolvedMode,
      authorizedUserId: prereqs.allowedUserId,
      verifiedVoices: prereqs.verifiedVoices,
      runOnce: (now = new Date()) => runWorkerTick({
        workerId,
        now,
        maxJobs,
        concurrency,
        workerMode: resolvedMode,
        authorizedUserId: prereqs.allowedUserId,
        workerRole: 'windows_voice_worker',
        deliveryFn,
      }),
      async stop({ drainTimeoutMs = 10000 } = {}) {
        if (shuttingDown) return
        shuttingDown = true
        await stopWorkerLoop({ drainTimeoutMs })
        resetVoiceServiceState()
        mongoose.connection.off('disconnected', onDisconnected)
        mongoose.connection.off('reconnected', onReconnected)
        mongoose.connection.off('error', onError)
        await writeWorkerHeartbeat(heartbeatFilePath, {
          status: 'stopped',
          workerId,
          pid: process.pid,
          mode: resolvedMode,
          dbConnected: isDbConnected(),
          memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
          stats,
        })
        await releaseWorkerLock(lockFilePath)
        if (disconnectOnStop && mongoose.connection?.readyState !== 0) {
          await mongoose.disconnect().catch(() => {})
        }
      },
    }
  } catch (err) {
    await releaseWorkerLock(lockFilePath)
    throw err
  }
}

async function runWorkerHealthCheck({
  lockFilePath = '',
  heartbeatFilePath = '',
  checkVoices = true,
  connectDb = false,
  disconnectAfter = false,
} = {}) {
  const allowedUserId = getAllowedTelegramUserId()
  const configOk = Boolean(allowedUserId && config.telegramBotToken && config.mongoUri)

  let dbOk = isDbConnected()
  let dbError = ''
  if (!dbOk && connectDb && config.mongoUri) {
    try {
      await connectDBWithRetry({ mongoUri: config.mongoUri, maxAttempts: 2, initialDelayMs: 500 })
      dbOk = isDbConnected()
    } catch (err) {
      dbError = sanitizeDbErrorMessage(err)
    }
  }

  const queue = {
    pending: 0,
    voicePending: 0,
    processing: 0,
    retryPending: 0,
    failed: 0,
  }

  if (dbOk) {
    const scope = allowedUserId ? { telegramUserId: allowedUserId } : {}
    const [pending, voicePending, processing, retryPending, failed] = await Promise.all([
      ReminderJob.countDocuments({ ...scope, status: 'pending' }),
      ReminderJob.countDocuments({ ...scope, status: 'pending', deliveryChannel: 'voice' }),
      ReminderJob.countDocuments({ ...scope, status: { $in: ['claimed', 'processing'] } }),
      ReminderJob.countDocuments({ ...scope, status: 'retry_pending' }),
      ReminderJob.countDocuments({ ...scope, status: 'failed' }),
    ])
    Object.assign(queue, { pending, voicePending, processing, retryPending, failed })
  }

  let edgeTts = { available: false, verifiedVoices: [] }
  if (checkVoices) {
    try {
      const voices = await listAvailableVoices({ forceRefresh: true })
      const expected = [...AVAILABLE_VOICES.en, ...AVAILABLE_VOICES.am]
      edgeTts = {
        available: voices.size > 0,
        verifiedVoices: expected.filter((v) => voices.has(v)),
      }
    } catch (err) {
      edgeTts = {
        available: false,
        verifiedVoices: [],
        error: err.code || 'VOICE_CHECK_FAILED',
      }
    }
  }

  let workerProcess = { running: false, pid: null, status: 'stopped', updatedAt: null }
  if (lockFilePath && fs.existsSync(lockFilePath)) {
    try {
      const lock = JSON.parse(await fs.promises.readFile(lockFilePath, 'utf8'))
      if (lock?.pid && isProcessAlive(lock.pid)) {
        workerProcess.running = true
        workerProcess.pid = lock.pid
        workerProcess.status = 'running'
      }
    } catch {
      // Ignore malformed lock
    }
  }
  if (heartbeatFilePath && fs.existsSync(heartbeatFilePath)) {
    try {
      const hb = JSON.parse(await fs.promises.readFile(heartbeatFilePath, 'utf8'))
      workerProcess.updatedAt = hb?.updatedAt || null
      if (!workerProcess.running && hb?.status) {
        workerProcess.status = hb.status
      }
    } catch {
      // Ignore malformed heartbeat
    }
  }

  if (disconnectAfter && mongoose.connection?.readyState !== 0) {
    await mongoose.disconnect().catch(() => {})
  }

  const ok = Boolean(configOk && dbOk && (!checkVoices || edgeTts.available))

  return {
    ok,
    checkedAt: new Date().toISOString(),
    config: {
      hasMongoUri: Boolean(config.mongoUri),
      hasTelegramToken: Boolean(config.telegramBotToken),
      hasAllowedUserId: Boolean(allowedUserId),
      workerMode: resolveWorkerMode(),
      concurrency: config.windowsVoiceWorkerConcurrency,
    },
    mongodb: {
      connected: dbOk,
      ...(dbError ? { error: dbError } : {}),
      queue,
    },
    edgeTts,
    workerProcess,
  }
}

module.exports = {
  resolveWorkerMode,
  isProcessAlive,
  acquireWorkerLock,
  releaseWorkerLock,
  writeWorkerHeartbeat,
  cleanupOrphanedEdgeTtsTempDirs,
  logJobOutcomes,
  validateWorkerPrerequisites,
  deliverVoiceWorkerJob,
  startWindowsVoiceWorker,
  runWorkerHealthCheck,
}
