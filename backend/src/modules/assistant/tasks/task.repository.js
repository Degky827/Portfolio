const mongoose = require('mongoose')
const AssistantTask = require('../models/AssistantTask')
const { assertAuthorizedTelegramId, isDbConnected } = require('../assistant.repository')
const { escapeRegex } = require('../../../shared/utilities/escapeRegex')
const { DEFAULT_TIMEZONE, getLocalDayRangeUtc } = require('../utils/timezone')

function ensureDbReady() {
  if (!isDbConnected()) {
    const err = new Error('Database connection is unavailable.')
    err.code = 'DB_UNAVAILABLE'
    err.status = 503
    throw err
  }
}

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(String(id || ''))
}

async function createTask(telegramUserId, data) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()

  const doc = await AssistantTask.create({
    ...data,
    telegramUserId: verifiedId,
  })
  return typeof doc.toObject === 'function' ? doc.toObject() : doc
}

async function findDuplicateTask(telegramUserId, { title, dueDate }) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()

  return AssistantTask.findOne({
    telegramUserId: verifiedId,
    title,
    dueDate: dueDate ?? null,
    status: { $in: ['pending', 'in_progress'] },
  }).lean()
}

async function findTaskById(telegramUserId, taskId) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()
  if (!isValidObjectId(taskId)) return null

  return AssistantTask.findOne({
    _id: taskId,
    telegramUserId: verifiedId,
  }).lean()
}

async function queryTasks(telegramUserId, {
  status,
  priority,
  category,
  dueDate,
  overdueOnly = false,
  search,
  page = 1,
  limit = 5,
  timezone = DEFAULT_TIMEZONE,
} = {}) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()

  const query = { telegramUserId: verifiedId }

  if (overdueOnly) {
    query.dueDate = { $lt: new Date(), $ne: null }
    query.status = { $nin: ['completed', 'cancelled'] }
  } else {
    if (status && status !== 'all') query.status = status
    if (dueDate) {
      const range = getLocalDayRangeUtc(dueDate, timezone)
      if (range.valid) {
        query.dueDate = { $gte: range.startUtc, $lte: range.endUtc }
      }
    }
  }

  if (priority && priority !== 'all') query.priority = priority
  if (category && category !== 'all') {
    query.category = new RegExp(`^${escapeRegex(String(category).trim())}$`, 'i')
  }

  if (search && String(search).trim()) {
    const regex = new RegExp(escapeRegex(String(search).trim()), 'i')
    query.$or = [
      { title: regex },
      { description: regex },
      { category: regex },
    ]
  }

  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 5))
  const total = await AssistantTask.countDocuments(query)
  const totalPages = Math.max(1, Math.ceil(total / safeLimit))
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages)
  const skip = (safePage - 1) * safeLimit

  const items = await AssistantTask.find(query)
    .sort({ dueDate: 1, createdAt: -1 })
    .skip(skip)
    .limit(safeLimit)
    .lean()

  return {
    items,
    total,
    page: safePage,
    totalPages,
  }
}

async function updateTaskById(telegramUserId, taskId, updates) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()
  if (!isValidObjectId(taskId)) return null

  return AssistantTask.findOneAndUpdate(
    { _id: taskId, telegramUserId: verifiedId },
    { $set: updates },
    { returnDocument: 'after', runValidators: true },
  ).lean()
}

async function deleteTaskById(telegramUserId, taskId) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()
  if (!isValidObjectId(taskId)) return null

  return AssistantTask.findOneAndDelete({
    _id: taskId,
    telegramUserId: verifiedId,
  }).lean()
}

module.exports = {
  isValidObjectId,
  createTask,
  findDuplicateTask,
  findTaskById,
  queryTasks,
  updateTaskById,
  deleteTaskById,
}
