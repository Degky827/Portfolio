const { escapeTelegramHtml } = require('../../../infrastructure/telegram/telegramBot.service')
const { DEFAULT_TIMEZONE, toLocalDateTime } = require('../utils/timezone')

const STATUS_LABELS = {
  pending: 'Pending',
  in_progress: 'In Progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

const PRIORITY_LABELS = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
}

function formatDueDateHuman(dueDate, tz = DEFAULT_TIMEZONE) {
  if (!dueDate) return 'None'
  const dt = toLocalDateTime(dueDate, tz)
  return dt.isValid ? dt.toFormat('d MMMM yyyy') : 'None'
}

function formatTaskDashboardMessage() {
  return [
    '<b>✅ Task Management</b>',
    '',
    'Organize your personal tasks, priorities, categories, and due dates.',
    '',
    'Select an action below:',
  ].join('\n')
}

function formatTaskListMessage({ items = [], page = 1, totalPages = 1, total = 0, title = 'MY TASKS', filterLabel = '' }) {
  const lines = [`<b>📋 ${escapeTelegramHtml(title)}</b>`]
  if (filterLabel) {
    lines.push(`<i>${escapeTelegramHtml(filterLabel)} | Total: ${total} | Page ${page}/${totalPages}</i>`)
  } else {
    lines.push(`<i>Total: ${total} | Page ${page}/${totalPages}</i>`)
  }

  if (items.length === 0) {
    lines.push('', 'No tasks found.')
    return lines.join('\n')
  }

  items.forEach((task, idx) => {
    const overdueTag = task.isOverdue ? ' ⚠️ <b>OVERDUE</b>' : ''
    lines.push('')
    lines.push(`${idx + 1}. <b>${escapeTelegramHtml(task.title)}</b>${overdueTag}`)
    lines.push(`   Priority: ${escapeTelegramHtml(PRIORITY_LABELS[task.priority] || task.priority)}`)
    lines.push(`   Status: ${escapeTelegramHtml(STATUS_LABELS[task.status] || task.status)}`)
    if (task.dueDate) {
      lines.push(`   Due: ${escapeTelegramHtml(formatDueDateHuman(task.dueDate))}`)
    }
    if (task.category) {
      lines.push(`   Category: ${escapeTelegramHtml(task.category)}`)
    }
  })

  return lines.join('\n')
}

function formatTaskDetailMessage(task) {
  const overdueTag = task.isOverdue ? ' ⚠️ <b>(OVERDUE)</b>' : ''
  const lines = [
    `<b>📌 ${escapeTelegramHtml(task.title)}</b>${overdueTag}`,
    '',
    `<b>Status:</b> ${escapeTelegramHtml(STATUS_LABELS[task.status] || task.status)}`,
    `<b>Priority:</b> ${escapeTelegramHtml(PRIORITY_LABELS[task.priority] || task.priority)}`,
    `<b>Due Date:</b> ${escapeTelegramHtml(formatDueDateHuman(task.dueDate))}`,
  ]

  if (task.category) {
    lines.push(`<b>Category:</b> ${escapeTelegramHtml(task.category)}`)
  }
  if (task.description) {
    lines.push(`<b>Description:</b> ${escapeTelegramHtml(task.description)}`)
  }
  if (task.linkedScheduleId) {
    lines.push(`<b>Linked Schedule:</b> <code>${escapeTelegramHtml(String(task.linkedScheduleId))}</code>`)
  }
  if (task.completedAt) {
    lines.push(`<b>Completed:</b> ${escapeTelegramHtml(formatDueDateHuman(task.completedAt))}`)
  }

  return lines.join('\n')
}

function formatTaskReviewMessage(draft) {
  return [
    '<b>Review New Task</b>',
    '',
    `<b>Task:</b> ${escapeTelegramHtml(draft.title)}`,
    `<b>Description:</b> ${escapeTelegramHtml(draft.description || 'None')}`,
    `<b>Priority:</b> ${escapeTelegramHtml(PRIORITY_LABELS[draft.priority] || draft.priority || 'Medium')}`,
    `<b>Due Date:</b> ${escapeTelegramHtml(draft.dueDateDisplay || 'None')}`,
    `<b>Category:</b> ${escapeTelegramHtml(draft.category || 'None')}`,
  ].join('\n')
}

module.exports = {
  STATUS_LABELS,
  PRIORITY_LABELS,
  formatDueDateHuman,
  formatTaskDashboardMessage,
  formatTaskListMessage,
  formatTaskDetailMessage,
  formatTaskReviewMessage,
}
