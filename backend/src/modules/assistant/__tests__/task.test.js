jest.mock('axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
}))

const axios = require('axios')
const mongoose = require('mongoose')
const config = require('../../../infrastructure/config')
const { processTelegramUpdate, resetProcessedUpdates } = require('../../../infrastructure/telegram/telegramBot.handler')
const { resetProcessedCallbacks } = require('../assistant.middleware')
const AssistantTask = require('../models/AssistantTask')
const AssistantSchedule = require('../models/AssistantSchedule')
const AssistantSession = require('../models/AssistantSession')
const scheduleService = require('../schedule/schedule.service')
const taskService = require('../tasks/task.service')
const { resetTaskSessions } = require('../tasks/task.session')

const { connectDBWithRetry } = require('../../../infrastructure/database/db')

jest.setTimeout(60000)

describe('Personal Task Management System (Real MongoDB & Telegram Integration)', () => {
  const AUTHORIZED_ID = '987654321'
  const OTHER_ID = '111222333'
  const origEnv = {
    telegramBotToken: config.telegramBotToken,
    telegramAssistantAllowedUserId: config.telegramAssistantAllowedUserId,
    nodeEnv: config.nodeEnv,
  }

  let updateCounter = 2000
  const nextUpdateId = () => ++updateCounter

  const sendMsg = (text, fromId = AUTHORIZED_ID) => processTelegramUpdate({
    update_id: nextUpdateId(),
    message: {
      chat: { id: Number(fromId), type: 'private' },
      from: { id: Number(fromId), first_name: 'Desalegn' },
      text,
    },
  })

  const sendCb = (data, fromId = AUTHORIZED_ID, cbId = `cb_${nextUpdateId()}`) => processTelegramUpdate({
    update_id: nextUpdateId(),
    callback_query: {
      id: cbId,
      from: { id: Number(fromId), first_name: 'Desalegn' },
      message: { message_id: 800, chat: { id: Number(fromId), type: 'private' } },
      data,
    },
  })

  beforeAll(async () => {
    const uri = process.env.TEST_MONGO_URI || config.mongoUri || 'mongodb://127.0.0.1:27017/portfolio_assistant_test'
    await connectDBWithRetry({
      mongoUri: uri,
      dbName: 'portfolio_assistant_test',
      maxAttempts: 3,
      initialDelayMs: 1000,
    })
    await AssistantTask.syncIndexes()
    await AssistantSession.syncIndexes()
  })

  afterAll(async () => {
    await Promise.all([
      AssistantTask.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantSchedule.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantSession.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
    ])
    Object.assign(config, origEnv)
    await mongoose.disconnect()
  })

  beforeEach(async () => {
    jest.clearAllMocks()
    resetProcessedUpdates()
    resetProcessedCallbacks()
    resetTaskSessions()
    config.telegramBotToken = '123456:TEST_BOT_TOKEN_REDACTED'
    config.telegramAssistantAllowedUserId = AUTHORIZED_ID
    config.nodeEnv = 'test'
    axios.post.mockResolvedValue({ data: { ok: true, result: { message_id: 801 } } })
    await Promise.all([
      AssistantTask.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantSchedule.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantSession.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
    ])
  })

  it('creates, retrieves, updates, completes, reopens, and deletes tasks with ownership checks', async () => {
    const created = await taskService.createTask(AUTHORIZED_ID, {
      title: 'Complete portfolio backend',
      description: 'Finish API integration and documentation.',
      priority: 'high',
      dueDate: '2027-01-05',
      category: 'Development',
    })

    expect(created.title).toBe('Complete portfolio backend')
    expect(created.priority).toBe('high')
    expect(created.status).toBe('pending')
    expect(created.dueDateLocal).toBe('2027-01-05')
    expect(created.completedAt).toBeNull()

    // Duplicate task rejected
    await expect(taskService.createTask(AUTHORIZED_ID, {
      title: 'Complete portfolio backend',
      dueDate: '2027-01-05',
    })).rejects.toMatchObject({ code: 'DUPLICATE_TASK', status: 409 })

    // Ownership isolation
    await expect(taskService.getTaskById(OTHER_ID, created.id))
      .rejects.toMatchObject({ code: 'UNAUTHORIZED_ASSISTANT_DB_ACCESS' })
    await expect(taskService.deleteTask(OTHER_ID, created.id))
      .rejects.toMatchObject({ code: 'UNAUTHORIZED_ASSISTANT_DB_ACCESS' })

    // Invalid task ID
    await expect(taskService.getTaskById(AUTHORIZED_ID, 'not-an-object-id'))
      .rejects.toMatchObject({ code: 'TASK_VALIDATION_ERROR', status: 400 })

    // Status transition -> completed sets completedAt
    const completed = await taskService.completeTask(AUTHORIZED_ID, created.id)
    expect(completed.status).toBe('completed')
    expect(completed.completedAt).toBeTruthy()

    // Reopen clears completedAt
    const reopened = await taskService.reopenTask(AUTHORIZED_ID, created.id)
    expect(reopened.status).toBe('pending')
    expect(reopened.completedAt).toBeNull()

    // Priority update
    const lowPrio = await taskService.updateTask(AUTHORIZED_ID, created.id, { priority: 'low' })
    expect(lowPrio.priority).toBe('low')

    // Delete
    await taskService.deleteTask(AUTHORIZED_ID, created.id)
    await expect(taskService.getTaskById(AUTHORIZED_ID, created.id))
      .rejects.toMatchObject({ code: 'TASK_NOT_FOUND', status: 404 })
  })

  it('detects overdue tasks, supports search across title/description/category, and paginates results', async () => {
    await taskService.createTask(AUTHORIZED_ID, {
      title: 'Past Due Report',
      description: 'Submit quarterly metrics',
      dueDate: '2020-01-01',
      priority: 'high',
      category: 'Work',
    })
    await taskService.createTask(AUTHORIZED_ID, {
      title: 'Completed Past Task',
      dueDate: '2020-01-02',
      status: 'completed',
      category: 'Work',
    })

    for (let i = 1; i <= 6; i += 1) {
      await taskService.createTask(AUTHORIZED_ID, {
        title: `Future Task ${i}`,
        dueDate: '2028-05-01',
        category: i % 2 === 0 ? 'Personal' : 'Development',
      })
    }

    // Overdue filter excludes completed tasks
    const overdue = await taskService.listTasks(AUTHORIZED_ID, { overdueOnly: true })
    expect(overdue.total).toBe(1)
    expect(overdue.items[0].title).toBe('Past Due Report')
    expect(overdue.items[0].isOverdue).toBe(true)

    // Search by description
    const searchDesc = await taskService.listTasks(AUTHORIZED_ID, { search: 'quarterly' })
    expect(searchDesc.total).toBe(1)
    expect(searchDesc.items[0].title).toBe('Past Due Report')

    // Pagination (5 per page across 8 total tasks)
    const page1 = await taskService.listTasks(AUTHORIZED_ID, { page: 1, limit: 5 })
    const page2 = await taskService.listTasks(AUTHORIZED_ID, { page: 2, limit: 5 })
    expect(page1.items).toHaveLength(5)
    expect(page2.items).toHaveLength(3)
    expect(page1.totalPages).toBe(2)
  })

  it('runs the Telegram Task Management dashboard, wizard (with Back/Skip/Confirm), commands, and unauthorized checks', async () => {
    // Open Task Dashboard
    await sendCb('ast:tasks')
    const dashButtons = axios.post.mock.calls[0][1].reply_markup.inline_keyboard.flat().map((b) => b.text)
    expect(dashButtons).toEqual(expect.arrayContaining([
      '➕ Add New Task',
      '📋 All Tasks',
      '⏳ Pending Tasks',
      '🚧 In Progress',
      '✅ Completed Tasks',
      '⚠️ Overdue Tasks',
      '⬅️ Back to Assistant',
    ]))

    // Add Task Wizard with Back navigation
    await sendCb('ast:tsk:add')
    await sendMsg('Prepare graduation documents')
    await sendCb('ast:tsk:back') // back to title
    await sendMsg('Prepare graduation documents v2')
    await sendCb('ast:tsk:skip') // skip description
    await sendCb('ast:tsk:prio:high')
    await sendMsg('10 January 2027')
    await sendMsg('Academic')
    const confirmRes = await sendCb('ast:tsk:confirm')
    expect(confirmRes.taskId).toBeTruthy()

    // /tasks and /pending commands
    axios.post.mockClear()
    await sendMsg('/tasks')
    expect(axios.post.mock.calls[0][1].text).toContain('Prepare graduation documents v2')

    axios.post.mockClear()
    await sendMsg('/pending')
    expect(axios.post.mock.calls[0][1].text).toContain('PENDING TASKS')

    // Mark completed via button & verify /completed
    await sendCb(`ast:tsk:done:${confirmRes.taskId}`)
    axios.post.mockClear()
    await sendMsg('/completed')
    expect(axios.post.mock.calls[0][1].text).toContain('Prepare graduation documents v2')

    // Unauthorized access rejected
    axios.post.mockClear()
    const unauth = await sendMsg('/tasks', OTHER_ID)
    expect(unauth.isAdmin).toBe(false)
    expect(axios.post.mock.calls[0][1].text).toContain('Unauthorized')
  })

  it('persists conversation sessions in MongoDB across memory cache resets and supports optional linkedScheduleId', async () => {
    // 1. Persistent session recovery after simulated restart
    await sendCb('ast:tsk:add')
    await sendMsg('Survives Restart Task')
    // Wait briefly for fire-and-forget write-through to MongoDB, then wipe in-memory cache
    await new Promise((r) => setTimeout(r, 250))
    resetTaskSessions()

    await sendCb('ast:tsk:skip') // skip description -> hydrated from MongoDB!
    await sendCb('ast:tsk:prio:medium')
    await sendCb('ast:tsk:skip') // skip dueDate
    await sendCb('ast:tsk:skip') // skip category
    const saved = await sendCb('ast:tsk:confirm')
    expect(saved.taskId).toBeTruthy()

    // 2. Optional linkedScheduleId validation & decoupling
    const { schedule } = await scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Deep Work Block',
      startTime: '2027-02-01 09:00',
      endTime: '2027-02-01 11:00',
    })

    const linkedTask = await taskService.createTask(AUTHORIZED_ID, {
      title: 'Write Docs During Block',
      linkedScheduleId: schedule.id,
    })
    expect(String(linkedTask.linkedScheduleId)).toBe(schedule.id)

    // Invalid or non-existent linkedScheduleId rejected
    await expect(taskService.createTask(AUTHORIZED_ID, {
      title: 'Bad Link',
      linkedScheduleId: new mongoose.Types.ObjectId().toString(),
    })).rejects.toMatchObject({ code: 'TASK_VALIDATION_ERROR' })
  })

  it('handles database unavailability safely without crashing', async () => {
    await mongoose.disconnect()
    try {
      await expect(taskService.listTasks(AUTHORIZED_ID)).rejects.toMatchObject({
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
