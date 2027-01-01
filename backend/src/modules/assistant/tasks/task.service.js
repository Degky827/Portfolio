const taskRepo = require('./task.repository')
const scheduleRepo = require('../schedule/schedule.repository')
const {
  validateTaskCreate,
  validateTaskUpdate,
  createTaskValidationError,
} = require('./task.validation')
const { DEFAULT_TIMEZONE, formatUtcToLocal } = require('../utils/timezone')
const { logAssistantOperation } = require('../utils/assistantLogger')

function isTaskOverdue(task, now = new Date()) {
  if (!task || !task.dueDate) return false
  if (task.status === 'completed' || task.status === 'cancelled') return false
  return new Date(task.dueDate) < now
}

function formatTaskView(task, timezone = DEFAULT_TIMEZONE) {
  return {
    ...task,
    id: String(task._id),
    dueDateLocal: task.dueDate ? formatUtcToLocal(task.dueDate, timezone, 'yyyy-MM-dd') : null,
    isOverdue: isTaskOverdue(task),
  }
}

async function verifyLinkedScheduleOwnership(telegramUserId, linkedScheduleId) {
  if (!linkedScheduleId) return
  const schedule = await scheduleRepo.findScheduleById(telegramUserId, linkedScheduleId)
  if (!schedule) {
    throw createTaskValidationError('Linked schedule not found for this account.')
  }
}

async function createTask(telegramUserId, payload) {
  const validated = validateTaskCreate(payload)
  await verifyLinkedScheduleOwnership(telegramUserId, validated.linkedScheduleId)

  const duplicate = await taskRepo.findDuplicateTask(telegramUserId, {
    title: validated.title,
    dueDate: validated.dueDate,
  })
  if (duplicate) {
    const err = new Error('An active task with this title and due date already exists.')
    err.code = 'DUPLICATE_TASK'
    err.status = 409
    throw err
  }

  const created = await taskRepo.createTask(telegramUserId, validated)
  logAssistantOperation('task', 'created', {
    id: String(created._id),
    priority: created.priority,
    status: created.status,
  })
  return formatTaskView(created)
}

async function getTaskById(telegramUserId, taskId) {
  if (!taskRepo.isValidObjectId(taskId)) {
    throw createTaskValidationError('Invalid task ID.')
  }
  const task = await taskRepo.findTaskById(telegramUserId, taskId)
  if (!task) {
    const err = new Error('Task not found.')
    err.code = 'TASK_NOT_FOUND'
    err.status = 404
    throw err
  }
  return formatTaskView(task)
}

async function listTasks(telegramUserId, filters = {}) {
  const result = await taskRepo.queryTasks(telegramUserId, filters)
  return {
    ...result,
    items: result.items.map((item) => formatTaskView(item)),
  }
}

async function updateTask(telegramUserId, taskId, payload) {
  if (!taskRepo.isValidObjectId(taskId)) {
    throw createTaskValidationError('Invalid task ID.')
  }
  const existing = await taskRepo.findTaskById(telegramUserId, taskId)
  if (!existing) {
    const err = new Error('Task not found.')
    err.code = 'TASK_NOT_FOUND'
    err.status = 404
    throw err
  }

  const updates = validateTaskUpdate(payload)
  if (updates.linkedScheduleId) {
    await verifyLinkedScheduleOwnership(telegramUserId, updates.linkedScheduleId)
  }

  if (updates.status !== undefined) {
    if (updates.status === 'completed' && existing.status !== 'completed') {
      updates.completedAt = new Date()
    } else if (updates.status !== 'completed' && existing.status === 'completed') {
      updates.completedAt = null
    }
  }

  const updated = await taskRepo.updateTaskById(telegramUserId, taskId, updates)
  const { onTaskUpdated } = require('../../reminders/reminder.service')
  await onTaskUpdated(telegramUserId, updated).catch((err) => {
    console.warn('[task-service] Linked reminder update skipped:', err.message)
  })
  return formatTaskView(updated)
}

async function completeTask(telegramUserId, taskId) {
  const res = await updateTask(telegramUserId, taskId, { status: 'completed' })
  logAssistantOperation('task', 'completed', { id: res.id, status: res.status })
  return res
}

async function reopenTask(telegramUserId, taskId) {
  return updateTask(telegramUserId, taskId, { status: 'pending' })
}

async function deleteTask(telegramUserId, taskId) {
  if (!taskRepo.isValidObjectId(taskId)) {
    throw createTaskValidationError('Invalid task ID.')
  }
  const deleted = await taskRepo.deleteTaskById(telegramUserId, taskId)
  if (!deleted) {
    const err = new Error('Task not found.')
    err.code = 'TASK_NOT_FOUND'
    err.status = 404
    throw err
  }
  const { onTaskDeleted } = require('../../reminders/reminder.service')
  await onTaskDeleted(telegramUserId, deleted._id).catch((err) => {
    console.warn('[task-service] Linked reminder cleanup skipped:', err.message)
  })
  return formatTaskView(deleted)
}

module.exports = {
  isTaskOverdue,
  createTask,
  getTaskById,
  listTasks,
  updateTask,
  completeTask,
  reopenTask,
  deleteTask,
}
