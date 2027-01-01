const store = require('../utils/sessionStore')
const { CONVERSATION_TTL_MS } = require('../assistant.config')

const FLOW = 'schedule'

module.exports = {
  getSession: (userId, now) => store.getCachedSession(userId, FLOW, now),
  hydrateSession: (userId, now) => store.hydrateSession(userId, FLOW, now),
  setSession: (userId, data, ttlMs = CONVERSATION_TTL_MS) => store.setSession(userId, FLOW, data, ttlMs),
  clearSession: (userId) => store.clearSession(userId, FLOW),
  acquireSubmissionLock: (userId) => store.acquireLock(userId, FLOW),
  releaseSubmissionLock: (userId) => store.releaseLock(userId, FLOW),
  resetAllSessions: () => store.clearMemoryCacheForFlow(FLOW),
}
