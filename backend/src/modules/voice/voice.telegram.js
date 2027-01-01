const crypto = require('crypto')
const mongoose = require('mongoose')
const config = require('../../infrastructure/config')
const {
  sendTelegramMessage,
  sendTelegramVoice,
  editTelegramMessage,
  answerTelegramCallbackQuery,
  escapeTelegramHtml,
} = require('../../infrastructure/telegram/telegramBot.service')
const { authorizeAssistantAccess } = require('../assistant/assistant.middleware')
const { getOrCreateAssistantSettings, updateAssistantSettings } = require('../assistant/assistant.repository')
const ReminderJob = require('../reminders/reminderJob.model')
const { synthesizeSpeech } = require('./voice.service')
const {
  VOC_PREFIX,
  ENGLISH_VOICE_OPTIONS,
  AMHARIC_VOICE_OPTIONS,
  SPEED_OPTIONS,
  buildVoiceDashboardKeyboard,
  buildVoiceAutoKeyboard,
  buildVoiceTestKeyboard,
  buildVoiceCustomCancelKeyboard,
} = require('./voice.keyboard')

const VOICE_SESSION_TTL_MS = 5 * 60 * 1000
const voiceSessions = new Map()

function setVoiceSession(userId, data) {
  voiceSessions.set(String(userId), {
    ...data,
    expiresAt: Date.now() + VOICE_SESSION_TTL_MS,
  })
}

function getVoiceSession(userId) {
  const key = String(userId)
  const session = voiceSessions.get(key)
  if (!session) return null
  if (session.expiresAt <= Date.now()) {
    voiceSessions.delete(key)
    return null
  }
  return session
}

function clearVoiceSession(userId) {
  voiceSessions.delete(String(userId))
}

function getVoiceSampleText(language, userId = '') {
  const nameLabel = userId ? `ID ${userId}` : 'Portfolio Assistant'
  if (language === 'am') {
    return 'ሰላም። የግል ረዳትዎ ዛሬ በ 10:00 AM ላይ ያለውን ስብሰባ እና ተግባራት ለማሳወቅ ዝግጁ ነው።'
  }
  if (language === 'bilingual') {
    return `Good morning, ${nameLabel}. የዛሬ ስብሰባ 10:00 AM ላይ በ Africa/Addis_Ababa ሰዓት ይጀምራል።`
  }
  return 'Good morning. Your Personal AI Assistant voice delivery is active for schedules, tasks, and daily briefings at 10:00 AM.'
}

function formatVoiceDashboardMessage(settings = {}, { pendingVoiceJobs = null } = {}) {
  const mode = settings.voiceAnnouncementLanguage || settings.voiceLanguage || 'en'
  const enId = settings.voiceEnglishId || 'en-US-AriaNeural'
  const amId = settings.voiceAmharicId || 'am-ET-MekdesNeural'
  const speed = Number(settings.voiceSpeed) || 1.0

  const modeLabel = mode === 'bilingual'
    ? 'Bilingual (English + Amharic, no translation)'
    : (mode === 'am' ? 'Amharic (am-ET)' : 'English (en-US)')

  return [
    '<b>🎙️ VOICE ASSISTANT (FREE EDGE TTS)</b>',
    '',
    `<b>Voice Delivery:</b> ${settings.voiceEnabled ? 'Enabled ✅' : 'Disabled (Text Only)'}`,
    `<b>Announcement Language:</b> ${escapeTelegramHtml(modeLabel)}`,
    `<b>English Voice:</b> ${escapeTelegramHtml(enId)}`,
    `<b>Amharic Voice:</b> ${escapeTelegramHtml(amId)}`,
    `<b>Speech Speed:</b> ${escapeTelegramHtml(String(speed))}x`,
    '',
    '<b>Automatic Announcements:</b>',
    `• Morning Briefing: ${settings.voiceDeliveryMorningBriefing ? 'Voice ON' : 'Text Only'}`,
    `• Evening Report: ${settings.voiceDeliveryEveningReport ? 'Voice ON' : 'Text Only'}`,
    `• Custom / Schedule / Task Reminders: ${settings.voiceDeliveryReminders ? 'Voice ON' : 'Text Only'}`,
    pendingVoiceJobs !== null ? `• Pending Voice Jobs: ${pendingVoiceJobs}` : null,
    '',
    '<i>Note: Interactive /voice tests run on Render via Edge TTS (or via your Windows 11 worker when connected).</i>',
  ].filter(Boolean).join('\n')
}

