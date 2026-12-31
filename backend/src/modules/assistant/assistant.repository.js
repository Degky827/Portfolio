const mongoose = require('mongoose')
const AssistantUser = require('./models/AssistantUser')
const AssistantSettings = require('./models/AssistantSettings')
const AssistantActivityLog = require('./models/AssistantActivityLog')
const { getAllowedTelegramUserId, isValidNumericTelegramId } = require('./assistant.config')

const ALLOWED_SETTINGS_FIELDS = [
  'timezone',
  'language',
  'notificationsEnabled',
  'dailyBriefingEnabled',
  'morningBriefingTime',
  'eveningReportEnabled',
  'eveningReportTime',
  'defaultSnoozeMinutes',
  'maxSnoozesPerReminder',
  'quietHoursEnabled',
  'quietHoursStart',
  'quietHoursEnd',
  'quietHoursBypassImportant',
  'voiceRepliesEnabled',
  'voiceEnabled',
  'voiceLanguage',
  'voiceAnnouncementLanguage',
  'voiceEnglishId',
  'voiceAmharicId',
  'voiceSpeed',
  'voiceDeliveryReminders',
  'voiceDeliveryMorningBriefing',
  'voiceDeliveryEveningReport',
  'activeMode',
]

function isDbConnected() {
  return mongoose.connection?.readyState === 1
}

function assertAuthorizedTelegramId(telegramUserId) {
  const allowedId = getAllowedTelegramUserId()
  const candidate = String(telegramUserId || '').trim()
  if (!allowedId || !isValidNumericTelegramId(candidate) || candidate !== allowedId) {
    const err = new Error('Unauthorized assistant database operation.')
    err.code = 'UNAUTHORIZED_ASSISTANT_DB_ACCESS'
    throw err
  }
  return candidate
}

function sanitizeLogString(value, maxLen = 200) {
  return String(value ?? '')
    .replace(/bot[0-9]+:[A-Za-z0-9_-]+/gi, 'bot[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .slice(0, maxLen)
}

function sanitizeMetadata(meta) {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return {}
  const clean = {}
  for (const [key, val] of Object.entries(meta)) {
    if (/token|secret|password|auth/i.test(key)) continue
    clean[key] = typeof val === 'string' ? sanitizeLogString(val, 150) : val
  }
  return clean
}

async function syncAssistantUser({ telegramUserId, firstName = '', lastName = '', username = '' }) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  if (!isDbConnected()) return null

  return AssistantUser.findOneAndUpdate(
    { telegramUserId: verifiedId },
    {
      $set: {
        firstName: String(firstName || '').slice(0, 100),
        lastName: String(lastName || '').slice(0, 100),
        username: String(username || '').replace(/^@/, '').slice(0, 100),
        lastInteractionAt: new Date(),
      },
      $inc: { interactionCount: 1 },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean()
}

async function getOrCreateAssistantSettings(telegramUserId) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  if (!isDbConnected()) return null

  return AssistantSettings.findOneAndUpdate(
    { telegramUserId: verifiedId },
    { $setOnInsert: { telegramUserId: verifiedId } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean()
}

const VOICE_ROUTING_SETTINGS_KEYS = new Set([
  'voiceEnabled',
  'voiceDeliveryReminders',
  'voiceDeliveryMorningBriefing',
  'voiceDeliveryEveningReport',
])

async function updateAssistantSettings(telegramUserId, updates = {}) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  if (!isDbConnected()) return null

  const filtered = {}
  for (const key of ALLOWED_SETTINGS_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(updates, key)) {
      filtered[key] = updates[key]
    }
  }

  const updated = await AssistantSettings.findOneAndUpdate(
    { telegramUserId: verifiedId },
    { $set: filtered, $setOnInsert: { telegramUserId: verifiedId } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
  ).lean()

  const touchedVoiceRouting = Object.keys(filtered).some((k) => VOICE_ROUTING_SETTINGS_KEYS.has(k))
  if (updated && touchedVoiceRouting) {
    try {
      const { syncPendingJobChannelsForUser } = require('../reminders/reminder.scheduler')
      await syncPendingJobChannelsForUser(verifiedId, updated)
    } catch (err) {
      console.warn('[assistant-db] Pending job channel sync skipped:', sanitizeLogString(err.message, 120))
    }
  }

  return updated
}

async function logAssistantActivity({
  telegramUserId,
  chatId = '',
  eventType,
  action,
  authorized,
  status = 'success',
  reason = '',
  metadata = {},
}) {
  if (!isDbConnected()) return null

  try {
    return await AssistantActivityLog.create({
      telegramUserId: String(telegramUserId || 'unknown').slice(0, 32),
      chatId: String(chatId || '').slice(0, 32),
      eventType,
      action: sanitizeLogString(action, 100),
      authorized: Boolean(authorized),
      status,
      reason: sanitizeLogString(reason, 200),
      metadata: sanitizeMetadata(metadata),
    })
  } catch (err) {
    console.warn('[assistant-db] Activity log skipped:', sanitizeLogString(err.message, 120))
    return null
  }
}

async function getAssistantSummary(telegramUserId) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)
  if (!isDbConnected()) {
    return { dbConnected: false, user: null, settings: null, activityCount: 0 }
  }

  const [user, settings, activityCount] = await Promise.all([
    AssistantUser.findOne({ telegramUserId: verifiedId }).lean(),
    getOrCreateAssistantSettings(verifiedId),
    AssistantActivityLog.countDocuments({ telegramUserId: verifiedId, authorized: true }),
  ])

  return { dbConnected: true, user, settings, activityCount }
}

module.exports = {
  isDbConnected,
  assertAuthorizedTelegramId,
  syncAssistantUser,
  getOrCreateAssistantSettings,
  updateAssistantSettings,
  logAssistantActivity,
  getAssistantSummary,
}
