const {
  sendTelegramMessage,
  editTelegramMessage,
  answerTelegramCallbackQuery,
  escapeTelegramHtml,
} = require('../../infrastructure/telegram/telegramBot.service')
const { DEFAULT_TIMEZONE, parseLocalDateTimeToUtc } = require('../assistant/utils/timezone')
const { parseUserDateInput, parseUserTimeInput } = require('../assistant/schedule/schedule.telegram')
const scheduleService = require('../assistant/schedule/schedule.service')
const taskService = require('../assistant/tasks/task.service')
const { getOrCreateAssistantSettings, updateAssistantSettings } = require('../assistant/assistant.repository')
const reminderService = require('./reminder.service')
const { syncBriefingSchedule, parseBriefingTime } = require('./reminder.briefing')
const { isValidQuietHoursTime } = require('./reminder.quietHours')
const {
  hydrateReminderSession,
  setReminderSession,
  clearReminderSession,
  acquireReminderLock,
  releaseReminderLock,
} = require('./reminder.session')
const {
  REM_PREFIX,
  buildReminderDashboardKeyboard,
  buildBackToReminderDashboardKeyboard,
  buildCreateSourceKeyboard,
  buildReminderWizardKeyboard,
  buildAdvanceSelectKeyboard,
  buildReminderRecurrenceKeyboard,
  buildReminderConfirmKeyboard,
  buildReminderListKeyboard,
  buildReminderDetailKeyboard,
  buildReminderEditFieldKeyboard,
  buildConfirmActionKeyboard,
  buildReminderHistoryKeyboard,
  buildReminderSettingsKeyboard,
  buildEntityPickerKeyboard,
} = require('./reminder.keyboard')
const {
  formatReminderDashboardMessage,
  formatReminderListMessage,
  formatReminderDetailMessage,
  formatReminderReviewMessage,
  formatReminderHistoryMessage,
  formatReminderSettingsMessage,
} = require('./reminder.formatter')

const PAGE_SIZE = 5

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

async function showReminderList(userId, chatId, messageId, { page = 1, statusFilter = 'upcoming' } = {}) {
  if (statusFilter === 'upcoming') {
    const hist = await reminderService.listReminderHistory(userId, { filter: 'upcoming', page, limit: PAGE_SIZE })
    const allActive = await reminderService.listReminders(userId, { status: 'active', limit: 200 })
    const total = allActive.length
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
    const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages)
    const slice = allActive.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
    const text = formatReminderListMessage({ items: slice, page: safePage, totalPages, total, title: 'UPCOMING REMINDERS' })
    const delivery = await deliverMessage(chatId, messageId, text, buildReminderListKeyboard(slice, { page: safePage, totalPages, statusFilter }))
    return { handled: true, action: 'list', total: hist.total, delivery }
  }

  const all = await reminderService.listReminders(userId, { status: statusFilter, limit: 200 })
  const total = all.length
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages)
  const slice = all.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
  const text = formatReminderListMessage({
    items: slice,
    page: safePage,
    totalPages,
    total,
    title: `${statusFilter.toUpperCase()} REMINDERS`,
  })
  const delivery = await deliverMessage(chatId, messageId, text, buildReminderListKeyboard(slice, { page: safePage, totalPages, statusFilter }))
  return { handled: true, action: 'list', total, delivery }
}

async function showReminderSettings(userId, chatId, messageId) {
  const settings = await getOrCreateAssistantSettings(userId)
  const text = formatReminderSettingsMessage(settings)
  const delivery = await deliverMessage(chatId, messageId, text, buildReminderSettingsKeyboard(settings))
  return { handled: true, action: 'settings', delivery }
}

