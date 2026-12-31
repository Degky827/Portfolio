const {
  sendTelegramMessage,
  editTelegramMessage,
  answerTelegramCallbackQuery,
} = require('../../infrastructure/telegram/telegramBot.service')
const { authorizeAssistantAccess, isDuplicateCallback } = require('./assistant.middleware')
const { isAssistantCommand, handleAssistantCommand } = require('./assistant.commands')
const {
  CALLBACK_ACTIONS,
  buildMainKeyboard,
  buildSectionKeyboard,
  parseCallbackData,
} = require('./assistant.keyboard')
const {
  buildWelcomeMessage,
  buildHelpMessage,
  buildSettingsMessage,
  buildSectionPlaceholderMessage,
  buildPortfolioDeskMessage,
  buildInvalidCallbackMessage,
} = require('./assistant.service')
const {
  syncAssistantUser,
  getOrCreateAssistantSettings,
  logAssistantActivity,
} = require('./assistant.repository')
const { handleScheduleCallback, handleScheduleTextInput } = require('./schedule/schedule.telegram')
const { clearSession } = require('./schedule/schedule.session')
const { handleTaskCallback, handleTaskTextInput } = require('./tasks/task.telegram')
const { clearTaskSession } = require('./tasks/task.session')
const { handleReminderCallback, handleReminderTextInput } = require('../reminders/reminder.telegram')
const { clearReminderSession } = require('../reminders/reminder.session')
const { handleVoiceCallback, handleVoiceTextInput, clearVoiceSession } = require('../voice/voice.telegram')

const SECTION_TITLES = Object.freeze({})
const PROFILE_SYNC_TTL_MS = 60 * 1000
const profileSyncCache = new Map()

function resetProfileSyncCache() {
  profileSyncCache.clear()
}

async function syncAuthorizedProfile(from) {
  if (!from?.id) return
  const userId = String(from.id)
  const signature = `${from.first_name || ''}|${from.last_name || ''}|${from.username || ''}`
  const now = Date.now()
  const cached = profileSyncCache.get(userId)
  if (cached && cached.expiresAt > now && cached.signature === signature) {
    return
  }

  try {
    await Promise.all([
      syncAssistantUser({
        telegramUserId: userId,
        firstName: from.first_name || '',
        lastName: from.last_name || '',
        username: from.username || '',
      }),
      getOrCreateAssistantSettings(userId),
    ])
    profileSyncCache.set(userId, { signature, expiresAt: now + PROFILE_SYNC_TTL_MS })
  } catch (err) {
    console.warn('[assistant-db] Profile sync skipped:', err.message)
  }
}

