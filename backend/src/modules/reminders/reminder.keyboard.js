const { CALLBACK_ACTIONS } = require('../assistant/assistant.keyboard')

const REM_PREFIX = 'ast:rem:'

function buildReminderDashboardKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '➕ Create Reminder', callback_data: `${REM_PREFIX}add` },
        { text: '⏳ Upcoming Reminders', callback_data: `${REM_PREFIX}list:1:upcoming` },
      ],
      [
        { text: '🔔 Active Reminders', callback_data: `${REM_PREFIX}list:1:active` },
        { text: '✅ Completed Reminders', callback_data: `${REM_PREFIX}list:1:completed` },
      ],
      [
        { text: '⏸️ Paused Reminders', callback_data: `${REM_PREFIX}list:1:paused` },
        { text: '📜 Reminder History', callback_data: `${REM_PREFIX}hist:1:delivered` },
      ],
      [
        { text: '⚙️ Reminder Settings', callback_data: `${REM_PREFIX}settings` },
        { text: '⬅️ Back to Assistant', callback_data: CALLBACK_ACTIONS.HOME },
      ],
    ],
  }
}

function buildBackToReminderDashboardKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '⏰ Reminder Menu', callback_data: `${REM_PREFIX}dash` },
        { text: '⬅️ Back to Assistant', callback_data: CALLBACK_ACTIONS.HOME },
      ],
    ],
  }
}

function buildCreateSourceKeyboard() {
  return {
    inline_keyboard: [
      [{ text: '🔔 Custom Reminder', callback_data: `${REM_PREFIX}src:custom` }],
      [{ text: '📅 From My Schedule', callback_data: `${REM_PREFIX}src:schedule` }],
      [{ text: '✅ From My Tasks', callback_data: `${REM_PREFIX}src:task` }],
      [{ text: '❌ Cancel', callback_data: `${REM_PREFIX}cancel` }],
    ],
  }
}

function buildReminderWizardKeyboard({ allowSkip = false } = {}) {
  const row = []
  if (allowSkip) row.push({ text: '⏭️ Skip', callback_data: `${REM_PREFIX}skip` })
  row.push({ text: '❌ Cancel', callback_data: `${REM_PREFIX}cancel` })
  return { inline_keyboard: [row] }
}

function buildAdvanceSelectKeyboard(selected = [15], { multi = false } = {}) {
  const options = [0, 5, 15, 30, 60]
  const labelFor = (m) => (m === 0 ? 'At time' : `${m}m before`)
  const rows = [
    options.slice(0, 3).map((m) => ({
      text: `${selected.includes(m) ? '✅ ' : ''}${labelFor(m)}`,
      callback_data: `${REM_PREFIX}adv:${m}`,
    })),
    options.slice(3).map((m) => ({
      text: `${selected.includes(m) ? '✅ ' : ''}${labelFor(m)}`,
      callback_data: `${REM_PREFIX}adv:${m}`,
    })),
  ]
  if (multi) {
    rows.push([{ text: '➡️ Continue', callback_data: `${REM_PREFIX}advdone` }])
  }
  rows.push([{ text: '❌ Cancel', callback_data: `${REM_PREFIX}cancel` }])
  return { inline_keyboard: rows }
}

function buildReminderRecurrenceKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: 'One-Time', callback_data: `${REM_PREFIX}rec:none` },
        { text: 'Daily', callback_data: `${REM_PREFIX}rec:daily` },
      ],
      [
        { text: 'Weekly', callback_data: `${REM_PREFIX}rec:weekly` },
        { text: 'Monthly', callback_data: `${REM_PREFIX}rec:monthly` },
      ],
      [{ text: '❌ Cancel', callback_data: `${REM_PREFIX}cancel` }],
    ],
  }
}

function buildReminderConfirmKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '✅ Confirm & Save', callback_data: `${REM_PREFIX}confirm` },
        { text: '❌ Cancel', callback_data: `${REM_PREFIX}cancel` },
      ],
    ],
  }
}

