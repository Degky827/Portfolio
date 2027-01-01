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
const AssistantSession = require('../models/AssistantSession')
const { resetAllSessions, getSession, setSession } = require('../schedule/schedule.session')
const { getTodayLocalDateStr } = require('../utils/timezone')

jest.setTimeout(30000)

describe('Telegram Schedule Management Interface & Operations (Real MongoDB)', () => {
  const AUTHORIZED_ID = '987654321'
  const OTHER_ID = '111222333'
  const origEnv = {
    telegramBotToken: config.telegramBotToken,
    telegramAssistantAllowedUserId: config.telegramAssistantAllowedUserId,
    nodeEnv: config.nodeEnv,
  }

  let updateCounter = 1000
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
      message: { message_id: 700, chat: { id: Number(fromId), type: 'private' } },
      data,
    },
  })

  beforeAll(async () => {
    const uri = process.env.TEST_MONGO_URI || config.mongoUri || 'mongodb://127.0.0.1:27017/portfolio_assistant_test'
    await mongoose.connect(uri, {
      dbName: 'portfolio_assistant_test',
      serverSelectionTimeoutMS: 10000,
    })
    await AssistantSchedule.syncIndexes()
  })

  afterAll(async () => {
    await Promise.all([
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
    resetAllSessions()
    config.telegramBotToken = '123456:TEST_BOT_TOKEN_REDACTED'
    config.telegramAssistantAllowedUserId = AUTHORIZED_ID
    config.nodeEnv = 'test'
    axios.post.mockResolvedValue({ data: { ok: true, result: { message_id: 701 } } })
    await Promise.all([
      AssistantSchedule.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantSession.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
    ])
  })

  it('opens the Schedule Management dashboard from My Schedule button', async () => {
    const res = await sendCb('ast:schedule')
    expect(res.handled).toBe(true)
    expect(axios.post.mock.calls[0][1].text).toContain('Schedule Management')
    const buttons = axios.post.mock.calls[0][1].reply_markup.inline_keyboard.flat().map((b) => b.text)
    expect(buttons).toEqual(expect.arrayContaining([
      '➕ Add Schedule',
      "📅 Today's Schedule",
      '🗓️ This Week',
      '📋 All Schedules',
      '🔍 Search Schedule',
      '⬅️ Back to Assistant',
    ]))
  })

  it('completes the Add Schedule wizard with validation, review, confirmation, and duplicate submission protection', async () => {
    await sendCb('ast:sch:add')
    expect(axios.post.mock.calls[0][1].text).toContain('Step 1/7')

    await sendMsg('Project Meeting')
    await sendCb('ast:sch:skip') // skip description

    // Invalid date handling
    axios.post.mockClear()
    const badDate = await sendMsg('2026-02-30')
    expect(badDate.valid).toBe(false)
    expect(axios.post.mock.calls[0][1].text).toContain('Invalid date')

    const todayStr = getTodayLocalDateStr()
    await sendMsg(todayStr)

    // Invalid time handling
    axios.post.mockClear()
    const badTime = await sendMsg('25:99')
    expect(badTime.valid).toBe(false)
    expect(axios.post.mock.calls[0][1].text).toContain('Invalid time')

    await sendMsg('10:00 AM')

    // End time before start time
    axios.post.mockClear()
    const badEnd = await sendMsg('9:00 AM')
    expect(badEnd.valid).toBe(false)
    expect(axios.post.mock.calls[0][1].text).toContain('after start time')

    await sendMsg('11:30 AM')
    await sendMsg('Online')
    await sendCb('ast:sch:rec:weekly')

    // Review screen shown before saving
    expect(axios.post.mock.calls.some((c) => String(c[1].text).includes('Review New Schedule'))).toBe(true)
    expect(await AssistantSchedule.countDocuments({ telegramUserId: AUTHORIZED_ID })).toBe(0)

    // Confirm and save
    axios.post.mockClear()
    const confirmRes = await sendCb('ast:sch:confirm')
    expect(confirmRes.scheduleId).toBeTruthy()
    expect(await AssistantSchedule.countDocuments({ telegramUserId: AUTHORIZED_ID })).toBe(1)

    // Duplicate/stale confirm click is rejected safely
    const dupConfirm = await sendCb('ast:sch:confirm')
    expect(dupConfirm.valid).toBe(false)
  })

  it('displays /today and /week schedules including empty states and recurring occurrences', async () => {
    // Empty state
    await sendMsg('/today')
    expect(axios.post.mock.calls[0][1].text).toContain("TODAY'S SCHEDULE")
    expect(axios.post.mock.calls[0][1].text).toContain('No schedules found for today.')

    axios.post.mockClear()
    await sendMsg('/week')
    expect(axios.post.mock.calls[0][1].text).toContain('No scheduled activities for this week.')

    // Create a daily recurring schedule starting today
    const todayStr = getTodayLocalDateStr()
    await sendCb('ast:sch:add')
    await sendMsg('Daily Sync')
    await sendCb('ast:sch:skip')
    await sendMsg(todayStr)
    await sendMsg('2:00 PM')
    await sendMsg('3:00 PM')
    await sendMsg('Home')
    await sendCb('ast:sch:rec:daily')
    await sendCb('ast:sch:confirm')

    axios.post.mockClear()
    await sendMsg('/today')
    expect(axios.post.mock.calls[0][1].text).toContain('Daily Sync')
    expect(axios.post.mock.calls[0][1].text).toContain('2:00 PM')
    expect(axios.post.mock.calls[0][1].text).toContain('Home')

    axios.post.mockClear()
    await sendMsg('/week')
    expect(axios.post.mock.calls[0][1].text).toContain("THIS WEEK'S SCHEDULE")
    expect(axios.post.mock.calls[0][1].text).toContain('Daily Sync')
  })

  it('lists, searches, edits (occurrence & series), and deletes schedules', async () => {
    // Create a recurring weekly schedule
    const todayStr = getTodayLocalDateStr()
    await sendCb('ast:sch:add')
    await sendMsg('Sprint Planning')
    await sendCb('ast:sch:skip')
    await sendMsg(todayStr)
    await sendMsg('10:00 AM')
    await sendMsg('11:00 AM')
    await sendCb('ast:sch:skip')
    await sendCb('ast:sch:rec:weekly')
    const created = await sendCb('ast:sch:confirm')
    const scheduleId = created.scheduleId

    // All schedules & Search
    axios.post.mockClear()
    await sendCb('ast:sch:all:1:all')
    expect(axios.post.mock.calls[0][1].text).toContain('Schedules')

    axios.post.mockClear()
    await sendCb('ast:sch:search')
    await sendMsg('Sprint')
    expect(axios.post.mock.calls.some((c) => String(c[1].text).includes('Search: "Sprint"'))).toBe(true)

    // Edit recurring schedule -> This Occurrence Only
    await sendCb(`ast:sch:edit:${scheduleId}`)
    expect(axios.post.mock.calls.some((c) => String(c[1].text).includes('Edit Recurring Schedule'))).toBe(true)
    await sendCb(`ast:sch:escope:${scheduleId}:occ`)
    await sendCb(`ast:sch:efield:${scheduleId}:title`)
    await sendMsg('Sprint Planning (Moved)')
    await sendCb('ast:sch:confirm')

    // Now 2 records exist: original series (with excludedDate) + 1 overridden occurrence
    expect(await AssistantSchedule.countDocuments({ telegramUserId: AUTHORIZED_ID })).toBe(2)

    // Delete entire original series with confirmation
    await sendCb(`ast:sch:del:${scheduleId}`)
    await sendCb(`ast:sch:delc:${scheduleId}:series`)
    expect(await AssistantSchedule.findById(scheduleId)).toBeNull()
  })

  it('handles cancellation, expired conversation state, and unauthorized access safely', async () => {
    // Cancel creation does not save
    await sendCb('ast:sch:add')
    await sendMsg('Temp Event')
    await sendCb('ast:sch:cancel')
    expect(getSession(AUTHORIZED_ID).session).toBeNull()
    expect(await AssistantSchedule.countDocuments({ telegramUserId: AUTHORIZED_ID })).toBe(0)

    // Expired conversation state
    setSession(AUTHORIZED_ID, { mode: 'add', step: 'title', draft: {} }, -1000)
    axios.post.mockClear()
    const expRes = await sendMsg('Late Title')
    expect(expRes.expired).toBe(true)
    expect(axios.post.mock.calls[0][1].text).toContain('session expired')

    // Unauthorized access rejected on commands and callbacks
    axios.post.mockClear()
    const unauthCmd = await sendMsg('/today', OTHER_ID)
    expect(unauthCmd.isAdmin).toBe(false)
    expect(axios.post.mock.calls[0][1].text).toContain('Unauthorized')

    axios.post.mockClear()
    const unauthCb = await sendCb('ast:sch:dash', OTHER_ID)
    expect(unauthCb.authorized).toBe(false)
    expect(axios.post.mock.calls[0][1].show_alert).toBe(true)
  })
})
