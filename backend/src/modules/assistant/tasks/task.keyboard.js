const { CALLBACK_ACTIONS } = require('../assistant.keyboard')

const TSK_PREFIX = 'ast:tsk:'

function buildTaskDashboardKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '➕ Add New Task', callback_data: `${TSK_PREFIX}add` },
        { text: '📋 All Tasks', callback_data: `${TSK_PREFIX}list:1:all:all` },
      ],
      [
        { text: '⏳ Pending Tasks', callback_data: `${TSK_PREFIX}list:1:pending:all` },
        { text: '🚧 In Progress', callback_data: `${TSK_PREFIX}list:1:in_progress:all` },
      ],
      [
        { text: '✅ Completed Tasks', callback_data: `${TSK_PREFIX}list:1:completed:all` },
        { text: '⚠️ Overdue Tasks', callback_data: `${TSK_PREFIX}list:1:overdue:all` },
      ],
      [
        { text: '🔍 Search Tasks', callback_data: `${TSK_PREFIX}search` },
        { text: '⬅️ Back to Assistant', callback_data: CALLBACK_ACTIONS.HOME },
      ],
    ],
  }
}

function buildBackToTaskDashboardKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '✅ Task Menu', callback_data: `${TSK_PREFIX}dash` },
        { text: '⬅️ Back to Assistant', callback_data: CALLBACK_ACTIONS.HOME },
      ],
    ],
  }
}

function buildTaskWizardKeyboard({ allowSkip = false, allowBack = false } = {}) {
  const row = []
  if (allowBack) row.push({ text: '◀️ Back', callback_data: `${TSK_PREFIX}back` })
  if (allowSkip) row.push({ text: '⏭️ Skip', callback_data: `${TSK_PREFIX}skip` })
  row.push({ text: '❌ Cancel', callback_data: `${TSK_PREFIX}cancel` })
  return { inline_keyboard: [row] }
}

function buildPriorityKeyboard({ allowBack = false } = {}) {
  const rows = [
    [
      { text: '🟢 Low', callback_data: `${TSK_PREFIX}prio:low` },
      { text: '🟡 Medium', callback_data: `${TSK_PREFIX}prio:medium` },
      { text: '🔴 High', callback_data: `${TSK_PREFIX}prio:high` },
    ],
  ]
  const nav = []
  if (allowBack) nav.push({ text: '◀️ Back', callback_data: `${TSK_PREFIX}back` })
  nav.push({ text: '❌ Cancel', callback_data: `${TSK_PREFIX}cancel` })
  rows.push(nav)
  return { inline_keyboard: rows }
}

function buildStatusKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '⏳ Pending', callback_data: `${TSK_PREFIX}stat:pending` },
        { text: '🚧 In Progress', callback_data: `${TSK_PREFIX}stat:in_progress` },
      ],
      [
        { text: '✅ Completed', callback_data: `${TSK_PREFIX}stat:completed` },
        { text: '🚫 Cancelled', callback_data: `${TSK_PREFIX}stat:cancelled` },
      ],
      [
        { text: '❌ Cancel', callback_data: `${TSK_PREFIX}cancel` },
      ],
    ],
  }
}

function buildTaskConfirmKeyboard({ allowBack = false } = {}) {
  const rows = [
    [
      { text: '✅ Confirm & Save', callback_data: `${TSK_PREFIX}confirm` },
      { text: '❌ Cancel', callback_data: `${TSK_PREFIX}cancel` },
    ],
  ]
  if (allowBack) {
    rows.push([{ text: '◀️ Back', callback_data: `${TSK_PREFIX}back` }])
  }
  return { inline_keyboard: rows }
}