function buildReminderListKeyboard(items, { page = 1, totalPages = 1, statusFilter = 'active' } = {}) {
  const rows = items.map((item, idx) => [
    {
      text: `${idx + 1}. ${item.title.slice(0, 30)} (${item.localNextExecutionAt || item.localScheduledAt})`,
      callback_data: `${REM_PREFIX}view:${item.id}`,
    },
  ])
  const nav = []
  if (page > 1) nav.push({ text: '◀️ Prev', callback_data: `${REM_PREFIX}list:${page - 1}:${statusFilter}` })
  if (page < totalPages) nav.push({ text: 'Next ▶️', callback_data: `${REM_PREFIX}list:${page + 1}:${statusFilter}` })
  if (nav.length > 0) rows.push(nav)
  rows.push([{ text: '⏰ Reminder Menu', callback_data: `${REM_PREFIX}dash` }])
  return { inline_keyboard: rows }
}

function buildReminderDetailKeyboard(reminder) {
  const toggleBtn = reminder.status === 'paused'
    ? { text: '▶️ Resume', callback_data: `${REM_PREFIX}resume:${reminder.id}` }
    : { text: '⏸️ Pause', callback_data: `${REM_PREFIX}pause:${reminder.id}` }

  return {
    inline_keyboard: [
      [
        ...(reminder.status === 'active' || reminder.status === 'paused' ? [toggleBtn] : []),
        { text: '✏️ Edit', callback_data: `${REM_PREFIX}edit:${reminder.id}` },
      ],
      [
        ...(reminder.status === 'active' || reminder.status === 'paused'
          ? [{ text: '🚫 Cancel Reminder', callback_data: `${REM_PREFIX}askcan:${reminder.id}` }]
          : []),
        { text: '🗑️ Delete', callback_data: `${REM_PREFIX}del:${reminder.id}` },
      ],
      [{ text: '⏰ Reminder Menu', callback_data: `${REM_PREFIX}dash` }],
    ],
  }
}

function buildReminderEditFieldKeyboard(reminderId) {
  return {
    inline_keyboard: [
      [
        { text: '📝 Title', callback_data: `${REM_PREFIX}efield:${reminderId}:title` },
        { text: '📅 Date', callback_data: `${REM_PREFIX}efield:${reminderId}:date` },
      ],
      [
        { text: '⏰ Time', callback_data: `${REM_PREFIX}efield:${reminderId}:time` },
        { text: '🔔 Advance Mins', callback_data: `${REM_PREFIX}efield:${reminderId}:advance` },
      ],
      [
        { text: '🔁 Recurrence', callback_data: `${REM_PREFIX}efield:${reminderId}:recurrence` },
      ],
      [{ text: '❌ Cancel', callback_data: `${REM_PREFIX}cancel` }],
    ],
  }
}

function buildConfirmActionKeyboard(confirmCallback) {
  return {
    inline_keyboard: [
      [
        { text: '✅ Yes, Confirm', callback_data: confirmCallback },
        { text: '❌ Cancel', callback_data: `${REM_PREFIX}cancel` },
      ],
    ],
  }
}

function buildReminderHistoryKeyboard({ page = 1, totalPages = 1, filter = 'delivered' } = {}) {
  const rows = []
  const nav = []
  if (page > 1) nav.push({ text: '◀️ Prev', callback_data: `${REM_PREFIX}hist:${page - 1}:${filter}` })
  if (page < totalPages) nav.push({ text: 'Next ▶️', callback_data: `${REM_PREFIX}hist:${page + 1}:${filter}` })
  if (nav.length > 0) rows.push(nav)

  rows.push([
    { text: filter === 'delivered' ? '• Delivered' : 'Delivered', callback_data: `${REM_PREFIX}hist:1:delivered` },
    { text: filter === 'failed' ? '• Failed' : 'Failed', callback_data: `${REM_PREFIX}hist:1:failed` },
    { text: filter === 'cancelled' ? '• Cancelled' : 'Cancelled', callback_data: `${REM_PREFIX}hist:1:cancelled` },
    { text: filter === 'upcoming' ? '• Upcoming' : 'Upcoming', callback_data: `${REM_PREFIX}hist:1:upcoming` },
  ])
  rows.push([{ text: '⏰ Reminder Menu', callback_data: `${REM_PREFIX}dash` }])
  return { inline_keyboard: rows }
}

