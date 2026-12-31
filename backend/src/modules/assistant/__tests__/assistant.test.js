jest.mock('axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
}))

const axios = require('axios')
const mongoose = require('mongoose')
const config = require('../../../infrastructure/config')
const { processTelegramUpdate, resetProcessedUpdates } = require('../../../infrastructure/telegram/telegramBot.handler')
const { resetProcessedCallbacks } = require('../assistant.middleware')
const { resetProfileSyncCache } = require('../assistant.controller')
const { CALLBACK_ACTIONS, buildMainKeyboard } = require('../assistant.keyboard')
const { COMING_SOON_MESSAGE } = require('../assistant.config')
const {
  assertAuthorizedTelegramId,
  syncAssistantUser,
  getOrCreateAssistantSettings,
  logAssistantActivity,
} = require('../assistant.repository')
const AssistantUser = require('../models/AssistantUser')
const AssistantSettings = require('../models/AssistantSettings')
const AssistantActivityLog = require('../models/AssistantActivityLog')

describe('Telegram Personal Assistant interface, authorization & DB integration', () => {
  const origEnv = {
    telegramBotToken: config.telegramBotToken,
    adminTelegramId: config.adminTelegramId,
    telegramAssistantAllowedUserId: config.telegramAssistantAllowedUserId,
    nodeEnv: config.nodeEnv,
  }

  beforeEach(() => {
    jest.clearAllMocks()
    resetProcessedUpdates()
    resetProcessedCallbacks()
    resetProfileSyncCache()
    config.telegramBotToken = '123456:TEST_BOT_TOKEN_REDACTED'
    config.adminTelegramId = '987654321'
    config.telegramAssistantAllowedUserId = '987654321'
    config.nodeEnv = 'test'
    axios.post.mockResolvedValue({ data: { ok: true, result: { message_id: 500 } } })
  })

  afterAll(() => {
    Object.assign(config, origEnv)
  })

  it('opens the Personal Assistant welcome interface with all 7 inline keyboard buttons on /assistant', async () => {
    const res = await processTelegramUpdate({
      update_id: 101,
      message: {
        chat: { id: 987654321, type: 'private' },
        from: { id: 987654321, first_name: 'Desalegn' },
        text: '/assistant',
      },
    })

    expect(res.handled).toBe(true)
    expect(res.command).toBe('/assistant')
    expect(axios.post).toHaveBeenCalledTimes(1)

    const [url, payload] = axios.post.mock.calls[0]
    expect(url).toContain('/sendMessage')
    expect(payload.text).toContain('PERSONAL AI ASSISTANT')
    expect(payload.text).toContain('Welcome back, Desalegn!')
    expect(payload.text).toContain('Schedule Management')
    expect(payload.text).toContain('Task Management')
    expect(payload.text).toContain('Reminders')
    expect(payload.text).toContain('Voice Assistant')
    expect(payload.reply_markup).toEqual(buildMainKeyboard())

    const allButtons = payload.reply_markup.inline_keyboard.flat()
    expect(allButtons).toHaveLength(7)
  })

  it('handles /assistant_help, /assistant_status, and /assistant_back commands', async () => {
    await processTelegramUpdate({
      update_id: 102,
      message: {
        chat: { id: 987654321, type: 'private' },
        from: { id: 987654321, first_name: 'Desalegn' },
        text: '/assistant_help',
      },
    })
    expect(axios.post.mock.calls[0][1].text).toContain('Personal AI Assistant — Help')
    expect(axios.post.mock.calls[0][1].text).toContain('/assistant_status')

    await processTelegramUpdate({
      update_id: 103,
      message: {
        chat: { id: 987654321, type: 'private' },
        from: { id: 987654321, first_name: 'Desalegn' },
        text: '/assistant_status',
      },
    })
    expect(axios.post.mock.calls[1][1].text).toContain('Personal AI Assistant — Status')
    expect(axios.post.mock.calls[1][1].text).toContain('Operational')
    expect(axios.post.mock.calls[1][1].text).toContain('Verified Private Owner')

    await processTelegramUpdate({
      update_id: 104,
      message: {
        chat: { id: 987654321, type: 'private' },
        from: { id: 987654321, first_name: 'Desalegn' },
        text: '/assistant_back',
      },
    })
    expect(axios.post.mock.calls[2][1].text).toContain("Desalegn's Portfolio Desk")
    expect(axios.post.mock.calls[2][1].reply_markup).toBeUndefined()
  })

  it('responds to every inline keyboard button, edits existing message, and acknowledges callbacks', async () => {
    // Schedule dashboard button (implemented in Phase 2)
    const schRes = await processTelegramUpdate({
      update_id: 199,
      callback_query: {
        id: 'cb_sch',
        from: { id: 987654321, first_name: 'Desalegn' },
        message: { message_id: 777, chat: { id: 987654321, type: 'private' } },
        data: CALLBACK_ACTIONS.SCHEDULE,
      },
    })
    expect(schRes.handled).toBe(true)
    expect(axios.post.mock.calls[0][1].text).toContain('Schedule Management')

    // Task dashboard button (implemented in Phase 2 Task 3)
    axios.post.mockClear()
    const tskRes = await processTelegramUpdate({
      update_id: 198,
      callback_query: {
        id: 'cb_tsk',
        from: { id: 987654321, first_name: 'Desalegn' },
        message: { message_id: 777, chat: { id: 987654321, type: 'private' } },
        data: CALLBACK_ACTIONS.TASKS,
      },
    })
    expect(tskRes.handled).toBe(true)
    expect(axios.post.mock.calls[0][1].text).toContain('Task Management')

    // Reminder dashboard button (implemented in Phase 3 Task 2)
    axios.post.mockClear()
    const remRes = await processTelegramUpdate({
      update_id: 197,
      callback_query: {
        id: 'cb_rem',
        from: { id: 987654321, first_name: 'Desalegn' },
        message: { message_id: 777, chat: { id: 987654321, type: 'private' } },
        data: CALLBACK_ACTIONS.REMINDERS,
      },
    })
    expect(remRes.handled).toBe(true)
    expect(axios.post.mock.calls[0][1].text).toContain('Reminder Management')

    // Voice Assistant button (implemented in Phase 4 Task 3)
    axios.post.mockClear()
    const voiceRes = await processTelegramUpdate({
      update_id: 196,
      callback_query: {
        id: 'cb_voice',
        from: { id: 987654321, first_name: 'Desalegn' },
        message: { message_id: 777, chat: { id: 987654321, type: 'private' } },
        data: CALLBACK_ACTIONS.VOICE,
      },
    })
    expect(voiceRes.handled).toBe(true)
    expect(axios.post.mock.calls[0][1].text).toContain('VOICE ASSISTANT')

    const placeholderActions = [
      CALLBACK_ACTIONS.SETTINGS,
    ]

    for (let i = 0; i < placeholderActions.length; i += 1) {
      axios.post.mockClear()
      const action = placeholderActions[i]
      const res = await processTelegramUpdate({
        update_id: 200 + i,
        callback_query: {
          id: `cb_${i}`,
          from: { id: 987654321, first_name: 'Desalegn' },
          message: { message_id: 777, chat: { id: 987654321, type: 'private' } },
          data: action,
        },
      })

      expect(res.handled).toBe(true)
      expect(res.action).toBe(action)
      expect(axios.post).toHaveBeenCalledTimes(2)
      expect(axios.post.mock.calls[0][0]).toContain('/editMessageText')
      expect(axios.post.mock.calls[0][1].message_id).toBe(777)
      expect(axios.post.mock.calls[0][1].text).toContain(COMING_SOON_MESSAGE)
      expect(axios.post.mock.calls[1][0]).toContain('/answerCallbackQuery')
      expect(axios.post.mock.calls[1][1].callback_query_id).toBe(`cb_${i}`)
    }

    // Help button
    axios.post.mockClear()
    await processTelegramUpdate({
      update_id: 210,
      callback_query: {
        id: 'cb_help',
        from: { id: 987654321, first_name: 'Desalegn' },
        message: { message_id: 777, chat: { id: 987654321, type: 'private' } },
        data: CALLBACK_ACTIONS.HELP,
      },
    })
    expect(axios.post.mock.calls[0][1].text).toContain('Personal AI Assistant — Help')

    // Assistant Home button
    axios.post.mockClear()
    await processTelegramUpdate({
      update_id: 211,
      callback_query: {
        id: 'cb_home',
        from: { id: 987654321, first_name: 'Desalegn' },
        message: { message_id: 777, chat: { id: 987654321, type: 'private' } },
        data: CALLBACK_ACTIONS.HOME,
      },
    })
    expect(axios.post.mock.calls[0][1].text).toContain('PERSONAL AI ASSISTANT')
    expect(axios.post.mock.calls[0][1].reply_markup).toEqual(buildMainKeyboard())

    // Back to Portfolio Desk button
    axios.post.mockClear()
    await processTelegramUpdate({
      update_id: 212,
      callback_query: {
        id: 'cb_back',
        from: { id: 987654321, first_name: 'Desalegn' },
        message: { message_id: 777, chat: { id: 987654321, type: 'private' } },
        data: CALLBACK_ACTIONS.BACK_PORTFOLIO,
      },
    })
    expect(axios.post.mock.calls[0][1].text).toContain("Desalegn's Portfolio Desk")
  })

  it('enforces TELEGRAM_ASSISTANT_ALLOWED_USER_ID separately from ADMIN_TELEGRAM_ID and blocks spoofing/group chats', async () => {
    // 1. Fails closed when TELEGRAM_ASSISTANT_ALLOWED_USER_ID is unset
    config.telegramAssistantAllowedUserId = ''
    const unconfigured = await processTelegramUpdate({
      update_id: 300,
      message: {
        chat: { id: 987654321, type: 'private' },
        from: { id: 987654321, first_name: 'Desalegn', username: 'desalegn' },
        text: '/assistant',
      },
    })
    expect(unconfigured.isAdmin).toBe(false)
    expect(unconfigured.reason).toBe('assistant_not_configured')

    // 2. Separate from ADMIN_TELEGRAM_ID: if allowed user ID differs, ADMIN_TELEGRAM_ID is rejected
    config.telegramAssistantAllowedUserId = '555444333'
    const adminMismatch = await processTelegramUpdate({
      update_id: 301,
      message: {
        chat: { id: 987654321, type: 'private' },
        from: { id: 987654321, first_name: 'Desalegn', username: 'desalegn' },
        text: '/assistant',
      },
    })
    expect(adminMismatch.isAdmin).toBe(false)
    expect(adminMismatch.reason).toBe('unauthorized_user')

    // 3. Rejects group chats even from authorized user
    config.telegramAssistantAllowedUserId = '987654321'
    const groupAttempt = await processTelegramUpdate({
      update_id: 302,
      message: {
        chat: { id: -10012345, type: 'group' },
        from: { id: 987654321, first_name: 'Desalegn' },
        text: '/assistant',
      },
    })
    expect(groupAttempt.isAdmin).toBe(false)
    expect(groupAttempt.reason).toBe('non_private_chat')
  })

  it('handles invalid callbacks, duplicate callbacks, and unauthorized callback attempts safely', async () => {
    const invalidRes = await processTelegramUpdate({
      update_id: 310,
      callback_query: {
        id: 'cb_invalid',
        from: { id: 987654321, first_name: 'Desalegn' },
        message: { message_id: 888, chat: { id: 987654321, type: 'private' } },
        data: 'ast:unknown_action',
      },
    })
    expect(invalidRes.handled).toBe(true)
    expect(invalidRes.valid).toBe(false)
    expect(axios.post.mock.calls[0][0]).toContain('/answerCallbackQuery')
    expect(axios.post.mock.calls[1][0]).toContain('/editMessageText')
    expect(axios.post.mock.calls[1][1].text).toContain('Action Unavailable')

    axios.post.mockClear()
    await processTelegramUpdate({
      update_id: 311,
      callback_query: {
        id: 'cb_dup',
        from: { id: 987654321, first_name: 'Desalegn' },
        message: { message_id: 888, chat: { id: 987654321, type: 'private' } },
        data: CALLBACK_ACTIONS.TASKS,
      },
    })
    axios.post.mockClear()
    const dupRes = await processTelegramUpdate({
      update_id: 312,
      callback_query: {
        id: 'cb_dup',
        from: { id: 987654321, first_name: 'Desalegn' },
        message: { message_id: 888, chat: { id: 987654321, type: 'private' } },
        data: CALLBACK_ACTIONS.TASKS,
      },
    })
    expect(dupRes).toEqual({ handled: false, reason: 'duplicate_callback', callbackId: 'cb_dup' })

    axios.post.mockClear()
    const unauthCb = await processTelegramUpdate({
      update_id: 313,
      callback_query: {
        id: 'cb_unauth',
        from: { id: 111222333, first_name: 'Stranger' },
        message: { message_id: 999, chat: { id: 111222333, type: 'private' } },
        data: CALLBACK_ACTIONS.TASKS,
      },
    })
    expect(unauthCb.authorized).toBe(false)
    expect(axios.post.mock.calls[0][0]).toContain('/answerCallbackQuery')
    expect(axios.post.mock.calls[0][1].show_alert).toBe(true)
  })

  it('protects assistant DB operations against unauthorized IDs, syncs models when connected, and redacts secrets in logs', async () => {
    expect(() => assertAuthorizedTelegramId('111222333')).toThrow(/Unauthorized assistant database operation/)
    await expect(syncAssistantUser({ telegramUserId: '111222333' })).rejects.toThrow(/Unauthorized/)
    await expect(getOrCreateAssistantSettings('111222333')).rejects.toThrow(/Unauthorized/)

    const origReadyState = mongoose.connection.readyState
    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true })

    const userSpy = jest.spyOn(AssistantUser, 'findOneAndUpdate').mockReturnValue({
      lean: jest.fn().mockResolvedValue({ telegramUserId: '987654321', interactionCount: 1 }),
    })
    const settingsSpy = jest.spyOn(AssistantSettings, 'findOneAndUpdate').mockReturnValue({
      lean: jest.fn().mockResolvedValue({
        telegramUserId: '987654321',
        timezone: 'Africa/Addis_Ababa',
        language: 'en',
        notificationsEnabled: true,
        dailyBriefingEnabled: false,
        voiceRepliesEnabled: false,
      }),
    })
    const logSpy = jest.spyOn(AssistantActivityLog, 'create').mockResolvedValue({ _id: 'log1' })

    try {
      await processTelegramUpdate({
        update_id: 400,
        callback_query: {
          id: 'cb_settings_db',
          from: { id: 987654321, first_name: 'Desalegn' },
          message: { message_id: 777, chat: { id: 987654321, type: 'private' } },
          data: CALLBACK_ACTIONS.SETTINGS,
        },
      })

      expect(userSpy).toHaveBeenCalled()
      expect(settingsSpy).toHaveBeenCalled()
      expect(axios.post.mock.calls[0][1].text).toContain('Africa/Addis_Ababa')
      expect(logSpy).toHaveBeenCalledWith(expect.objectContaining({
        telegramUserId: '987654321',
        eventType: 'CALLBACK',
        action: CALLBACK_ACTIONS.SETTINGS,
        authorized: true,
      }))

      await logAssistantActivity({
        telegramUserId: '987654321',
        eventType: 'ERROR',
        action: 'bot123456:SECRET_XYZ',
        authorized: true,
        status: 'error',
        reason: 'Bearer top_secret_jwt',
        metadata: { botToken: 'secret', detail: 'https://api.telegram.org/bot123456:SECRET_XYZ/sendMessage' },
      })

      const lastLogArg = logSpy.mock.calls[logSpy.mock.calls.length - 1][0]
      expect(lastLogArg.action).toBe('bot[REDACTED]')
      expect(lastLogArg.reason).toBe('Bearer [REDACTED]')
      expect(lastLogArg.metadata.botToken).toBeUndefined()
      expect(lastLogArg.metadata.detail).not.toContain('SECRET_XYZ')
    } finally {
      userSpy.mockRestore()
      settingsSpy.mockRestore()
      logSpy.mockRestore()
      Object.defineProperty(mongoose.connection, 'readyState', { value: origReadyState, configurable: true })
    }
  })

  it('handles callback edge cases, unexpected updates, and DB failures without crashing', async () => {
    // 1. Unexpected / malformed update structures
    await expect(processTelegramUpdate(null)).resolves.toEqual({ handled: false, reason: 'invalid_update' })
    await expect(processTelegramUpdate({})).resolves.toEqual({ handled: false, reason: 'no_text_message' })
    await expect(processTelegramUpdate({ update_id: 500, message: { chat: { id: 987654321 }, text: 12345 } }))
      .resolves.toEqual({ handled: false, reason: 'no_text_message' })

    // 2. Empty callback data & missing callback message
    axios.post.mockClear()
    const emptyCb = await processTelegramUpdate({
      update_id: 501,
      callback_query: {
        id: 'cb_empty_data',
        from: { id: 987654321, first_name: 'Desalegn' },
        data: '',
      },
    })
    expect(emptyCb.handled).toBe(true)
    expect(emptyCb.valid).toBe(false)
    expect(axios.post).toHaveBeenCalledTimes(1)
    expect(axios.post.mock.calls[0][0]).toContain('/answerCallbackQuery')

    // 3. Valid callback with missing message falls back to sendTelegramMessage
    axios.post.mockClear()
    const noMsgCb = await processTelegramUpdate({
      update_id: 502,
      callback_query: {
        id: 'cb_no_msg',
        from: { id: 987654321, first_name: 'Desalegn' },
        data: CALLBACK_ACTIONS.TASKS,
      },
    })
    expect(noMsgCb.handled).toBe(true)
    expect(noMsgCb.valid).toBe(true)
    expect(axios.post.mock.calls[0][0]).toContain('/sendMessage')
    expect(axios.post.mock.calls[1][0]).toContain('/answerCallbackQuery')

    // 4. Unauthorized /assistant_back is rejected
    axios.post.mockClear()
    const unauthBack = await processTelegramUpdate({
      update_id: 503,
      message: {
        chat: { id: 111222333, type: 'private' },
        from: { id: 111222333, first_name: 'Desalegn', username: 'desalegn' },
        text: '/assistant_back',
      },
    })
    expect(unauthBack.isAdmin).toBe(false)
    expect(axios.post.mock.calls[0][1].text).toContain('Unauthorized')

    // 5. DB failure simulation (timeout / operation failure) does not crash assistant
    const origReadyState = mongoose.connection.readyState
    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true })
    const userSpy = jest.spyOn(AssistantUser, 'findOneAndUpdate').mockReturnValue({
      lean: jest.fn().mockRejectedValue(new Error('MongoNetworkTimeoutError')),
    })
    const settingsSpy = jest.spyOn(AssistantSettings, 'findOneAndUpdate').mockReturnValue({
      lean: jest.fn().mockRejectedValue(new Error('MongoServerError: timeout')),
    })
    const logSpy = jest.spyOn(AssistantActivityLog, 'create').mockRejectedValue(new Error('Write failed'))

    try {
      axios.post.mockClear()
      const statusRes = await processTelegramUpdate({
        update_id: 504,
        message: {
          chat: { id: 987654321, type: 'private' },
          from: { id: 987654321, first_name: 'Desalegn' },
          text: '/assistant_status',
        },
      })
      expect(statusRes.handled).toBe(true)
      expect(statusRes.delivery.sent).toBe(true)
      expect(axios.post.mock.calls[0][1].text).toContain('Personal AI Assistant — Status')
    } finally {
      userSpy.mockRestore()
      settingsSpy.mockRestore()
      logSpy.mockRestore()
      Object.defineProperty(mongoose.connection, 'readyState', { value: origReadyState, configurable: true })
    }
  })

  it('preserves existing portfolio bot commands alongside assistant commands', async () => {
    await processTelegramUpdate({
      update_id: 401,
      message: {
        chat: { id: 987654321, type: 'private' },
        from: { id: 987654321, first_name: 'Desalegn' },
        text: '/status',
      },
    })
    expect(axios.post.mock.calls[0][1].text).toContain('Operational')
  })
})
