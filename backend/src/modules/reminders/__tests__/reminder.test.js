jest.mock('axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
}))

const axios = require('axios')
const mongoose = require('mongoose')
const config = require('../../../infrastructure/config')
const AssistantReminder = require('../reminder.model')
const ReminderJob = require('../reminderJob.model')
const AssistantSchedule = require('../../assistant/models/AssistantSchedule')
const AssistantTask = require('../../assistant/models/AssistantTask')
const AssistantSettings = require('../../assistant/models/AssistantSettings')
const reminderService = require('../reminder.service')
const { enqueueJobForReminder } = require('../reminder.scheduler')
const {
  recoverAbandonedJobs,
  runWorkerTick,
} = require('../reminder.worker')
const scheduleService = require('../../assistant/schedule/schedule.service')
const taskService = require('../../assistant/tasks/task.service')
const { DEFAULT_TIMEZONE } = require('../../assistant/utils/timezone')

jest.setTimeout(30000)

describe('Persistent Reminder Architecture & Background Worker (Real MongoDB)', () => {
  const AUTHORIZED_ID = '987654321'
  const OTHER_ID = '111222333'
  const origEnv = {
    telegramBotToken: config.telegramBotToken,
    telegramAssistantAllowedUserId: config.telegramAssistantAllowedUserId,
  }

  beforeAll(async () => {
    const uri = process.env.TEST_MONGO_URI || config.mongoUri || 'mongodb://127.0.0.1:27017/portfolio_assistant_test'
    await mongoose.connect(uri, {
      dbName: 'portfolio_assistant_test',
      serverSelectionTimeoutMS: 10000,
    })
    await Promise.all([
      AssistantReminder.syncIndexes(),
      ReminderJob.syncIndexes(),
      AssistantSchedule.syncIndexes(),
      AssistantTask.syncIndexes(),
    ])
  })

  afterAll(async () => {
    await Promise.all([
      AssistantReminder.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      ReminderJob.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantSchedule.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantTask.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantSettings.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
    ])
    Object.assign(config, origEnv)
    await mongoose.disconnect()
  })

  beforeEach(async () => {
    jest.clearAllMocks()
    config.telegramBotToken = '123456:TEST_BOT_TOKEN_REDACTED'
    config.telegramAssistantAllowedUserId = AUTHORIZED_ID
    axios.post.mockResolvedValue({ data: { ok: true, result: { message_id: 950 } } })
    await Promise.all([
      AssistantReminder.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      ReminderJob.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantSchedule.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantTask.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantSettings.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
    ])
  })

  it('creates reminders with Africa/Addis_Ababa timezone, persists jobs, and rejects past times', async () => {
    const refNow = new Date('2027-01-01T05:00:00.000Z') // 08:00 EAT

    // Rejects scheduling in the past
    await expect(reminderService.createReminder(AUTHORIZED_ID, {
      title: 'Past Reminder',
      scheduledAt: '2027-01-01 07:00',
      timezone: DEFAULT_TIMEZONE,
    }, { referenceNow: refNow })).rejects.toMatchObject({ code: 'REMINDER_IN_PAST', status: 400 })

    // Creates future reminder in EAT (09:30 EAT = 06:30 UTC)
    const reminder = await reminderService.createReminder(AUTHORIZED_ID, {
      title: 'Morning Standup',
      description: 'Join Zoom',
      type: 'custom',
      scheduledAt: '2027-01-01 09:30',
      timezone: DEFAULT_TIMEZONE,
    }, { referenceNow: refNow })

    expect(reminder.localScheduledAt).toBe('2027-01-01 09:30')
    expect(new Date(reminder.scheduledAt).toISOString()).toBe('2027-01-01T06:30:00.000Z')

    const jobs = await ReminderJob.find({ reminderId: reminder._id }).lean()
    expect(jobs).toHaveLength(1)
    expect(jobs[0].status).toBe('pending')

    // Unauthorized access blocked
    await expect(reminderService.getReminderById(OTHER_ID, reminder.id))
      .rejects.toMatchObject({ code: 'UNAUTHORIZED_ASSISTANT_DB_ACCESS' })
  })

  it('prevents duplicate execution across concurrent workers and idempotent enqueueing', async () => {
    const refNow = new Date('2027-01-01T05:00:00.000Z')
    const reminder = await reminderService.createReminder(AUTHORIZED_ID, {
      title: 'Concurrent Check',
      type: 'custom',
      scheduledAt: '2027-01-01 09:00',
    }, { referenceNow: refNow })

    // Duplicate enqueue for same occurrence returns existing job via unique executionKey
    const dupJob = await enqueueJobForReminder(reminder, reminder.scheduledAt)
    expect(dupJob).toBeTruthy()
    expect(await ReminderJob.countDocuments({ reminderId: reminder._id })).toBe(1)

    // Two concurrent workers run at the due time (06:00 UTC)
    const dueNow = new Date('2027-01-01T06:01:00.000Z')
    const [w1, w2] = await Promise.all([
      runWorkerTick({ workerId: 'worker-A', now: dueNow }),
      runWorkerTick({ workerId: 'worker-B', now: dueNow }),
    ])

    expect(w1.processed + w2.processed).toBe(1)
    expect(axios.post).toHaveBeenCalledTimes(1)

    // Simulated worker restart after delivery does NOT re-deliver
    const restartTick = await runWorkerTick({ workerId: 'worker-C', now: dueNow })
    expect(restartTick.processed).toBe(0)
    expect(axios.post).toHaveBeenCalledTimes(1)
  })

  it('recovers abandoned jobs after worker crash and enforces bounded retries with backoff', async () => {
    const refNow = new Date('2027-01-01T05:00:00.000Z')
    const reminder = await reminderService.createReminder(AUTHORIZED_ID, {
      title: 'Crash & Retry Test',
      type: 'custom',
      scheduledAt: '2027-01-01 09:00',
    }, { referenceNow: refNow })

    // Simulate a worker crashing mid-processing with an expired lease
    await ReminderJob.updateOne(
      { reminderId: reminder._id },
      {
        $set: {
          status: 'processing',
          workerId: 'crashed-worker',
          attempts: 1,
          lockedUntil: new Date('2027-01-01T05:50:00.000Z'),
        },
      },
    )

    const recovery = await recoverAbandonedJobs(new Date('2027-01-01T06:00:00.000Z'))
    expect(recovery.recovered).toBe(1)

    // Fail delivery with recoverable error -> transitions to retry_pending until maxAttempts (4)
    const failingDelivery = async () => ({ delivered: false, recoverable: true, reason: 'Telegram 503' })

    let tickTime = new Date('2027-01-01T06:00:00.000Z')
    const attempt2 = await runWorkerTick({ workerId: 'w-retry', now: tickTime, deliveryFn: failingDelivery })
    expect(attempt2.results[0].status).toBe('retry_pending')

    tickTime = new Date(tickTime.getTime() + 5 * 60_000)
    const attempt3 = await runWorkerTick({ workerId: 'w-retry', now: tickTime, deliveryFn: failingDelivery })
    expect(attempt3.results[0].status).toBe('retry_pending')

    tickTime = new Date(tickTime.getTime() + 10 * 60_000)
    const attempt4 = await runWorkerTick({ workerId: 'w-retry', now: tickTime, deliveryFn: failingDelivery })
    expect(attempt4.results[0].status).toBe('failed')

    const finalJob = await ReminderJob.findOne({ reminderId: reminder._id }).lean()
    expect(finalJob.status).toBe('failed')
    expect(finalJob.attempts).toBe(4)
  })

  it('integrates with Phase 2 schedules and tasks, schedules next recurring run, and cleans up orphans on deletion', async () => {
    const refNow = new Date('2027-01-01T05:00:00.000Z')

    const { schedule } = await scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Client Sync',
      startTime: '2027-01-02 10:00',
      endTime: '2027-01-02 11:00',
      location: 'Online',
    })

    const schReminder = await reminderService.createScheduleReminder(AUTHORIZED_ID, {
      scheduleId: schedule.id,
      advanceMinutes: 15,
      referenceNow: refNow,
    })
    expect(schReminder.localScheduledAt).toBe('2027-01-02 09:45')

    const task = await taskService.createTask(AUTHORIZED_ID, {
      title: 'Submit Proposal',
      dueDate: '2027-01-03',
    })
    const taskReminder = await reminderService.createTaskReminder(AUTHORIZED_ID, {
      taskId: task.id,
      advanceMinutes: 60,
      referenceNow: refNow,
    })
    expect(taskReminder.type).toBe('task_deadline')

    // Deleting schedule & task automatically cancels linked reminders and pending jobs
    await scheduleService.deleteSchedule(AUTHORIZED_ID, schedule.id)
    await taskService.deleteTask(AUTHORIZED_ID, task.id)

    const updatedSchRem = await reminderService.getReminderById(AUTHORIZED_ID, schReminder.id)
    const updatedTaskRem = await reminderService.getReminderById(AUTHORIZED_ID, taskReminder.id)
    expect(updatedSchRem.status).toBe('cancelled')
    expect(updatedTaskRem.status).toBe('cancelled')

    // Morning briefing schedules next day automatically upon delivery
    const briefing = await reminderService.createReminder(AUTHORIZED_ID, {
      title: 'Daily Morning Briefing',
      type: 'morning_briefing',
      scheduledAt: '2027-01-01 08:30',
    }, { referenceNow: refNow })

    const tick = await runWorkerTick({ workerId: 'w-briefing', now: new Date('2027-01-01T05:31:00.000Z') })
    expect(tick.results[0].status).toBe('delivered')
    expect(new Date(tick.results[0].nextExecutionAt).toISOString()).toBe('2027-01-02T05:30:00.000Z')
    expect(await ReminderJob.countDocuments({ reminderId: briefing._id, status: 'pending' })).toBe(1)

    // Updating advanceMinutes recalculates scheduledAt & reschedules pending ReminderJob cleanly
    const advRem = await reminderService.createReminder(AUTHORIZED_ID, {
      title: 'Advance Edit Check',
      type: 'custom',
      scheduledAt: '2027-01-01 11:45', // 15m before 12:00 EAT (09:00 UTC)
      advanceMinutes: 15,
    }, { referenceNow: refNow })
    const updatedAdv = await reminderService.updateReminder(AUTHORIZED_ID, advRem.id, {
      advanceMinutes: 30,
    }, { referenceNow: refNow })
    expect(updatedAdv.localScheduledAt).toBe('2027-01-01 11:30')
    const advJobs = await ReminderJob.find({ reminderId: advRem._id, status: 'pending' }).lean()
    expect(advJobs).toHaveLength(1)
    expect(new Date(advJobs[0].scheduledFor).toISOString()).toBe('2027-01-01T08:30:00.000Z')
  })

  it('handles database unavailability safely', async () => {
    await mongoose.disconnect()
    try {
      await expect(reminderService.listReminders(AUTHORIZED_ID)).rejects.toMatchObject({
        code: 'DB_UNAVAILABLE',
        status: 503,
      })
    } finally {
      const uri = process.env.TEST_MONGO_URI || config.mongoUri || 'mongodb://127.0.0.1:27017/portfolio_assistant_test'
      await mongoose.connect(uri, {
        dbName: 'portfolio_assistant_test',
        serverSelectionTimeoutMS: 10000,
      })
    }
  })
})
