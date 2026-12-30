const { sendTelegramMessage } = require('../../infrastructure/telegram/telegramBot.service')
const { ASSISTANT_COMMANDS } = require('./assistant.config')
const { buildMainKeyboard, buildSectionKeyboard } = require('./assistant.keyboard')
const {
  buildWelcomeMessage,
  buildHelpMessage,
  buildStatusMessage,
  buildPortfolioDeskMessage,
} = require('./assistant.service')

const COMMAND_SET = new Set(ASSISTANT_COMMANDS)

function isAssistantCommand(command) {
  return COMMAND_SET.has(String(command || '').toLowerCase())
}

async function handleAssistantCommand({ command, chatId, userId, firstName = '' }) {
  const normalized = String(command || '').toLowerCase()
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