async function handleReminderCommand({ command, userId, chatId }) {
  clearReminderSession(userId)
  if (command === '/reminders') {
    const delivery = await deliverMessage(chatId, null, formatReminderDashboardMessage(), buildReminderDashboardKeyboard())
    return { handled: true, action: 'dash', delivery }
  }
  if (command === '/upcoming') {
    return showReminderList(userId, chatId, null, { page: 1, statusFilter: 'upcoming' })
  }
  if (command === '/remind') {
    setReminderSession(userId, {
      mode: 'add',
      step: 'title',
      draft: { source: 'custom', advanceMinutes: 0, recurrenceType: 'none' },
    })
    const delivery = await deliverMessage(
      chatId,
      null,
      '<b>🔔 Create Custom Reminder (Step 1/6)</b>\n\nEnter the <b>reminder title</b>:',
      buildReminderWizardKeyboard(),
    )
    return { handled: true, action: 'remind', delivery }
  }
  if (command === '/reminder_settings') {
    return showReminderSettings(userId, chatId, null)
  }
  return { handled: false, reason: 'unknown_reminder_command' }
}

async function handleReminderCallback({ actionData, userId, chatId, messageId, callbackQueryId }) {
  if (actionData === 'ast:reminders' || actionData === `${REM_PREFIX}dash`) {
    clearReminderSession(userId)
    const delivery = await deliverMessage(chatId, messageId, formatReminderDashboardMessage(), buildReminderDashboardKeyboard())
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData, delivery }
  }

  if (actionData === `${REM_PREFIX}cancel`) {
    clearReminderSession(userId)
    const delivery = await deliverMessage(chatId, messageId, formatReminderDashboardMessage(), buildReminderDashboardKeyboard())
    await answerTelegramCallbackQuery(callbackQueryId, { text: 'Cancelled.' })
    return { handled: true, authorized: true, valid: true, action: actionData, delivery }
  }

  if (actionData.startsWith(`${REM_PREFIX}list:`)) {
    const [, , , pageStr, statusFilter] = actionData.split(':')
    const res = await showReminderList(userId, chatId, messageId, {
      page: parseInt(pageStr, 10) || 1,
      statusFilter: statusFilter || 'upcoming',
    })
    await answerTelegramCallbackQuery(callbackQueryId)
    return { ...res, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${REM_PREFIX}hist:`)) {
    const [, , , pageStr, filter] = actionData.split(':')
    const hist = await reminderService.listReminderHistory(userId, {
      filter: filter || 'delivered',
      page: parseInt(pageStr, 10) || 1,
      limit: PAGE_SIZE,
    })
    const delivery = await deliverMessage(
      chatId,
      messageId,
      formatReminderHistoryMessage(hist),
      buildReminderHistoryKeyboard(hist),
    )
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData, delivery }
  }

  if (actionData === `${REM_PREFIX}settings`) {
    const res = await showReminderSettings(userId, chatId, messageId)
    await answerTelegramCallbackQuery(callbackQueryId)
    return { ...res, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${REM_PREFIX}tog:`)) {
    const field = actionData.split(':')[3]
    const current = await getOrCreateAssistantSettings(userId)
    let updates = {}
    if (field === 'notifications') {
      updates = { notificationsEnabled: !current?.notificationsEnabled }
    } else if (field === 'briefing') {
      const nextEnabled = !current?.dailyBriefingEnabled
      updates = { dailyBriefingEnabled: nextEnabled }
      await syncBriefingSchedule(userId, 'morning_briefing', {
        enabled: nextEnabled,
        timeStr: current?.morningBriefingTime || '07:00',
        timezone: current?.timezone || DEFAULT_TIMEZONE,
      })
    } else if (field === 'evening') {
      const nextEnabled = !current?.eveningReportEnabled
      updates = { eveningReportEnabled: nextEnabled }
      await syncBriefingSchedule(userId, 'evening_report', {
        enabled: nextEnabled,
        timeStr: current?.eveningReportTime || '20:00',
        timezone: current?.timezone || DEFAULT_TIMEZONE,
      })
    } else if (field === 'quiet') {
      updates = { quietHoursEnabled: !current?.quietHoursEnabled }
    } else if (field === 'qbypass') {
      updates = { quietHoursBypassImportant: !current?.quietHoursBypassImportant }
    }
    const updated = await updateAssistantSettings(userId, updates)
    await deliverMessage(chatId, messageId, formatReminderSettingsMessage(updated), buildReminderSettingsKeyboard(updated))
    await answerTelegramCallbackQuery(callbackQueryId, { text: 'Setting updated.' })
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData === `${REM_PREFIX}snzpref`) {
    const current = await getOrCreateAssistantSettings(userId)
    const cycle = [5, 15, 30, 60]
    const curIdx = cycle.indexOf(Number(current?.defaultSnoozeMinutes) || 15)
    const nextMins = cycle[(curIdx + 1) % cycle.length]
    const updated = await updateAssistantSettings(userId, { defaultSnoozeMinutes: nextMins })
    await deliverMessage(chatId, messageId, formatReminderSettingsMessage(updated), buildReminderSettingsKeyboard(updated))
    await answerTelegramCallbackQuery(callbackQueryId, { text: `Default snooze set to ${nextMins}m.` })
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${REM_PREFIX}settime:`)) {
    const which = actionData.split(':')[3]
    setReminderSession(userId, { mode: 'edit_briefing_time', step: which })
    const labelMap = {
      morning: 'Morning Briefing',
      evening: 'Evening Report',
      qstart: 'Quiet Hours Start',
      qend: 'Quiet Hours End',
    }
    await deliverMessage(
      chatId,
      messageId,
      `<b>⏰ Set ${labelMap[which] || 'Time'}</b>\n\nEnter the time in 24-hour <code>HH:mm</code> format (Africa/Addis_Ababa, e.g. <code>22:00</code> or <code>07:00</code>):`,
      buildReminderWizardKeyboard(),
    )
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${REM_PREFIX}snz:`)) {
    const [, , , reminderId, minsStr] = actionData.split(':')
    const mins = parseInt(minsStr, 10) || 15
    try {
      const updated = await reminderService.snoozeReminder(userId, reminderId, mins)
      await deliverMessage(
        chatId,
        messageId,
        `💤 <b>Snoozed for ${mins} minutes</b>\n\nNext alert: <b>${escapeTelegramHtml(updated.localNextExecutionAt)}</b> (Africa/Addis_Ababa)`,
        buildBackToReminderDashboardKeyboard(),
      )
      await answerTelegramCallbackQuery(callbackQueryId, { text: `Snoozed for ${mins} minutes.` })
      return { handled: true, authorized: true, valid: true, action: actionData, nextExecutionAt: updated.nextExecutionAt }
    } catch (err) {
      await answerTelegramCallbackQuery(callbackQueryId, { text: err.message.slice(0, 180), showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
  }

  if (actionData.startsWith(`${REM_PREFIX}done:`)) {
    const reminderId = actionData.split(':')[3]
    try {
      const updated = await reminderService.markReminderDone(userId, reminderId)
      await deliverMessage(
        chatId,
        messageId,
        `✅ <b>Reminder Completed:</b> ${escapeTelegramHtml(updated.title)}`,
        buildBackToReminderDashboardKeyboard(),
      )
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Marked as done!' })
      return { handled: true, authorized: true, valid: true, action: actionData }
    } catch {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Reminder not found.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
  }

  if (actionData === `${REM_PREFIX}add`) {
    clearReminderSession(userId)
    await deliverMessage(chatId, messageId, '<b>➕ Create Reminder</b>\n\nChoose reminder source:', buildCreateSourceKeyboard())
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData === `${REM_PREFIX}src:custom`) {
    setReminderSession(userId, {
      mode: 'add',
      step: 'title',
      draft: { source: 'custom', advanceMinutes: 0, recurrenceType: 'none' },
    })
    await deliverMessage(chatId, messageId, '<b>🔔 Create Custom Reminder (Step 1/6)</b>\n\nEnter the <b>reminder title</b>:', buildReminderWizardKeyboard())
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData === `${REM_PREFIX}src:schedule`) {
    const schedules = await scheduleService.listSchedules(userId, { status: 'scheduled', limit: 10 })
    if (schedules.length === 0) {
      await deliverMessage(chatId, messageId, 'No active schedules found. Create a schedule first under My Schedule.', buildBackToReminderDashboardKeyboard())
    } else {
      await deliverMessage(chatId, messageId, '<b>📅 Select a Schedule</b>:', buildEntityPickerKeyboard(schedules, 'psch'))
    }
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData === `${REM_PREFIX}src:task`) {
    const tasks = await taskService.listTasks(userId, { status: 'pending', limit: 10 })
    const withDue = tasks.items.filter((t) => Boolean(t.dueDate))
    if (withDue.length === 0) {
      await deliverMessage(chatId, messageId, 'No pending tasks with due dates found.', buildBackToReminderDashboardKeyboard())
    } else {
      await deliverMessage(chatId, messageId, '<b>✅ Select a Task</b>:', buildEntityPickerKeyboard(withDue, 'ptsk'))
    }
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${REM_PREFIX}psch:`)) {
    const scheduleId = actionData.split(':')[3]
    const schedule = await scheduleService.getScheduleById(userId, scheduleId)
    setReminderSession(userId, {
      mode: 'add_schedule',
      step: 'advance_multi',
      draft: {
        source: 'schedule',
        scheduleId: schedule.id,
        title: `Upcoming: ${schedule.title}`,
        advanceMinutesList: [15],
      },
    })
    await deliverMessage(
      chatId,
      messageId,
      `<b>📅 Reminder for "${escapeTelegramHtml(schedule.title)}"</b>\n\nSelect one or more advance notifications, then tap Continue:`,
      buildAdvanceSelectKeyboard([15], { multi: true }),
    )
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${REM_PREFIX}ptsk:`)) {
    const taskId = actionData.split(':')[3]
    const task = await taskService.getTaskById(userId, taskId)
    setReminderSession(userId, {
      mode: 'add_task',
      step: 'advance_multi',
      draft: {
        source: 'task',
        taskId: task.id,
        title: `Task Due: ${task.title}`,
        advanceMinutesList: [60],
      },
    })
    await deliverMessage(
      chatId,
      messageId,
      `<b>✅ Reminder for "${escapeTelegramHtml(task.title)}"</b>\n\nSelect one or more advance notifications, then tap Continue:`,
      buildAdvanceSelectKeyboard([60], { multi: true }),
    )
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData === `${REM_PREFIX}skip`) {
    const { expired, session } = await hydrateReminderSession(userId)
    if (expired || !session) {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Session expired.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
    if (session.step === 'description') {
      session.draft.description = ''
      session.step = 'date'
      setReminderSession(userId, session)
      await deliverMessage(chatId, messageId, '<b>🔔 Create Custom Reminder (Step 3/6)</b>\n\nEnter the <b>date</b> (e.g. <code>2027-01-05</code>):', buildReminderWizardKeyboard())
    }
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${REM_PREFIX}adv:`)) {
    const mins = parseInt(actionData.split(':')[3], 10)
    const { expired, session } = await hydrateReminderSession(userId)
    if (expired || !session) {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Session expired.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }

    if (session.mode === 'edit' && session.step === 'edit_advance') {
      const updated = await reminderService.updateReminder(userId, session.targetReminderId, { advanceMinutes: mins })
      clearReminderSession(userId)
      await deliverMessage(chatId, messageId, formatReminderDetailMessage(updated), buildReminderDetailKeyboard(updated))
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Updated.' })
      return { handled: true, authorized: true, valid: true, action: actionData }
    }

    if (session.step === 'advance_multi') {
      const list = Array.isArray(session.draft.advanceMinutesList) ? [...session.draft.advanceMinutesList] : []
      const idx = list.indexOf(mins)
      if (idx >= 0) {
        if (list.length > 1) list.splice(idx, 1)
      } else {
        list.push(mins)
      }
      session.draft.advanceMinutesList = list.sort((a, b) => b - a)
      setReminderSession(userId, session)
      await deliverMessage(
        chatId,
        messageId,
        `<b>Select advance notifications</b>\n\nSelected: ${session.draft.advanceMinutesList.map((m) => (m === 0 ? 'At time' : `${m}m`)).join(', ')}`,
        buildAdvanceSelectKeyboard(session.draft.advanceMinutesList, { multi: true }),
      )
      await answerTelegramCallbackQuery(callbackQueryId)
      return { handled: true, authorized: true, valid: true, action: actionData }
    }

    session.draft.advanceMinutes = mins
    session.step = 'recurrence'
    setReminderSession(userId, session)
    await deliverMessage(chatId, messageId, '<b>🔔 Create Custom Reminder (Step 6/6)</b>\n\nSelect <b>recurrence</b>:', buildReminderRecurrenceKeyboard())
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData === `${REM_PREFIX}advdone`) {
    const { expired, session } = await hydrateReminderSession(userId)
    if (expired || !session || session.step !== 'advance_multi') {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Session expired.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
    session.step = 'confirm'
    setReminderSession(userId, session)
    await deliverMessage(chatId, messageId, formatReminderReviewMessage(session.draft), buildReminderConfirmKeyboard())
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${REM_PREFIX}rec:`)) {
    const recType = actionData.split(':')[3]
    const { expired, session } = await hydrateReminderSession(userId)
    if (expired || !session) {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Session expired.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
    if (session.mode === 'edit' && session.step === 'edit_recurrence') {
      const updated = await reminderService.updateReminderRecurrence(userId, session.targetReminderId, { type: recType })
      clearReminderSession(userId)
      await deliverMessage(chatId, messageId, formatReminderDetailMessage(updated), buildReminderDetailKeyboard(updated))
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Recurrence updated.' })
      return { handled: true, authorized: true, valid: true, action: actionData }
    }
    session.draft.recurrenceType = recType
    session.step = 'confirm'
    setReminderSession(userId, session)
    await deliverMessage(chatId, messageId, formatReminderReviewMessage(session.draft), buildReminderConfirmKeyboard())
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData === `${REM_PREFIX}confirm`) {
    const { expired, session } = await hydrateReminderSession(userId)
    if (expired || !session || session.step !== 'confirm') {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Session expired.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
    if (!acquireReminderLock(userId)) {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Already saving...' })
      return { handled: true, authorized: true, valid: false, reason: 'duplicate_submission', action: actionData }
    }

    try {
      const d = session.draft
      if (session.mode === 'add_schedule') {
        const created = await reminderService.createScheduleRemindersBatch(userId, {
          scheduleId: d.scheduleId,
          advanceMinutesList: d.advanceMinutesList,
        })
        clearReminderSession(userId)
        await deliverMessage(
          chatId,
          messageId,
          `✅ Created <b>${created.length}</b> schedule reminder(s) for "${escapeTelegramHtml(d.title)}".`,
          buildBackToReminderDashboardKeyboard(),
        )
        await answerTelegramCallbackQuery(callbackQueryId, { text: 'Reminders created!' })
        return { handled: true, authorized: true, valid: true, action: actionData, count: created.length }
      }

      if (session.mode === 'add_task') {
        const created = await reminderService.createTaskRemindersBatch(userId, {
          taskId: d.taskId,
          advanceMinutesList: d.advanceMinutesList,
        })
        clearReminderSession(userId)
        await deliverMessage(
          chatId,
          messageId,
          `✅ Created <b>${created.length}</b> task deadline reminder(s).`,
          buildBackToReminderDashboardKeyboard(),
        )
        await answerTelegramCallbackQuery(callbackQueryId, { text: 'Reminders created!' })
        return { handled: true, authorized: true, valid: true, action: actionData, count: created.length }
      }

      const eventRes = parseLocalDateTimeToUtc(`${d.dateStr} ${d.time24}`, DEFAULT_TIMEZONE)
      const adv = Number(d.advanceMinutes) || 0
      const deliveryTime = new Date(eventRes.utcDate.getTime() - adv * 60_000)

      const created = await reminderService.createReminder(userId, {
        title: d.title,
        description: d.description || '',
        type: d.recurrenceType && d.recurrenceType !== 'none' ? 'recurring' : 'custom',
        scheduledAt: deliveryTime,
        advanceMinutes: adv,
        recurrence: { type: d.recurrenceType || 'none' },
      })
      clearReminderSession(userId)
      await deliverMessage(
        chatId,
        messageId,
        `✅ <b>Reminder Created!</b>\n\n${formatReminderDetailMessage(created)}`,
        buildReminderDetailKeyboard(created),
      )
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Reminder saved!' })
      return { handled: true, authorized: true, valid: true, action: actionData, reminderId: created.id }
    } catch (err) {
      releaseReminderLock(userId)
      await deliverMessage(chatId, messageId, `❌ <b>Save Failed</b>\n\n${escapeTelegramHtml(err.message)}`, buildBackToReminderDashboardKeyboard())
      await answerTelegramCallbackQuery(callbackQueryId, { text: err.message.slice(0, 180), showAlert: true })
      clearReminderSession(userId)
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
  }

  if (actionData.startsWith(`${REM_PREFIX}view:`)) {
    const reminderId = actionData.split(':')[3]
    try {
      const rem = await reminderService.getReminderById(userId, reminderId)
      await deliverMessage(chatId, messageId, formatReminderDetailMessage(rem), buildReminderDetailKeyboard(rem))
      await answerTelegramCallbackQuery(callbackQueryId)
      return { handled: true, authorized: true, valid: true, action: actionData }
    } catch {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Reminder not found.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
  }

  if (actionData.startsWith(`${REM_PREFIX}pause:`)) {
    const reminderId = actionData.split(':')[3]
    const updated = await reminderService.pauseReminder(userId, reminderId)
    await deliverMessage(chatId, messageId, formatReminderDetailMessage(updated), buildReminderDetailKeyboard(updated))
    await answerTelegramCallbackQuery(callbackQueryId, { text: 'Reminder paused.' })
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${REM_PREFIX}resume:`)) {
    const reminderId = actionData.split(':')[3]
    const updated = await reminderService.resumeReminder(userId, reminderId)
    await deliverMessage(chatId, messageId, formatReminderDetailMessage(updated), buildReminderDetailKeyboard(updated))
    await answerTelegramCallbackQuery(callbackQueryId, { text: 'Reminder resumed.' })
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${REM_PREFIX}edit:`)) {
    const reminderId = actionData.split(':')[3]
    await deliverMessage(chatId, messageId, '<b>✏️ Edit Reminder</b>\n\nChoose a field to edit:', buildReminderEditFieldKeyboard(reminderId))
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${REM_PREFIX}efield:`)) {
    const [, , , reminderId, field] = actionData.split(':')
    setReminderSession(userId, { mode: 'edit', step: `edit_${field}`, targetReminderId: reminderId })
    if (field === 'advance') {
      await deliverMessage(chatId, messageId, '<b>🔔 Select new advance notification:</b>', buildAdvanceSelectKeyboard([], { multi: false }))
    } else if (field === 'recurrence') {
      await deliverMessage(chatId, messageId, '<b>🔁 Select new recurrence:</b>', buildReminderRecurrenceKeyboard())
    } else {
      const prompts = {
        title: 'Enter the new <b>title</b>:',
        date: 'Enter the new <b>date</b> (e.g. <code>2027-01-05</code>):',
        time: 'Enter the new <b>time</b> (e.g. <code>4:00 PM</code>):',
      }
      await deliverMessage(chatId, messageId, `<b>✏️ Edit ${escapeTelegramHtml(field)}</b>\n\n${prompts[field] || 'Enter new value:'}`, buildReminderWizardKeyboard())
    }
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${REM_PREFIX}askcan:`)) {
    const reminderId = actionData.split(':')[3]
    await deliverMessage(chatId, messageId, '<b>🚫 Cancel Reminder?</b>\n\nPending deliveries will be cancelled.', buildConfirmActionKeyboard(`${REM_PREFIX}canc:${reminderId}`))
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${REM_PREFIX}canc:`)) {
    const reminderId = actionData.split(':')[3]
    const updated = await reminderService.cancelReminder(userId, reminderId)
    await deliverMessage(chatId, messageId, formatReminderDetailMessage(updated), buildReminderDetailKeyboard(updated))
    await answerTelegramCallbackQuery(callbackQueryId, { text: 'Reminder cancelled.' })
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${REM_PREFIX}del:`)) {
    const reminderId = actionData.split(':')[3]
    await deliverMessage(chatId, messageId, '<b>🗑️ Delete Reminder?</b>\n\nThis will permanently remove the reminder.', buildConfirmActionKeyboard(`${REM_PREFIX}delc:${reminderId}`))
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${REM_PREFIX}delc:`)) {
    const reminderId = actionData.split(':')[3]
    const deleted = await reminderService.deleteReminder(userId, reminderId)
    await deliverMessage(chatId, messageId, `🗑️ Deleted reminder "<b>${escapeTelegramHtml(deleted.title)}</b>".`, buildBackToReminderDashboardKeyboard())
    await answerTelegramCallbackQuery(callbackQueryId, { text: 'Reminder deleted.' })
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  await answerTelegramCallbackQuery(callbackQueryId, { text: 'Unsupported reminder action.' })
  return { handled: true, authorized: true, valid: false, action: actionData }
}

async function handleReminderTextInput({ text, userId, chatId }) {
  const { expired, session } = await hydrateReminderSession(userId)
  if (expired) {
    await sendTelegramMessage('⏱️ Your reminder session expired. Use /reminders to start again.', {
      chatId: String(chatId),
      replyMarkup: buildReminderDashboardKeyboard(),
    })
    return { handled: true, expired: true }
  }
  if (!session) return { handled: false, reason: 'no_active_reminder_session' }

  const input = String(text || '').trim()

  if (session.mode === 'add') {
    switch (session.step) {
      case 'title': {
        if (!input || input.length > 200) {
          await sendTelegramMessage('❌ Title must be 1–200 characters.', { chatId: String(chatId), replyMarkup: buildReminderWizardKeyboard() })
          return { handled: true, valid: false }
        }
        session.draft.title = input
        session.step = 'description'
        setReminderSession(userId, session)
        await sendTelegramMessage('<b>🔔 Create Custom Reminder (Step 2/6)</b>\n\nEnter a <b>description</b> (or tap Skip):', {
          chatId: String(chatId),
          replyMarkup: buildReminderWizardKeyboard({ allowSkip: true }),
        })
        return { handled: true, step: 'description' }
      }
      case 'description': {
        session.draft.description = input.slice(0, 2000)
        session.step = 'date'
        setReminderSession(userId, session)
        await sendTelegramMessage('<b>🔔 Create Custom Reminder (Step 3/6)</b>\n\nEnter the <b>date</b> (e.g. <code>2027-01-05</code>):', {
          chatId: String(chatId),
          replyMarkup: buildReminderWizardKeyboard(),
        })
        return { handled: true, step: 'date' }
      }
      case 'date': {
        const parsed = parseUserDateInput(input, DEFAULT_TIMEZONE)
        if (!parsed.valid) {
          await sendTelegramMessage(`❌ ${escapeTelegramHtml(parsed.error)}`, { chatId: String(chatId), replyMarkup: buildReminderWizardKeyboard() })
          return { handled: true, valid: false }
        }
        session.draft.dateStr = parsed.dateStr
        session.step = 'time'
        setReminderSession(userId, session)
        await sendTelegramMessage('<b>🔔 Create Custom Reminder (Step 4/6)</b>\n\nEnter the <b>time</b> (e.g. <code>4:00 PM</code> or <code>16:00</code>):', {
          chatId: String(chatId),
          replyMarkup: buildReminderWizardKeyboard(),
        })
        return { handled: true, step: 'time' }
      }
      case 'time': {
        const parsed = parseUserTimeInput(input, DEFAULT_TIMEZONE)
        if (!parsed.valid) {
          await sendTelegramMessage(`❌ ${escapeTelegramHtml(parsed.error)}`, { chatId: String(chatId), replyMarkup: buildReminderWizardKeyboard() })
          return { handled: true, valid: false }
        }
        session.draft.time24 = parsed.time24
        session.draft.timeStr = parsed.display
        session.step = 'advance'
        setReminderSession(userId, session)
        await sendTelegramMessage('<b>🔔 Create Custom Reminder (Step 5/6)</b>\n\nSelect <b>advance notification</b>:', {
          chatId: String(chatId),
          replyMarkup: buildAdvanceSelectKeyboard([0], { multi: false }),
        })
        return { handled: true, step: 'advance' }
      }
      default:
        return { handled: false }
    }
  }

  if (session.mode === 'edit_briefing_time') {
    try {
      const current = await getOrCreateAssistantSettings(userId)
      let updated
      if (session.step === 'qstart' || session.step === 'qend') {
        if (!isValidQuietHoursTime(input)) {
          throw new Error('Quiet hours time must be in HH:mm 24-hour format (e.g. 22:00 or 07:00).')
        }
        updated = await updateAssistantSettings(userId, session.step === 'qstart'
          ? { quietHoursStart: input, quietHoursEnabled: true }
          : { quietHoursEnd: input, quietHoursEnabled: true })
      } else {
        parseBriefingTime(input, DEFAULT_TIMEZONE)
        const isMorning = session.step === 'morning'
        updated = await updateAssistantSettings(userId, isMorning
          ? { morningBriefingTime: input, dailyBriefingEnabled: true }
          : { eveningReportTime: input, eveningReportEnabled: true })
        await syncBriefingSchedule(userId, isMorning ? 'morning_briefing' : 'evening_report', {
          enabled: true,
          timeStr: input,
          timezone: current?.timezone || DEFAULT_TIMEZONE,
        })
      }
      clearReminderSession(userId)
      await sendTelegramMessage(formatReminderSettingsMessage(updated), {
        chatId: String(chatId),
        replyMarkup: buildReminderSettingsKeyboard(updated),
      })
      return { handled: true, step: 'briefing_time_updated' }
    } catch (err) {
      await sendTelegramMessage(`❌ ${escapeTelegramHtml(err.message)}`, {
        chatId: String(chatId),
        replyMarkup: buildReminderWizardKeyboard(),
      })
      return { handled: true, valid: false }
    }
  }

  if (session.mode === 'edit') {
    try {
      const rem = await reminderService.getReminderById(userId, session.targetReminderId)
      let updated
      if (session.step === 'edit_title') {
        updated = await reminderService.updateReminder(userId, rem.id, { title: input })
      } else if (session.step === 'edit_date') {
        const d = parseUserDateInput(input, DEFAULT_TIMEZONE)
        if (!d.valid) throw new Error(d.error)
        const currentTime = rem.localScheduledAt.split(' ')[1] || '09:00'
        updated = await reminderService.updateReminder(userId, rem.id, { scheduledAt: `${d.dateStr} ${currentTime}` })
      } else if (session.step === 'edit_time') {
        const t = parseUserTimeInput(input, DEFAULT_TIMEZONE)
        if (!t.valid) throw new Error(t.error)
        const currentDate = rem.localScheduledAt.split(' ')[0]
        updated = await reminderService.updateReminder(userId, rem.id, { scheduledAt: `${currentDate} ${t.time24}` })
      } else {
        return { handled: false }
      }
      clearReminderSession(userId)
      await sendTelegramMessage(formatReminderDetailMessage(updated), {
        chatId: String(chatId),
        replyMarkup: buildReminderDetailKeyboard(updated),
      })
      return { handled: true, step: 'updated' }
    } catch (err) {
      await sendTelegramMessage(`❌ ${escapeTelegramHtml(err.message)}`, { chatId: String(chatId), replyMarkup: buildReminderWizardKeyboard() })
      return { handled: true, valid: false }
    }
  }

  return { handled: false }
}

module.exports = {
  handleReminderCommand,
  handleReminderCallback,
  handleReminderTextInput,
}