async function handleAssistantMessage(msg) {
  if (!msg || typeof msg.text !== 'string') {
    return { handled: false, reason: 'no_text_message' }
  }

  const chatId = msg.chat?.id
  if (!chatId) {
    return { handled: false, reason: 'missing_chat' }
  }

  const rawCommand = msg.text.trim().split(/\s+/)[0].toLowerCase()
  const command = rawCommand.split('@')[0]
  if (!isAssistantCommand(command)) {
    const auth = authorizeAssistantAccess({ chat: msg.chat, from: msg.from })
    if (!auth.authorized) {
      return { handled: false, reason: 'not_assistant_command' }
    }
    const textRes = await handleScheduleTextInput({
      text: msg.text,
      userId: auth.userId,
      chatId,
    })
    if (textRes.handled) {
      void logAssistantActivity({
        telegramUserId: auth.userId,
        chatId: String(chatId),
        eventType: 'COMMAND',
        action: 'schedule_input',
        authorized: true,
        status: textRes.valid === false ? 'rejected' : 'success',
      })
      return textRes
    }
    const taskRes = await handleTaskTextInput({
      text: msg.text,
      userId: auth.userId,
      chatId,
    })
    if (taskRes.handled) {
      void logAssistantActivity({
        telegramUserId: auth.userId,
        chatId: String(chatId),
        eventType: 'COMMAND',
        action: 'task_input',
        authorized: true,
        status: taskRes.valid === false ? 'rejected' : 'success',
      })
      return taskRes
    }
    const remRes = await handleReminderTextInput({
      text: msg.text,
      userId: auth.userId,
      chatId,
    })
    if (remRes.handled) {
      void logAssistantActivity({
        telegramUserId: auth.userId,
        chatId: String(chatId),
        eventType: 'COMMAND',
        action: 'reminder_input',
        authorized: true,
        status: remRes.valid === false ? 'rejected' : 'success',
      })
      return remRes
    }
    const voiceRes = await handleVoiceTextInput({
      text: msg.text,
      userId: auth.userId,
      chatId,
    })
    if (voiceRes.handled) {
      void logAssistantActivity({
        telegramUserId: auth.userId,
        chatId: String(chatId),
        eventType: 'COMMAND',
        action: 'voice_custom_text',
        authorized: true,
        status: voiceRes.valid === false ? 'rejected' : 'success',
      })
      return voiceRes
    }
    return { handled: false, reason: 'not_assistant_command' }
  }

  const auth = authorizeAssistantAccess({ chat: msg.chat, from: msg.from })
  if (!auth.authorized) {
    void logAssistantActivity({
      telegramUserId: auth.userId || 'unknown',
      chatId: String(chatId),
      eventType: 'AUTH_REJECTED',
      action: command,
      authorized: false,
      status: 'rejected',
      reason: auth.reason,
    })

    const delivery = await sendTelegramMessage(auth.message, { chatId: String(chatId) })
    return {
      handled: true,
      command,
      isAdmin: false,
      reason: auth.reason,
      delivery,
    }
  }

  clearSession(auth.userId)
  clearTaskSession(auth.userId)
  clearReminderSession(auth.userId)
  clearVoiceSession(auth.userId)
  await syncAuthorizedProfile(msg.from)
  const result = await handleAssistantCommand({
    command,
    chatId,
    userId: auth.userId,
    firstName: msg.from?.first_name || '',
  })

  void logAssistantActivity({
    telegramUserId: auth.userId,
    chatId: String(chatId),
    eventType: 'COMMAND',
    action: command,
    authorized: true,
    status: result.delivery?.sent === false ? 'error' : 'success',
  })

  return result
}

