const AssistantSession = require('../models/AssistantSession')
const { isDbConnected } = require('../assistant.repository')
const { CONVERSATION_TTL_MS } = require('../assistant.config')

const memoryCache = new Map()

function cacheKey(userId, flow) {
  return `${flow}:${String(userId || '')}`
}

function getCachedSession(userId, flow, now = Date.now()) {
  const key = cacheKey(userId, flow)
  if (!userId || !memoryCache.has(key)) {
    return { expired: false, session: null }
  }
  const session = memoryCache.get(key)
  if (session.expiresAt <= now) {
    memoryCache.delete(key)
    return { expired: true, session: null }
  }
  return { expired: false, session }
}

async function hydrateSession(userId, flow, now = Date.now()) {
  const cached = getCachedSession(userId, flow, now)
  if (cached.session || cached.expired || !userId || !isDbConnected()) {
    return cached
  }

  try {
    const doc = await AssistantSession.findOne({
      telegramUserId: String(userId),
      flow,
    }).lean()

    if (!doc) return { expired: false, session: null }

    const expiresAtMs = new Date(doc.expiresAt).getTime()
    if (expiresAtMs <= now) {
      await AssistantSession.deleteOne({ _id: doc._id }).catch(() => {})
      return { expired: true, session: null }
    }

    const hydrated = {
      mode: doc.mode,
      step: doc.step,
      draft: doc.draft || {},
      ...(doc.targetScheduleId ? { targetScheduleId: doc.targetScheduleId } : {}),
      ...(doc.targetTaskId ? { targetTaskId: doc.targetTaskId } : {}),
      ...(doc.editScope ? { editScope: doc.editScope } : {}),
      ...(doc.occurrenceDate ? { occurrenceDate: doc.occurrenceDate } : {}),
      submitting: Boolean(doc.submitting),
      updatedAt: new Date(doc.updatedAt || now).getTime(),
      expiresAt: expiresAtMs,
    }
    memoryCache.set(cacheKey(userId, flow), hydrated)
    return { expired: false, session: hydrated }
  } catch {
    return { expired: false, session: null }
  }
}

function setSession(userId, flow, data, ttlMs = CONVERSATION_TTL_MS) {
  if (!userId) return null
  const now = Date.now()
  const expiresAt = now + ttlMs
  const session = {
    ...data,
    submitting: false,
    updatedAt: now,
    expiresAt,
  }
  memoryCache.set(cacheKey(userId, flow), session)

  if (isDbConnected()) {
    void AssistantSession.findOneAndUpdate(
      { telegramUserId: String(userId), flow },
      {
        $set: {
          mode: session.mode || '',
          step: session.step || '',
          draft: session.draft || {},
          targetScheduleId: session.targetScheduleId || '',
          targetTaskId: session.targetTaskId || '',
          editScope: session.editScope || '',
          occurrenceDate: session.occurrenceDate || '',
          submitting: false,
          expiresAt: new Date(expiresAt),
        },
      },
      { upsert: true, returnDocument: 'after' },
    ).catch(() => {})
  }

  return session
}

function clearSession(userId, flow) {
  if (!userId) return
  memoryCache.delete(cacheKey(userId, flow))
  if (isDbConnected()) {
    void AssistantSession.deleteOne({ telegramUserId: String(userId), flow }).catch(() => {})
  }
}

function acquireLock(userId, flow) {
  const { expired, session } = getCachedSession(userId, flow)
  if (expired || !session || session.submitting) {
    return false
  }
  session.submitting = true
  return true
}

function releaseLock(userId, flow) {
  const session = memoryCache.get(cacheKey(userId, flow))
  if (session) session.submitting = false
}

function clearMemoryCacheForFlow(flow) {
  for (const key of memoryCache.keys()) {
    if (key.startsWith(`${flow}:`)) {
      memoryCache.delete(key)
    }
  }
}

module.exports = {
  getCachedSession,
  hydrateSession,
  setSession,
  clearSession,
  acquireLock,
  releaseLock,
  clearMemoryCacheForFlow,
}
