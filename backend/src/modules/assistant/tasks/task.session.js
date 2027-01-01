const store = require('../utils/sessionStore')
const { CONVERSATION_TTL_MS } = require('../assistant.config')

const FLOW = 'task'

module.exports = {
  getTaskSession: (userId, now) => store.getCachedSession(userId, FLOW, now),
  hydrateTaskSession: (userId, now) => store.hydrateSession(userId, FLOW, now),
  setTaskSession: (userId, data, ttlMs = CONVERSATION_TTL_MS) => store.setSession(userId, FLOW, data, ttlMs),
  clearTaskSession: (userId) => store.clearSession(userId, FLOW),
  acquireTaskLock: (userId) => store.acquireLock(userId, FLOW),
  releaseTaskLock: (userId) => store.releaseLock(userId, FLOW),
  resetTaskSessions: () => store.clearMemoryCacheForFlow(FLOW),
}