async function handleAssistantCallback(callbackQuery) {
  if (!callbackQuery || !callbackQuery.id) {
    return { handled: false, reason: 'invalid_callback_query' }
  }

  if (isDuplicateCallback(callbackQuery.id)) {
    await answerTelegramCallbackQuery(callbackQuery.id).catch(() => {})
    return { handled: false, reason: 'duplicate_callback', callbackId: callbackQuery.id }
  }

  const chat = callbackQuery.message?.chat
  const chatId = chat?.id || callbackQuery.from?.id
  const messageId = callbackQuery.message?.message_id
  const auth = authorizeAssistantAccess({ chat, from: callbackQuery.from })

  if (!auth.authorized) {
    void logAssistantActivity({
      telegramUserId: auth.userId || 'unknown',
      chatId: String(chatId || ''),
      eventType: 'AUTH_REJECTED',
      action: String(callbackQuery.data || 'callback').slice(0, 100),
      authorized: false,
      status: 'rejected',
      reason: auth.reason,
    })

    await answerTelegramCallbackQuery(callbackQuery.id, {
      text: auth.message,
      showAlert: true,
    })
    return {
      handled: true,
      authorized: false,
      reason: auth.reason,
    }
  }

  const parsed = parseCallbackData(callbackQuery.data)
  if (!parsed.valid) {
    void logAssistantActivity({
      telegramUserId: auth.userId,
      chatId: String(chatId || ''),
      eventType: 'INVALID_INPUT',
      action: String(callbackQuery.data || 'invalid').slice(0, 100),
      authorized: true,
      status: 'rejected',
      reason: 'invalid_callback_data',
    })

    await answerTelegramCallbackQuery(callbackQuery.id, {
      text: 'Invalid or unsupported button action.',
      showAlert: false,
    })
    if (chatId && messageId) {
      await editTelegramMessage(String(chatId), messageId, buildInvalidCallbackMessage(), {
        replyMarkup: buildMainKeyboard(),
      })
    }
    return { handled: true, authorized: true, valid: false, action: parsed.raw }
  }

  await syncAuthorizedProfile(callbackQuery.from)

  if (parsed.action === CALLBACK_ACTIONS.SCHEDULE || parsed.action.startsWith(`${CALLBACK_ACTIONS.SCHEDULE.slice(0, 4)}sch:`)) {
    const res = await handleScheduleCallback({
      actionData: parsed.action,
      userId: auth.userId,
      chatId,
      messageId,
      callbackQueryId: callbackQuery.id,
    })
    void logAssistantActivity({
      telegramUserId: auth.userId,
      chatId: String(chatId || ''),
      eventType: 'CALLBACK',
      action: parsed.action,
      authorized: true,
      status: res.delivery?.sent === false ? 'error' : 'success',
    })
    return res
  }

  if (parsed.action === CALLBACK_ACTIONS.TASKS || parsed.action.startsWith('ast:tsk:')) {
    const res = await handleTaskCallback({
      actionData: parsed.action,
      userId: auth.userId,
      chatId,
      messageId,
      callbackQueryId: callbackQuery.id,
    })
    void logAssistantActivity({
      telegramUserId: auth.userId,
      chatId: String(chatId || ''),
      eventType: 'CALLBACK',
      action: parsed.action,
      authorized: true,
      status: res.delivery?.sent === false ? 'error' : 'success',
    })
    return res
  }

  if (parsed.action === CALLBACK_ACTIONS.REMINDERS || parsed.action.startsWith('ast:rem:')) {
    const res = await handleReminderCallback({
      actionData: parsed.action,
      userId: auth.userId,
      chatId,
      messageId,
      callbackQueryId: callbackQuery.id,
    })
    void logAssistantActivity({
      telegramUserId: auth.userId,
      chatId: String(chatId || ''),
      eventType: 'CALLBACK',
      action: parsed.action,
      authorized: true,
      status: res.delivery?.sent === false ? 'error' : 'success',
    })
    return res
  }

  if (parsed.action === CALLBACK_ACTIONS.VOICE || parsed.action.startsWith('ast:voc:')) {
    const res = await handleVoiceCallback({
      actionData: parsed.action,
      userId: auth.userId,
      chatId,
      messageId,
      callbackQueryId: callbackQuery.id,
    })
    void logAssistantActivity({
      telegramUserId: auth.userId,
      chatId: String(chatId || ''),
      eventType: 'CALLBACK',
      action: parsed.action,
      authorized: true,
      status: res.delivery?.sent === false ? 'error' : 'success',
    })
    return res
  }

  let text
  let replyMarkup

  switch (parsed.action) {
    case CALLBACK_ACTIONS.HOME:
      text = buildWelcomeMessage(callbackQuery.from?.first_name || '')
      replyMarkup = buildMainKeyboard()
      break
    case CALLBACK_ACTIONS.HELP:
      text = buildHelpMessage()
      replyMarkup = buildSectionKeyboard()
      break
    case CALLBACK_ACTIONS.SETTINGS:
      text = await buildSettingsMessage(auth.userId)
      replyMarkup = buildSectionKeyboard()
      break
    case CALLBACK_ACTIONS.BACK_PORTFOLIO:
      text = buildPortfolioDeskMessage()
      replyMarkup = undefined
      break
    default:
      text = buildSectionPlaceholderMessage(SECTION_TITLES[parsed.action] || 'Assistant Feature')
      replyMarkup = buildSectionKeyboard()
      break
  }

  let delivery
  if (chatId && messageId) {
    delivery = await editTelegramMessage(String(chatId), messageId, text, {
      ...(replyMarkup ? { replyMarkup } : {}),
    })
  } else if (chatId) {
    delivery = await sendTelegramMessage(text, {
      chatId: String(chatId),
      ...(replyMarkup ? { replyMarkup } : {}),
    })
  } else {
    delivery = { sent: false, reason: 'missing_chat' }
  }

  await answerTelegramCallbackQuery(callbackQuery.id)

  void logAssistantActivity({
    telegramUserId: auth.userId,
    chatId: String(chatId || ''),
    eventType: 'CALLBACK',
    action: parsed.action,
    authorized: true,
    status: delivery?.sent === false ? 'error' : 'success',
  })

  return {
    handled: true,
    authorized: true,
    valid: true,
    action: parsed.action,
    delivery,
  }
}

module.exports = {
  handleAssistantMessage,
  handleAssistantCallback,
  resetProfileSyncCache,
}
