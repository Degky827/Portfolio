jest.mock('axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
}))

jest.mock('child_process', () => ({
  execFile: jest.fn(),
}))

const fs = require('fs')
const { execFile } = require('child_process')
const axios = require('axios')
const mongoose = require('mongoose')
const config = require('../../../infrastructure/config')
const { connectDBWithRetry } = require('../../../infrastructure/database/db')
const { processTelegramUpdate, resetProcessedUpdates } = require('../../../infrastructure/telegram/telegramBot.handler')
const { resetProcessedCallbacks } = require('../../assistant/assistant.middleware')
const { resetProfileSyncCache } = require('../../assistant/assistant.controller')
const { sendTelegramVoice } = require('../../../infrastructure/telegram/telegramBot.service')
const AssistantUser = require('../../assistant/models/AssistantUser')
const AssistantSettings = require('../../assistant/models/AssistantSettings')
const AssistantActivityLog = require('../../assistant/models/AssistantActivityLog')
const AssistantSchedule = require('../../assistant/models/AssistantSchedule')
const AssistantTask = require('../../assistant/models/AssistantTask')
const AssistantReminder = require('../../reminders/reminder.model')
const ReminderJob = require('../../reminders/reminderJob.model')
const scheduleService = require('../../assistant/schedule/schedule.service')
const taskService = require('../../assistant/tasks/task.service')
const reminderService = require('../../reminders/reminder.service')
const { syncBriefingSchedule } = require('../../reminders/reminder.briefing')
const { runWorkerTick, recoverAbandonedJobs } = require('../../reminders/reminder.worker')
const { deliverReminderWithVoicePolicy } = require('../../reminders/reminder.delivery')
const { resetVoiceProviderCache } = require('../voice.provider')
const { resetVoiceServiceState } = require('../voice.service')
const { DEFAULT_TIMEZONE } = require('../../assistant/utils/timezone')

jest.setTimeout(90000)

const VALID_MP3 = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xff, 0xfb, 0x90, 0x64, 0x00, 0x00, 0x01, 0x02])
const VOICE_LIST_STDOUT = [
  'en-US-AriaNeural   Female  General',
  'en-US-GuyNeural    Male    General',
  'am-ET-MekdesNeural Female  General',
  'am-ET-AmehaNeural  Male    General',
].join('\n')

function mockEdgeTts(captured = []) {
  execFile.mockImplementation((bin, args, opts, cb) => {
    if (args.includes('--list-voices')) {
      return cb(null, VOICE_LIST_STDOUT, '')
    }
    const fIdx = args.indexOf('--file')
    if (fIdx >= 0 && args[fIdx + 1]) {
      captured.push({
        voice: args[args.indexOf('--voice') + 1],
        text: fs.readFileSync(args[fIdx + 1], 'utf8'),
      })
    }
    const outIdx = args.indexOf('--write-media')
    if (outIdx >= 0 && args[outIdx + 1]) {
      fs.writeFileSync(args[outIdx + 1], VALID_MP3)
    }
    return cb(null, '', '')
  })
}

