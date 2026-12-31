const { CALLBACK_PREFIX } = require('./assistant.config')

const CALLBACK_ACTIONS = Object.freeze({
  HOME: `${CALLBACK_PREFIX}home`,
  SCHEDULE: `${CALLBACK_PREFIX}schedule`,
  TASKS: `${CALLBACK_PREFIX}tasks`,
  REMINDERS: `${CALLBACK_PREFIX}reminders`,
  VOICE: `${CALLBACK_PREFIX}voice`,
  SETTINGS: `${CALLBACK_PREFIX}settings`,
  HELP: `${CALLBACK_PREFIX}help`,
  BACK_PORTFOLIO: `${CALLBACK_PREFIX}back_portfolio`,
})

const VALID_ACTIONS = new Set(Object.values(CALLBACK_ACTIONS))

function buildMainKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '📅 My Schedule', callback_data: CALLBACK_ACTIONS.SCHEDULE },
        { text: '✅ My Tasks', callback_data: CALLBACK_ACTIONS.TASKS },
      ],
      [
        { text: '⏰ My Reminders', callback_data: CALLBACK_ACTIONS.REMINDERS },
        { text: '🎙️ Voice Assistant', callback_data: CALLBACK_ACTIONS.VOICE },
      ],
      [
        { text: '⚙️ Settings', callback_data: CALLBACK_ACTIONS.SETTINGS },
        { text: '❓ Help', callback_data: CALLBACK_ACTIONS.HELP },
      ],
      [
        { text: '⬅️ Back to Portfolio Desk', callback_data: CALLBACK_ACTIONS.BACK_PORTFOLIO },
      ],
    ],
  }
}

function buildSectionKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '🏠 Assistant Home', callback_data: CALLBACK_ACTIONS.HOME },
        { text: '⬅️ Back to Portfolio Desk', callback_data: CALLBACK_ACTIONS.BACK_PORTFOLIO },
      ],
    ],
  }
}

function parseCallbackData(rawData) {
  if (typeof rawData !== 'string') {
    return { valid: false, action: null, raw: rawData }
  }
  const trimmed = rawData.trim()
  if (!trimmed.startsWith(CALLBACK_PREFIX)) {
    return { valid: false, action: null, raw: trimmed }
  }
  if (
    VALID_ACTIONS.has(trimmed) ||
    trimmed.startsWith(`${CALLBACK_PREFIX}sch:`) ||
    trimmed.startsWith(`${CALLBACK_PREFIX}tsk:`) ||
    trimmed.startsWith(`${CALLBACK_PREFIX}rem:`) ||
    trimmed.startsWith(`${CALLBACK_PREFIX}voc:`)
  ) {
    return { valid: true, action: trimmed, raw: trimmed }
  }
  return { valid: false, action: null, raw: trimmed }
}

module.exports = {
  CALLBACK_ACTIONS,
  buildMainKeyboard,
  buildSectionKeyboard,
  parseCallbackData,
}
