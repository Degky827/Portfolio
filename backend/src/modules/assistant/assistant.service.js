const mongoose = require('mongoose')
const config = require('../../infrastructure/config')
const { escapeTelegramHtml } = require('../../infrastructure/telegram/telegramBot.service')
const { ASSISTANT_PHASE, COMING_SOON_MESSAGE } = require('./assistant.config')
const { getAssistantSummary, getOrCreateAssistantSettings } = require('./assistant.repository')

function formatUptime(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  const hours = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  return `${hours}h ${mins}m ${secs}s`
}

function buildWelcomeMessage(firstName = '') {
  const greeting = firstName
    ? `Welcome back, ${escapeTelegramHtml(firstName)}!`
    : 'Welcome back!'

  return [
    '<b>PERSONAL AI ASSISTANT</b>',
    '',
    greeting,
    '',
    'Your personal assistant is ready.',
    '',
    'Manage your daily activities, schedules and personal productivity directly through Telegram.',
    '',
    '<b>Available services:</b>',
    '• Schedule Management',
    '• Task Management',
    '• Reminders',
    '• Voice Assistant',
  ].join('\n')
}

function buildHelpMessage() {
  return [
    '<b>Personal AI Assistant — Help</b>',
    '',
    '<b>Assistant &amp; Menu Commands:</b>',
    '/assistant — Open Personal AI Assistant',
    '/assistant_help — Show assistant-specific help',
    '/assistant_status — Display assistant integration status',
    '/assistant_back — Return to the Portfolio Desk',
    '',
    '<b>Schedule &amp; Task Commands:</b>',
    '/today — Today\'s schedule (Africa/Addis_Ababa)',
    '/week — This week\'s schedule',
    '/tasks — View all personal tasks',
    '/pending — View pending tasks',
    '/completed — View completed tasks',
    '',
    '<b>Reminders &amp; Voice Commands:</b>',
    '/reminders — Open reminder dashboard',
    '/upcoming — View upcoming reminders',
    '/remind — Create a custom reminder',
    '/reminder_settings — Configure reminders &amp; daily briefings',
    '/voice — Voice Assistant &amp; automatic audio announcements',
    '',
    '<b>Navigation:</b>',
    'Use the inline buttons below any assistant message to switch between Schedule, Tasks, Reminders, Voice Assistant, Settings, or return to the Portfolio Desk.',
  ].join('\n')
}

async function buildStatusMessage(telegramUserId) {
  const dbReady = mongoose.connection?.readyState === 1
  const transportMode = config.nodeEnv === 'production' && config.telegramWebhookSecret
    ? 'Webhook'
    : 'Polling / Webhook Hybrid'

  let summary = { dbConnected: dbReady, activityCount: 0, settings: null }
  if (telegramUserId && dbReady) {
    try {
      summary = await getAssistantSummary(telegramUserId)
    } catch {
      // Keep status resilient if summary lookup fails
    }
  }

  return [
    '<b>Personal AI Assistant — Status</b>',
    '',
    '<b>Module State:</b> Operational',
    `<b>Phase:</b> ${escapeTelegramHtml(ASSISTANT_PHASE)}`,
    '<b>Authorization:</b> Verified Private Owner',
    `<b>Transport:</b> ${escapeTelegramHtml(transportMode)}`,
    `<b>Database:</b> ${dbReady ? 'Connected' : 'Disconnected'}`,
    dbReady ? `<b>Logged Operations:</b> ${summary.activityCount}` : null,
    summary.settings ? `<b>Timezone:</b> ${escapeTelegramHtml(summary.settings.timezone)}` : null,
    `<b>Backend Uptime:</b> ${escapeTelegramHtml(formatUptime(process.uptime()))}`,
    `<b>Environment:</b> ${escapeTelegramHtml(config.nodeEnv || 'development')}`,
    `<b>Checked:</b> ${escapeTelegramHtml(new Date().toISOString())}`,
  ].filter(Boolean).join('\n')
}

async function buildSettingsMessage(telegramUserId) {
  let settings = null
  if (telegramUserId && mongoose.connection?.readyState === 1) {
    try {
      settings = await getOrCreateAssistantSettings(telegramUserId)
    } catch {
      // Fallback to static preview if DB is unavailable
    }
  }

  if (!settings) {
    return [
      '<b>⚙️ Settings</b>',
      '',
      COMING_SOON_MESSAGE,
    ].join('\n')
  }

  return [
    '<b>⚙️ Assistant Settings</b>',
    '',
    `<b>Timezone:</b> ${escapeTelegramHtml(settings.timezone)}`,
    `<b>Language:</b> ${escapeTelegramHtml(settings.language)}`,
    `<b>Notifications:</b> ${settings.notificationsEnabled ? 'Enabled' : 'Disabled'}`,
    `<b>Daily Briefing:</b> ${settings.dailyBriefingEnabled ? 'Enabled' : 'Disabled'}`,
    `<b>Voice Assistant:</b> ${settings.voiceEnabled ? 'Enabled' : 'Disabled'} (${escapeTelegramHtml(settings.voiceAnnouncementLanguage || settings.voiceLanguage || 'en')})`,
    '',
    '<i>Interactive preference editing is coming in the next development phase.</i>',
  ].join('\n')
}

function buildSectionPlaceholderMessage(sectionTitle) {
  return [
    `<b>${escapeTelegramHtml(sectionTitle)}</b>`,
    '',
    COMING_SOON_MESSAGE,
  ].join('\n')
}

function buildPortfolioDeskMessage() {
  return [
    "<b>Desalegn's Portfolio Desk</b>",
    '',
    'You are back in the Portfolio Bot main interface.',
    '',
    '<b>Portfolio Commands:</b>',
    '/status — Portfolio website &amp; server health',
    '/health — Detailed system &amp; database check',
    '/visitors — Public portfolio visitor analytics',
    '/admin — Administrator login instructions',
    '/assistant — Open Personal AI Assistant',
    '/help — View all bot commands',
  ].join('\n')
}

function buildInvalidCallbackMessage() {
  return [
    '<b>Action Unavailable</b>',
    '',
    'This button action is invalid or no longer supported. Use /assistant to reopen the main menu.',
  ].join('\n')
}

module.exports = {
  buildWelcomeMessage,
  buildHelpMessage,
  buildStatusMessage,
  buildSettingsMessage,
  buildSectionPlaceholderMessage,
  buildPortfolioDeskMessage,
  buildInvalidCallbackMessage,
}
