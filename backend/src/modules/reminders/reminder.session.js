const store = require('../assistant/utils/sessionStore')
const { CONVERSATION_TTL_MS } = require('../assistant/assistant.config')

const FLOW = 'reminder'

module.exports = {
  getReminderSession: (userId, now) => store.getCachedSession(userId, FLOW, now),
  hydrateReminderSession: (userId, now) => store.hydrateSession(userId, FLOW, now),
  setReminderSession: (userId, data, ttlMs = CONVERSATION_TTL_MS) => store.setSession(userId, FLOW, data, ttlMs),
  clearReminderSession: (userId) => store.clearSession(userId, FLOW),
  acquireReminderLock: (userId) => store.acquireLock(userId, FLOW),
  releaseReminderLock: (userId) => store.releaseLock(userId, FLOW),
  resetReminderSessions: () => store.clearMemoryCacheForFlow(FLOW),
}
