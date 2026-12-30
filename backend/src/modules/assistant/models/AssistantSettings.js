const mongoose = require('mongoose')

const assistantSettingsSchema = new mongoose.Schema(
  {
    telegramUserId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      maxlength: 32,
    },
    timezone: {
      type: String,
      default: 'Africa/Addis_Ababa',
      trim: true,
      maxlength: 64,
    },
    language: {
      type: String,
      default: 'en',
      trim: true,
      maxlength: 16,
    },
    notificationsEnabled: {
      type: Boolean,
      default: true,
    },
    dailyBriefingEnabled: {
      type: Boolean,
      default: false,
    },
    morningBriefingTime: {
      type: String,
      default: '07:00',
      trim: true,
      maxlength: 5,
    },
    eveningReportEnabled: {
      type: Boolean,
      default: false,
    },
    eveningReportTime: {
      type: String,
      default: '20:00',
      trim: true,
      maxlength: 5,
    },
    defaultSnoozeMinutes: {
      type: Number,
      default: 15,
      min: 1,
      max: 1440,
    },
    maxSnoozesPerReminder: {
      type: Number,
      default: 5,
      min: 1,
      max: 20,
    },
    quietHoursEnabled: {
      type: Boolean,
      default: false,
    },
    quietHoursStart: {
      type: String,
      default: '22:00',
      trim: true,
      maxlength: 5,
    },
    quietHoursEnd: {
      type: String,
      default: '07:00',
      trim: true,
      maxlength: 5,
    },
    quietHoursBypassImportant: {
      type: Boolean,
      default: false,
    },
    voiceRepliesEnabled: {
      type: Boolean,
      default: false,
    },
    activeMode: {
      type: String,
      enum: ['idle', 'assistant'],
      default: 'assistant',
    },
  },
  {
    timestamps: true,
    collection: 'assistant_settings',
  },
)

module.exports = mongoose.model('AssistantSettings', assistantSettingsSchema)
