jest.mock('axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
}))

jest.mock('child_process', () => ({
  execFile: jest.fn(),
}))

const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFile } = require('child_process')
const axios = require('axios')
const mongoose = require('mongoose')
const config = require('../../../infrastructure/config')
const { connectDBWithRetry } = require('../../../infrastructure/database/db')
const AssistantSettings = require('../../assistant/models/AssistantSettings')
const AssistantReminder = require('../../reminders/reminder.model')
const ReminderJob = require('../../reminders/reminderJob.model')
const AssistantSchedule = require('../../assistant/models/AssistantSchedule')
const AssistantTask = require('../../assistant/models/AssistantTask')
const reminderService = require('../../reminders/reminder.service')
const { enqueueJobForReminder } = require('../../reminders/reminder.scheduler')
const { runWorkerTick, recoverAbandonedJobs } = require('../../reminders/reminder.worker')
const { deliverReminderWithVoicePolicy } = require('../../reminders/reminder.delivery')
const {
  acquireWorkerLock,
  releaseWorkerLock,
  cleanupOrphanedEdgeTtsTempDirs,
  startWindowsVoiceWorker,
  runWorkerHealthCheck,
} = require('../voice.worker')
const { resetVoiceProviderCache } = require('../voice.provider')
const { resetVoiceServiceState } = require('../voice.service')
const { DEFAULT_TIMEZONE } = require('../../assistant/utils/timezone')

jest.setTimeout(90000)

const VALID_MP3 = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xff, 0xfb, 0x90, 0x64, 0x00, 0x00, 0x01, 0x02])
const VOICE_LIST_STDOUT = [
  'en-US-AriaNeural  Female  General',
  'en-US-GuyNeural   Male    General',
  'am-ET-MekdesNeural Female General',
  'am-ET-AmehaNeural  Male   General',
].join('\n')

function mockEdgeTtsSuccess() {
  execFile.mockImplementation((bin, args, opts, cb) => {
    if (args.includes('--list-voices')) {
      return cb(null, VOICE_LIST_STDOUT, '')
    }
    const outIdx = args.indexOf('--write-media')
    const outPath = outIdx >= 0 ? args[outIdx + 1] : null
    if (outPath) {
      fs.writeFileSync(outPath, VALID_MP3)
    }
    return cb(null, '', '')
  })
}