describe('Phase 4 Prompt 3: Complete E2E Acceptance Workflow & Production Optimizations', () => {
  const AUTHORIZED_ID = '987654328'
  const origEnv = {
    telegramBotToken: config.telegramBotToken,
    adminTelegramId: config.adminTelegramId,
    telegramAssistantAllowedUserId: config.telegramAssistantAllowedUserId,
    voiceProvider: config.voiceProvider,
    edgeTtsPythonBin: config.edgeTtsPythonBin,
    nodeEnv: config.nodeEnv,
  }

  let updateCounter = 12000
  const nextUpdateId = () => ++updateCounter

  const sendMsg = (text, userId = AUTHORIZED_ID) => processTelegramUpdate({
    update_id: nextUpdateId(),
    message: {
      chat: { id: Number(userId), type: 'private' },
      from: { id: Number(userId), first_name: 'Desalegn' },
      text,
    },
  })

  const sendCb = (data, userId = AUTHORIZED_ID) => processTelegramUpdate({
    update_id: nextUpdateId(),
    callback_query: {
      id: `cb_${nextUpdateId()}`,
      from: { id: Number(userId), first_name: 'Desalegn' },
      message: { message_id: 1400, chat: { id: Number(userId), type: 'private' } },
      data,
    },
  })

  beforeAll(async () => {
    const uri = process.env.TEST_MONGO_URI || config.mongoUri || 'mongodb://127.0.0.1:27017/portfolio_assistant_test'
    await connectDBWithRetry({
      mongoUri: uri,
      dbName: 'portfolio_assistant_test',
      maxAttempts: 4,
      initialDelayMs: 1000,
    })
    await Promise.all([
      AssistantUser.syncIndexes(),
      AssistantSettings.syncIndexes(),
      AssistantActivityLog.syncIndexes(),
      AssistantSchedule.syncIndexes(),
      AssistantTask.syncIndexes(),
      AssistantReminder.syncIndexes(),
      ReminderJob.syncIndexes(),
    ])
  })

  afterAll(async () => {
    await Promise.all([
      AssistantUser.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      AssistantSettings.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      AssistantActivityLog.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      AssistantSchedule.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      AssistantTask.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      AssistantReminder.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      ReminderJob.deleteMany({ telegramUserId: AUTHORIZED_ID }),
    ])
    Object.assign(config, origEnv)
    await mongoose.disconnect()
  })

  beforeEach(async () => {
    jest.clearAllMocks()
    resetProcessedUpdates()
    resetProcessedCallbacks()
    resetProfileSyncCache()
    resetVoiceProviderCache()
    resetVoiceServiceState()
    config.telegramBotToken = '123456:TEST_BOT_TOKEN_REDACTED'
    config.adminTelegramId = AUTHORIZED_ID
    config.telegramAssistantAllowedUserId = AUTHORIZED_ID
    config.voiceProvider = 'edge_tts'
    config.edgeTtsPythonBin = 'python'
    config.nodeEnv = 'test'
    axios.post.mockResolvedValue({ data: { ok: true, result: { message_id: 7701 } } })
    mockEdgeTts()

    await Promise.all([
      AssistantUser.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      AssistantSettings.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      AssistantActivityLog.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      AssistantSchedule.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      AssistantTask.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      AssistantReminder.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      ReminderJob.deleteMany({ telegramUserId: AUTHORIZED_ID }),
    ])
  })

  it('executes complete 12-step real-world acceptance workflow across assistant, schedules, tasks, reminders, voice, restart recovery, and portfolio commands', async () => {
    const capturedSpeech = []
    mockEdgeTts(capturedSpeech)
    const logSpy = jest.spyOn(console, 'log')

    try {
      // 1. Access Telegram assistant using authorized account
      const openRes = await sendMsg('/assistant')
      expect(openRes.handled).toBe(true)
      expect(axios.post.mock.calls[0][1].text).toContain('PERSONAL AI ASSISTANT')

      // Profile sync cache prevents redundant DB roundtrips on immediate follow-up clicks
      const userUpdateSpy = jest.spyOn(AssistantUser, 'findOneAndUpdate')
      await sendCb('ast:voice')
      expect(userUpdateSpy).not.toHaveBeenCalled()
      userUpdateSpy.mockRestore()

      // 2. Create a personal schedule (Africa/Addis_Ababa)
      const { schedule } = await scheduleService.createSchedule(AUTHORIZED_ID, {
        title: 'Sprint Architecture Review',
        startTime: '2027-03-10 10:00',
        endTime: '2027-03-10 11:00',
        location: 'Google Meet',
        timezone: DEFAULT_TIMEZONE,
      })
      expect(schedule.localStart).toBe('2027-03-10 10:00')

      // 3. Create a task and mark it as completed
      const task = await taskService.createTask(AUTHORIZED_ID, {
        title: 'Finalize QA Signoff',
        priority: 'high',
        dueDate: '2027-03-12',
      })
      const doneTask = await taskService.completeTask(AUTHORIZED_ID, task.id)
      expect(doneTask.status).toBe('completed')

      // 4. Configure a daily recurring schedule & verify across multiple cycles
      const { schedule: recSch } = await scheduleService.createSchedule(AUTHORIZED_ID, {
        title: 'Daily Standup',
        startTime: '2027-03-10 08:30',
        endTime: '2027-03-10 09:00',
        recurrence: { type: 'daily', interval: 1 },
      })
      const day1 = await scheduleService.getSchedulesForDate(AUTHORIZED_ID, '2027-03-10', DEFAULT_TIMEZONE)
      const day2 = await scheduleService.getSchedulesForDate(AUTHORIZED_ID, '2027-03-11', DEFAULT_TIMEZONE)
      expect(day1.occurrences.some((o) => o.scheduleId === recSch.id)).toBe(true)
      expect(day2.occurrences.some((o) => o.scheduleId === recSch.id)).toBe(true)

      // 5. Enable voice + auto announcements, set 15m advance reminder for the schedule, and test quiet hours + briefings
      await sendCb('ast:voc:auto:enable_all')
      await AssistantSettings.updateOne(
        { telegramUserId: AUTHORIZED_ID },
        {
          $set: {
            quietHoursEnabled: true,
            quietHoursStart: '22:00',
            quietHoursEnd: '07:00',
            dailyBriefingEnabled: true,
            eveningReportEnabled: true,
          },
        },
      )

      const refNow = new Date('2027-03-10T03:00:00.000Z') // 06:00 EAT (inside quiet hours 22:00->07:00)
      const advRem = await reminderService.createScheduleReminder(AUTHORIZED_ID, {
        scheduleId: schedule.id,
        advanceMinutes: 15,
        referenceNow: refNow,
      })
      expect(advRem.localScheduledAt).toBe('2027-03-10 09:45')

      // Sync morning & evening briefings
      await syncBriefingSchedule(AUTHORIZED_ID, 'morning_briefing', {
        enabled: true,
        timeStr: '07:00',
        referenceNow: refNow,
      })
      await syncBriefingSchedule(AUTHORIZED_ID, 'evening_report', {
        enabled: true,
        timeStr: '20:00',
        referenceNow: refNow,
      })

      // 6. Verify quiet hours defers due quiet-hour reminder, then delivers after 07:00 EAT + snooze works cleanly
      const quietRem = await reminderService.createReminder(AUTHORIZED_ID, {
        title: 'Quiet Hour Sensitive Alert',
        type: 'custom',
        scheduledAt: '2027-03-10 06:30',
      }, { referenceNow: refNow })

      const quietTick = await runWorkerTick({
        workerId: 'e2e-win-worker',
        now: new Date('2027-03-10T03:35:00.000Z'), // 06:35 EAT -> quiet hours!
        workerMode: 'voice',
        authorizedUserId: AUTHORIZED_ID,
        deliveryFn: deliverReminderWithVoicePolicy,
      })
      expect(quietTick.results.find((r) => r.reminderId === quietRem.id)?.status).toBe('deferred_quiet_hours')

      // Morning tick at 09:50 EAT (06:50 UTC) delivers advance reminder via voice
      axios.post.mockClear()
      const deliveryTick = await runWorkerTick({
        workerId: 'e2e-win-worker',
        now: new Date('2027-03-10T06:50:00.000Z'),
        workerMode: 'voice',
        authorizedUserId: AUTHORIZED_ID,
        deliveryFn: deliverReminderWithVoicePolicy,
      })
      const deliveredAdv = deliveryTick.results.find((r) => r.reminderId === advRem.id)
      expect(deliveredAdv).toMatchObject({ status: 'delivered', channel: 'voice' })

      // 7. Snooze delivered reminder via Telegram callback (15m)
      const snzRes = await sendCb(`ast:rem:snz:${advRem.id}:15`)
      expect(snzRes.handled).toBe(true)
      expect(snzRes.nextExecutionAt).toBeTruthy()

      // 8 & 9 & 10. Generate & deliver English and Amharic voice announcements through Telegram
      axios.post.mockClear()
      const enRes = await sendCb('ast:voc:runtest:en')
      const amRes = await sendCb('ast:voc:runtest:am')
      expect(enRes.delivered).toBe(true)
      expect(amRes.delivered).toBe(true)
      expect(capturedSpeech.some((c) => c.voice === 'en-US-AriaNeural')).toBe(true)
      expect(capturedSpeech.some((c) => c.voice === 'am-ET-MekdesNeural')).toBe(true)

      // 11. Simulate backend/worker restart and verify pending snoozed/abandoned reminder preserves & recovers
      const pendingBeforeRestart = await ReminderJob.find({
        telegramUserId: AUTHORIZED_ID,
        status: 'pending',
      }).lean()
      expect(pendingBeforeRestart.length).toBeGreaterThanOrEqual(1)

      // Simulate one crashed lease and verify recovery on restart
      await ReminderJob.updateOne(
        { _id: pendingBeforeRestart[0]._id },
        {
          $set: {
            status: 'processing',
            workerId: 'dead-pre-restart',
            lockedUntil: new Date('2027-03-10T06:00:00.000Z'),
          },
        },
      )
      const rec = await recoverAbandonedJobs(new Date('2027-03-10T07:00:00.000Z'), {
        workerMode: 'voice',
        authorizedUserId: AUTHORIZED_ID,
      })
      expect(rec.recovered).toBe(1)

      // 12. Existing portfolio bot commands remain operational
      axios.post.mockClear()
      await sendMsg('/status')
      await sendMsg('/help')
      expect(axios.post.mock.calls[0][1].text).toContain('Operational')
      expect(axios.post.mock.calls[1][1].text).toContain('/visitors')

      // Verify privacy-safe logs never leak reminder/schedule titles or bot tokens
      const assistantLogs = logSpy.mock.calls
        .map((args) => args.join(' '))
        .filter((line) => line.startsWith('[assistant]'))
      expect(assistantLogs.length).toBeGreaterThanOrEqual(3)
      for (const line of assistantLogs) {
        expect(line).not.toContain('Sprint Architecture Review')
        expect(line).not.toContain('Finalize QA Signoff')
        expect(line).not.toContain('TEST_BOT_TOKEN_REDACTED')
      }
    } finally {
      logSpy.mockRestore()
    }
  })

  it('retries transient Telegram sendVoice 502 failures safely before confirming delivery', async () => {
    axios.post
      .mockRejectedValueOnce({ response: { status: 502, data: { description: 'Bad Gateway' } } })
      .mockResolvedValueOnce({ data: { ok: true, result: { message_id: 8802 } } })

    const res = await sendTelegramVoice({
      chatId: AUTHORIZED_ID,
      audioBuffer: VALID_MP3,
      filename: 'assistant-voice.mp3',
      mimeType: 'audio/mpeg',
    })
    expect(res).toEqual({ sent: true, confirmed: true, messageId: 8802 })
    expect(axios.post).toHaveBeenCalledTimes(2)
  })
})
