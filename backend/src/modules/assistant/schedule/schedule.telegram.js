const { DateTime } = require('luxon')
const {
  sendTelegramMessage,
  editTelegramMessage,
  answerTelegramCallbackQuery,
  escapeTelegramHtml,
} = require('../../../infrastructure/telegram/telegramBot.service')
const { DEFAULT_TIMEZONE, parseLocalDateTimeToUtc, toLocalDateTime } = require('../utils/timezone')
const scheduleService = require('./schedule.service')
const {
  getSession,
  hydrateSession,
  setSession,
  clearSession,
  acquireSubmissionLock,
  releaseSubmissionLock,
} = require('./schedule.session')
const {
  SCH_PREFIX,
  buildDashboardKeyboard,
  buildBackToDashboardKeyboard,
  buildWizardStepKeyboard,
  buildRecurrenceKeyboard,
  buildConfirmKeyboard,
  buildAllSchedulesKeyboard,
  buildScheduleDetailKeyboard,
  buildEditScopeKeyboard,
  buildEditFieldKeyboard,
  buildDeleteConfirmKeyboard,
} = require('./schedule.keyboard')
const {
  formatDashboardMessage,
  formatTodayMessage,
  formatWeekMessage,
  formatScheduleListMessage,
  formatScheduleDetailMessage,
  formatDraftReviewMessage,
} = require('./schedule.formatter')

const PAGE_SIZE = 5

function parseUserDateInput(raw, tz = DEFAULT_TIMEZONE) {
  const input = String(raw || '').trim()
  if (!input) return { valid: false, error: 'Please enter a date (e.g. 2026-12-31 or 31 December 2026).' }

  const lower = input.toLowerCase()
  if (lower === 'today') {
    const dt = DateTime.now().setZone(tz).startOf('day')
    return { valid: true, dateStr: dt.toFormat('yyyy-MM-dd'), dt }
  }
  if (lower === 'tomorrow') {
    const dt = DateTime.now().setZone(tz).plus({ days: 1 }).startOf('day')
    return { valid: true, dateStr: dt.toFormat('yyyy-MM-dd'), dt }
  }

  let dt = DateTime.fromISO(input, { zone: tz })
  if (!dt.isValid) {
    const formats = ['d MMMM yyyy', 'd MMM yyyy', 'MMMM d yyyy', 'MMM d yyyy', 'yyyy/MM/dd']
    for (const fmt of formats) {
      dt = DateTime.fromFormat(input, fmt, { zone: tz })
      if (dt.isValid) break
    }
  }

  if (!dt.isValid) {
    return { valid: false, error: `Invalid date "${input}". Try e.g. 2026-12-31 or 31 December 2026.` }
  }

  return { valid: true, dateStr: dt.toFormat('yyyy-MM-dd'), dt: dt.startOf('day') }
}

function parseUserTimeInput(raw, tz = DEFAULT_TIMEZONE) {
  const input = String(raw || '').trim().toUpperCase().replace(/\s+/g, ' ')
  if (!input) return { valid: false, error: 'Please enter a time (e.g. 10:00 AM or 14:30).' }

  const formats = ['h:mm a', 'h a', 'HH:mm', 'H:mm']
  let dt = null
  for (const fmt of formats) {
    const parsed = DateTime.fromFormat(input, fmt, { zone: tz })
    if (parsed.isValid) {
      dt = parsed
      break
    }
  }

  if (!dt || !dt.isValid) {
    return { valid: false, error: `Invalid time "${raw}". Try e.g. 10:00 AM, 2:30 PM, or 14:30.` }
  }

  return {
    valid: true,
    time24: dt.toFormat('HH:mm'),
    display: dt.toFormat('h:mm a'),
  }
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

async function showTodaySchedule(userId, chatId, messageId = null) {
  const data = await scheduleService.getTodaySchedules(userId, DEFAULT_TIMEZONE)
  const text = formatTodayMessage(data)
  const delivery = await deliverMessage(chatId, messageId, text, buildBackToDashboardKeyboard())
  return { handled: true, action: 'today', delivery }
}

async function showWeekSchedule(userId, chatId, messageId = null) {
  const data = await scheduleService.getThisWeekSchedules(userId, new Date(), DEFAULT_TIMEZONE)
  const text = formatWeekMessage(data)
  const delivery = await deliverMessage(chatId, messageId, text, buildBackToDashboardKeyboard())
  return { handled: true, action: 'week', delivery }
}

async function showAllSchedules(userId, chatId, messageId, { page = 1, recFilter = 'all' } = {}) {
  const filters = recFilter && recFilter !== 'all' ? { recurrenceType: recFilter, limit: 200 } : { limit: 200 }
  const all = await scheduleService.listSchedules(userId, filters)
  const total = all.length
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages)
  const slice = all.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const filterLabel = recFilter === 'all' ? 'All' : recFilter.charAt(0).toUpperCase() + recFilter.slice(1)
  const text = formatScheduleListMessage({ items: slice, page: safePage, totalPages, total, filterLabel })
  const kb = buildAllSchedulesKeyboard(slice, { page: safePage, totalPages, recFilter })
  const delivery = await deliverMessage(chatId, messageId, text, kb)
  return { handled: true, action: 'all', delivery }
}