describe('Phase 4 Task 2: Free Windows Voice Worker (Real MongoDB + Mocked Edge TTS & Telegram)', () => {
  const AUTHORIZED_ID = '987654325'
  const OTHER_ID = '111222333'
  const origEnv = {
    telegramBotToken: config.telegramBotToken,
    telegramAssistantAllowedUserId: config.telegramAssistantAllowedUserId,
    voiceProvider: config.voiceProvider,
    edgeTtsPythonBin: config.edgeTtsPythonBin,
    edgeTtsMaxRetries: config.edgeTtsMaxRetries,
    nodeEnv: config.nodeEnv,
  }

  let tmpRuntimeDir

  beforeAll(async () => {
    const uri = process.env.TEST_MONGO_URI || config.mongoUri || 'mongodb://127.0.0.1:27017/portfolio_assistant_test'
    await connectDBWithRetry({
      mongoUri: uri,
      dbName: 'portfolio_assistant_test',
      maxAttempts: 4,
      initialDelayMs: 1000,
    })
    await Promise.all([
      AssistantSettings.syncIndexes(),
      AssistantReminder.syncIndexes(),
      ReminderJob.syncIndexes(),
      AssistantSchedule.syncIndexes(),
      AssistantTask.syncIndexes(),
    ])
  })

  afterAll(async () => {
    await Promise.all([
      AssistantSettings.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantReminder.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      ReminderJob.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantSchedule.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantTask.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
    ])
    Object.assign(config, origEnv)
    await mongoose.disconnect()
  })

  beforeEach(async () => {
    jest.clearAllMocks()
    resetVoiceProviderCache()
    resetVoiceServiceState()
    config.telegramBotToken = '123456:TEST_BOT_TOKEN_REDACTED'
    config.telegramAssistantAllowedUserId = AUTHORIZED_ID
    config.voiceProvider = 'edge_tts'
    config.edgeTtsPythonBin = 'python'
    config.edgeTtsMaxRetries = 1
    config.nodeEnv = 'test'
    tmpRuntimeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'win-voice-worker-test-'))
    axios.post.mockResolvedValue({ data: { ok: true, result: { message_id: 2201 } } })
    mockEdgeTtsSuccess()

    await Promise.all([
      AssistantSettings.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantReminder.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      ReminderJob.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantSchedule.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantTask.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
    ])
  })

  afterEach(() => {
    if (tmpRuntimeDir) {
      fs.rmSync(tmpRuntimeDir, { recursive: true, force: true })
    }
  })

  it('starts up, enforces single-instance lock, checks health, and shuts down cleanly preserving pending jobs', async () => {
    const lockFilePath = path.join(tmpRuntimeDir, 'worker.lock.json')
    const heartbeatFilePath = path.join(tmpRuntimeDir, 'worker.heartbeat.json')

    await AssistantSettings.create({
      telegramUserId: AUTHORIZED_ID,
      voiceEnabled: true,
      voiceDeliveryReminders: true,
    })

    const refNow = new Date('2027-02-01T05:00:00.000Z')
    await reminderService.createReminder(AUTHORIZED_ID, {
      title: 'Future Pending Job',
      type: 'custom',
      scheduledAt: '2027-02-01 18:00',
      timezone: DEFAULT_TIMEZONE,
    }, { referenceNow: refNow })

    const worker = await startWindowsVoiceWorker({
      workerId: 'win-voice-test-1',
      workerMode: 'all',
      concurrency: 1,
      pollIntervalMs: 60000,
      lockFilePath,
      heartbeatFilePath,
      checkVoicesOnStart: true,
      connectDb: false,
      syncDbIndexes: false,
      disconnectOnStop: false,
    })

    expect(worker.verifiedVoices).toEqual(expect.arrayContaining(['en-US-AriaNeural', 'am-ET-MekdesNeural']))
    expect(fs.existsSync(lockFilePath)).toBe(true)

    // Duplicate startup from another process blocked while first worker lock is held by live PID
    await expect(acquireWorkerLock(lockFilePath, { currentPid: process.pid + 99999 }))
      .rejects.toMatchObject({ code: 'WORKER_ALREADY_RUNNING' })

    const health = await runWorkerHealthCheck({
      lockFilePath,
      heartbeatFilePath,
      checkVoices: true,
    })
    expect(health.ok).toBe(true)
    expect(health.workerProcess.running).toBe(true)
    expect(health.mongodb.queue.pending).toBe(1)
    expect(health.mongodb.queue.voicePending).toBe(1)

    await worker.stop({ drainTimeoutMs: 2000 })
    expect(fs.existsSync(lockFilePath)).toBe(false)

    // Pending future job must remain untouched after shutdown
    const remaining = await ReminderJob.find({ telegramUserId: AUTHORIZED_ID, status: 'pending' }).lean()
    expect(remaining).toHaveLength(1)
    await releaseWorkerLock(lockFilePath)
  })

  it('delivers English and Amharic voice for custom, schedule, task, briefing, and evening report jobs', async () => {
    await AssistantSettings.create({
      telegramUserId: AUTHORIZED_ID,
      dailyBriefingEnabled: true,
      eveningReportEnabled: true,
      voiceEnabled: true,
      voiceLanguage: 'am',
      voiceAnnouncementLanguage: 'bilingual',
      voiceEnglishId: 'en-US-AriaNeural',
      voiceAmharicId: 'am-ET-MekdesNeural',
      voiceDeliveryReminders: true,
      voiceDeliveryMorningBriefing: true,
      voiceDeliveryEveningReport: true,
    })

    const refNow = new Date('2027-02-01T05:00:00.000Z')
    const dueNow = new Date('2027-02-01T06:30:00.000Z')

    const custom = await reminderService.createReminder(AUTHORIZED_ID, {
      title: 'Team Sync የቡድን ስብሰባ',
      type: 'custom',
      scheduledAt: '2027-02-01 09:00',
    }, { referenceNow: refNow })

    const schedule = await AssistantReminder.create({
      telegramUserId: AUTHORIZED_ID,
      title: 'Architecture Review',
      type: 'schedule_reminder',
      scheduledAt: new Date('2027-02-01T06:00:00.000Z'),
      nextExecutionAt: new Date('2027-02-01T06:00:00.000Z'),
      timezone: DEFAULT_TIMEZONE,
    })
    await enqueueJobForReminder(schedule, schedule.scheduledAt)

    const taskRem = await AssistantReminder.create({
      telegramUserId: AUTHORIZED_ID,
      title: 'Submit Spec',
      type: 'task_deadline',
      scheduledAt: new Date('2027-02-01T06:00:00.000Z'),
      nextExecutionAt: new Date('2027-02-01T06:00:00.000Z'),
      timezone: DEFAULT_TIMEZONE,
    })
    await enqueueJobForReminder(taskRem, taskRem.scheduledAt)

    const morning = await AssistantReminder.create({
      telegramUserId: AUTHORIZED_ID,
      title: 'Daily Morning Briefing',
      type: 'morning_briefing',
      scheduledAt: new Date('2027-02-01T04:00:00.000Z'),
      nextExecutionAt: new Date('2027-02-01T04:00:00.000Z'),
      recurrence: { type: 'daily', interval: 1 },
      timezone: DEFAULT_TIMEZONE,
    })
    await enqueueJobForReminder(morning, morning.scheduledAt)

    const evening = await AssistantReminder.create({
      telegramUserId: AUTHORIZED_ID,
      title: 'Evening Productivity Report',
      type: 'evening_report',
      scheduledAt: new Date('2027-02-01T06:10:00.000Z'),
      nextExecutionAt: new Date('2027-02-01T06:10:00.000Z'),
      recurrence: { type: 'daily', interval: 1 },
      timezone: DEFAULT_TIMEZONE,
    })
    await enqueueJobForReminder(evening, evening.scheduledAt)

    const tick = await runWorkerTick({
      workerId: 'win-voice-worker-1',
      now: dueNow,
      concurrency: 2,
      workerMode: 'voice',
      authorizedUserId: AUTHORIZED_ID,
      workerRole: 'windows_voice_worker',
      deliveryFn: deliverReminderWithVoicePolicy,
    })

    expect(tick.processed).toBe(5)
    expect(tick.results.every((r) => r.status === 'delivered' && r.channel === 'voice')).toBe(true)

    const sendVoiceCalls = axios.post.mock.calls.filter(([url]) => String(url).includes('/sendVoice'))
    expect(sendVoiceCalls).toHaveLength(5)

    // Bilingual custom reminder must invoke both English and Amharic voices
    const edgeVoicesUsed = execFile.mock.calls
      .filter(([, args]) => args.includes('--voice'))
      .map(([, args]) => args[args.indexOf('--voice') + 1])
    expect(edgeVoicesUsed).toContain('en-US-AriaNeural')
    expect(edgeVoicesUsed).toContain('am-ET-MekdesNeural')

    const deliveredCustomJob = await ReminderJob.findOne({ reminderId: custom._id }).lean()
    expect(deliveredCustomJob.deliveryResult.channel).toBe('voice')
    expect(deliveredCustomJob.deliveryResult.workerRole).toBe('windows_voice_worker')
  })

  it('prevents competing text workers from claiming voice jobs and avoids duplicate execution', async () => {
    await AssistantSettings.create({
      telegramUserId: AUTHORIZED_ID,
      voiceEnabled: true,
      voiceDeliveryReminders: true,
    })

    const refNow = new Date('2027-02-01T05:00:00.000Z')
    const dueNow = new Date('2027-02-01T06:30:00.000Z')
    await reminderService.createReminder(AUTHORIZED_ID, {
      title: 'Voice Reserved Reminder',
      type: 'custom',
      scheduledAt: '2027-02-01 09:00',
    }, { referenceNow: refNow })

    // Text-only cloud worker must skip voice jobs completely
    const textWorkerRes = await runWorkerTick({
      workerId: 'cloud-text-worker',
      now: dueNow,
      workerMode: 'text',
      authorizedUserId: AUTHORIZED_ID,
    })
    expect(textWorkerRes.processed).toBe(0)

    // Concurrent Windows voice workers only claim the job once
    const [w1, w2] = await Promise.all([
      runWorkerTick({
        workerId: 'win-voice-a',
        now: dueNow,
        workerMode: 'voice',
        authorizedUserId: AUTHORIZED_ID,
        deliveryFn: deliverReminderWithVoicePolicy,
      }),
      runWorkerTick({
        workerId: 'win-voice-b',
        now: dueNow,
        workerMode: 'voice',
        authorizedUserId: AUTHORIZED_ID,
        deliveryFn: deliverReminderWithVoicePolicy,
      }),
    ])

    expect(w1.processed + w2.processed).toBe(1)
    expect(axios.post).toHaveBeenCalledTimes(1)
  })

  it('retains text behavior when voice is disabled and falls back to text when TTS or Telegram sendVoice fails', async () => {
    // 1. Voice disabled -> normal text delivery
    await AssistantSettings.create({
      telegramUserId: AUTHORIZED_ID,
      voiceEnabled: false,
      voiceDeliveryReminders: false,
    })

    const refNow = new Date('2027-02-01T05:00:00.000Z')
    const dueNow = new Date('2027-02-01T06:30:00.000Z')
    await reminderService.createReminder(AUTHORIZED_ID, {
      title: 'Text Only Reminder',
      type: 'custom',
      scheduledAt: '2027-02-01 09:00',
    }, { referenceNow: refNow })

    const textRes = await runWorkerTick({
      workerId: 'win-all',
      now: dueNow,
      workerMode: 'all',
      authorizedUserId: AUTHORIZED_ID,
      deliveryFn: deliverReminderWithVoicePolicy,
    })
    expect(textRes.results[0]).toMatchObject({ status: 'delivered', channel: 'text', fallbackUsed: false })
    expect(String(axios.post.mock.calls[0][0])).toContain('/sendMessage')

    // 2. Enable voice + simulate recoverable Edge TTS network failure -> retries, then falls back to text on final attempt
    await AssistantSettings.updateOne(
      { telegramUserId: AUTHORIZED_ID },
      { $set: { voiceEnabled: true, voiceDeliveryReminders: true, voiceLanguage: 'en', voiceAnnouncementLanguage: 'en' } },
    )
    execFile.mockImplementation((bin, args, opts, cb) => {
      if (args.includes('--list-voices')) return cb(null, VOICE_LIST_STDOUT, '')
      const netErr = new Error('ClientConnectorError: network reset')
      netErr.stderr = 'ClientConnectorError'
      return cb(netErr, '', 'ClientConnectorError')
    })

    const retryRem = await reminderService.createReminder(AUTHORIZED_ID, {
      title: 'Network Retry Then Fallback',
      type: 'custom',
      scheduledAt: '2027-02-01 09:10',
    }, { referenceNow: refNow })

    // Advance attempts to maxAttempts - 1 first to verify retry_pending, then final attempt falls back to text
    const retryTick1 = await runWorkerTick({
      workerId: 'win-voice',
      now: dueNow,
      workerMode: 'voice',
      authorizedUserId: AUTHORIZED_ID,
      deliveryFn: deliverReminderWithVoicePolicy,
    })
    expect(retryTick1.results[0].status).toBe('retry_pending')

    await ReminderJob.updateOne(
      { reminderId: retryRem._id },
      { $set: { attempts: 3, runAt: dueNow } },
    )
    const fallbackTick = await runWorkerTick({
      workerId: 'win-voice',
      now: dueNow,
      workerMode: 'voice',
      authorizedUserId: AUTHORIZED_ID,
      deliveryFn: deliverReminderWithVoicePolicy,
    })
    expect(fallbackTick.results[0]).toMatchObject({
      status: 'delivered',
      channel: 'text_fallback',
      fallbackUsed: true,
    })

    // 3. Telegram sendVoice permanent bot-blocked error fails safely without infinite retries
    mockEdgeTtsSuccess()
    axios.post.mockResolvedValue({
      data: { ok: false, description: 'Forbidden: bot was blocked by the user' },
    })
    // Ensure HTTP status 403 shape for isPermanentDeliveryFailure
    axios.post.mockRejectedValue({
      response: { status: 403, data: { description: 'Forbidden: bot was blocked by the user' } },
    })

    await reminderService.createReminder(AUTHORIZED_ID, {
      title: 'Blocked Telegram Test',
      type: 'custom',
      scheduledAt: '2027-02-01 09:15',
    }, { referenceNow: refNow })

    const failedTick = await runWorkerTick({
      workerId: 'win-voice',
      now: dueNow,
      workerMode: 'voice',
      authorizedUserId: AUTHORIZED_ID,
      deliveryFn: deliverReminderWithVoicePolicy,
    })
    expect(failedTick.results[0].status).toBe('failed')
  })

  it('recovers expired worker leases on restart, cleans orphaned temp dirs, and reconnects MongoDB cleanly', async () => {
    await AssistantSettings.create({
      telegramUserId: AUTHORIZED_ID,
      voiceEnabled: true,
      voiceDeliveryReminders: true,
    })

    const refNow = new Date('2027-02-01T05:00:00.000Z')
    const rem = await reminderService.createReminder(AUTHORIZED_ID, {
      title: 'Lease Recovery Job',
      type: 'custom',
      scheduledAt: '2027-02-01 09:00',
    }, { referenceNow: refNow })

    // Simulate crashed Windows worker with expired lease
    await ReminderJob.updateOne(
      { reminderId: rem._id },
      {
        $set: {
          status: 'processing',
          workerId: 'dead-win-worker',
          attempts: 1,
          lockedUntil: new Date('2027-02-01T05:50:00.000Z'),
        },
      },
    )

    // Disconnected DB skips tick gracefully without crashing
    Object.defineProperty(mongoose.connection, 'readyState', { value: 0, configurable: true, writable: true })
    try {
      const disconnectedTick = await runWorkerTick({ workerId: 'win-voice', now: new Date('2027-02-01T06:05:00.000Z') })
      expect(disconnectedTick.processed).toBe(0)
    } finally {
      delete mongoose.connection.readyState
    }

    // Reconnected recovery & execution
    const rec = await recoverAbandonedJobs(new Date('2027-02-01T06:05:00.000Z'), {
      workerMode: 'voice',
      authorizedUserId: AUTHORIZED_ID,
    })
    expect(rec.recovered).toBe(1)

    const tickAfterRestart = await runWorkerTick({
      workerId: 'win-voice-restarted',
      now: new Date('2027-02-01T06:05:00.000Z'),
      workerMode: 'voice',
      authorizedUserId: AUTHORIZED_ID,
      deliveryFn: deliverReminderWithVoicePolicy,
    })
    expect(tickAfterRestart.processed).toBe(1)
    expect(tickAfterRestart.results[0].status).toBe('delivered')

    // Orphaned edge-tts temp directories older than maxAgeMs are cleaned while fresh ones stay untouched
    const staleDir = fs.mkdtempSync(path.join(tmpRuntimeDir, 'edge-tts-stale-'))
    const freshDir = fs.mkdtempSync(path.join(tmpRuntimeDir, 'edge-tts-fresh-'))
    const oldTime = new Date(Date.now() - 20 * 60 * 1000)
    fs.utimesSync(staleDir, oldTime, oldTime)

    const cleanedCount = await cleanupOrphanedEdgeTtsTempDirs({
      baseDir: tmpRuntimeDir,
      maxAgeMs: 10 * 60 * 1000,
    })
    expect(cleanedCount).toBe(1)
    expect(fs.existsSync(staleDir)).toBe(false)
    expect(fs.existsSync(freshDir)).toBe(true)

    // connectDBWithRetry retries transient connection errors safely
    const origConnect = mongoose.connect
    let connectCalls = 0
    mongoose.connect = jest.fn(async () => {
      connectCalls += 1
      if (connectCalls === 1) throw new Error('ECONNREFUSED')
      return { connection: { host: 'mock-host' } }
    })
    try {
      const conn = await connectDBWithRetry({
        mongoUri: 'mongodb://user:secret@localhost:27017/test',
        maxAttempts: 2,
        initialDelayMs: 10,
      })
      expect(conn.connection.host).toBe('mock-host')
      expect(connectCalls).toBe(2)
    } finally {
      mongoose.connect = origConnect
    }
  })
})