function formatVoiceAutoMessage(settings = {}) {
  return [
    '<b>📢 AUTOMATIC VOICE ANNOUNCEMENTS</b>',
    '',
    `<b>Master Voice Switch:</b> ${settings.voiceEnabled ? 'Enabled ✅' : 'Disabled ⚠️ (enable on main Voice screen)'}`,
    '',
    `• <b>☀️ Morning Briefing:</b> ${settings.voiceDeliveryMorningBriefing ? 'Voice ON' : 'OFF (Text)'} (${settings.dailyBriefingEnabled ? 'Schedule Active' : 'Briefing Disabled'})`,
    `• <b>🌙 Evening Report:</b> ${settings.voiceDeliveryEveningReport ? 'Voice ON' : 'OFF (Text)'} (${settings.eveningReportEnabled ? 'Schedule Active' : 'Report Disabled'})`,
    `• <b>🔔 Reminders &amp; Deadlines:</b> ${settings.voiceDeliveryReminders ? 'Voice ON' : 'OFF (Text)'} (Custom, Schedule &amp; Task Deadlines)`,
    '',
    '<i>Bilingual messages preserve English &amp; Amharic phrases verbatim along with names, dates, times, and IDs.</i>',
  ].join('\n')
}

async function deliverMessage(chatId, messageId, text, replyMarkup) {
  if (messageId) {
    return editTelegramMessage(String(chatId), messageId, text, {
      ...(replyMarkup ? { replyMarkup } : {}),
    })
  }
  return sendTelegramMessage(text, {
    chatId: String(chatId),
    ...(replyMarkup ? { replyMarkup } : {}),
  })
}

async function getPendingVoiceJobCount(userId) {
  if (mongoose.connection?.readyState !== 1) return null
  try {
    return await ReminderJob.countDocuments({
      telegramUserId: String(userId),
      status: { $in: ['pending', 'retry_pending'] },
      deliveryChannel: 'voice',
    })
  } catch {
    return null
  }
}

async function showVoiceDashboard(userId, chatId, messageId) {
  const settings = (await getOrCreateAssistantSettings(userId)) || {}
  const pendingVoiceJobs = await getPendingVoiceJobCount(userId)
  const delivery = await deliverMessage(
    chatId,
    messageId,
    formatVoiceDashboardMessage(settings, { pendingVoiceJobs }),
    buildVoiceDashboardKeyboard(settings),
  )
  return { handled: true, authorized: true, valid: true, action: 'voice:dash', delivery }
}

async function deliverVoiceNote(telegramUserId, {
  text,
  language,
  voiceId,
  englishVoiceId,
  amharicVoiceId,
  speed,
  caption,
  replyMarkup,
  providerName,
  allowNodeFallback = config.nodeEnv !== 'test',
} = {}) {
  const auth = authorizeAssistantAccess({
    chat: { id: telegramUserId, type: 'private' },
    from: { id: telegramUserId },
  })
  if (!auth.authorized) {
    return {
      sent: false,
      confirmed: false,
      authorized: false,
      reason: auth.reason,
      message: auth.message,
    }
  }

  let synthesized
  try {
    synthesized = await synthesizeSpeech(auth.userId, {
      text,
      language,
      voiceId,
      englishVoiceId,
      amharicVoiceId,
      speed,
      providerName,
    })
  } catch (err) {
    const missingLocalPythonTts =
      err?.code === 'VOICE_PYTHON_MISSING' || err?.code === 'VOICE_PACKAGE_MISSING'
    if (allowNodeFallback && !providerName && missingLocalPythonTts) {
      synthesized = await synthesizeSpeech(auth.userId, {
        text,
        language,
        voiceId,
        englishVoiceId,
        amharicVoiceId,
        speed,
        providerName: 'edge_tts_node',
      })
    } else {
      throw err
    }
  }

  const delivery = await sendTelegramVoice({
    chatId: auth.userId,
    audioBuffer: synthesized.audioBuffer,
    filename: synthesized.filename,
    mimeType: synthesized.mimeType,
    caption,
    replyMarkup,
  })

  if (!delivery || !delivery.sent || delivery.confirmed === false) {
    return {
      ...delivery,
      sent: false,
      confirmed: false,
      authorized: true,
      language: synthesized.language,
      voiceId: synthesized.voiceId,
      cached: synthesized.cached,
    }
  }

  return {
    ...delivery,
    sent: true,
    confirmed: true,
    authorized: true,
    language: synthesized.language,
    voiceId: synthesized.voiceId,
    cached: synthesized.cached,
  }
}

