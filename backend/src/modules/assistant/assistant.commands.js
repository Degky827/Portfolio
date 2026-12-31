const { sendTelegramMessage } = require('../../infrastructure/telegram/telegramBot.service')
const { ASSISTANT_COMMANDS } = require('./assistant.config')
const { buildMainKeyboard, buildSectionKeyboard } = require('./assistant.keyboard')
const {
  buildWelcomeMessage,
  buildHelpMessage,
  buildStatusMessage,
  buildPortfolioDeskMessage,
} = require('./assistant.service')
const { handleScheduleCommand } = require('./schedule/schedule.telegram')
const { handleTaskCommand } = require('./tasks/task.telegram')
const { handleReminderCommand } = require('../reminders/reminder.telegram')
const { handleVoiceCommand } = require('../voice/voice.telegram')

const COMMAND_SET = new Set(ASSISTANT_COMMANDS)

function isAssistantCommand(command) {
  return COMMAND_SET.has(String(command || '').toLowerCase())
}

async function handleAssistantCommand({ command, chatId, userId, firstName = '' }) {
  const normalized = String(command || '').toLowerCase()
  if (normalized === '/today' || normalized === '/week') {
    const res = await handleScheduleCommand({ command: normalized, userId, chatId })
    return { ...res, command: normalized, isAdmin: true }
  }
  if (normalized === '/tasks' || normalized === '/pending' || normalized === '/completed') {
    const res = await handleTaskCommand({ command: normalized, userId, chatId })
    return { ...res, command: normalized, isAdmin: true }
  }
  if (['/reminders', '/upcoming', '/remind', '/reminder_settings'].includes(normalized)) {
    const res = await handleReminderCommand({ command: normalized, userId, chatId })
    return { ...res, command: normalized, isAdmin: true }
  }
  if (normalized === '/voice') {
    const res = await handleVoiceCommand({ command: normalized, userId, chatId })
    return { ...res, command: normalized, isAdmin: true }
  }

  let text
  let replyMarkup

  switch (normalized) {
    case '/assistant':
      text = buildWelcomeMessage(firstName)
      replyMarkup = buildMainKeyboard()
      break
    case '/assistant_help':
      text = buildHelpMessage()
      replyMarkup = buildSectionKeyboard()
      break
    case '/assistant_status':
      text = await buildStatusMessage(userId)
      replyMarkup = buildSectionKeyboard()
      break
    case '/assistant_back':
      text = buildPortfolioDeskMessage()
      replyMarkup = undefined
      break
    default:
      return { handled: false, reason: 'unknown_assistant_command' }
  }

  const delivery = await sendTelegramMessage(text, {
    chatId: String(chatId),
    ...(replyMarkup ? { replyMarkup } : {}),
  })

  return {
    handled: true,
    command: normalized,
    isAdmin: true,
    delivery,
  }
}

module.exports = {
  isAssistantCommand,
  handleAssistantCommand,
}