function buildTaskListKeyboard(items, { page = 1, totalPages = 1, statusFilter = 'all', prioFilter = 'all' } = {}) {
  const rows = items.map((item, idx) => [
    {
      text: `${idx + 1}. ${item.title.slice(0, 32)} [${item.priority.toUpperCase()}]`,
      callback_data: `${TSK_PREFIX}view:${item.id}`,
    },
  ])

  const navRow = []
  if (page > 1) {
    navRow.push({ text: '◀️ Prev', callback_data: `${TSK_PREFIX}list:${page - 1}:${statusFilter}:${prioFilter}` })
  }
  if (page < totalPages) {
    navRow.push({ text: 'Next ▶️', callback_data: `${TSK_PREFIX}list:${page + 1}:${statusFilter}:${prioFilter}` })
  }
  if (navRow.length > 0) rows.push(navRow)

  rows.push([
    { text: prioFilter === 'all' ? '• All Prio' : 'All Prio', callback_data: `${TSK_PREFIX}list:1:${statusFilter}:all` },
    { text: prioFilter === 'high' ? '• High' : 'High', callback_data: `${TSK_PREFIX}list:1:${statusFilter}:high` },
    { text: prioFilter === 'medium' ? '• Med' : 'Med', callback_data: `${TSK_PREFIX}list:1:${statusFilter}:medium` },
    { text: prioFilter === 'low' ? '• Low' : 'Low', callback_data: `${TSK_PREFIX}list:1:${statusFilter}:low` },
  ])

  rows.push([
    { text: '🔍 Search', callback_data: `${TSK_PREFIX}search` },
    { text: '📆 Due Date', callback_data: `${TSK_PREFIX}fdate` },
    { text: '🏷️ Category', callback_data: `${TSK_PREFIX}fcat` },
  ])

  rows.push([
    { text: '✅ Task Menu', callback_data: `${TSK_PREFIX}dash` },
  ])

  return { inline_keyboard: rows }
}

function buildTaskDetailKeyboard(task) {
  const toggleBtn = task.status === 'completed'
    ? { text: '🔄 Reopen Task', callback_data: `${TSK_PREFIX}reopen:${task.id}` }
    : { text: '✅ Mark Completed', callback_data: `${TSK_PREFIX}done:${task.id}` }

  return {
    inline_keyboard: [
      [
        toggleBtn,
        { text: '✏️ Edit', callback_data: `${TSK_PREFIX}edit:${task.id}` },
      ],
      [
        { text: '🗑️ Delete', callback_data: `${TSK_PREFIX}del:${task.id}` },
        { text: '📋 All Tasks', callback_data: `${TSK_PREFIX}list:1:all:all` },
      ],
      [
        { text: '✅ Task Menu', callback_data: `${TSK_PREFIX}dash` },
      ],
    ],
  }
}

function buildTaskEditFieldKeyboard(taskId) {
  return {
    inline_keyboard: [
      [
        { text: '📝 Title', callback_data: `${TSK_PREFIX}efield:${taskId}:title` },
        { text: '📄 Description', callback_data: `${TSK_PREFIX}efield:${taskId}:description` },
      ],
      [
        { text: '🎯 Priority', callback_data: `${TSK_PREFIX}efield:${taskId}:priority` },
        { text: '📆 Due Date', callback_data: `${TSK_PREFIX}efield:${taskId}:dueDate` },
      ],
      [
        { text: '🏷️ Category', callback_data: `${TSK_PREFIX}efield:${taskId}:category` },
        { text: '📊 Status', callback_data: `${TSK_PREFIX}efield:${taskId}:status` },
      ],
      [
        { text: '❌ Cancel', callback_data: `${TSK_PREFIX}cancel` },
      ],
    ],
  }
}

function buildTaskDeleteConfirmKeyboard(taskId) {
  return {
    inline_keyboard: [
      [
        { text: '🗑️ Confirm Delete', callback_data: `${TSK_PREFIX}delc:${taskId}` },
        { text: '❌ Cancel', callback_data: `${TSK_PREFIX}cancel` },
      ],
    ],
  }
}

module.exports = {
  TSK_PREFIX,
  buildTaskDashboardKeyboard,
  buildBackToTaskDashboardKeyboard,
  buildTaskWizardKeyboard,
  buildPriorityKeyboard,
  buildStatusKeyboard,
  buildTaskConfirmKeyboard,
  buildTaskListKeyboard,
  buildTaskDetailKeyboard,
  buildTaskEditFieldKeyboard,
  buildTaskDeleteConfirmKeyboard,
}
