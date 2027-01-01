const config = require('../../infrastructure/config')
const { SUPPORTED_LANGUAGES, DEFAULT_VOICES } = require('./voice.constants')

const VOICE_ID_REGEX = /^[a-z]{2,3}-[A-Z]{2}-[A-Za-z0-9-]+$/
const UNSAFE_BIN_REGEX = /[;&|`$><\r\n]/

function createVoiceError(message, code = 'VOICE_VALIDATION_ERROR', status = 400) {
  const err = new Error(message)
  err.code = code
  err.status = status
  return err
}

function sanitizeTextForValidation(raw) {
  return String(raw ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function validateVoiceInput({ text, language = 'en', voiceId, speed = 1.0 } = {}) {
  const maxChars = Math.max(50, Number(config.voiceMaxChars) || 1500)
  const cleanText = sanitizeTextForValidation(text)

  if (!cleanText) {
    throw createVoiceError('Speech text cannot be empty.', 'INVALID_VOICE_TEXT', 400)
  }
  if (cleanText.length > maxChars) {
    throw createVoiceError(
      `Speech text exceeds maximum allowed length (${maxChars} characters).`,
      'VOICE_TEXT_TOO_LONG',
      400,
    )
  }

  const normalizedLang = String(language || '').trim().toLowerCase()
  if (!SUPPORTED_LANGUAGES.includes(normalizedLang)) {
    throw createVoiceError(
      `Unsupported voice language "${language}". Supported languages: ${SUPPORTED_LANGUAGES.join(', ')}.`,
      'UNSUPPORTED_VOICE_LANGUAGE',
      400,
    )
  }

  const fallbackLang = normalizedLang === 'bilingual' ? 'en' : normalizedLang
  const resolvedVoiceId = String(voiceId || DEFAULT_VOICES[fallbackLang]).trim()
  if (!VOICE_ID_REGEX.test(resolvedVoiceId)) {
    throw createVoiceError('Invalid TTS voice identifier.', 'INVALID_VOICE_ID', 400)
  }

  const numericSpeed = Number(speed)
  if (!Number.isFinite(numericSpeed) || numericSpeed < 0.5 || numericSpeed > 2.0) {
    throw createVoiceError('Speech speed must be between 0.5 and 2.0.', 'INVALID_VOICE_SPEED', 400)
  }

  return {
    text: cleanText,
    language: normalizedLang,
    voiceId: resolvedVoiceId,
    speed: numericSpeed,
  }
}

function validateProviderConfig(providerName = config.voiceProvider || 'edge_tts') {
  const provider = String(providerName || '').trim().toLowerCase()
  if (provider === 'edge_tts' || provider === 'edge') {
    const pythonBin = String(config.edgeTtsPythonBin || 'python').trim()
    if (!pythonBin || UNSAFE_BIN_REGEX.test(pythonBin)) {
      throw createVoiceError('Invalid Python executable configuration for Edge TTS.', 'INVALID_PYTHON_CONFIG', 500)
    }
    const timeoutMs = Math.min(120000, Math.max(1000, Number(config.edgeTtsTimeoutMs) || 20000))
    const maxRetries = Math.min(5, Math.max(0, Number(config.edgeTtsMaxRetries) ?? 2))

    return {
      provider: 'edge_tts',
      pythonBin,
      timeoutMs,
      maxRetries,
    }
  }

  if (provider === 'edge_tts_node' || provider === 'node_edge_tts' || provider === 'cloud_edge_tts') {
    const timeoutMs = Math.min(120000, Math.max(1000, Number(config.edgeTtsTimeoutMs) || 20000))
    const maxRetries = Math.min(5, Math.max(0, Number(config.edgeTtsMaxRetries) ?? 2))

    return {
      provider: 'edge_tts_node',
      timeoutMs,
      maxRetries,
    }
  }

  throw createVoiceError(`Unsupported TTS provider "${provider}".`, 'UNSUPPORTED_VOICE_PROVIDER', 400)
}

module.exports = {
  createVoiceError,
  sanitizeTextForValidation,
  validateVoiceInput,
  validateProviderConfig,
}
