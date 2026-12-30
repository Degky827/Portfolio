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
      default: 'UTC',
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