function buildReviewAndConflicts(userId, draft, excludeScheduleId = null) {
  const startRes = parseLocalDateTimeToUtc(`${draft.dateStr} ${draft.startTime24}`, draft.timezone)
  const endRes = parseLocalDateTimeToUtc(`${draft.dateStr} ${draft.endTime24}`, draft.timezone)
  if (!startRes.valid || !endRes.valid) {
    return Promise.resolve([])
  }
  return scheduleService.detectScheduleConflicts(userId, {
    startAt: startRes.utcDate,
    endAt: endRes.utcDate,
    excludeScheduleId,
  })
}

async function promptReviewScreen(userId, chatId, messageId, session) {
  const conflicts = await buildReviewAndConflicts(userId, session.draft, session.targetScheduleId || null)
  const text = formatDraftReviewMessage(session.draft, {
    isEdit: session.mode === 'edit',
    conflicts,
  })
  const label = session.mode === 'edit' ? '✅ Save Changes' : '✅ Confirm & Save'
  return sendTelegramMessage(text, { chatId: String(chatId), replyMarkup: buildConfirmKeyboard(label) })
}

async function handleScheduleCommand({ command, userId, chatId }) {
  clearSession(userId)
  if (command === '/today') {
    return showTodaySchedule(userId, chatId, null)
  }
  if (command === '/week') {
    return showWeekSchedule(userId, chatId, null)
  }
  return { handled: false, reason: 'unknown_schedule_command' }
}

