const { CALLBACK_ACTIONS } = require('../assistant.keyboard')

const SCH_PREFIX = 'ast:sch:'

function buildDashboardKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '➕ Add Schedule', callback_data: `${SCH_PREFIX}add` },
        { text: "📅 Today's Schedule", callback_data: `${SCH_PREFIX}today` },
      ],
      [
        { text: '🗓️ This Week', callback_data: `${SCH_PREFIX}week` },
        { text: '📋 All Schedules', callback_data: `${SCH_PREFIX}all:1:all` },
      ],
      [
        { text: '🔍 Search Schedule', callback_data: `${SCH_PREFIX}search` },
        { text: '⬅️ Back to Assistant', callback_data: CALLBACK_ACTIONS.HOME },
      ],
    ],
  }
}

function buildBackToDashboardKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '📅 Schedule Menu', callback_data: `${SCH_PREFIX}dash` },
        { text: '⬅️ Back to Assistant', callback_data: CALLBACK_ACTIONS.HOME },
      ],
    ],
  }
}

function buildWizardStepKeyboard({ allowSkip = false } = {}) {
  const row = []
  if (allowSkip) {
    row.push({ text: '⏭️ Skip', callback_data: `${SCH_PREFIX}skip` })
  }
  row.push({ text: '❌ Cancel', callback_data: `${SCH_PREFIX}cancel` })
  return { inline_keyboard: [row] }
}

function buildRecurrenceKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: 'One-Time (None)', callback_data: `${SCH_PREFIX}rec:none` },
        { text: 'Daily', callback_data: `${SCH_PREFIX}rec:daily` },
      ],
      [
        { text: 'Weekly', callback_data: `${SCH_PREFIX}rec:weekly` },
        { text: 'Monthly', callback_data: `${SCH_PREFIX}rec:monthly` },
      ],
      [
        { text: '❌ Cancel', callback_data: `${SCH_PREFIX}cancel` },
      ],
    ],
  }
}

function buildConfirmKeyboard(confirmLabel = '✅ Confirm & Save') {
  return {
    inline_keyboard: [
      [
        { text: confirmLabel, callback_data: `${SCH_PREFIX}confirm` },
        { text: '❌ Cancel', callback_data: `${SCH_PREFIX}cancel` },
      ],
    ],
  }
}

function buildAllSchedulesKeyboard(items, { page = 1, totalPages = 1, recFilter = 'all' } = {}) {
  const rows = items.map((item, idx) => [
    {
      text: `${idx + 1}. ${item.title.slice(0, 32)} (${item.localStart})`,
      callback_data: `${SCH_PREFIX}view:${item.id}`,
    },
  ])

  const navRow = []
  if (page > 1) {
    navRow.push({ text: '◀️ Prev', callback_data: `${SCH_PREFIX}all:${page - 1}:${recFilter}` })
  }
  if (page < totalPages) {
    navRow.push({ text: 'Next ▶️', callback_data: `${SCH_PREFIX}all:${page + 1}:${recFilter}` })
  }
  if (navRow.length > 0) rows.push(navRow)

  rows.push([
    { text: recFilter === 'all' ? '• All' : 'All', callback_data: `${SCH_PREFIX}all:1:all` },
    { text: recFilter === 'none' ? '• One-time' : 'One-time', callback_data: `${SCH_PREFIX}all:1:none` },
    { text: recFilter === 'daily' ? '• Daily' : 'Daily', callback_data: `${SCH_PREFIX}all:1:daily` },
    { text: recFilter === 'weekly' ? '• Weekly' : 'Weekly', callback_data: `${SCH_PREFIX}all:1:weekly` },
    { text: recFilter === 'monthly' ? '• Monthly' : 'Monthly', callback_data: `${SCH_PREFIX}all:1:monthly` },
  ])

  rows.push([
    { text: '📆 Filter by Date', callback_data: `${SCH_PREFIX}fdate` },
    { text: '🔍 Search', callback_data: `${SCH_PREFIX}search` },
  ])

  rows.push([
    { text: '📅 Schedule Menu', callback_data: `${SCH_PREFIX}dash` },
  ])

  return { inline_keyboard: rows }
}

function buildScheduleDetailKeyboard(scheduleId) {
  return {
    inline_keyboard: [
      [
        { text: '✏️ Edit', callback_data: `${SCH_PREFIX}edit:${scheduleId}` },
        { text: '🗑️ Delete', callback_data: `${SCH_PREFIX}del:${scheduleId}` },
      ],
      [
        { text: '📋 All Schedules', callback_data: `${SCH_PREFIX}all:1:all` },
        { text: '📅 Schedule Menu', callback_data: `${SCH_PREFIX}dash` },
      ],
    ],
  }
}

function buildEditScopeKeyboard(scheduleId) {
  return {
    inline_keyboard: [
      [
        { text: '📌 This Occurrence Only', callback_data: `${SCH_PREFIX}escope:${scheduleId}:occ` },
      ],
      [
        { text: '🔁 Entire Recurring Series', callback_data: `${SCH_PREFIX}escope:${scheduleId}:series` },
      ],
      [
        { text: '❌ Cancel', callback_data: `${SCH_PREFIX}cancel` },
      ],
    ],
  }
}

function buildEditFieldKeyboard(scheduleId, { allowRecurrence = true } = {}) {
  const rows = [
    [
      { text: '📝 Title', callback_data: `${SCH_PREFIX}efield:${scheduleId}:title` },
      { text: '📄 Description', callback_data: `${SCH_PREFIX}efield:${scheduleId}:description` },
    ],
    [
      { text: '📅 Date', callback_data: `${SCH_PREFIX}efield:${scheduleId}:date` },
      { text: '⏰ Time', callback_data: `${SCH_PREFIX}efield:${scheduleId}:time` },
    ],
    [
      { text: '📍 Location', callback_data: `${SCH_PREFIX}efield:${scheduleId}:location` },
      ...(allowRecurrence
        ? [{ text: '🔁 Recurrence', callback_data: `${SCH_PREFIX}efield:${scheduleId}:recurrence` }]
        : []),
    ],
    [
      { text: '❌ Cancel', callback_data: `${SCH_PREFIX}cancel` },
    ],
  ]
  return { inline_keyboard: rows }
}

function buildDeleteConfirmKeyboard(scheduleId, isRecurring = false) {
  if (isRecurring) {
    return {
      inline_keyboard: [
        [
          { text: '🗑️ Delete This Occurrence', callback_data: `${SCH_PREFIX}delc:${scheduleId}:occ` },
        ],
        [
          { text: '⚠️ Delete Entire Series', callback_data: `${SCH_PREFIX}delc:${scheduleId}:series` },
        ],
        [
          { text: '❌ Cancel', callback_data: `${SCH_PREFIX}cancel` },
        ],
      ],
    }
  }
  return {
    inline_keyboard: [
      [
        { text: '🗑️ Confirm Delete', callback_data: `${SCH_PREFIX}delc:${scheduleId}:series` },
        { text: '❌ Cancel', callback_data: `${SCH_PREFIX}cancel` },
      ],
    ],
  }
}

module.exports = {
  SCH_PREFIX,
  buildDashboardKeyboard,
  buildBackToDashboardKeyboard,
  buildWizardStepKeyboard,
  buildRecurrenceKeyboard,
  buildConfirmKeyboard,
  buildAllSchedulesKeyboard,
  buildScheduleDetailKeyboard,
  buildEditScopeKeyboard,
  buildEditFieldKeyboard,
  buildDeleteConfirmKeyboard,
}
