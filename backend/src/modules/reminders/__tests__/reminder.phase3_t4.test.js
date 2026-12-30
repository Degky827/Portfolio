jest.mock('axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
}))

const axios = require('axios')
const mongoose = require('mongoose')
const config = require('../../../infrastructure/config')
const { processTelegramUpdate, resetProcessedUpdates } = require('../../../infrastructure/telegram/telegramBot.handler')
const { resetProcessedCallbacks } = require('../../assistant/assistant.middleware')
const AssistantReminder = require('../reminder.model')
const ReminderJob = require('../reminderJob.model')
const AssistantSettings = require('../../assistant/models/AssistantSettings')
const reminderService = require('../reminder.service')
const { runWorkerTick } = require('../reminder.worker')
const {
  isValidQuietHoursTime,
  isInQuietHours,
  getNextPermittedDeliveryTime,
  shouldDeferForQuietHours,
} = require('../reminder.quietHours')
const { DEFAULT_TIMEZONE } = require('../../assistant/utils/timezone')

jest.setTimeout(30000)

describe('Phase 3 Task 4: Quiet Hours, Priority Policy & Security Audit', () => {
  const AUTHORIZED_ID = '987654323'
  const OTHER_ID = '111222333'
  const origEnv = {
    telegramBotToken: config.telegramBotToken,
    telegramAssistantAllowedUserId: config.telegramAssistantAllowedUserId,
    nodeEnv: config.nodeEnv,
  }

  beforeEach(() => {
    jest.clearAllMocks()
    resetProcessedUpdates()
    resetProcessedCallbacks()
    config.telegramBotToken = '123456:TEST_BOT_TOKEN_REDACTED'
    config.telegramAssistantAllowedUserId = AUTHORIZED_ID
    config.nodeEnv = 'test'
    axios.post.mockResolvedValue({ data: { ok: true, result: { message_id: 1100 } } })
  })

  afterAll(() => {
    Object.assign(config, origEnv)
  })

  describe('Quiet Hours & Priority Policy (Pure Deterministic Logic)', () => {
    const midnightQuietSettings = {
      quietHoursEnabled: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
      quietHoursBypassImportant: false,
      timezone: DEFAULT_TIMEZONE,
    }

    it('detects midnight-crossing quiet hours (22:00 -> 07:00 EAT) and defers to 07:00 EAT', () => {
      expect(isValidQuietHoursTime('22:00')).toBe(true)
      expect(isValidQuietHoursTime('25:00')).toBe(false)

      // 23:30 EAT = 20:30 UTC -> in quiet hours, defers to 07:00 EAT next day (04:00 UTC)
      const lateNightUtc = new Date('2027-01-05T20:30:00.000Z')
      expect(isInQuietHours(lateNightUtc, midnightQuietSettings)).toBe(true)
      expect(getNextPermittedDeliveryTime(lateNightUtc, midnightQuietSettings).toISOString())
        .toBe('2027-01-06T04:00:00.000Z')

      // 06:59 EAT = 03:59 UTC -> in quiet hours, defers to 07:00 EAT same day (04:00 UTC)
      const earlyMorningUtc = new Date('2027-01-06T03:59:00.000Z')
      expect(isInQuietHours(earlyMorningUtc, midnightQuietSettings)).toBe(true)
      expect(getNextPermittedDeliveryTime(earlyMorningUtc, midnightQuietSettings).toISOString())
        .toBe('2027-01-06T04:00:00.000Z')

      // 07:00 EAT = 04:00 UTC -> permitted
      expect(isInQuietHours(new Date('2027-01-06T04:00:00.000Z'), midnightQuietSettings)).toBe(false)
      // 21:59 EAT = 18:59 UTC -> permitted
      expect(isInQuietHours(new Date('2027-01-05T18:59:00.000Z'), midnightQuietSettings)).toBe(false)
    })

    it('supports same-day quiet hours and enforces explicit exception for important reminders', () => {
      const sameDaySettings = {
        quietHoursEnabled: true,
        quietHoursStart: '13:00',
        quietHoursEnd: '15:00',
        quietHoursBypassImportant: false,
        timezone: DEFAULT_TIMEZONE,
      }

      // 13:30 EAT = 10:30 UTC
      const afternoonUtc = new Date('2027-01-05T10:30:00.000Z')
      expect(isInQuietHours(afternoonUtc, sameDaySettings)).toBe(true)

      // Important reminder is STILL deferred when quietHoursBypassImportant is false
      const impCheck = shouldDeferForQuietHours({ priority: 'important' }, sameDaySettings, afternoonUtc)
      expect(impCheck.defer).toBe(true)
      expect(impCheck.deferUntil.toISOString()).toBe('2027-01-05T12:00:00.000Z')

      // Important reminder bypasses ONLY when explicitly enabled
      const bypassCheck = shouldDeferForQuietHours(
        { priority: 'important' },
        { ...sameDaySettings, quietHoursBypassImportant: true },
        afternoonUtc,
      )
      expect(bypassCheck.defer).toBe(false)
      expect(bypassCheck.bypassed).toBe(true)
    })
  })

  describe('Security Audit (Unauthorized Access & Callback Manipulation)', () => {
    it('blocks unauthorized users from reminder commands, snooze, and history callbacks', async () => {
      for (const cmd of ['/reminders', '/upcoming', '/remind', '/reminder_settings']) {
        axios.post.mockClear()
        const res = await processTelegramUpdate({
          update_id: Math.floor(Math.random() * 100000) + 1,
          message: {
            chat: { id: Number(OTHER_ID), type: 'private' },
            from: { id: Number(OTHER_ID), first_name: 'Attacker' },
            text: cmd,
          },
        })
        expect(res.isAdmin).toBe(false)
        expect(axios.post.mock.calls[0][1].text).toContain('Unauthorized')
      }

      for (const cbData of ['ast:rem:hist:1:delivered', 'ast:rem:snz:507f1f77bcf86cd799439011:15', 'ast:rem:tog:quiet']) {
        axios.post.mockClear()
        const res = await processTelegramUpdate({
          update_id: Math.floor(Math.random() * 100000) + 1,
          callback_query: {
            id: `cb_sec_${Math.random()}`,
            from: { id: Number(OTHER_ID), first_name: 'Attacker' },
            message: { message_id: 100, chat: { id: Number(OTHER_ID), type: 'private' } },
            data: cbData,
          },
        })
        expect(res.authorized).toBe(false)
        expect(axios.post.mock.calls[0][1].show_alert).toBe(true)
      }
    })
  })

  describe('Worker Quiet-Hours Deferral (Real MongoDB)', () => {
    let dbConnected = false

    beforeAll(async () => {
      const uri = process.env.TEST_MONGO_URI || config.mongoUri || 'mongodb://127.0.0.1:27017/portfolio_assistant_test'
      try {
        await mongoose.connect(uri, { dbName: 'portfolio_assistant_test', serverSelectionTimeoutMS: 8000 })
        await Promise.all([
          AssistantReminder.syncIndexes(),
          ReminderJob.syncIndexes(),
          AssistantSettings.syncIndexes(),
        ])
        dbConnected = true
      } catch {
        dbConnected = false
      }
    })

    afterAll(async () => {
      if (dbConnected) {
        await Promise.all([
          AssistantReminder.deleteMany({ telegramUserId: AUTHORIZED_ID }),
          ReminderJob.deleteMany({ telegramUserId: AUTHORIZED_ID }),
          AssistantSettings.deleteMany({ telegramUserId: AUTHORIZED_ID }),
        ])
        await mongoose.disconnect()
      }
    })

    beforeEach(async () => {
      if (dbConnected) {
        await Promise.all([
          AssistantReminder.deleteMany({ telegramUserId: AUTHORIZED_ID }),
          ReminderJob.deleteMany({ telegramUserId: AUTHORIZED_ID }),
          AssistantSettings.deleteMany({ telegramUserId: AUTHORIZED_ID }),
        ])
      }
    })

    it('defers due reminders during quiet hours and delivers at permitted morning time without losing retries', async () => {
      if (!dbConnected) {
        throw new Error('MongoDB test database unavailable — check Atlas IP whitelist or TEST_MONGO_URI.')
      }

      await AssistantSettings.create({
        telegramUserId: AUTHORIZED_ID,
        quietHoursEnabled: true,
        quietHoursStart: '22:00',
        quietHoursEnd: '07:00',
        quietHoursBypassImportant: false,
        timezone: DEFAULT_TIMEZONE,
      })

      const refNow = new Date('2027-01-05T18:00:00.000Z') // 21:00 EAT
      const rem = await reminderService.createReminder(AUTHORIZED_ID, {
        title: 'Late Night Alert',
        type: 'custom',
        scheduledAt: '2027-01-05 23:00', // 20:00 UTC -> inside quiet hours
      }, { referenceNow: refNow })

      // Worker runs at 23:05 EAT (20:05 UTC) -> deferred to 07:00 EAT (04:00 UTC)
      const deferredTick = await runWorkerTick({ workerId: 'w-qh', now: new Date('2027-01-05T20:05:00.000Z') })
      expect(deferredTick.results[0].status).toBe('deferred_quiet_hours')
      expect(axios.post).not.toHaveBeenCalled()

      const jobAfterDefer = await ReminderJob.findOne({ reminderId: rem._id }).lean()
      expect(jobAfterDefer.status).toBe('pending')
      expect(jobAfterDefer.attempts).toBe(0)
      expect(new Date(jobAfterDefer.runAt).toISOString()).toBe('2027-01-06T04:00:00.000Z')

      // Worker runs at 07:01 EAT (04:01 UTC) -> delivered!
      const morningTick = await runWorkerTick({ workerId: 'w-qh', now: new Date('2027-01-06T04:01:00.000Z') })
      expect(morningTick.results[0].status).toBe('delivered')
      expect(axios.post).toHaveBeenCalledTimes(1)
    })
  })
})
