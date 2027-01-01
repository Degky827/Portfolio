const mongoose = require('mongoose')
const AssistantSchedule = require('../models/AssistantSchedule')
const { assertAuthorizedTelegramId, isDbConnected } = require('../assistant.repository')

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

async function createSchedule(telegramUserId, data) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()

  const doc = await AssistantSchedule.create({
    ...data,
    telegramUserId: verifiedId,
  })
  return typeof doc.toObject === 'function' ? doc.toObject() : doc
}

async function findDuplicateSchedule(telegramUserId, { title, startAt, endAt }) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()

  return AssistantSchedule.findOne({
    telegramUserId: verifiedId,
    title,
    startAt,
    endAt,
    status: { $ne: 'cancelled' },
  }).lean()
}

async function findScheduleById(telegramUserId, scheduleId) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()
  if (!isValidObjectId(scheduleId)) return null

  return AssistantSchedule.findOne({
    _id: scheduleId,
    telegramUserId: verifiedId,
  }).lean()
}

async function listSchedules(telegramUserId, { status, recurrenceType, limit = 50, skip = 0 } = {}) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()

  const query = { telegramUserId: verifiedId }
  if (status) query.status = status
  if (recurrenceType) query['recurrence.type'] = recurrenceType

  return AssistantSchedule.find(query)
    .sort({ startAt: 1 })
    .skip(Math.max(0, Number(skip) || 0))
    .limit(Math.min(200, Math.max(1, Number(limit) || 50)))
    .lean()
}

async function findCandidateSchedulesInRange(telegramUserId, rangeStartUtc, rangeEndUtc, { includeCancelled = false } = {}) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()

  const query = {
    telegramUserId: verifiedId,
    ...(includeCancelled ? {} : { status: { $ne: 'cancelled' } }),
    $or: [
      {
        'recurrence.type': 'none',
        startAt: { $lte: rangeEndUtc },
        endAt: { $gte: rangeStartUtc },
      },
      {
        'recurrence.type': { $in: ['daily', 'weekly', 'monthly'] },
        startAt: { $lte: rangeEndUtc },
        $or: [
          { 'recurrence.endDate': null },
          { 'recurrence.endDate': { $exists: false } },
          { 'recurrence.endDate': { $gte: rangeStartUtc } },
        ],
      },
    ],
  }

  return AssistantSchedule.find(query).sort({ startAt: 1 }).lean()
}

async function updateScheduleById(telegramUserId, scheduleId, updates) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()
  if (!isValidObjectId(scheduleId)) return null

  return AssistantSchedule.findOneAndUpdate(
    { _id: scheduleId, telegramUserId: verifiedId },
    { $set: updates },
    { new: true, runValidators: true },
  ).lean()
}

async function deleteScheduleById(telegramUserId, scheduleId) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  ensureDbReady()
  if (!isValidObjectId(scheduleId)) return null

  return AssistantSchedule.findOneAndDelete({
    _id: scheduleId,
    telegramUserId: verifiedId,
  }).lean()
}

module.exports = {
  isValidObjectId,
  createSchedule,
  findDuplicateSchedule,
  findScheduleById,
  listSchedules,
  findCandidateSchedulesInRange,
  updateScheduleById,
  deleteScheduleById,
}
