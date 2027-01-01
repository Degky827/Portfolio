const SUPPORTED_LANGUAGES = Object.freeze(['en', 'am', 'bilingual'])
const SINGLE_LANGUAGES = Object.freeze(['en', 'am'])
const ANNOUNCEMENT_LANGUAGES = Object.freeze(['en', 'am', 'bilingual'])

const LOCALE_MAP = Object.freeze({
  en: 'en-US',
  am: 'am-ET',
})

const DEFAULT_VOICES = Object.freeze({
  en: 'en-US-AriaNeural',
  am: 'am-ET-MekdesNeural',
})

const AVAILABLE_VOICES = Object.freeze({
  en: ['en-US-AriaNeural', 'en-US-GuyNeural'],
  am: ['am-ET-MekdesNeural', 'am-ET-AmehaNeural'],
})

const VOICE_CANDIDATES = Object.freeze([
  'en-US-AriaNeural',
  'en-US-GuyNeural',
  'am-ET-MekdesNeural',
  'am-ET-AmehaNeural',
])

const TELEGRAM_VOICE_FORMATS = Object.freeze({
  ogg: { mimeType: 'audio/ogg', extension: 'ogg' },
  mp3: { mimeType: 'audio/mpeg', extension: 'mp3' },
  m4a: { mimeType: 'audio/mp4', extension: 'm4a' },
})

const CACHE_TTL_MS = 10 * 60 * 1000
const MAX_CACHE_ENTRIES = 25
const VOICE_LIST_CACHE_TTL_MS = 60 * 60 * 1000
const TELEGRAM_MAX_VOICE_BYTES = 45 * 1024 * 1024
const VOICE_REQUEST_WINDOW_MS = 60 * 60 * 1000

module.exports = {
  SUPPORTED_LANGUAGES,
  SINGLE_LANGUAGES,
  ANNOUNCEMENT_LANGUAGES,
  LOCALE_MAP,
  DEFAULT_VOICES,
  AVAILABLE_VOICES,
  VOICE_CANDIDATES,
  TELEGRAM_VOICE_FORMATS,
  CACHE_TTL_MS,
  MAX_CACHE_ENTRIES,
  VOICE_LIST_CACHE_TTL_MS,
  TELEGRAM_MAX_VOICE_BYTES,
  VOICE_REQUEST_WINDOW_MS,
}
