const { DateTime } = require('luxon')

const DEFAULT_TIMEZONE = 'Africa/Addis_Ababa'

function isValidTimezone(timezone) {
  if (typeof timezone !== 'string' || !timezone.trim()) return false
  return DateTime.now().setZone(timezone.trim()).isValid
}

/**
 * Parses a local date/time input in the given IANA timezone and converts it to UTC.
 * Supports Date instances, ISO strings, "YYYY-MM-DD HH:mm", "YYYY-MM-DD HH:mm:ss", or "YYYY-MM-DD".
 */
function parseLocalDateTimeToUtc(input, timezone = DEFAULT_TIMEZONE) {
  const zone = isValidTimezone(timezone) ? timezone.trim() : null
  if (!zone) {
    return { valid: false, error: `Invalid timezone: ${timezone}` }
  }

  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) {
      return { valid: false, error: 'Invalid Date object.' }
    }
    const dt = DateTime.fromJSDate(input, { zone: 'utc' }).setZone(zone)
    return { valid: true, utcDate: input, localDateTime: dt }
  }

  if (typeof input !== 'string' || !input.trim()) {
    return { valid: false, error: 'Date/time input must be a non-empty string or Date.' }
  }

  const raw = input.trim()
  let dt = DateTime.fromISO(raw, { zone })

  if (!dt.isValid) {
    const formats = ['yyyy-MM-dd HH:mm', 'yyyy-MM-dd HH:mm:ss', 'yyyy-MM-dd H:mm']
    for (const fmt of formats) {
      dt = DateTime.fromFormat(raw, fmt, { zone })
      if (dt.isValid) break
    }
  }

  if (!dt.isValid) {
    return { valid: false, error: `Invalid date/time value: "${raw}".` }
  }

  return {
    valid: true,
    utcDate: dt.toUTC().toJSDate(),
    localDateTime: dt,
  }
}

function toLocalDateTime(utcDate, timezone = DEFAULT_TIMEZONE) {
  const d = utcDate instanceof Date ? utcDate : new Date(utcDate)
  return DateTime.fromJSDate(d, { zone: 'utc' }).setZone(timezone)
}

function formatUtcToLocal(utcDate, timezone = DEFAULT_TIMEZONE, format = 'yyyy-MM-dd HH:mm') {
  const dt = toLocalDateTime(utcDate, timezone)
  return dt.isValid ? dt.toFormat(format) : ''
}

function getLocalDayRangeUtc(dateInput, timezone = DEFAULT_TIMEZONE) {
  const parsed = dateInput instanceof DateTime
    ? { valid: dateInput.isValid, localDateTime: dateInput.setZone(timezone) }
    : parseLocalDateTimeToUtc(dateInput, timezone)

  if (!parsed.valid) {
    return { valid: false, error: parsed.error }
  }

  const localDay = parsed.localDateTime.startOf('day')
  const localEnd = localDay.endOf('day')

  return {
    valid: true,
    localDateStr: localDay.toFormat('yyyy-MM-dd'),
    localDay,
    startUtc: localDay.toUTC().toJSDate(),
    endUtc: localEnd.toUTC().toJSDate(),
  }
}

function getLocalWeekRangeUtc(referenceDate = new Date(), timezone = DEFAULT_TIMEZONE) {
  const parsed = parseLocalDateTimeToUtc(referenceDate, timezone)
  if (!parsed.valid) {
    return { valid: false, error: parsed.error }
  }

  // Luxon startOf('week') uses ISO week (Monday 00:00 -> Sunday 23:59:59.999)
  const weekStart = parsed.localDateTime.startOf('week')
  const weekEnd = parsed.localDateTime.endOf('week')

  return {
    valid: true,
    weekStartStr: weekStart.toFormat('yyyy-MM-dd'),
    weekEndStr: weekEnd.toFormat('yyyy-MM-dd'),
    startUtc: weekStart.toUTC().toJSDate(),
    endUtc: weekEnd.toUTC().toJSDate(),
  }
}

function getTodayLocalDateStr(timezone = DEFAULT_TIMEZONE) {
  return DateTime.now().setZone(timezone).toFormat('yyyy-MM-dd')
}

module.exports = {
  DEFAULT_TIMEZONE,
  isValidTimezone,
  parseLocalDateTimeToUtc,
  toLocalDateTime,
  formatUtcToLocal,
  getLocalDayRangeUtc,
  getLocalWeekRangeUtc,
  getTodayLocalDateStr,
}
