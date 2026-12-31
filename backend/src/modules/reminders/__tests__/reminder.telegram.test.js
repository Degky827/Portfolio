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
const AssistantSession = require('../../assistant/models/AssistantSession')
const AssistantSettings = require('../../assistant/models/AssistantSettings')
const scheduleService = require('../../assistant/schedule/schedule.service')
const taskService = require('../../assistant/tasks/task.service')
const reminderService = require('../reminder.service')
const { runWorkerTick } = require('../reminder.worker')
const { resetReminderSessions } = require('../reminder.session')

jest.setTimeout(60000)

describe('Telegram Reminder Management & Notification Delivery (Real MongoDB)', () => {
  const AUTHORIZED_ID = '987654321'
  const OTHER_ID = '111222333'
  const origEnv = {
    telegramBotToken: config.telegramBotToken,
    telegramAssistantAllowedUserId: config.telegramAssistantAllowedUserId,
    nodeEnv: config.nodeEnv,
  }

  let updateCounter = 5000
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
      message: { message_id: 920, chat: { id: Number(fromId), type: 'private' } },
      data,
    },
  })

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
      AssistantSession.syncIndexes(),
    ])
  })

  afterAll(async () => {
    await Promise.all([
      AssistantReminder.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      ReminderJob.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantSchedule.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantTask.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantSession.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantSettings.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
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
    axios.post.mockResolvedValue({ data: { ok: true, result: { message_id: 921 } } })
    await Promise.all([
      AssistantReminder.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      ReminderJob.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantSchedule.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantTask.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantSession.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantSettings.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
    ])
  })

  it('opens dashboard, creates custom reminder via /remind, edits, pauses, resumes, cancels, and deletes', async () => {
    await sendMsg('/reminders')
    const dashButtons = axios.post.mock.calls[0][1].reply_markup.inline_keyboard.flat().map((b) => b.text)
    expect(dashButtons).toEqual(expect.arrayContaining([
      '➕ Create Reminder',
      '⏳ Upcoming Reminders',
      '🔔 Active Reminders',
      '✅ Completed Reminders',
      '⏸️ Paused Reminders',
      '📜 Reminder History',
      '⚙️ Reminder Settings',
      '⬅️ Back to Assistant',
    ]))

    // Create custom reminder via /remind
    await sendMsg('/remind')
    await sendMsg('Submit project report')
    await sendCb('ast:rem:skip')
    await sendMsg('2027-01-05')
    await sendMsg('4:00 PM')
    await sendCb('ast:rem:adv:15')
    await sendCb('ast:rem:rec:none')
    const confirm = await sendCb('ast:rem:confirm')
    expect(confirm.reminderId).toBeTruthy()

    // Edit title
    await sendCb(`ast:rem:edit:${confirm.reminderId}`)
    await sendCb(`ast:rem:efield:${confirm.reminderId}:title`)
    await sendMsg('Submit final report')
    let rem = await reminderService.getReminderById(AUTHORIZED_ID, confirm.reminderId)
    expect(rem.title).toBe('Submit final report')

    // Pause and resume
    await sendCb(`ast:rem:pause:${confirm.reminderId}`)
    rem = await reminderService.getReminderById(AUTHORIZED_ID, confirm.reminderId)
    expect(rem.status).toBe('paused')

    await sendCb(`ast:rem:resume:${confirm.reminderId}`)
    rem = await reminderService.getReminderById(AUTHORIZED_ID, confirm.reminderId)
    expect(rem.status).toBe('active')

    // Cancel with confirmation
    await sendCb(`ast:rem:askcan:${confirm.reminderId}`)
    await sendCb(`ast:rem:canc:${confirm.reminderId}`)
    rem = await reminderService.getReminderById(AUTHORIZED_ID, confirm.reminderId)
    expect(rem.status).toBe('cancelled')

    // Delete with confirmation
    await sendCb(`ast:rem:del:${confirm.reminderId}`)
    await sendCb(`ast:rem:delc:${confirm.reminderId}`)
    await expect(reminderService.getReminderById(AUTHORIZED_ID, confirm.reminderId))
      .rejects.toMatchObject({ code: 'REMINDER_NOT_FOUND' })
  })

  it('creates multiple advance notifications for schedules and tasks and recalculates on modification', async () => {
    const { schedule } = await scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Project Meeting',
      startTime: '2027-01-05 10:00',
      endTime: '2027-01-05 11:30',
      location: 'Online',
    })

    // Select multiple advance times: 15m (default) + 30m + 60m + 0m
    await sendCb(`ast:rem:psch:${schedule.id}`)
    await sendCb('ast:rem:adv:30')
    await sendCb('ast:rem:adv:60')
    await sendCb('ast:rem:adv:0')
    await sendCb('ast:rem:advdone')
    const schConfirm = await sendCb('ast:rem:confirm')
    expect(schConfirm.count).toBe(4)

    // Schedule modification recalculates linked reminders
    await scheduleService.updateSchedule(AUTHORIZED_ID, schedule.id, {
      startTime: '2027-01-05 12:00',
      endTime: '2027-01-05 13:30',
    })
    const schReminders = await reminderService.listReminders(AUTHORIZED_ID, { type: 'schedule_reminder' })
    expect(schReminders.some((r) => r.localScheduledAt === '2027-01-05 11:00')).toBe(true)

    // Task deadline reminders & recalculation
    const task = await taskService.createTask(AUTHORIZED_ID, {
      title: 'Deploy Portfolio',
      dueDate: '2027-01-06',
    })
    await sendCb(`ast:rem:ptsk:${task.id}`)
    await sendCb('ast:rem:advdone')
    const tskConfirm = await sendCb('ast:rem:confirm')
    expect(tskConfirm.count).toBe(1)

    await taskService.updateTask(AUTHORIZED_ID, task.id, { dueDate: '2027-01-08' })
    const tskReminders = await reminderService.listReminders(AUTHORIZED_ID, { type: 'task_deadline' })
    expect(tskReminders[0].localScheduledAt.startsWith('2027-01-08')).toBe(true)
  })

  it('tracks delivery success, 429 rate limits, permanent failures, history, settings, and unauthorized access', async () => {
    const refNow = new Date('2027-01-01T05:00:00.000Z')
    const { schedule } = await scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Board Demo',
      startTime: '2027-01-01 10:00',
      endTime: '2027-01-01 11:00',
      location: 'Online',
    })
    const rem = await reminderService.createScheduleReminder(AUTHORIZED_ID, {
      scheduleId: schedule.id,
      advanceMinutes: 15,
      referenceNow: refNow,
    })

    // 1. Telegram 429 rate limit -> retry_pending
    axios.post.mockRejectedValue({
      response: { status: 429, data: { description: 'Too Many Requests', parameters: { retry_after: 1 } } },
    })
    const rateTick = await runWorkerTick({ workerId: 'w1', now: new Date('2027-01-01T06:46:00.000Z') })
    expect(rateTick.results[0].status).toBe('retry_pending')

    // 2. Subsequent successful delivery
    axios.post.mockResolvedValue({ data: { ok: true, result: { message_id: 999 } } })
    const okTick = await runWorkerTick({ workerId: 'w1', now: new Date('2027-01-01T06:48:00.000Z') })
    expect(okTick.results[0].status).toBe('delivered')
    expect(axios.post.mock.calls[axios.post.mock.calls.length - 1][1].text).toContain('Source: My Schedule')

    // 3. Permanent failure (403 bot blocked) -> failed immediately
    const permRem = await reminderService.createReminder(AUTHORIZED_ID, {
      title: 'Blocked Test',
      type: 'custom',
      scheduledAt: '2027-01-01 11:00',
    }, { referenceNow: refNow })
    axios.post.mockRejectedValue({ response: { status: 403, data: { description: 'Forbidden: bot was blocked by the user' } } })
    const failTick = await runWorkerTick({ workerId: 'w1', now: new Date('2027-01-01T08:01:00.000Z') })
    expect(failTick.results[0].status).toBe('failed')

    // 4. Reminder History & Settings
    axios.post.mockResolvedValue({ data: { ok: true, result: { message_id: 1000 } } })
    await sendCb('ast:rem:hist:1:delivered')
    expect(axios.post.mock.calls.some((c) => String(c[1]?.text || '').includes('Reminder History (DELIVERED)'))).toBe(true)

    await sendMsg('/reminder_settings')
    expect(axios.post.mock.calls.some((c) => String(c[1]?.text || '').includes('Reminder Settings'))).toBe(true)

    // 5. Unauthorized access rejected
    const unauth = await sendMsg('/reminders', OTHER_ID)
    expect(unauth.isAdmin).toBe(false)
    expect(rem.id).toBeTruthy()
    expect(permRem.id).toBeTruthy()
  })
})
