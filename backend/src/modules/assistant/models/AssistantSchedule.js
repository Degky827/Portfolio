const mongoose = require('mongoose')

const recurrenceSchema = new mongoose.Schema(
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
    // ISO weekdays: 1 (Monday) .. 7 (Sunday)
    weekdays: {
      type: [Number],
      default: [],
      validate: {
        validator: (arr) => arr.every((d) => Number.isInteger(d) && d >= 1 && d <= 7),
        message: 'Weekdays must be integers between 1 (Monday) and 7 (Sunday).',
      },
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
    // Local YYYY-MM-DD dates in schedule timezone excluded from this series
    excludedDates: {
      type: [String],
      default: [],
    },
  },
  { _id: false },
)

const assistantScheduleSchema = new mongoose.Schema(
  {
    telegramUserId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 32,
    },
    title: {
      type: String,
      required: [true, 'Schedule title is required'],
      trim: true,
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: [2000, 'Description cannot exceed 2000 characters'],
    },
    startAt: {
      type: Date,
      required: [true, 'Start date and time are required'],
    },
    endAt: {
      type: Date,
      required: [true, 'End date and time are required'],
    },
    timezone: {
      type: String,
      default: 'Africa/Addis_Ababa',
      trim: true,
      maxlength: 64,
    },
    location: {
      type: String,
      default: '',
      trim: true,
      maxlength: [300, 'Location cannot exceed 300 characters'],
    },
    status: {
      type: String,
      enum: ['scheduled', 'completed', 'cancelled'],
      default: 'scheduled',
    },
    recurrence: {
      type: recurrenceSchema,
      default: () => ({ type: 'none', interval: 1, weekdays: [], excludedDates: [] }),
    },
  },
  {
    timestamps: true,
    collection: 'assistant_schedules',
  },
)

assistantScheduleSchema.index({ telegramUserId: 1, startAt: 1, endAt: 1 })
assistantScheduleSchema.index({ telegramUserId: 1, status: 1, startAt: 1 })
assistantScheduleSchema.index({ telegramUserId: 1, 'recurrence.type': 1, startAt: 1 })

module.exports = mongoose.model('AssistantSchedule', assistantScheduleSchema)
