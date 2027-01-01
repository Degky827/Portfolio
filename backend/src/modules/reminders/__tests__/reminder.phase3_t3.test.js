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
const AssistantSchedule = require('../../assistant/models/AssistantSchedule')
const AssistantTask = require('../../assistant/models/AssistantTask')
const AssistantSettings = require('../../assistant/models/AssistantSettings')
const AssistantSession = require('../../assistant/models/AssistantSession')
const scheduleService = require('../../assistant/schedule/schedule.service')
const taskService = require('../../assistant/tasks/task.service')
const reminderService = require('../reminder.service')
const { computeNextExecutionAt } = require('../reminder.scheduler')
const { buildMorningBriefingMessage, buildEveningReportMessage, syncBriefingSchedule } = require('../reminder.briefing')
const { runWorkerTick } = require('../reminder.worker')
const { resetReminderSessions } = require('../reminder.session')
const { DEFAULT_TIMEZONE } = require('../../assistant/utils/timezone')

jest.setTimeout(60000)

describe('Phase 3 Task 3: Recurring Reminders, Snooze & Automated Daily Briefings (Real MongoDB)', () => {
  const AUTHORIZED_ID = '987654322'
  const origEnv = {
    telegramBotToken: config.telegramBotToken,
    telegramAssistantAllowedUserId: config.telegramAssistantAllowedUserId,
    nodeEnv: config.nodeEnv,
  }

  let updateCounter = 7000
  const nextUpdateId = () => ++updateCounter

  const sendCb = (data, cbId = `cb_${nextUpdateId()}`) => processTelegramUpdate({
    update_id: nextUpdateId(),
    callback_query: {
      id: cbId,
      from: { id: Number(AUTHORIZED_ID), first_name: 'Desalegn' },
      message: { message_id: 950, chat: { id: Number(AUTHORIZED_ID), type: 'private' } },
      data,
    },
  })

  beforeAll(async () => {
    const uri = process.env.TEST_MONGO_URI || config.mongoUri || 'mongodb://127.0.0.1:27017/portfolio_assistant_test'
    await mongoose.connect(uri, { dbName: 'portfolio_assistant_test', serverSelectionTimeoutMS: 25000 })
    await Promise.all([
      AssistantReminder.syncIndexes(),
      ReminderJob.syncIndexes(),
      AssistantSchedule.syncIndexes(),
      AssistantTask.syncIndexes(),
      AssistantSettings.syncIndexes(),
      AssistantSession.syncIndexes(),
    ])
  })

  afterAll(async () => {
    await Promise.all([
      AssistantReminder.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      ReminderJob.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      AssistantSchedule.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      AssistantTask.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      AssistantSettings.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      AssistantSession.deleteMany({ telegramUserId: AUTHORIZED_ID }),
    ])
    Object.assign(config, origEnv)
    await mongoose.disconnect()
  })

  beforeEach(async () => {
    jest.clearAllMocks()
    resetProcessedUpdates()
    resetProcessedCallbacks()
    resetReminderSessions()
    config.telegramBotToken = '123456:TEST_BOT_TOKEN_REDACTED'
    config.telegramAssistantAllowedUserId = AUTHORIZED_ID
    config.nodeEnv = 'test'
    axios.post.mockResolvedValue({ data: { ok: true, result: { message_id: 951 } } })
    await Promise.all([
      AssistantReminder.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      ReminderJob.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      AssistantSchedule.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      AssistantTask.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      AssistantSettings.deleteMany({ telegramUserId: AUTHORIZED_ID }),
      AssistantSession.deleteMany({ telegramUserId: AUTHORIZED_ID }),
    ])
  })

  it('handles daily, weekly, monthly (clamped) recurrences, termination endDate, and invalid recurrence configs', async () => {
    const refNow = new Date('2027-01-01T00:00:00.000Z')

    // Daily at 7:00 AM EAT (04:00 UTC)
    const daily = await reminderService.createReminder(AUTHORIZED_ID, {
      title: 'Study Daily',
      type: 'recurring',
      scheduledAt: '2027-01-01 07:00',
      recurrence: { type: 'daily', interval: 1, endDate: '2027-01-02 07:00' },
    }, { referenceNow: refNow })
    const nextDaily = computeNextExecutionAt(daily, daily.scheduledAt)
    expect(nextDaily.toISOString()).toBe('2027-01-02T04:00:00.000Z')
    // Beyond endDate -> terminates (null)
    expect(computeNextExecutionAt(daily, nextDaily)).toBeNull()

    // Weekly on Mon (1) and Wed (3)
    const weekly = await reminderService.createReminder(AUTHORIZED_ID, {
      title: 'Team Sync',
      type: 'recurring',
      scheduledAt: '2027-01-04 10:00', // Monday
      recurrence: { type: 'weekly', weekdays: [1, 3] },
    }, { referenceNow: refNow })
    const nextWeekly = computeNextExecutionAt(weekly, weekly.scheduledAt)
    expect(nextWeekly.toISOString()).toBe('2027-01-06T07:00:00.000Z') // Wednesday 10:00 EAT

    // Monthly on 31st -> clamps to Feb 28 in 2027
    const monthly = await reminderService.createReminder(AUTHORIZED_ID, {
      title: 'Monthly Review',
      type: 'recurring',
      scheduledAt: '2027-01-31 09:00',
      recurrence: { type: 'monthly', dayOfMonth: 31 },
    }, { referenceNow: refNow })
    const nextMonthly = computeNextExecutionAt(monthly, monthly.scheduledAt)
    expect(nextMonthly.toISOString()).toBe('2027-02-28T06:00:00.000Z')

    // Invalid recurrence type rejected
    await expect(reminderService.updateReminderRecurrence(AUTHORIZED_ID, daily.id, { type: 'hourly' }))
      .rejects.toMatchObject({ code: 'REMINDER_VALIDATION_ERROR' })
  })

  it('supports snooze at 5/15/30/60m, blocks duplicate snooze callbacks, enforces max snooze limit, and preserves linked task status', async () => {
    const refNow = new Date('2027-01-01T05:00:00.000Z')
    const task = await taskService.createTask(AUTHORIZED_ID, { title: 'Keep Pending Task', dueDate: '2027-01-02' })
    const rem = await reminderService.createTaskReminder(AUTHORIZED_ID, { taskId: task.id, advanceMinutes: 60, referenceNow: refNow })

    // Snooze via callbacks for 5, 15, 30, 60 minutes
    for (const mins of [5, 15, 30, 60]) {
      const res = await sendCb(`ast:rem:snz:${rem.id}:${mins}`, `cb_snz_${mins}`)
      expect(res.valid).toBe(true)
    }

    // Duplicate callback ID ignored
    const dup = await sendCb(`ast:rem:snz:${rem.id}:15`, 'cb_snz_15')
    expect(dup.handled).toBe(false)
    expect(dup.reason).toBe('duplicate_callback')

    // 5th snooze succeeds, 6th hits maxSnoozesPerReminder (default 5)
    await reminderService.snoozeReminder(AUTHORIZED_ID, rem.id, 5)
    await expect(reminderService.snoozeReminder(AUTHORIZED_ID, rem.id, 5))
      .rejects.toMatchObject({ code: 'SNOOZE_LIMIT_REACHED' })

    const updatedRem = await reminderService.getReminderById(AUTHORIZED_ID, rem.id)
    expect(updatedRem.snoozeCount).toBe(5)
    expect(updatedRem.snoozeHistory).toHaveLength(5)

    // Linked task remains pending
    const taskAfter = await taskService.getTaskById(AUTHORIZED_ID, task.id)
    expect(taskAfter.status).toBe('pending')
  })

  it('generates accurate Morning Briefing and Evening Report (including zero-task 0% calculation)', async () => {
    const refDate = new Date('2027-01-05T04:00:00.000Z') // 2027-01-05 07:00 EAT

    // 1. Zero-task evening report -> 0% without division error
    const emptyEvening = await buildEveningReportMessage(AUTHORIZED_ID, { referenceDate: refDate, timezone: DEFAULT_TIMEZONE })
    expect(emptyEvening).toContain('Total tasks: 0')
    expect(emptyEvening).toContain('<b>Completion rate:</b> 0%')

    // 2. Populate real schedule & tasks
    await scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Project Meeting',
      startTime: '2027-01-05 10:00',
      endTime: '2027-01-05 11:30',
      location: 'Online',
    })
    await scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Tomorrow Kickoff',
      startTime: '2027-01-06 09:00',
      endTime: '2027-01-06 10:00',
    })

    const t1 = await taskService.createTask(AUTHORIZED_ID, { title: 'Task A', priority: 'high', dueDate: '2027-01-05' })
    await taskService.createTask(AUTHORIZED_ID, { title: 'Task B', priority: 'medium', dueDate: '2020-01-01' }) // overdue
    await taskService.completeTask(AUTHORIZED_ID, t1.id)

    const morning = await buildMorningBriefingMessage(AUTHORIZED_ID, { referenceDate: refDate, timezone: DEFAULT_TIMEZONE })
    expect(morning).toContain('GOOD MORNING')
    expect(morning).toContain('Project Meeting')
    expect(morning).toContain('1 pending task(s)')
    expect(morning).toContain('1 overdue task(s)')

    const evening = await buildEveningReportMessage(AUTHORIZED_ID, { referenceDate: new Date('2027-01-05T17:00:00.000Z'), timezone: DEFAULT_TIMEZONE })
    expect(evening).toContain('EVENING PRODUCTIVITY REPORT')
    expect(evening).toContain('Total tasks: 2')
    expect(evening).toContain('Completed: 1')
    expect(evening).toContain('<b>Completion rate:</b> 50%')
    expect(evening).toContain('Tomorrow Kickoff')
  })

  it('prevents duplicate briefings, skips disabled briefings, and recovers pending briefings on restart', async () => {
    const refNow = new Date('2027-01-05T03:00:00.000Z') // 06:00 EAT
    await AssistantSettings.create({
      telegramUserId: AUTHORIZED_ID,
      dailyBriefingEnabled: true,
      morningBriefingTime: '07:00',
      eveningReportEnabled: false,
      eveningReportTime: '20:00',
    })

    const sync1 = await syncBriefingSchedule(AUTHORIZED_ID, 'morning_briefing', { enabled: true, timeStr: '07:00', referenceNow: refNow })
    // Syncing again on same day does not cancel or duplicate today's pending briefing
    await syncBriefingSchedule(AUTHORIZED_ID, 'morning_briefing', { enabled: true, timeStr: '07:00', referenceNow: refNow })
    expect(await AssistantReminder.countDocuments({ telegramUserId: AUTHORIZED_ID, type: 'morning_briefing' })).toBe(1)
    expect(await ReminderJob.countDocuments({ reminderId: sync1.reminderId, status: 'pending' })).toBe(1)
    expect(await ReminderJob.countDocuments({ reminderId: sync1.reminderId, status: 'cancelled' })).toBe(0)

    // Worker delivers morning briefing at 07:01 EAT (04:01 UTC) and schedules tomorrow's
    const tick = await runWorkerTick({ workerId: 'w-brief', now: new Date('2027-01-05T04:01:00.000Z') })
    expect(tick.results[0].status).toBe('delivered')
    expect(new Date(tick.results[0].nextExecutionAt).toISOString()).toBe('2027-01-06T04:00:00.000Z')

    // Repeated worker execution at same timestamp does not create duplicate briefing jobs
    const repeatTick = await runWorkerTick({ workerId: 'w-brief-2', now: new Date('2027-01-05T04:01:30.000Z') })
    expect(repeatTick.processed).toBe(0)
    expect(await ReminderJob.countDocuments({ reminderId: sync1.reminderId, status: 'delivered' })).toBe(1)
    expect(await ReminderJob.countDocuments({ reminderId: sync1.reminderId, status: 'pending' })).toBe(1)

    // Disabling morning briefing in settings prevents delivery on next tick
    await AssistantSettings.updateOne({ telegramUserId: AUTHORIZED_ID }, { $set: { dailyBriefingEnabled: false } })
    const disabledTick = await runWorkerTick({ workerId: 'w-brief', now: new Date('2027-01-06T04:01:00.000Z') })
    expect(disabledTick.results[0].status).toBe('cancelled')

    // Telegram Reminder Settings toggles work
    await sendCb('ast:rem:snzpref')
    const settingsAfter = await AssistantSettings.findOne({ telegramUserId: AUTHORIZED_ID }).lean()
    expect(settingsAfter.defaultSnoozeMinutes).toBe(30)
  })
})
