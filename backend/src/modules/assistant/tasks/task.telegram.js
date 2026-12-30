const {
  sendTelegramMessage,
  editTelegramMessage,
  answerTelegramCallbackQuery,
  escapeTelegramHtml,
} = require('../../../infrastructure/telegram/telegramBot.service')
const { DEFAULT_TIMEZONE } = require('../utils/timezone')
const { parseDueDateInput } = require('./task.validation')
const taskService = require('./task.service')
const {
  getTaskSession,
  hydrateTaskSession,
  setTaskSession,
  clearTaskSession,
  acquireTaskLock,
  releaseTaskLock,
} = require('./task.session')
const {
  TSK_PREFIX,
  buildTaskDashboardKeyboard,
  buildBackToTaskDashboardKeyboard,
  buildTaskWizardKeyboard,
  buildPriorityKeyboard,
  buildStatusKeyboard,
  buildTaskConfirmKeyboard,
  buildTaskListKeyboard,
  buildTaskDetailKeyboard,
  buildTaskEditFieldKeyboard,
  buildTaskDeleteConfirmKeyboard,
} = require('./task.keyboard')
const {
  formatDueDateHuman,
  formatTaskDashboardMessage,
  formatTaskListMessage,
  formatTaskDetailMessage,
  formatTaskReviewMessage,
} = require('./task.formatter')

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

async function showTaskList(userId, chatId, messageId, {
  page = 1,
  statusFilter = 'all',
  prioFilter = 'all',
  category,
  dueDate,
  search,
  title = 'MY TASKS',
} = {}) {
  const overdueOnly = statusFilter === 'overdue'
  const result = await taskService.listTasks(userId, {
    status: overdueOnly ? undefined : statusFilter,
    priority: prioFilter,
    category,
    dueDate,
    overdueOnly,
    search,
    page,
    limit: PAGE_SIZE,
  })

  const filterParts = []
  if (statusFilter !== 'all') filterParts.push(`Status: ${statusFilter}`)
  if (prioFilter !== 'all') filterParts.push(`Priority: ${prioFilter}`)
  if (category) filterParts.push(`Category: ${category}`)
  if (dueDate) filterParts.push(`Due: ${dueDate}`)
  if (search) filterParts.push(`Search: "${search}"`)

  const text = formatTaskListMessage({
    ...result,
    title,
    filterLabel: filterParts.join(' | '),
  })

  const kb = buildTaskListKeyboard(result.items, {
    page: result.page,
    totalPages: result.totalPages,
    statusFilter,
    prioFilter,
  })

  const delivery = await deliverMessage(chatId, messageId, text, kb)
  return { handled: true, action: 'list', ...result, delivery }
}

async function promptAddStep(chatId, messageId, step) {
  switch (step) {
    case 'title':
      return deliverMessage(
        chatId,
        messageId,
        '<b>➕ Add New Task (Step 1/5)</b>\n\nEnter the <b>task title</b>:',
        buildTaskWizardKeyboard({ allowBack: false }),
      )
    case 'description':
      return deliverMessage(
        chatId,
        messageId,
        '<b>➕ Add New Task (Step 2/5)</b>\n\nEnter a <b>description</b> (or tap Skip):',
        buildTaskWizardKeyboard({ allowSkip: true, allowBack: true }),
      )
    case 'priority':
      return deliverMessage(
        chatId,
        messageId,
        '<b>➕ Add New Task (Step 3/5)</b>\n\nSelect the <b>priority</b>:',
        buildPriorityKeyboard({ allowBack: true }),
      )
    case 'dueDate':
      return deliverMessage(
        chatId,
        messageId,
        '<b>➕ Add New Task (Step 4/5)</b>\n\nEnter a <b>due date</b> in Ethiopian time (e.g. <code>2027-01-05</code>, <code>5 January 2027</code>, or <code>tomorrow</code>), or tap Skip:',
        buildTaskWizardKeyboard({ allowSkip: true, allowBack: true }),
      )
    case 'category':
      return deliverMessage(
        chatId,
        messageId,
        '<b>➕ Add New Task (Step 5/5)</b>\n\nEnter a <b>category</b> (e.g. <code>Development</code>), or tap Skip:',
        buildTaskWizardKeyboard({ allowSkip: true, allowBack: true }),
      )
    default:
      return null
  }
}

