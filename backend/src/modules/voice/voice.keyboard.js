const VOC_PREFIX = 'ast:voc:'

const ENGLISH_VOICE_OPTIONS = Object.freeze({
  aria: { id: 'en-US-AriaNeural', label: '👩 Aria (EN)' },
  guy: { id: 'en-US-GuyNeural', label: '👨 Guy (EN)' },
})

const AMHARIC_VOICE_OPTIONS = Object.freeze({
  mekdes: { id: 'am-ET-MekdesNeural', label: '👩 Mekdes (AM)' },
  ameha: { id: 'am-ET-AmehaNeural', label: '👨 Ameha (AM)' },
})

const SPEED_OPTIONS = Object.freeze([
  { value: 0.85, label: '🐢 0.85x' },
  { value: 1, label: '▶️ 1.0x' },
  { value: 1.15, label: '⚡ 1.15x' },
  { value: 1.25, label: '🚀 1.25x' },
])

function markActive(label, active) {
  return active ? `• ${label}` : label
}

function buildVoiceDashboardKeyboard(settings = {}) {
  const voiceEnabled = Boolean(settings.voiceEnabled)
  const mode = settings.voiceAnnouncementLanguage || settings.voiceLanguage || 'en'
  const enId = settings.voiceEnglishId || 'en-US-AriaNeural'
  const amId = settings.voiceAmharicId || 'am-ET-MekdesNeural'
  const speed = Number(settings.voiceSpeed) || 1.0

  return {
    inline_keyboard: [
      [
        {
          text: `🎙️ Voice Delivery: ${voiceEnabled ? 'ON' : 'OFF'}`,
          callback_data: `${VOC_PREFIX}tog:master`,
        },
      ],
      [
        { text: markActive('🇺🇸 English', mode === 'en'), callback_data: `${VOC_PREFIX}lang:en` },
        { text: markActive('🇪🇹 Amharic', mode === 'am'), callback_data: `${VOC_PREFIX}lang:am` },
        { text: markActive('🌐 Bilingual', mode === 'bilingual'), callback_data: `${VOC_PREFIX}lang:bilingual` },
      ],
      [
        {
          text: markActive(ENGLISH_VOICE_OPTIONS.aria.label, enId === ENGLISH_VOICE_OPTIONS.aria.id),
          callback_data: `${VOC_PREFIX}en:aria`,
        },
        {
          text: markActive(ENGLISH_VOICE_OPTIONS.guy.label, enId === ENGLISH_VOICE_OPTIONS.guy.id),
          callback_data: `${VOC_PREFIX}en:guy`,
        },
      ],
      [
        {
          text: markActive(AMHARIC_VOICE_OPTIONS.mekdes.label, amId === AMHARIC_VOICE_OPTIONS.mekdes.id),
          callback_data: `${VOC_PREFIX}am:mekdes`,
        },
        {
          text: markActive(AMHARIC_VOICE_OPTIONS.ameha.label, amId === AMHARIC_VOICE_OPTIONS.ameha.id),
          callback_data: `${VOC_PREFIX}am:ameha`,
        },
      ],
      SPEED_OPTIONS.map((opt) => ({
        text: markActive(opt.label, Math.abs(speed - opt.value) < 0.02),
        callback_data: `${VOC_PREFIX}spd:${opt.value}`,
      })),
      [
        { text: '📢 Auto Announcements', callback_data: `${VOC_PREFIX}auto` },
        { text: '🔊 Test Voice', callback_data: `${VOC_PREFIX}test` },
      ],
      [
        { text: '🏠 Assistant Home', callback_data: 'ast:home' },
      ],
    ],
  }
}

function buildVoiceAutoKeyboard(settings = {}) {
  return {
    inline_keyboard: [
      [
        {
          text: `☀️ Morning Briefing: ${settings.voiceDeliveryMorningBriefing ? 'ON' : 'OFF'}`,
          callback_data: `${VOC_PREFIX}tog:morning`,
        },
      ],
      [
        {
          text: `🌙 Evening Report: ${settings.voiceDeliveryEveningReport ? 'ON' : 'OFF'}`,
          callback_data: `${VOC_PREFIX}tog:evening`,
        },
      ],
      [
        {
          text: `🔔 Reminders & Deadlines: ${settings.voiceDeliveryReminders ? 'ON' : 'OFF'}`,
          callback_data: `${VOC_PREFIX}tog:reminders`,
        },
      ],
      [
        { text: '✅ Enable All Announcements', callback_data: `${VOC_PREFIX}auto:enable_all` },
        { text: '🔕 Disable All', callback_data: `${VOC_PREFIX}auto:disable_all` },
      ],
      [
        { text: '⏰ Reminder Settings', callback_data: 'ast:rem:settings' },
        { text: '◀️ Back to Voice', callback_data: `${VOC_PREFIX}dash` },
      ],
    ],
  }
}

function buildVoiceTestKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '▶️ Test Current Settings', callback_data: `${VOC_PREFIX}runtest:current` },
      ],
      [
        { text: '🇺🇸 Test English', callback_data: `${VOC_PREFIX}runtest:en` },
        { text: '🇪🇹 Test Amharic', callback_data: `${VOC_PREFIX}runtest:am` },
      ],
      [
        { text: '🌐 Test Bilingual', callback_data: `${VOC_PREFIX}runtest:bilingual` },
        { text: '✍️ Speak Custom Text', callback_data: `${VOC_PREFIX}custom` },
      ],
      [
        { text: '◀️ Back to Voice', callback_data: `${VOC_PREFIX}dash` },
      ],
    ],
  }
}

function buildVoiceCustomCancelKeyboard() {
  return {
    inline_keyboard: [
      [{ text: '❌ Cancel', callback_data: `${VOC_PREFIX}cancel` }],
    ],
  }
}

module.exports = {
  VOC_PREFIX,
  ENGLISH_VOICE_OPTIONS,
  AMHARIC_VOICE_OPTIONS,
  SPEED_OPTIONS,
  buildVoiceDashboardKeyboard,
  buildVoiceAutoKeyboard,
  buildVoiceTestKeyboard,
  buildVoiceCustomCancelKeyboard,
}
