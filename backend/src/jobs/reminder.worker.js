#!/usr/bin/env node

const connectDB = require('../infrastructure/database/db')
const AssistantReminder = require('../modules/reminders/reminder.model')
const ReminderJob = require('../modules/reminders/reminderJob.model')
const { startWorkerLoop, stopWorkerLoop } = require('../modules/reminders/reminder.worker')

async function startStandaloneWorker() {
  await connectDB()
  await Promise.all([
    AssistantReminder.syncIndexes(),
    ReminderJob.syncIndexes(),
  ])

  const workerId = startWorkerLoop()
  console.log(`[reminder-worker-process] Ready (${workerId})`)

  const shutdown = (signal) => {
    console.log(`[reminder-worker-process] ${signal} received, shutting down gracefully...`)
    stopWorkerLoop()
    process.exit(0)
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}

if (require.main === module) {
  startStandaloneWorker().catch((err) => {
    console.error('[reminder-worker-process] Fatal startup error:', err.message)
    process.exit(1)
  })
}

module.exports = { startStandaloneWorker }
