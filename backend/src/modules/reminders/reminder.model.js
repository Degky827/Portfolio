const mongoose = require('mongoose')
const { REMINDER_TYPES, REMINDER_STATUSES } = require('./reminder.constants')

const reminderRecurrenceSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['none', 'daily', 'weekly', 'monthly'],
      default: 'none',
    },
    interval: {
      type: Number,
      default: 1,
      min: 1,
      max: 365,
    },
    weekdays: {
      type: [Number],
      default: [],
    },
    dayOfMonth: {
      type: Number,
      min: 1,
      max: 31,
      default: null,
    },
    endDate: {
      type: Date,
      default: null,
    },
  },
  { _id: false },
)

const assistantReminderSchema = new mongoose.Schema(
  {
    telegramUserId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 32,
    },
    title: {
      type: String,
      required: [true, 'Reminder title is required'],
      trim: true,
      maxlength: [200, 'Reminder title cannot exceed 200 characters'],
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: [2000, 'Description cannot exceed 2000 characters'],
    },
    type: {
      type: String,
      enum: REMINDER_TYPES,
      required: true,
    },
    priority: {
      type: String,
      enum: ['normal', 'important'],
      default: 'normal',
    },
    linkedScheduleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AssistantSchedule',
      default: null,
    },
    linkedTaskId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AssistantTask',
      default: null,
    },
    scheduledAt: {
      type: Date,
      required: true,
    },
    timezone: {
      type: String,
      default: 'Africa/Addis_Ababa',
      trim: true,
      maxlength: 64,
    },
    advanceMinutes: {
      type: Number,
      default: 0,
      min: 0,
      max: 10080,
    },
    recurrence: {
      type: reminderRecurrenceSchema,
      default: () => ({ type: 'none', interval: 1, weekdays: [] }),
    },
    status: {
      type: String,
      enum: REMINDER_STATUSES,
      default: 'active',
    },
    snoozedUntil: {
      type: Date,
      default: null,
    },
    snoozeCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    snoozeHistory: {
      type: [{
        snoozedAt: { type: Date, required: true },
        snoozedUntil: { type: Date, required: true },
        minutes: { type: Number, required: true },
      }],
      default: [],
    },
    nextExecutionAt: {
      type: Date,
      default: null,
    },
    lastExecutionAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'assistant_reminders',
  },
)

assistantReminderSchema.index({ telegramUserId: 1, status: 1, nextExecutionAt: 1 })
assistantReminderSchema.index({ linkedScheduleId: 1 }, { sparse: true })
assistantReminderSchema.index({ linkedTaskId: 1 }, { sparse: true })

module.exports = mongoose.model('AssistantReminder', assistantReminderSchema)
