const crypto = require('crypto')
const config = require('../../infrastructure/config')
const { assertAuthorizedTelegramId, getOrCreateAssistantSettings, isDbConnected } = require('../assistant/assistant.repository')
const {
  CACHE_TTL_MS,
  MAX_CACHE_ENTRIES,
  VOICE_REQUEST_WINDOW_MS,
  DEFAULT_VOICES,
} = require('./voice.constants')
const { createVoiceError, validateVoiceInput } = require('./voice.validation')
const { stripHtmlForSpeech, splitBilingualSegments, combineMp3Buffers, validateAudioOutput } = require('./voice.formatter')
const { getVoiceProvider } = require('./voice.provider')
const { logAssistantOperation } = require('../assistant/utils/assistantLogger')

const audioCache = new Map()
const userRateBuckets = new Map()
const MAX_CACHE_BYTES = 10 * 1024 * 1024

function totalCachedBytes() {
  let bytes = 0
  for (const entry of audioCache.values()) {
    bytes += entry?.payload?.byteLength || 0
  }
  return bytes
}

function pruneAudioCache(now = Date.now()) {
  for (const [key, entry] of audioCache.entries()) {
    if (entry.expiresAt <= now) audioCache.delete(key)
  }
  while (audioCache.size > MAX_CACHE_ENTRIES || totalCachedBytes() > MAX_CACHE_BYTES) {
    const oldest = audioCache.keys().next().value
    if (!oldest) break
    audioCache.delete(oldest)
  }
}

function buildCacheKey({ providerName, language, voiceId, englishVoiceId, amharicVoiceId, speed, text }) {
  return crypto
    .createHash('sha256')
    .update(`${providerName}|${language}|${voiceId}|${englishVoiceId}|${amharicVoiceId}|${speed}|${text}`)
    .digest('hex')
}

function checkUserRateLimit(userId, now = Date.now()) {
  const limit = Math.max(1, Number(config.voiceRateLimitPerHour) || 30)
  const cutoff = now - VOICE_REQUEST_WINDOW_MS
  const timestamps = (userRateBuckets.get(userId) || []).filter((ts) => ts > cutoff)

  if (timestamps.length >= limit) {
    throw createVoiceError(
      'Hourly voice generation limit reached. Please wait before requesting more audio.',
      'VOICE_RATE_LIMIT_EXCEEDED',
      429,
    )
  }

  timestamps.push(now)
  userRateBuckets.set(userId, timestamps)
}

async function resolveUserVoicePreferences(userId, { language, voiceId, englishVoiceId, amharicVoiceId, speed } = {}) {
  let settings = null
  if (isDbConnected()) {
    try {
      settings = await getOrCreateAssistantSettings(userId)
    } catch {
      settings = null
    }
  }

  const resolvedLang = (language || settings?.voiceLanguage || 'en').toLowerCase()
  const resolvedEnVoice = englishVoiceId || settings?.voiceEnglishId || DEFAULT_VOICES.en
  const resolvedAmVoice = amharicVoiceId || settings?.voiceAmharicId || DEFAULT_VOICES.am
  const resolvedVoiceId = voiceId || (resolvedLang === 'am' ? resolvedAmVoice : resolvedEnVoice)
  const resolvedSpeed = speed !== undefined ? speed : (settings?.voiceSpeed ?? 1.0)

  return {
    language: resolvedLang,
    voiceId: resolvedVoiceId,
    englishVoiceId: resolvedEnVoice,
    amharicVoiceId: resolvedAmVoice,
    speed: resolvedSpeed,
    settings,
  }
}

async function synthesizeSpeech(telegramUserId, {
  text,
  language,
  voiceId,
  englishVoiceId,
  amharicVoiceId,
  speed,
  providerName,
} = {}) {
  const verifiedId = assertAuthorizedTelegramId(telegramUserId)

  const prefs = await resolveUserVoicePreferences(verifiedId, {
    language,
    voiceId,
    englishVoiceId,
    amharicVoiceId,
    speed,
  })
  const plainText = stripHtmlForSpeech(text)
  const validated = validateVoiceInput({
    text: plainText,
    language: prefs.language,
    voiceId: prefs.voiceId,
    speed: prefs.speed,
  })

  const provider = getVoiceProvider(providerName || config.voiceProvider || 'edge_tts')
  const cacheKey = buildCacheKey({
    providerName: provider.name,
    englishVoiceId: prefs.englishVoiceId,
    amharicVoiceId: prefs.amharicVoiceId,
    ...validated,
  })

  const now = Date.now()
  pruneAudioCache(now)
  const cached = audioCache.get(cacheKey)
  if (cached && cached.expiresAt > now) {
    return {
      ...cached.payload,
      cached: true,
    }
  }

  checkUserRateLimit(verifiedId, now)

  let finalBuffer
  let format = 'mp3'
  let usedSegments = null

  if (validated.language === 'bilingual') {
    const segments = splitBilingualSegments(validated.text)
    if (segments.length === 0) {
      throw createVoiceError('Speech text cannot be empty.', 'INVALID_VOICE_TEXT', 400)
    }

    const segmentBuffers = []
    for (const seg of segments) {
      const segVoice = seg.language === 'am' ? prefs.amharicVoiceId : prefs.englishVoiceId
      const segInput = validateVoiceInput({
        text: seg.text,
        language: seg.language,
        voiceId: segVoice,
        speed: validated.speed,
      })
      const rawSeg = await provider.synthesize(segInput)
      format = rawSeg.format || 'mp3'
      segmentBuffers.push(rawSeg.buffer)
    }

    finalBuffer = segmentBuffers.length === 1 ? segmentBuffers[0] : combineMp3Buffers(segmentBuffers)
    usedSegments = segments.map((s) => ({
      language: s.language,
      voiceId: s.language === 'am' ? prefs.amharicVoiceId : prefs.englishVoiceId,
    }))
  } else {
    const rawResult = await provider.synthesize(validated)
    finalBuffer = rawResult.buffer
    format = rawResult.format || 'mp3'
  }

  const formatted = validateAudioOutput({
    buffer: finalBuffer,
    format,
  })

  const payload = {
    ...formatted,
    language: validated.language,
    voiceId: validated.language === 'bilingual' ? `${prefs.englishVoiceId}+${prefs.amharicVoiceId}` : validated.voiceId,
    ...(usedSegments ? { segments: usedSegments } : {}),
    speed: validated.speed,
    provider: provider.name,
  }

  audioCache.set(cacheKey, {
    payload,
    expiresAt: now + CACHE_TTL_MS,
  })
  pruneAudioCache(now)

  logAssistantOperation('voice', 'synthesized', {
    language: payload.language,
    bytes: payload.byteLength,
    cached: false,
    latencyMs: Date.now() - now,
  })

  return {
    ...payload,
    cached: false,
  }
}

function resetVoiceServiceState() {
  audioCache.clear()
  userRateBuckets.clear()
}

module.exports = {
  synthesizeSpeech,
  resolveUserVoicePreferences,
  resetVoiceServiceState,
}