async function enqueueVoiceTestJob({ userId, text, language, caption }) {
  const now = new Date()
  const executionKey = `voice_test:${String(userId)}:${now.getTime()}:${crypto.randomBytes(4).toString('hex')}`
  const doc = await ReminderJob.create({
    jobKind: 'voice_test',
    reminderId: null,
    telegramUserId: String(userId),
    executionKey,
    scheduledFor: now,
    runAt: now,
    status: 'pending',
    deliveryChannel: 'voice',
    maxAttempts: 2,
    voiceTest: {
      text,
      language,
      caption,
    },
  })
  return typeof doc.toObject === 'function' ? doc.toObject() : doc
}

async function sendTestVoiceSample({ userId, chatId, targetLanguage = null, customText = null }) {
  const settings = (await getOrCreateAssistantSettings(userId)) || {}
  const language = targetLanguage || settings.voiceAnnouncementLanguage || settings.voiceLanguage || 'en'
  const text = customText || getVoiceSampleText(language)
  const caption = `<b>🔊 Voice Test</b> (${escapeTelegramHtml(language)})`

  try {
    const voiceDelivery = await deliverVoiceNote(userId, {
      text,
      language,
      englishVoiceId: settings.voiceEnglishId,
      amharicVoiceId: settings.voiceAmharicId,
      speed: settings.voiceSpeed,
      caption,
    })

    if (voiceDelivery.sent && voiceDelivery.confirmed) {
      return { handled: true, delivered: true, channel: 'voice', delivery: voiceDelivery }
    }

    const reason = escapeTelegramHtml(String(voiceDelivery.reason || 'Telegram did not confirm voice delivery').slice(0, 140))
    const fallbackDelivery = await sendTelegramMessage(
      `<b>⚠️ Voice Test Fallback</b>\n\nTelegram could not confirm <code>sendVoice</code> (${reason}). Pending voice jobs remain safe and text notifications stay active.`,
      { chatId: String(chatId), replyMarkup: buildVoiceTestKeyboard() },
    )
    return { handled: true, delivered: false, channel: 'text_fallback', delivery: fallbackDelivery }
  } catch (err) {
    const safeCode = escapeTelegramHtml(String(err?.code || 'VOICE_UNAVAILABLE'))
    const localTtsMissing = err?.code === 'VOICE_PACKAGE_MISSING' || err?.code === 'VOICE_PYTHON_MISSING'
    if (localTtsMissing && mongoose.connection?.readyState === 1) {
      try {
        const queuedJob = await enqueueVoiceTestJob({ userId, text, language, caption })
        const queuedDelivery = await sendTelegramMessage(
          `<b>⏳ Voice Test Queued for Windows 11 Worker</b>\n\nRender does not run Python Edge TTS locally, so your <b>${escapeTelegramHtml(language)}</b> voice sample was queued.\n\n• If your Windows 11 Voice Worker (<code>.\\windows-worker\\start-worker.ps1</code>) is running, you will receive the voice note within ~5–10 seconds.\n• Otherwise, it remains pending until your worker comes online.`,
          { chatId: String(chatId), replyMarkup: buildVoiceTestKeyboard() },
        )
        return {
          handled: true,
          delivered: false,
          queued: true,
          channel: 'queued_worker',
          jobId: String(queuedJob._id),
          errorCode: err?.code,
          delivery: queuedDelivery,
        }
      } catch {
        // Fall through to text notice if queuing fails
      }
    }

    const fallbackDelivery = await sendTelegramMessage(
      `<b>⚠️ Voice Synthesis Unavailable Here (${safeCode})</b>\n\nEdge TTS requires Python + <code>edge-tts</code> (provided by your Windows 11 Voice Worker). Your settings are saved, queued voice jobs remain pending until your worker processes them, and text fallback remains active.`,
      { chatId: String(chatId), replyMarkup: buildVoiceTestKeyboard() },
    )
    return { handled: true, delivered: false, channel: 'text_fallback', errorCode: err?.code, delivery: fallbackDelivery }
  }
}

async function handleVoiceCommand({ command, userId, chatId }) {
  clearVoiceSession(userId)
  if (command !== '/voice') {
    return { handled: false, reason: 'unknown_voice_command' }
  }
  return showVoiceDashboard(userId, chatId, null)
}

