const config = require('../../infrastructure/config')

const ASSISTANT_COMMANDS = Object.freeze([
  '/assistant',
  '/assistant_help',
  '/assistant_status',
  '/assistant_back',
  '/today',
  '/week',
  '/tasks',
  '/pending',
  '/completed',
  '/reminders',
  '/upcoming',
  '/remind',
  '/reminder_settings',
  '/voice',
])

const CALLBACK_PREFIX = 'ast:'
const CALLBACK_TTL_MS = 10 * 60 * 1000
const CONVERSATION_TTL_MS = 10 * 60 * 1000
const MAX_PROCESSED_CALLBACKS = 1000
const TELEGRAM_NUMERIC_ID_REGEX = /^\d{5,20}$/

const COMING_SOON_MESSAGE = 'This feature is coming in the next development phase.'

function isValidNumericTelegramId(value) {
  return TELEGRAM_NUMERIC_ID_REGEX.test(String(value || '').trim())
}

function getAllowedTelegramUserId() {
  const raw = String(config.telegramAssistantAllowedUserId || '').trim()
  return isValidNumericTelegramId(raw) ? raw : ''
}

module.exports = {
  ASSISTANT_PHASE: 'Phase 1 — Interface, Authorization & Database Foundation',
  ASSISTANT_COMMANDS,
  CALLBACK_PREFIX,
  CALLBACK_TTL_MS,
  CONVERSATION_TTL_MS,
  MAX_PROCESSED_CALLBACKS,
  COMING_SOON_MESSAGE,
  isValidNumericTelegramId,
  getAllowedTelegramUserId,
}