function buildReminderSettingsKeyboard(settings) {
  return {
    inline_keyboard: [
      [
        {
          text: `🔁 Recurring Reminders`,
          callback_data: `${REM_PREFIX}list:1:active`,
        },
        {
          text: `💤 Default Snooze: ${settings?.defaultSnoozeMinutes || 15}m`,
          callback_data: `${REM_PREFIX}snzpref`,
        },
      ],
      [
        {
          text: `☀️ Morning Briefing: ${settings?.dailyBriefingEnabled ? 'ON' : 'OFF'} (${settings?.morningBriefingTime || '07:00'})`,
          callback_data: `${REM_PREFIX}tog:briefing`,
        },
      ],
      [
        {
          text: `⏰ Set Morning Time`,
          callback_data: `${REM_PREFIX}settime:morning`,
        },
      ],
      [
        {
          text: `🌙 Evening Report: ${settings?.eveningReportEnabled ? 'ON' : 'OFF'} (${settings?.eveningReportTime || '20:00'})`,
          callback_data: `${REM_PREFIX}tog:evening`,
        },
      ],
      [
        {
          text: `⏰ Set Evening Time`,
          callback_data: `${REM_PREFIX}settime:evening`,
        },
      ],
      [
        {
          text: `🌙 Quiet Hours: ${settings?.quietHoursEnabled ? 'ON' : 'OFF'} (${settings?.quietHoursStart || '22:00'}–${settings?.quietHoursEnd || '07:00'})`,
          callback_data: `${REM_PREFIX}tog:quiet`,
        },
      ],
      [
        { text: '🕙 Quiet Start', callback_data: `${REM_PREFIX}settime:qstart` },
        { text: '🕖 Quiet End', callback_data: `${REM_PREFIX}settime:qend` },
      ],
      [
        {
          text: `⚡ Important Bypass Quiet: ${settings?.quietHoursBypassImportant ? 'ON' : 'OFF'}`,
          callback_data: `${REM_PREFIX}tog:qbypass`,
        },
      ],
      [
        {
          text: `🔔 Notifications: ${settings?.notificationsEnabled ? 'ON' : 'OFF'}`,
          callback_data: `${REM_PREFIX}tog:notifications`,
        },
      ],
      [{ text: '⏰ Reminder Menu', callback_data: `${REM_PREFIX}dash` }],
    ],
  }
}

function buildEntityPickerKeyboard(items, prefix) {
  const rows = items.slice(0, 6).map((item) => [
    {
      text: `${item.title.slice(0, 36)}`,
      callback_data: `${REM_PREFIX}${prefix}:${item.id}`,
    },
  ])
  rows.push([{ text: '❌ Cancel', callback_data: `${REM_PREFIX}cancel` }])
  return { inline_keyboard: rows }
}

module.exports = {
  REM_PREFIX,
  buildReminderDashboardKeyboard,
  buildBackToReminderDashboardKeyboard,
  buildCreateSourceKeyboard,
  buildReminderWizardKeyboard,
  buildAdvanceSelectKeyboard,
  buildReminderRecurrenceKeyboard,
  buildReminderConfirmKeyboard,
  buildReminderListKeyboard,
  buildReminderDetailKeyboard,
  buildReminderEditFieldKeyboard,
  buildConfirmActionKeyboard,
  buildReminderHistoryKeyboard,
  buildReminderSettingsKeyboard,
  buildEntityPickerKeyboard,
}