async function handleVoiceCallback({ actionData, userId, chatId, messageId, callbackQueryId }) {
  if (actionData === 'ast:voice' || actionData === `${VOC_PREFIX}dash`) {
    clearVoiceSession(userId)
    const res = await showVoiceDashboard(userId, chatId, messageId)
    await answerTelegramCallbackQuery(callbackQueryId)
    return res
  }

  if (actionData === `${VOC_PREFIX}cancel`) {
    clearVoiceSession(userId)
    const res = await showVoiceDashboard(userId, chatId, messageId)
    await answerTelegramCallbackQuery(callbackQueryId, { text: 'Cancelled.' })
    return res
  }

  if (actionData === `${VOC_PREFIX}auto`) {
    const settings = (await getOrCreateAssistantSettings(userId)) || {}
    const delivery = await deliverMessage(chatId, messageId, formatVoiceAutoMessage(settings), buildVoiceAutoKeyboard(settings))
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData, delivery }
  }

  if (actionData === `${VOC_PREFIX}test`) {
    const settings = (await getOrCreateAssistantSettings(userId)) || {}
    const lang = settings.voiceAnnouncementLanguage || settings.voiceLanguage || 'en'
    const delivery = await deliverMessage(
      chatId,
      messageId,
      `<b>🔊 TEST VOICE DELIVERY</b>\n\n<b>Active Mode:</b> ${escapeTelegramHtml(lang)}\n<b>Speed:</b> ${escapeTelegramHtml(String(settings.voiceSpeed || 1))}x\n\nChoose a sample or send custom text (English, Amharic, or Bilingual — never translated):`,
      buildVoiceTestKeyboard(),
    )
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData, delivery }
  }

  if (actionData === `${VOC_PREFIX}custom`) {
    setVoiceSession(userId, { step: 'custom_text' })
    const delivery = await deliverMessage(
      chatId,
      messageId,
      '<b>✍️ Speak Custom Text</b>\n\nSend the exact English, Amharic, or bilingual message you want to hear (no translation will be applied):',
      buildVoiceCustomCancelKeyboard(),
    )
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData, delivery }
  }

  if (actionData.startsWith(`${VOC_PREFIX}runtest:`)) {
    const mode = actionData.slice(`${VOC_PREFIX}runtest:`.length)
    const targetLang = mode === 'current' ? null : (['en', 'am', 'bilingual'].includes(mode) ? mode : 'en')
    const res = await sendTestVoiceSample({ userId, chatId, targetLanguage: targetLang })
    await answerTelegramCallbackQuery(callbackQueryId, {
      text: res.delivered
        ? 'Voice sample sent.'
        : (res.queued ? 'Voice test queued for Windows worker.' : 'Fallback notice sent.'),
    })
    return { handled: true, authorized: true, valid: true, action: actionData, ...res }
  }

  if (actionData === `${VOC_PREFIX}tog:master`) {
    const cur = (await getOrCreateAssistantSettings(userId)) || {}
    await updateAssistantSettings(userId, { voiceEnabled: !cur.voiceEnabled })
    const res = await showVoiceDashboard(userId, chatId, messageId)
    await answerTelegramCallbackQuery(callbackQueryId, {
      text: !cur.voiceEnabled ? 'Voice delivery enabled.' : 'Voice delivery disabled.',
    })
    return { ...res, action: actionData }
  }

  if (actionData.startsWith(`${VOC_PREFIX}lang:`)) {
    const lang = actionData.slice(`${VOC_PREFIX}lang:`.length)
    if (['en', 'am', 'bilingual'].includes(lang)) {
      const updates = {
        voiceAnnouncementLanguage: lang,
        ...(lang === 'en' || lang === 'am' ? { voiceLanguage: lang } : {}),
      }
      await updateAssistantSettings(userId, updates)
    }
    const res = await showVoiceDashboard(userId, chatId, messageId)
    await answerTelegramCallbackQuery(callbackQueryId, { text: `Language set to ${lang}.` })
    return { ...res, action: actionData }
  }

  if (actionData.startsWith(`${VOC_PREFIX}en:`)) {
    const key = actionData.slice(`${VOC_PREFIX}en:`.length)
    const opt = ENGLISH_VOICE_OPTIONS[key]
    if (opt) {
      await updateAssistantSettings(userId, { voiceEnglishId: opt.id })
    }
    const res = await showVoiceDashboard(userId, chatId, messageId)
    await answerTelegramCallbackQuery(callbackQueryId, { text: opt ? `English voice: ${opt.id}` : 'Updated.' })
    return { ...res, action: actionData }
  }

  if (actionData.startsWith(`${VOC_PREFIX}am:`)) {
    const key = actionData.slice(`${VOC_PREFIX}am:`.length)
    const opt = AMHARIC_VOICE_OPTIONS[key]
    if (opt) {
      await updateAssistantSettings(userId, { voiceAmharicId: opt.id })
    }
    const res = await showVoiceDashboard(userId, chatId, messageId)
    await answerTelegramCallbackQuery(callbackQueryId, { text: opt ? `Amharic voice: ${opt.id}` : 'Updated.' })
    return { ...res, action: actionData }
  }

  if (actionData.startsWith(`${VOC_PREFIX}spd:`)) {
    const rawSpeed = Number(actionData.slice(`${VOC_PREFIX}spd:`.length))
    const valid = SPEED_OPTIONS.some((s) => Math.abs(s.value - rawSpeed) < 0.02)
    if (valid) {
      await updateAssistantSettings(userId, { voiceSpeed: rawSpeed })
    }
    const res = await showVoiceDashboard(userId, chatId, messageId)
    await answerTelegramCallbackQuery(callbackQueryId, { text: `Speed: ${rawSpeed}x` })
    return { ...res, action: actionData }
  }

  if (
    actionData === `${VOC_PREFIX}tog:morning` ||
    actionData === `${VOC_PREFIX}tog:evening` ||
    actionData === `${VOC_PREFIX}tog:reminders` ||
    actionData === `${VOC_PREFIX}auto:enable_all` ||
    actionData === `${VOC_PREFIX}auto:disable_all`
  ) {
    const cur = (await getOrCreateAssistantSettings(userId)) || {}
    let updates = {}
    if (actionData.endsWith(':morning')) updates = { voiceDeliveryMorningBriefing: !cur.voiceDeliveryMorningBriefing }
    else if (actionData.endsWith(':evening')) updates = { voiceDeliveryEveningReport: !cur.voiceDeliveryEveningReport }
    else if (actionData.endsWith(':reminders')) updates = { voiceDeliveryReminders: !cur.voiceDeliveryReminders }
    else if (actionData.endsWith(':enable_all')) {
      updates = {
        voiceEnabled: true,
        voiceDeliveryMorningBriefing: true,
        voiceDeliveryEveningReport: true,
        voiceDeliveryReminders: true,
      }
    } else {
      updates = {
        voiceDeliveryMorningBriefing: false,
        voiceDeliveryEveningReport: false,
        voiceDeliveryReminders: false,
      }
    }
    const updated = (await updateAssistantSettings(userId, updates)) || { ...cur, ...updates }
    const delivery = await deliverMessage(chatId, messageId, formatVoiceAutoMessage(updated), buildVoiceAutoKeyboard(updated))
    await answerTelegramCallbackQuery(callbackQueryId, { text: 'Announcement settings updated.' })
    return { handled: true, authorized: true, valid: true, action: actionData, delivery }
  }

  await answerTelegramCallbackQuery(callbackQueryId, { text: 'Unsupported voice action.' })
  return { handled: true, authorized: true, valid: false, action: actionData }
}

async function handleVoiceTextInput({ text, userId, chatId }) {
  const session = getVoiceSession(userId)
  if (!session || session.step !== 'custom_text') {
    return { handled: false }
  }

  clearVoiceSession(userId)
  const trimmed = String(text || '').trim()
  if (!trimmed) {
    const delivery = await sendTelegramMessage('Text cannot be empty. Tap Voice Assistant -> Test Voice to retry.', {
      chatId: String(chatId),
      replyMarkup: buildVoiceTestKeyboard(),
    })
    return { handled: true, valid: false, delivery }
  }

  const res = await sendTestVoiceSample({ userId, chatId, customText: trimmed })
  return { handled: true, valid: true, ...res }
}

module.exports = {
  deliverVoiceNote,
  sendTestVoiceSample,
  handleVoiceCommand,
  handleVoiceCallback,
  handleVoiceTextInput,
  clearVoiceSession,
  getVoiceSampleText,
  formatVoiceDashboardMessage,
  formatVoiceAutoMessage,
}