async function handleTaskCommand({ command, userId, chatId }) {
  clearTaskSession(userId)
  if (command === '/tasks') {
    return showTaskList(userId, chatId, null, { statusFilter: 'all', title: 'MY TASKS' })
  }
  if (command === '/pending') {
    return showTaskList(userId, chatId, null, { statusFilter: 'pending', title: 'PENDING TASKS' })
  }
  if (command === '/completed') {
    return showTaskList(userId, chatId, null, { statusFilter: 'completed', title: 'COMPLETED TASKS' })
  }
  return { handled: false, reason: 'unknown_task_command' }
}

async function handleTaskCallback({ actionData, userId, chatId, messageId, callbackQueryId }) {
  if (actionData === 'ast:tasks' || actionData === `${TSK_PREFIX}dash`) {
    clearTaskSession(userId)
    const delivery = await deliverMessage(chatId, messageId, formatTaskDashboardMessage(), buildTaskDashboardKeyboard())
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData, delivery }
  }

  if (actionData === `${TSK_PREFIX}cancel`) {
    clearTaskSession(userId)
    const delivery = await deliverMessage(chatId, messageId, formatTaskDashboardMessage(), buildTaskDashboardKeyboard())
    await answerTelegramCallbackQuery(callbackQueryId, { text: 'Cancelled.' })
    return { handled: true, authorized: true, valid: true, action: actionData, delivery }
  }

  if (actionData.startsWith(`${TSK_PREFIX}list:`)) {
    const [, , , pageStr, statusFilter, prioFilter] = actionData.split(':')
    const res = await showTaskList(userId, chatId, messageId, {
      page: parseInt(pageStr, 10) || 1,
      statusFilter: statusFilter || 'all',
      prioFilter: prioFilter || 'all',
    })
    await answerTelegramCallbackQuery(callbackQueryId)
    return { ...res, authorized: true, valid: true, action: actionData }
  }

  if (actionData === `${TSK_PREFIX}add`) {
    setTaskSession(userId, {
      mode: 'add',
      step: 'title',
      draft: { priority: 'medium', dueDate: null, dueDateDisplay: 'None', category: '' },
    })
    const delivery = await promptAddStep(chatId, messageId, 'title')
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData, delivery }
  }

  if (actionData === `${TSK_PREFIX}back`) {
    const { expired, session } = await hydrateTaskSession(userId)
    if (expired || !session || session.mode !== 'add') {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Session expired.', showAlert: true })
      await deliverMessage(chatId, messageId, formatTaskDashboardMessage(), buildTaskDashboardKeyboard())
      return { handled: true, authorized: true, valid: false, action: actionData }
    }

    const order = ['title', 'description', 'priority', 'dueDate', 'category', 'confirm']
    const idx = order.indexOf(session.step)
    const prevStep = idx > 0 ? order[idx - 1] : 'title'
    session.step = prevStep
    setTaskSession(userId, session)
    await promptAddStep(chatId, messageId, prevStep)
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData, step: prevStep }
  }

  if (actionData === `${TSK_PREFIX}skip`) {
    const { expired, session } = await hydrateTaskSession(userId)
    if (expired || !session || session.mode !== 'add') {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Session expired.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }

    if (session.step === 'description') {
      session.draft.description = ''
      session.step = 'priority'
      setTaskSession(userId, session)
      await promptAddStep(chatId, messageId, 'priority')
    } else if (session.step === 'dueDate') {
      session.draft.dueDate = null
      session.draft.dueDateDisplay = 'None'
      session.step = 'category'
      setTaskSession(userId, session)
      await promptAddStep(chatId, messageId, 'category')
    } else if (session.step === 'category') {
      session.draft.category = ''
      session.step = 'confirm'
      setTaskSession(userId, session)
      await deliverMessage(chatId, messageId, formatTaskReviewMessage(session.draft), buildTaskConfirmKeyboard({ allowBack: true }))
    }
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${TSK_PREFIX}prio:`)) {
    const prio = actionData.split(':')[3]
    if (!['low', 'medium', 'high'].includes(prio)) {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Invalid priority.' })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
    const { expired, session } = await hydrateTaskSession(userId)
    if (expired || !session) {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Session expired.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }

    if (session.mode === 'add') {
      session.draft.priority = prio
      session.step = 'dueDate'
      setTaskSession(userId, session)
      await promptAddStep(chatId, messageId, 'dueDate')
    } else if (session.mode === 'edit') {
      const updated = await taskService.updateTask(userId, session.targetTaskId, { priority: prio })
      clearTaskSession(userId)
      await deliverMessage(chatId, messageId, formatTaskDetailMessage(updated), buildTaskDetailKeyboard(updated))
    }
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${TSK_PREFIX}stat:`)) {
    const status = actionData.split(':')[3]
    const { expired, session } = await hydrateTaskSession(userId)
    if (expired || !session || session.mode !== 'edit') {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Session expired.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
    const updated = await taskService.updateTask(userId, session.targetTaskId, { status })
    clearTaskSession(userId)
    await deliverMessage(chatId, messageId, formatTaskDetailMessage(updated), buildTaskDetailKeyboard(updated))
    await answerTelegramCallbackQuery(callbackQueryId, { text: 'Status updated.' })
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData === `${TSK_PREFIX}confirm`) {
    const { expired, session } = await hydrateTaskSession(userId)
    if (expired || !session || session.step !== 'confirm') {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Session expired or incomplete.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }

    if (!acquireTaskLock(userId)) {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Already saving...' })
      return { handled: true, authorized: true, valid: false, reason: 'duplicate_submission', action: actionData }
    }

    try {
      const created = await taskService.createTask(userId, {
        title: session.draft.title,
        description: session.draft.description || '',
        priority: session.draft.priority || 'medium',
        dueDate: session.draft.dueDate || null,
        category: session.draft.category || '',
      })
      clearTaskSession(userId)
      const delivery = await deliverMessage(
        chatId,
        messageId,
        `✅ <b>Task Created!</b>\n\n${formatTaskDetailMessage(created)}`,
        buildTaskDetailKeyboard(created),
      )
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Task saved!' })
      return { handled: true, authorized: true, valid: true, action: actionData, taskId: created.id, delivery }
    } catch (err) {
      releaseTaskLock(userId)
      await deliverMessage(chatId, messageId, `❌ <b>Save Failed</b>\n\n${escapeTelegramHtml(err.message)}`, buildBackToTaskDashboardKeyboard())
      await answerTelegramCallbackQuery(callbackQueryId, { text: err.message.slice(0, 180), showAlert: true })
      clearTaskSession(userId)
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
  }

  if (actionData === `${TSK_PREFIX}search`) {
    setTaskSession(userId, { mode: 'search', step: 'query' })
    await deliverMessage(chatId, messageId, '<b>🔍 Search Tasks</b>\n\nEnter a keyword (searches title, description, and category):', buildTaskWizardKeyboard())
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData === `${TSK_PREFIX}fdate`) {
    setTaskSession(userId, { mode: 'filter_date', step: 'date' })
    await deliverMessage(chatId, messageId, '<b>📆 Filter by Due Date</b>\n\nEnter a date (e.g. <code>2027-01-05</code>):', buildTaskWizardKeyboard())
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData === `${TSK_PREFIX}fcat`) {
    setTaskSession(userId, { mode: 'filter_cat', step: 'category' })
    await deliverMessage(chatId, messageId, '<b>🏷️ Filter by Category</b>\n\nEnter a category name:', buildTaskWizardKeyboard())
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${TSK_PREFIX}view:`)) {
    const taskId = actionData.split(':')[3]
    try {
      const task = await taskService.getTaskById(userId, taskId)
      const delivery = await deliverMessage(chatId, messageId, formatTaskDetailMessage(task), buildTaskDetailKeyboard(task))
      await answerTelegramCallbackQuery(callbackQueryId)
      return { handled: true, authorized: true, valid: true, action: actionData, delivery }
    } catch {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Task not found.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
  }

  if (actionData.startsWith(`${TSK_PREFIX}done:`)) {
    const taskId = actionData.split(':')[3]
    try {
      const updated = await taskService.completeTask(userId, taskId)
      await deliverMessage(chatId, messageId, formatTaskDetailMessage(updated), buildTaskDetailKeyboard(updated))
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Task marked as completed!' })
      return { handled: true, authorized: true, valid: true, action: actionData }
    } catch {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Task not found.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
  }

  if (actionData.startsWith(`${TSK_PREFIX}reopen:`)) {
    const taskId = actionData.split(':')[3]
    try {
      const updated = await taskService.reopenTask(userId, taskId)
      await deliverMessage(chatId, messageId, formatTaskDetailMessage(updated), buildTaskDetailKeyboard(updated))
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Task reopened.' })
      return { handled: true, authorized: true, valid: true, action: actionData }
    } catch {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Task not found.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
  }

  if (actionData.startsWith(`${TSK_PREFIX}edit:`)) {
    const taskId = actionData.split(':')[3]
    try {
      const task = await taskService.getTaskById(userId, taskId)
      await deliverMessage(chatId, messageId, `<b>✏️ Edit Task: ${escapeTelegramHtml(task.title)}</b>\n\nChoose a field to edit:`, buildTaskEditFieldKeyboard(task.id))
      await answerTelegramCallbackQuery(callbackQueryId)
      return { handled: true, authorized: true, valid: true, action: actionData }
    } catch {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Task not found.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
  }

  if (actionData.startsWith(`${TSK_PREFIX}efield:`)) {
    const [, , , taskId, field] = actionData.split(':')
    const allowed = ['title', 'description', 'priority', 'dueDate', 'category', 'status']
    if (!allowed.includes(field)) {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Invalid field.' })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }

    setTaskSession(userId, { mode: 'edit', step: `edit_${field}`, targetTaskId: taskId })
    if (field === 'priority') {
      await deliverMessage(chatId, messageId, '<b>🎯 Select new priority:</b>', buildPriorityKeyboard({ allowBack: false }))
    } else if (field === 'status') {
      await deliverMessage(chatId, messageId, '<b>📊 Select new status:</b>', buildStatusKeyboard())
    } else {
      const prompts = {
        title: 'Enter the new <b>title</b>:',
        description: 'Enter the new <b>description</b>:',
        dueDate: 'Enter the new <b>due date</b> (e.g. <code>2027-01-05</code>):',
        category: 'Enter the new <b>category</b>:',
      }
      await deliverMessage(chatId, messageId, `<b>✏️ Edit ${escapeTelegramHtml(field)}</b>\n\n${prompts[field]}`, buildTaskWizardKeyboard())
    }
    await answerTelegramCallbackQuery(callbackQueryId)
    return { handled: true, authorized: true, valid: true, action: actionData }
  }

  if (actionData.startsWith(`${TSK_PREFIX}del:`)) {
    const taskId = actionData.split(':')[3]
    try {
      const task = await taskService.getTaskById(userId, taskId)
      await deliverMessage(
        chatId,
        messageId,
        `<b>🗑️ Delete Task</b>\n\nAre you sure you want to delete "<b>${escapeTelegramHtml(task.title)}</b>"?`,
        buildTaskDeleteConfirmKeyboard(task.id),
      )
      await answerTelegramCallbackQuery(callbackQueryId)
      return { handled: true, authorized: true, valid: true, action: actionData }
    } catch {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Task not found.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
  }

  if (actionData.startsWith(`${TSK_PREFIX}delc:`)) {
    const taskId = actionData.split(':')[3]
    try {
      const deleted = await taskService.deleteTask(userId, taskId)
      await deliverMessage(
        chatId,
        messageId,
        `🗑️ Deleted task "<b>${escapeTelegramHtml(deleted.title)}</b>".`,
        buildBackToTaskDashboardKeyboard(),
      )
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Task deleted.' })
      return { handled: true, authorized: true, valid: true, action: actionData }
    } catch {
      await answerTelegramCallbackQuery(callbackQueryId, { text: 'Task not found or already deleted.', showAlert: true })
      return { handled: true, authorized: true, valid: false, action: actionData }
    }
  }

  await answerTelegramCallbackQuery(callbackQueryId, { text: 'Unsupported task action.' })
  return { handled: true, authorized: true, valid: false, action: actionData }
}

async function handleTaskTextInput({ text, userId, chatId }) {
  const { expired, session } = await hydrateTaskSession(userId)
  if (expired) {
    await sendTelegramMessage('⏱️ Your task session expired due to inactivity. Use /tasks or /assistant to start again.', {
      chatId: String(chatId),
      replyMarkup: buildTaskDashboardKeyboard(),
    })
    return { handled: true, expired: true }
  }

  if (!session) return { handled: false, reason: 'no_active_task_session' }

  const input = String(text || '').trim()

  if (session.mode === 'search') {
    clearTaskSession(userId)
    return showTaskList(userId, chatId, null, { search: input, title: 'SEARCH RESULTS' })
  }

  if (session.mode === 'filter_date') {
    const parsed = parseDueDateInput(input, DEFAULT_TIMEZONE)
    if (!parsed.valid) {
      await sendTelegramMessage(`❌ ${escapeTelegramHtml(parsed.error)}`, { chatId: String(chatId), replyMarkup: buildTaskWizardKeyboard() })
      return { handled: true, valid: false }
    }
    clearTaskSession(userId)
    return showTaskList(userId, chatId, null, { dueDate: input, title: 'TASKS BY DUE DATE' })
  }

  if (session.mode === 'filter_cat') {
    clearTaskSession(userId)
    return showTaskList(userId, chatId, null, { category: input, title: 'TASKS BY CATEGORY' })
  }

  if (session.mode === 'add') {
    switch (session.step) {
      case 'title': {
        if (!input || input.length > 200) {
          await sendTelegramMessage('❌ Task title must be 1–200 characters.', { chatId: String(chatId), replyMarkup: buildTaskWizardKeyboard() })
          return { handled: true, valid: false }
        }
        session.draft.title = input
        session.step = 'description'
        setTaskSession(userId, session)
        await promptAddStep(chatId, null, 'description')
        return { handled: true, step: 'description' }
      }
      case 'description': {
        session.draft.description = input.slice(0, 2000)
        session.step = 'priority'
        setTaskSession(userId, session)
        await promptAddStep(chatId, null, 'priority')
        return { handled: true, step: 'priority' }
      }
      case 'dueDate': {
        const parsed = parseDueDateInput(input, DEFAULT_TIMEZONE)
        if (!parsed.valid) {
          await sendTelegramMessage(`❌ ${escapeTelegramHtml(parsed.error)}`, {
            chatId: String(chatId),
            replyMarkup: buildTaskWizardKeyboard({ allowSkip: true, allowBack: true }),
          })
          return { handled: true, valid: false }
        }
        session.draft.dueDate = parsed.utcDate
        session.draft.dueDateDisplay = formatDueDateHuman(parsed.utcDate)
        session.step = 'category'
        setTaskSession(userId, session)
        await promptAddStep(chatId, null, 'category')
        return { handled: true, step: 'category' }
      }
      case 'category': {
        session.draft.category = input.slice(0, 80)
        session.step = 'confirm'
        setTaskSession(userId, session)
        await sendTelegramMessage(formatTaskReviewMessage(session.draft), {
          chatId: String(chatId),
          replyMarkup: buildTaskConfirmKeyboard({ allowBack: true }),
        })
        return { handled: true, step: 'confirm' }
      }
      default:
        return { handled: false, reason: 'unexpected_task_step' }
    }
  }

  if (session.mode === 'edit') {
    try {
      const updates = {}
      if (session.step === 'edit_title') updates.title = input
      else if (session.step === 'edit_description') updates.description = input
      else if (session.step === 'edit_category') updates.category = input
      else if (session.step === 'edit_dueDate') updates.dueDate = input
      else return { handled: false, reason: 'unexpected_task_edit_step' }

      const updated = await taskService.updateTask(userId, session.targetTaskId, updates)
      clearTaskSession(userId)
      await sendTelegramMessage(formatTaskDetailMessage(updated), {
        chatId: String(chatId),
        replyMarkup: buildTaskDetailKeyboard(updated),
      })
      return { handled: true, step: 'updated' }
    } catch (err) {
      await sendTelegramMessage(`❌ ${escapeTelegramHtml(err.message)}`, {
        chatId: String(chatId),
        replyMarkup: buildTaskWizardKeyboard(),
      })
      return { handled: true, valid: false }
    }
  }

  return { handled: false, reason: 'unhandled_task_session' }
}

module.exports = {
  handleTaskCommand,
  handleTaskCallback,
  handleTaskTextInput,
}