async function handleScheduleCallback({ actionData, userId, chatId, messageId, callbackQueryId }) {
  // Entry from main assistant menu ("My Schedule")
  if (actionData === 'ast:schedule' || actionData === `${SCH_PREFIX}dash`) {
    clearSession(userId)
    const delivery = await deliverMessage(chatId, messageId, formatDashboardMessage(), buildDashboardKeyboard())
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData, delivery }
  }

  if (actionData === `${SCH_PREFIX}cancel`) {
    clearSession(userId)
    const delivery = await deliverMessage(chatId, messageId, formatDashboardMessage(), buildDashboardKeyboard())
    await answerTelegramCallbackQuery(callbackQueryId, { text: 'Action cancelled.' })
    return { handled: true, authorized: true, valid: true, action: actionData, delivery }
  }

  if (actionData === `${SCH_PREFIX}today`) {
    const res = await showTodaySchedule(userId, chatId, messageId)
    await answerTelegramCallbackQuery(callbackQueryId)
    return { ...res, authorized: true, valid: true, action: actionData }
  }

  if (actionData === `${SCH_PREFIX}week`) {
    const res = await showWeekSchedule(userId, chatId, messageId)
    await answerTelegramCallbackQuery(callbackQueryId)
    return { ...res, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${SCH_PREFIX}all:`)) {
    const [, , , pageStr, recFilter] = actionData.split(':')
    const res = await showAllSchedules(userId, chatId, messageId, {
      page: parseInt(pageStr, 10) || 1,
      recFilter: recFilter || 'all',
    })
    await answerTelegramCallbackQuery(callbackQueryId)
    return { ...res, authorized: true, valid: true, action: actionData }
  }

  if (actionData === `${SCH_PREFIX}add`) {
    setSession(userId, {
      mode: 'add',
      step: 'title',
      draft: { timezone: DEFAULT_TIMEZONE, recurrenceType: 'none' },
    })
    const delivery = await deliverMessage(
      chatId,
      messageId,
      '<b>➕ Add New Schedule (Step 1/7)</b>\n\nEnter the <b>schedule title</b>:',
      buildWizardStepKeyboard(),
    )
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData, delivery }
  }

  if (actionData === `${SCH_PREFIX}search`) {
    setSession(userId, { mode: 'search', step: 'query', draft: {} })
    const delivery = await deliverMessage(
      chatId,
      messageId,
      '<b>🔍 Search Schedules</b>\n\nEnter a keyword to search by title:',
      buildWizardStepKeyboard(),
    )
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData, delivery }
  }

  if (actionData === `${SCH_PREFIX}fdate`) {
    setSession(userId, { mode: 'filter_date', step: 'date', draft: {} })
    const delivery = await deliverMessage(
      chatId,
      messageId,
      '<b>📆 Filter by Date</b>\n\nEnter a date in <b>Africa/Addis_Ababa</b> (e.g. <code>2026-12-31</code> or <code>today</code>):',
      buildWizardStepKeyboard(),
    )
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData, delivery }
  }

  if (actionData === `${SCH_PREFIX}skip`) {
    const { expired, session } = await hydrateSession(userId)
    if (expired || !session) {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Session expired. Please start again.', showAlert: true })
      await deliverMessage(chatId, messageId, formatDashboardMessage(), buildDashboardKeyboard())
      return { handled: true, authorized: true, valid: false, action: actionData }
    }

    if (session.mode === 'add' && session.step === 'description') {
      session.draft.description = ''
      session.step = 'date'
      setSession(userId, session)
      await deliverMessage(
        chatId,
        messageId,
        '<b>➕ Add New Schedule (Step 3/7)</b>\n\nEnter the <b>date</b> in Ethiopian time (e.g. <code>2026-12-31</code>, <code>31 December 2026</code>, or <code>today</code>):',
        buildWizardStepKeyboard(),
      )
    } else if (session.mode === 'add' && session.step === 'location') {
      session.draft.location = ''
      session.step = 'recurrence'
      setSession(userId, session)
      await deliverMessage(
        chatId,
        messageId,
        '<b>➕ Add New Schedule (Step 7/7)</b>\n\nSelect <b>recurrence</b>:',
        buildRecurrenceKeyboard(),
      )
    }
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${SCH_PREFIX}rec:`)) {
    const recType = actionData.split(':')[3]
    if (!['none', 'daily', 'weekly', 'monthly'].includes(recType)) {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Invalid recurrence type.' })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }

    const { expired, session } = await hydrateSession(userId)
    if (expired || !session) {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Session expired. Please start again.', showAlert: true })
      await deliverMessage(chatId, messageId, formatDashboardMessage(), buildDashboardKeyboard())
      return { handled: true, authorized: true, valid: false, action: actionData }
    }

    session.draft.recurrenceType = recType
    session.step = 'confirm'
    setSession(userId, session)

    const conflicts = await buildReviewAndConflicts(userId, session.draft, session.targetScheduleId || null)
    const text = formatDraftReviewMessage(session.draft, { isEdit: session.mode === 'edit', conflicts })
    const label = session.mode === 'edit' ? '✅ Save Changes' : '✅ Confirm & Save'
    await deliverMessage(chatId, messageId, text, buildConfirmKeyboard(label))
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData === `${SCH_PREFIX}confirm`) {
    const { expired, session } = await hydrateSession(userId)
    if (expired || !session || session.step !== 'confirm') {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Session expired or incomplete.', showAlert: true })
      await deliverMessage(chatId, messageId, formatDashboardMessage(), buildDashboardKeyboard())
      return { handled: true, authorized: true, valid: false, action: actionData }
    }

    if (!acquireSubmissionLock(userId)) {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Already saving, please wait...' })
      return { handled: true, authorized: true, valid: false, reason: 'duplicate_submission', action: actionData }
    }

    try {
      const d = session.draft
      const startTime = `${d.dateStr} ${d.startTime24}`
      const endTime = `${d.dateStr} ${d.endTime24}`
      const recurrence = { type: d.recurrenceType || 'none' }

      if (session.mode === 'add') {
        const result = await scheduleService.createSchedule(userId, {
          title: d.title,
          description: d.description || '',
          location: d.location || '',
          timezone: d.timezone || DEFAULT_TIMEZONE,
          startTime,
          endTime,
          recurrence,
        })
        clearSession(userId)
        const text = `✅ <b>Schedule Created!</b>\n\n${formatScheduleDetailMessage(result.schedule)}`
        const delivery = await deliverMessage(chatId, messageId, text, buildScheduleDetailKeyboard(result.schedule.id))
        await answerTelegramCallbackQuery(callbackQueryId, { text: 'Schedule saved!' })
        return { handled: true, authorized: true, valid: true, action: actionData, scheduleId: result.schedule.id, delivery }
      }

      if (session.mode === 'edit') {
        if (session.editScope === 'occ' && session.occurrenceDate) {
          await scheduleService.excludeOccurrence(userId, session.targetScheduleId, session.occurrenceDate)
          const created = await scheduleService.createSchedule(userId, {
            title: d.title,
            description: d.description || '',
            location: d.location || '',
            timezone: d.timezone || DEFAULT_TIMEZONE,
            startTime,
            endTime,
            recurrence: { type: 'none' },
          })
          clearSession(userId)
          const text = `✅ <b>Occurrence Updated!</b>\n\n${formatScheduleDetailMessage(created.schedule)}`
          const delivery = await deliverMessage(chatId, messageId, text, buildScheduleDetailKeyboard(created.schedule.id))
          await answerTelegramCallbackQuery(callbackQueryId, { text: 'Occurrence updated!' })
          return { handled: true, authorized: true, valid: true, action: actionData, scheduleId: created.schedule.id, delivery }
        }

        const updated = await scheduleService.updateSchedule(userId, session.targetScheduleId, {
          title: d.title,
          description: d.description || '',
          location: d.location || '',
          timezone: d.timezone || DEFAULT_TIMEZONE,
          startTime,
          endTime,
          recurrence,
        })
        clearSession(userId)
        const text = `✅ <b>Schedule Updated!</b>\n\n${formatScheduleDetailMessage(updated.schedule)}`
        const delivery = await deliverMessage(chatId, messageId, text, buildScheduleDetailKeyboard(updated.schedule.id))
        await answerTelegramCallbackQuery(callbackQueryId, { text: 'Schedule updated!' })
        return { handled: true, authorized: true, valid: true, action: actionData, scheduleId: updated.schedule.id, delivery }
      }
    } catch (err) {
      releaseSubmissionLock(userId)
      const msg = err.code === 'DUPLICATE_SCHEDULE'
        ? 'An identical schedule already exists for this time slot.'
        : (err.message || 'Could not save schedule.')
      await deliverMessage(chatId, messageId, `❌ <b>Save Failed</b>\n\n${escapeTelegramHtml(msg)}`, buildBackToDashboardKeyboard())
      await answerTelegramCallbackQuery(callbackQueryId, { text: msg.slice(0, 180), showAlert: true })
      clearSession(userId)
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
  }

  if (actionData.startsWith(`${SCH_PREFIX}view:`)) {
    const scheduleId = actionData.split(':')[3]
    try {
      const schedule = await scheduleService.getScheduleById(userId, scheduleId)
      const delivery = await deliverMessage(
        chatId,
        messageId,
        formatScheduleDetailMessage(schedule),
        buildScheduleDetailKeyboard(schedule.id),
      )
      await answerTelegramCallbackQuery(callbackQueryId)
      return { handled: true, authorized: true, valid: true, action: actionData, delivery }
    } catch {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Schedule not found.', showAlert: true })
      await deliverMessage(chatId, messageId, formatDashboardMessage(), buildDashboardKeyboard())
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
  }

  if (actionData.startsWith(`${SCH_PREFIX}edit:`)) {
    const scheduleId = actionData.split(':')[3]
    try {
      const schedule = await scheduleService.getScheduleById(userId, scheduleId)
      const isRecurring = schedule.recurrence?.type && schedule.recurrence.type !== 'none'
      if (isRecurring) {
        await deliverMessage(
          chatId,
          messageId,
          `<b>✏️ Edit Recurring Schedule</b>\n\n"${escapeTelegramHtml(schedule.title)}" is a recurring series. What would you like to edit?`,
          buildEditScopeKeyboard(schedule.id),
        )
      } else {
        await deliverMessage(
          chatId,
          messageId,
          `<b>✏️ Edit Schedule: ${escapeTelegramHtml(schedule.title)}</b>\n\nChoose a field to edit:`,
          buildEditFieldKeyboard(schedule.id, { allowRecurrence: true }),
        )
      }
      await answerTelegramCallbackQuery(callbackQueryId)
      return { handled: true, authorized: true, valid: true, action: actionData }
    } catch {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Schedule not found.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
  }

  if (actionData.startsWith(`${SCH_PREFIX}escope:`)) {
    const [, , , scheduleId, scope] = actionData.split(':')
    if (!['occ', 'series'].includes(scope)) {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Invalid edit scope.' })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
    try {
      const schedule = await scheduleService.getScheduleById(userId, scheduleId)
      const tz = schedule.timezone || DEFAULT_TIMEZONE
      const occDate = toLocalDateTime(schedule.startAt, tz).toFormat('yyyy-MM-dd')
      setSession(userId, {
        mode: 'edit',
        step: 'choose_field',
        targetScheduleId: schedule.id,
        editScope: scope,
        occurrenceDate: occDate,
        draft: buildDraftFromSchedule(schedule),
      })
      await deliverMessage(
        chatId,
        messageId,
        `<b>✏️ Editing (${scope === 'occ' ? 'This Occurrence' : 'Entire Series'})</b>\n\nChoose a field to edit:`,
        buildEditFieldKeyboard(schedule.id, { allowRecurrence: scope === 'series' }),
      )
      await answerTelegramCallbackQuery(callbackQueryId)
      return { handled: true, authorized: true, valid: true, action: actionData }
    } catch {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Schedule not found.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
  }

  if (actionData.startsWith(`${SCH_PREFIX}efield:`)) {
    const [, , , scheduleId, field] = actionData.split(':')
    const allowedFields = ['title', 'description', 'date', 'time', 'location', 'recurrence']
    if (!allowedFields.includes(field)) {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Invalid field.' })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }

    try {
      const schedule = await scheduleService.getScheduleById(userId, scheduleId)
      const existing = getSession(userId).session
      const session = setSession(userId, {
        mode: 'edit',
        step: `edit_${field}`,
        targetScheduleId: schedule.id,
        editScope: existing?.targetScheduleId === schedule.id ? existing.editScope : 'series',
        occurrenceDate: existing?.occurrenceDate || toLocalDateTime(schedule.startAt, schedule.timezone || DEFAULT_TIMEZONE).toFormat('yyyy-MM-dd'),
        draft: existing?.targetScheduleId === schedule.id ? existing.draft : buildDraftFromSchedule(schedule),
      })

      if (field === 'recurrence') {
        await deliverMessage(chatId, messageId, '<b>🔁 Select new recurrence:</b>', buildRecurrenceKeyboard())
      } else {
        const prompts = {
          title: 'Enter the new <b>title</b>:',
          description: 'Enter the new <b>description</b>:',
          date: 'Enter the new <b>date</b> (e.g. <code>2026-12-31</code>):',
          time: 'Enter the new <b>start time</b> (e.g. <code>10:00 AM</code> or <code>14:30</code>):',
          location: 'Enter the new <b>location</b>:',
        }
        await deliverMessage(chatId, messageId, `<b>✏️ Edit ${escapeTelegramHtml(field)}</b>\n\n${prompts[field]}`, buildWizardStepKeyboard())
      }
      await answerTelegramCallbackQuery(callbackQueryId)
      return { handled: true, authorized: true, valid: true, action: actionData, step: session.step }
    } catch {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Schedule not found.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
  }

  if (actionData.startsWith(`${SCH_PREFIX}del:`)) {
    const scheduleId = actionData.split(':')[3]
    try {
      const schedule = await scheduleService.getScheduleById(userId, scheduleId)
      const isRecurring = schedule.recurrence?.type && schedule.recurrence.type !== 'none'
      const text = isRecurring
        ? `<b>🗑️ Delete Recurring Schedule</b>\n\nAre you sure you want to delete "<b>${escapeTelegramHtml(schedule.title)}</b>"?`
        : `<b>🗑️ Delete Schedule</b>\n\nAre you sure you want to delete "<b>${escapeTelegramHtml(schedule.title)}</b>"?`
      await deliverMessage(chatId, messageId, text, buildDeleteConfirmKeyboard(schedule.id, isRecurring))
      await answerTelegramCallbackQuery(callbackQueryId)
      return { handled: true, authorized: true, valid: true, action: actionData }
    } catch {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Schedule not found.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
  }

  if (actionData.startsWith(`${SCH_PREFIX}delc:`)) {
    const [, , , scheduleId, scope] = actionData.split(':')
    try {
      if (scope === 'occ') {
        const schedule = await scheduleService.getScheduleById(userId, scheduleId)
        const tz = schedule.timezone || DEFAULT_TIMEZONE
        const dateStr = DateTime.now().setZone(tz).toFormat('yyyy-MM-dd')
        await scheduleService.excludeOccurrence(userId, scheduleId, dateStr)
        await deliverMessage(
          chatId,
          messageId,
          `🗑️ Removed today's occurrence (${escapeTelegramHtml(dateStr)}) from "<b>${escapeTelegramHtml(schedule.title)}</b>".`,
          buildBackToDashboardKeyboard(),
        )
      } else {
        const deleted = await scheduleService.deleteSchedule(userId, scheduleId)
        await deliverMessage(
          chatId,
          messageId,
          `🗑️ Deleted schedule "<b>${escapeTelegramHtml(deleted.title)}</b>".`,
          buildBackToDashboardKeyboard(),
        )
      }
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Deleted.' })
      return { handled: true, authorized: true, valid: true, action: actionData }
    } catch {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Schedule not found or already deleted.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
  }

  await answerTelegramCallbackQuery(callbackQueryId, { text: 'Unsupported schedule action.' })
  return { handled: true, authorized: true, valid: false, action: actionData }
}

function buildDraftFromSchedule(schedule) {
  const tz = schedule.timezone || DEFAULT_TIMEZONE
  const startDt = toLocalDateTime(schedule.startAt, tz)
  const endDt = toLocalDateTime(schedule.endAt, tz)
  return {
    title: schedule.title,
    description: schedule.description || '',
    location: schedule.location || '',
    timezone: tz,
    dateStr: startDt.toFormat('yyyy-MM-dd'),
    startTime24: startDt.toFormat('HH:mm'),
    startTimeStr: startDt.toFormat('h:mm a'),
    endTime24: endDt.toFormat('HH:mm'),
    endTimeStr: endDt.toFormat('h:mm a'),
    recurrenceType: schedule.recurrence?.type || 'none',
  }
}

async function handleScheduleTextInput({ text, userId, chatId }) {
  const { expired, session } = await hydrateSession(userId)
  if (expired) {
    await sendTelegramMessage(
      '⏱️ Your schedule session expired due to inactivity. Use /assistant to start again.',
      { chatId: String(chatId), replyMarkup: buildDashboardKeyboard() },
    )
    return { handled: true, expired: true }
  }

  if (!session) {
    return { handled: false, reason: 'no_active_session' }
  }

  const input = String(text || '').trim()

  if (session.mode === 'search') {
    const all = await scheduleService.listSchedules(userId, { limit: 200 })
    const q = input.toLowerCase()
    const matched = all.filter((s) => s.title.toLowerCase().includes(q))
    clearSession(userId)
    const msgText = formatScheduleListMessage({
      items: matched.slice(0, PAGE_SIZE),
      page: 1,
      totalPages: Math.max(1, Math.ceil(matched.length / PAGE_SIZE)),
      total: matched.length,
      filterLabel: `Search: "${input}"`,
    })
    const delivery = await sendTelegramMessage(msgText, {
      chatId: String(chatId),
      replyMarkup: buildAllSchedulesKeyboard(matched.slice(0, PAGE_SIZE), { page: 1, totalPages: 1, recFilter: 'all' }),
    })
    return { handled: true, mode: 'search', count: matched.length, delivery }
  }

  if (session.mode === 'filter_date') {
    const parsedDate = parseUserDateInput(input, DEFAULT_TIMEZONE)
    if (!parsedDate.valid) {
      await sendTelegramMessage(`❌ ${escapeTelegramHtml(parsedDate.error)}`, {
        chatId: String(chatId),
        replyMarkup: buildWizardStepKeyboard(),
      })
      return { handled: true, valid: false }
    }
    clearSession(userId)
    const data = await scheduleService.getSchedulesForDate(userId, parsedDate.dateStr, DEFAULT_TIMEZONE)
    const header = formatTodayMessage(data).replace("TODAY'S SCHEDULE", 'FILTERED SCHEDULE')
    const delivery = await sendTelegramMessage(header, {
      chatId: String(chatId),
      replyMarkup: buildBackToDashboardKeyboard(),
    })
    return { handled: true, mode: 'filter_date', delivery }
  }

  if (session.mode === 'add') {
    switch (session.step) {
      case 'title': {
        if (!input || input.length > 200) {
          await sendTelegramMessage('❌ Title must be between 1 and 200 characters.', {
            chatId: String(chatId),
            replyMarkup: buildWizardStepKeyboard(),
          })
          return { handled: true, valid: false }
        }
        session.draft.title = input
        session.step = 'description'
        setSession(userId, session)
        await sendTelegramMessage(
          '<b>➕ Add New Schedule (Step 2/7)</b>\n\nEnter a <b>description</b> (or tap Skip):',
          { chatId: String(chatId), replyMarkup: buildWizardStepKeyboard({ allowSkip: true }) },
        )
        return { handled: true, step: 'description' }
      }
      case 'description': {
        session.draft.description = input.slice(0, 2000)
        session.step = 'date'
        setSession(userId, session)
        await sendTelegramMessage(
          '<b>➕ Add New Schedule (Step 3/7)</b>\n\nEnter the <b>date</b> in Ethiopian time (e.g. <code>2026-12-31</code> or <code>31 December 2026</code>):',
          { chatId: String(chatId), replyMarkup: buildWizardStepKeyboard() },
        )
        return { handled: true, step: 'date' }
      }
      case 'date': {
        const parsedDate = parseUserDateInput(input, session.draft.timezone)
        if (!parsedDate.valid) {
          await sendTelegramMessage(`❌ ${escapeTelegramHtml(parsedDate.error)}`, {
            chatId: String(chatId),
            replyMarkup: buildWizardStepKeyboard(),
          })
          return { handled: true, valid: false }
        }
        session.draft.dateStr = parsedDate.dateStr
        session.step = 'startTime'
        setSession(userId, session)
        await sendTelegramMessage(
          '<b>➕ Add New Schedule (Step 4/7)</b>\n\nEnter the <b>start time</b> (e.g. <code>10:00 AM</code> or <code>14:30</code>):',
          { chatId: String(chatId), replyMarkup: buildWizardStepKeyboard() },
        )
        return { handled: true, step: 'startTime' }
      }
      case 'startTime': {
        const parsedTime = parseUserTimeInput(input, session.draft.timezone)
        if (!parsedTime.valid) {
          await sendTelegramMessage(`❌ ${escapeTelegramHtml(parsedTime.error)}`, {
            chatId: String(chatId),
            replyMarkup: buildWizardStepKeyboard(),
          })
          return { handled: true, valid: false }
        }
        session.draft.startTime24 = parsedTime.time24
        session.draft.startTimeStr = parsedTime.display
        session.step = 'endTime'
        setSession(userId, session)
        await sendTelegramMessage(
          '<b>➕ Add New Schedule (Step 5/7)</b>\n\nEnter the <b>end time</b> (must be after start time):',
          { chatId: String(chatId), replyMarkup: buildWizardStepKeyboard() },
        )
        return { handled: true, step: 'endTime' }
      }
      case 'endTime': {
        const parsedEnd = parseUserTimeInput(input, session.draft.timezone)
        if (!parsedEnd.valid) {
          await sendTelegramMessage(`❌ ${escapeTelegramHtml(parsedEnd.error)}`, {
            chatId: String(chatId),
            replyMarkup: buildWizardStepKeyboard(),
          })
          return { handled: true, valid: false }
        }
        const startCheck = parseLocalDateTimeToUtc(`${session.draft.dateStr} ${session.draft.startTime24}`, session.draft.timezone)
        const endCheck = parseLocalDateTimeToUtc(`${session.draft.dateStr} ${parsedEnd.time24}`, session.draft.timezone)
        if (!startCheck.valid || !endCheck.valid || endCheck.utcDate <= startCheck.utcDate) {
          await sendTelegramMessage('❌ End time must be after start time. Please enter a valid end time:', {
            chatId: String(chatId),
            replyMarkup: buildWizardStepKeyboard(),
          })
          return { handled: true, valid: false }
        }
        session.draft.endTime24 = parsedEnd.time24
        session.draft.endTimeStr = parsedEnd.display
        session.step = 'location'
        setSession(userId, session)
        await sendTelegramMessage(
          '<b>➕ Add New Schedule (Step 6/7)</b>\n\nEnter a <b>location</b> (or tap Skip):',
          { chatId: String(chatId), replyMarkup: buildWizardStepKeyboard({ allowSkip: true }) },
        )
        return { handled: true, step: 'location' }
      }
      case 'location': {
        session.draft.location = input.slice(0, 300)
        session.step = 'recurrence'
        setSession(userId, session)
        await sendTelegramMessage(
          '<b>➕ Add New Schedule (Step 7/7)</b>\n\nSelect <b>recurrence</b>:',
          { chatId: String(chatId), replyMarkup: buildRecurrenceKeyboard() },
        )
        return { handled: true, step: 'recurrence' }
      }
      default:
        return { handled: false, reason: 'unexpected_wizard_step' }
    }
  }

  if (session.mode === 'edit') {
    switch (session.step) {
      case 'edit_title':
        if (!input || input.length > 200) {
          await sendTelegramMessage('❌ Title must be 1–200 characters.', { chatId: String(chatId), replyMarkup: buildWizardStepKeyboard() })
          return { handled: true, valid: false }
        }
        session.draft.title = input
        break
      case 'edit_description':
        session.draft.description = input.slice(0, 2000)
        break
      case 'edit_location':
        session.draft.location = input.slice(0, 300)
        break
      case 'edit_date': {
        const parsedDate = parseUserDateInput(input, session.draft.timezone)
        if (!parsedDate.valid) {
          await sendTelegramMessage(`❌ ${escapeTelegramHtml(parsedDate.error)}`, { chatId: String(chatId), replyMarkup: buildWizardStepKeyboard() })
          return { handled: true, valid: false }
        }
        session.draft.dateStr = parsedDate.dateStr
        break
      }
      case 'edit_time': {
        const parsedStart = parseUserTimeInput(input, session.draft.timezone)
        if (!parsedStart.valid) {
          await sendTelegramMessage(`❌ ${escapeTelegramHtml(parsedStart.error)}`, { chatId: String(chatId), replyMarkup: buildWizardStepKeyboard() })
          return { handled: true, valid: false }
        }
        session.draft.startTime24 = parsedStart.time24
        session.draft.startTimeStr = parsedStart.display
        session.step = 'edit_end_time'
        setSession(userId, session)
        await sendTelegramMessage('Enter the new <b>end time</b>:', { chatId: String(chatId), replyMarkup: buildWizardStepKeyboard() })
        return { handled: true, step: 'edit_end_time' }
      }
      case 'edit_end_time': {
        const parsedEnd = parseUserTimeInput(input, session.draft.timezone)
        if (!parsedEnd.valid) {
          await sendTelegramMessage(`❌ ${escapeTelegramHtml(parsedEnd.error)}`, { chatId: String(chatId), replyMarkup: buildWizardStepKeyboard() })
          return { handled: true, valid: false }
        }
        const startCheck = parseLocalDateTimeToUtc(`${session.draft.dateStr} ${session.draft.startTime24}`, session.draft.timezone)
        const endCheck = parseLocalDateTimeToUtc(`${session.draft.dateStr} ${parsedEnd.time24}`, session.draft.timezone)
        if (!startCheck.valid || !endCheck.valid || endCheck.utcDate <= startCheck.utcDate) {
          await sendTelegramMessage('❌ End time must be after start time.', { chatId: String(chatId), replyMarkup: buildWizardStepKeyboard() })
          return { handled: true, valid: false }
        }
        session.draft.endTime24 = parsedEnd.time24
        session.draft.endTimeStr = parsedEnd.display
        break
      }
      default:
        return { handled: false, reason: 'unexpected_edit_step' }
    }

    session.step = 'confirm'
    setSession(userId, session)
    await promptReviewScreen(userId, chatId, null, session)
    return { handled: true, step: 'confirm' }
  }

  return { handled: false, reason: 'unhandled_session_mode' }
}

module.exports = {
  parseUserDateInput,
  parseUserTimeInput,
  handleScheduleCommand,
  handleScheduleCallback,
  handleScheduleTextInput,
}
