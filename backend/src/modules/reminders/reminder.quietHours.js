const { DateTime } = require('luxon')
const { DEFAULT_TIMEZONE } = require('../assistant/utils/timezone')

function parseHhMm(str) {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(str || '').trim())
  if (!match) return null
  return { hour: parseInt(match[1], 10), minute: parseInt(match[2], 10) }
}

function isValidQuietHoursTime(str) {
  return parseHhMm(str) !== null
}

/**
 * Checks whether utcDate falls within [quietHoursStart, quietHoursEnd) in the user's timezone.
 * Supports intervals that cross midnight (e.g., 22:00 -> 07:00) and same-day intervals (e.g., 13:00 -> 15:00).
 */
function isInQuietHours(utcDate, settings = {}) {
  if (!settings || !settings.quietHoursEnabled) return false

  const start = parseHhMm(settings.quietHoursStart || '22:00')
  const end = parseHhMm(settings.quietHoursEnd || '07:00')
  if (!start || !end) return false

  const tz = settings.timezone || DEFAULT_TIMEZONE
  const localDt = DateTime.fromJSDate(new Date(utcDate), { zone: 'utc' }).setZone(tz)
  const currentMins = localDt.hour * 60 + localDt.minute
  const startMins = start.hour * 60 + start.minute
  const endMins = end.hour * 60 + end.minute

  if (startMins === endMins) return false

  if (startMins > endMins) {
    // Crosses midnight (e.g., 22:00 -> 07:00)
    return currentMins >= startMins || currentMins < endMins
  }

  // Same-day window (e.g., 13:00 -> 15:00)
  return currentMins >= startMins && currentMins < endMins
}

function getNextPermittedDeliveryTime(utcDate, settings = {}) {
  const tz = settings.timezone || DEFAULT_TIMEZONE
  const start = parseHhMm(settings.quietHoursStart || '22:00')
  const end = parseHhMm(settings.quietHoursEnd || '07:00')
  if (!start || !end) return new Date(utcDate)

  const localDt = DateTime.fromJSDate(new Date(utcDate), { zone: 'utc' }).setZone(tz)
  const currentMins = localDt.hour * 60 + localDt.minute
  const startMins = start.hour * 60 + start.minute
  const endMins = end.hour * 60 + end.minute

  let endDt = localDt.set({ hour: end.hour, minute: end.minute, second: 0, millisecond: 0 })
  if (startMins > endMins && currentMins >= startMins) {
    // Currently after 22:00 -> next permitted time is 07:00 tomorrow
    endDt = endDt.plus({ days: 1 })
  }

  return endDt.toUTC().toJSDate()
}

function shouldDeferForQuietHours(reminder, settings, utcDate = new Date()) {
  if (!settings || !settings.quietHoursEnabled) {
    return { defer: false }
  }
  if (!isInQuietHours(utcDate, settings)) {
    return { defer: false }
  }

  // Only bypass if the user explicitly configured quietHoursBypassImportant AND reminder is important
  if (reminder?.priority === 'important' && settings.quietHoursBypassImportant === true) {
    return { defer: false, bypassed: true }
  }

  return {
    defer: true,
    deferUntil: getNextPermittedDeliveryTime(utcDate, settings),
  }
}

module.exports = {
  isValidQuietHoursTime,
  isInQuietHours,
  getNextPermittedDeliveryTime,
  shouldDeferForQuietHours,
}
