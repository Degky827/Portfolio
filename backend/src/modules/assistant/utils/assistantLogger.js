function sanitizeMetaValue(val) {
  return String(val ?? '')
    .replace(/bot[0-9]+:[A-Za-z0-9_-]+/gi, 'bot[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/mongodb(\+srv)?:\/\/[^\s'"]+/gi, 'mongodb://[REDACTED]')
    .slice(0, 80)
}

/**
 * Emits concise, privacy-safe operational logs without exposing user titles, descriptions, tokens, or URIs.
 */
function logAssistantOperation(scope, event, meta = {}) {
  const parts = [`[assistant]`, `scope=${sanitizeMetaValue(scope)}`, `event=${sanitizeMetaValue(event)}`]
  for (const [k, v] of Object.entries(meta || {})) {
    if (v === undefined || v === null || v === '') continue
    if (/title|description|text|token|secret|password|uri|content/i.test(k)) continue
    parts.push(`${k}=${sanitizeMetaValue(v)}`)
  }
  console.log(parts.join(' '))
}

module.exports = {
  logAssistantOperation,
}
