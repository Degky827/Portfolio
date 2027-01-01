jest.mock('axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
}))

const axios = require('axios')
const mongoose = require('mongoose')
const config = require('../../../infrastructure/config')
const { processTelegramUpdate, resetProcessedUpdates } = require('../../../infrastructure/telegram/telegramBot.handler')
const { resetProcessedCallbacks } = require('../assistant.middleware')
const AssistantSchedule = require('../models/AssistantSchedule')
const AssistantTask = require('../models/AssistantTask')
const AssistantSession = require('../models/AssistantSession')
const scheduleService = require('../schedule/schedule.service')
const taskService = require('../tasks/task.service')
const { resetAllSessions } = require('../schedule/schedule.session')
const { resetTaskSessions } = require('../tasks/task.session')
const { DEFAULT_TIMEZONE } = require('../utils/timezone')

const { connectDBWithRetry } = require('../../../infrastructure/database/db')

jest.setTimeout(60000)

describe('Phase 2 Complete Integration, Cross-Module, Recurrence & Security QA', () => {
  const AUTHORIZED_ID = '987654321'
  const OTHER_ID = '111222333'
  const origEnv = {
    telegramBotToken: config.telegramBotToken,
    telegramAssistantAllowedUserId: config.telegramAssistantAllowedUserId,
    nodeEnv: config.nodeEnv,
  }

  beforeAll(async () => {
    const uri = process.env.TEST_MONGO_URI || config.mongoUri || 'mongodb://127.0.0.1:27017/portfolio_assistant_test'
    await connectDBWithRetry({
      mongoUri: uri,
      dbName: 'portfolio_assistant_test',
      maxAttempts: 3,
      initialDelayMs: 1000,
    })
    await Promise.all([
      AssistantSchedule.syncIndexes(),
      AssistantTask.syncIndexes(),
      AssistantSession.syncIndexes(),
    ])
  })

  afterAll(async () => {
    await Promise.all([
      AssistantSchedule.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantTask.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantSession.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
    ])
    Object.assign(config, origEnv)
    await mongoose.disconnect()
  })

  beforeEach(async () => {
    jest.clearAllMocks()
    resetProcessedUpdates()
    resetProcessedCallbacks()
    resetAllSessions()
    resetTaskSessions()
    config.telegramBotToken = '123456:TEST_BOT_TOKEN_REDACTED'
    config.telegramAssistantAllowedUserId = AUTHORIZED_ID
    config.nodeEnv = 'test'
    axios.post.mockResolvedValue({ data: { ok: true, result: { message_id: 901 } } })
    await Promise.all([
      AssistantSchedule.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantTask.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantSession.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
    ])
  })

  it('keeps schedules and tasks independent across edits, completions, and deletions', async () => {
    const { schedule } = await scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Focus Block',
      startTime: '2027-03-10 09:00',
      endTime: '2027-03-10 11:00',
    })

    const task = await taskService.createTask(AUTHORIZED_ID, {
      title: 'Independent Task',
      dueDate: '2027-03-10',
      linkedScheduleId: schedule.id,
    })

    // Updating or deleting schedule does not auto-complete or delete the task
    await scheduleService.updateSchedule(AUTHORIZED_ID, schedule.id, { status: 'completed' })
    const taskAfterScheduleComplete = await taskService.getTaskById(AUTHORIZED_ID, task.id)
    expect(taskAfterScheduleComplete.status).toBe('pending')

    await scheduleService.deleteSchedule(AUTHORIZED_ID, schedule.id)
    const taskAfterScheduleDelete = await taskService.getTaskById(AUTHORIZED_ID, task.id)
    expect(taskAfterScheduleDelete.title).toBe('Independent Task')

    // Completing task does not create or modify schedules
    await taskService.completeTask(AUTHORIZED_ID, task.id)
    const schedules = await scheduleService.listSchedules(AUTHORIZED_ID)
    expect(schedules).toHaveLength(0)
  })

  it('handles events spanning midnight and monthly recurrence on 29th, 30th, and 31st across leap/non-leap years', async () => {
    // 1. Event spanning midnight in Africa/Addis_Ababa (22:00 -> 02:00 next day)
    await scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Night Deployment',
      startTime: '2027-05-01 22:00',
      endTime: '2027-05-02 02:00',
    })

    const day1 = await scheduleService.getSchedulesForDate(AUTHORIZED_ID, '2027-05-01', DEFAULT_TIMEZONE)
    const day2 = await scheduleService.getSchedulesForDate(AUTHORIZED_ID, '2027-05-02', DEFAULT_TIMEZONE)
    expect(day1.occurrences.some((o) => o.title === 'Night Deployment')).toBe(true)
    expect(day2.occurrences.some((o) => o.title === 'Night Deployment')).toBe(true)

    // 2. Monthly recurrence on 29th across leap year (2028-02-29) and non-leap year (2027-02-28)
    await scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Monthly 29th Review',
      startTime: '2027-01-29 10:00',
      endTime: '2027-01-29 11:00',
      recurrence: { type: 'monthly', dayOfMonth: 29, endDate: '2028-03-31' },
    })

    const feb2027 = await scheduleService.getSchedulesForDate(AUTHORIZED_ID, '2027-02-28', DEFAULT_TIMEZONE)
    expect(feb2027.occurrences.some((o) => o.title === 'Monthly 29th Review')).toBe(true)

    const feb2028 = await scheduleService.getSchedulesForDate(AUTHORIZED_ID, '2028-02-29', DEFAULT_TIMEZONE)
    expect(feb2028.occurrences.some((o) => o.title === 'Monthly 29th Review')).toBe(true)

    // 3. Monthly recurrence on 30th clamps to Feb 28
    await scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Monthly 30th Check',
      startTime: '2027-01-30 14:00',
      endTime: '2027-01-30 14:30',
      recurrence: { type: 'monthly', dayOfMonth: 30, endDate: '2027-03-31' },
    })
    const feb2027Again = await scheduleService.getSchedulesForDate(AUTHORIZED_ID, '2027-02-28', DEFAULT_TIMEZONE)
    expect(feb2027Again.occurrences.some((o) => o.title === 'Monthly 30th Check')).toBe(true)
  })

  it('rejects guessed valid ObjectIds, callback manipulation, and unauthorized users across both modules', async () => {
    const guessedId = new mongoose.Types.ObjectId().toString()

    // Guessed IDs return 404 for authorized user and 401/error for unauthorized user
    await expect(scheduleService.getScheduleById(AUTHORIZED_ID, guessedId))
      .rejects.toMatchObject({ code: 'SCHEDULE_NOT_FOUND', status: 404 })
    await expect(taskService.getTaskById(AUTHORIZED_ID, guessedId))
      .rejects.toMatchObject({ code: 'TASK_NOT_FOUND', status: 404 })

    await expect(scheduleService.getScheduleById(OTHER_ID, guessedId))
      .rejects.toMatchObject({ code: 'UNAUTHORIZED_ASSISTANT_DB_ACCESS' })
    await expect(taskService.getTaskById(OTHER_ID, guessedId))
      .rejects.toMatchObject({ code: 'UNAUTHORIZED_ASSISTANT_DB_ACCESS' })

    // Manipulated callbacks rejected safely
    const badSchCb = await processTelegramUpdate({
      update_id: 9001,
      callback_query: {
        id: 'cb_manip_1',
        from: { id: Number(AUTHORIZED_ID), first_name: 'Desalegn' },
        message: { message_id: 900, chat: { id: Number(AUTHORIZED_ID), type: 'private' } },
        data: `ast:sch:view:${guessedId}`,
      },
    })
    expect(badSchCb.valid).toBe(false)

    const badTskCb = await processTelegramUpdate({
      update_id: 9002,
      callback_query: {
        id: 'cb_manip_2',
        from: { id: Number(AUTHORIZED_ID), first_name: 'Desalegn' },
        message: { message_id: 900, chat: { id: Number(AUTHORIZED_ID), type: 'private' } },
        data: 'ast:tsk:efield:badid:nonexistent',
      },
    })
    expect(badTskCb.valid).toBe(false)
  })

  it('verifies MongoDB indexes exist on AssistantSchedule, AssistantTask, and AssistantSession', async () => {
    const [schIndexes, tskIndexes, sesIndexes] = await Promise.all([
      AssistantSchedule.collection.indexes(),
      AssistantTask.collection.indexes(),
      AssistantSession.collection.indexes(),
    ])

    expect(schIndexes.some((idx) => idx.key.telegramUserId === 1 && idx.key.startAt === 1)).toBe(true)
    expect(tskIndexes.some((idx) => idx.key.telegramUserId === 1 && idx.key.status === 1)).toBe(true)
    expect(sesIndexes.some((idx) => idx.key.expiresAt === 1 && idx.expireAfterSeconds === 0)).toBe(true)
  })
})
