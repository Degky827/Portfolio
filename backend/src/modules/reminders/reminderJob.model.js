const mongoose = require('mongoose')
const { JOB_STATUSES, DEFAULT_MAX_ATTEMPTS } = require('./reminder.constants')

const reminderJobSchema = new mongoose.Schema(
  {
    jobKind: {
      type: String,
      enum: ['reminder', 'voice_test'],
      default: 'reminder',
    },
    reminderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AssistantReminder',
      required: function () {
        return this.jobKind !== 'voice_test'
      },
      default: null,
    },
    voiceTest: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    telegramUserId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 32,
    },
    // Database-enforced idempotency key: "<reminderId>:<scheduledForISO>"
    executionKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    scheduledFor: {
      type: Date,
      required: true,
    },
    runAt: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: JOB_STATUSES,
      default: 'pending',
    },
    deliveryChannel: {
      type: String,
      enum: ['text', 'voice'],
      default: 'text',
    },
    workerId: {
      type: String,
      default: '',
      trim: true,
    },
    lockedUntil: {
      type: Date,
      default: null,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxAttempts: {
      type: Number,
      default: DEFAULT_MAX_ATTEMPTS,
      min: 1,
    },
    lastError: {
      type: String,
      default: '',
      maxlength: 500,
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
    deliveryResult: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'assistant_reminder_jobs',
  },
)

reminderJobSchema.index({ status: 1, runAt: 1, lockedUntil: 1 })
reminderJobSchema.index({ status: 1, deliveryChannel: 1, runAt: 1, lockedUntil: 1 })
reminderJobSchema.index({ telegramUserId: 1, status: 1, runAt: 1, updatedAt: -1 })
reminderJobSchema.index({ reminderId: 1, status: 1 })

module.exports = mongoose.model('ReminderJob', reminderJobSchema)
