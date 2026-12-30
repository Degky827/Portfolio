const REMINDER_TYPES = Object.freeze([
  'schedule_reminder',
  'task_deadline',
  'custom',
  'recurring',
  'morning_briefing',
  'evening_report',
])

const REMINDER_STATUSES = Object.freeze([
  'active',
  'paused',
  'completed',
  'cancelled',
])

const JOB_STATUSES = Object.freeze([
  'pending',
  'claimed',
  'processing',
  'retry_pending',
  'delivered',
  'cancelled',
  'failed',
])

const MAX_RETRIES = 3
const DEFAULT_MAX_ATTEMPTS = MAX_RETRIES + 1 // 1 initial + 3 retries
const BASE_BACKOFF_MS = 30 * 1000
const LEASE_TIMEOUT_MS = 2 * 60 * 1000
const WORKER_POLL_INTERVAL_MS = 5 * 1000

module.exports = {
  REMINDER_TYPES,
  REMINDER_STATUSES,
  JOB_STATUSES,
  MAX_RETRIES,
  DEFAULT_MAX_ATTEMPTS,
  BASE_BACKOFF_MS,
  LEASE_TIMEOUT_MS,
  WORKER_POLL_INTERVAL_MS,
}
