const crypto = require('crypto')
const {
  CALLBACK_TTL_MS,
  MAX_PROCESSED_CALLBACKS,
  getAllowedTelegramUserId,
  isValidNumericTelegramId,
} = require('./assistant.config')

const processedCallbackIds = new Map()

function constantTimeIdEquals(a, b) {
  const strA = String(a || '').trim()
  const strB = String(b || '').trim()
  if (!strA || !strB) return false
  const bufA = Buffer.from(strA, 'utf8')
  const bufB = Buffer.from(strB, 'utf8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

function isAuthorizedAssistantUser(telegramUserId) {
  const allowedId = getAllowedTelegramUserId()
  if (!allowedId) return false
  const candidate = String(telegramUserId ?? '').trim()
  if (!isValidNumericTelegramId(candidate)) return false
  return constantTimeIdEquals(candidate, allowedId)
}

function isPrivateChat(chat) {
  if (!chat || !chat.type) return true
  return chat.type === 'private'
}

function authorizeAssistantAccess({ chat, from } = {}) {
  const allowedId = getAllowedTelegramUserId()
  if (!allowedId) {
    return {
      authorized: false,
      reason: 'assistant_not_configured',
      userId: String(from?.id ?? ''),
      message: 'Personal AI Assistant is not configured on the server.',
    }
  }

  const fromId = from?.id
  if (!isAuthorizedAssistantUser(fromId)) {
    return {
      authorized: false,
      reason: 'unauthorized_user',
      userId: String(fromId ?? ''),
      message: 'Unauthorized: Personal AI Assistant is restricted to the authorized owner.',
    }
  }

  if (!isPrivateChat(chat)) {
    return {
      authorized: false,
      reason: 'non_private_chat',
      userId: String(fromId),
      message: 'Personal AI Assistant can only be used in a private chat.',
    }
  }

  return { authorized: true, userId: String(fromId) }
}

function pruneProcessedCallbacks(now = Date.now()) {
  for (const [id, expiresAt] of processedCallbackIds.entries()) {
    if (expiresAt <= now) processedCallbackIds.delete(id)
  }
  while (processedCallbackIds.size > MAX_PROCESSED_CALLBACKS) {
    const oldest = processedCallbackIds.keys().next().value
    processedCallbackIds.delete(oldest)
  }
}

function isDuplicateCallback(callbackQueryId) {
  if (!callbackQueryId) return false
  const key = String(callbackQueryId)
  const now = Date.now()
  pruneProcessedCallbacks(now)
  if (processedCallbackIds.has(key)) return true
  processedCallbackIds.set(key, now + CALLBACK_TTL_MS)
  return false
}

function resetProcessedCallbacks() {
  processedCallbackIds.clear()
}

module.exports = {
  authorizeAssistantAccess,
  isAuthorizedAssistantUser,
  isPrivateChat,
  isDuplicateCallback,
  resetProcessedCallbacks,
}
