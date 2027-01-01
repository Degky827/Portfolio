const mongoose = require('mongoose')

const assistantActivityLogSchema = new mongoose.Schema(
  {
    telegramUserId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 32,
    },
    chatId: {
      type: String,
      default: '',
      trim: true,
      maxlength: 32,
    },
    eventType: {
      type: String,
      enum: ['COMMAND', 'CALLBACK', 'AUTH_REJECTED', 'INVALID_INPUT', 'ERROR'],
      required: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    authorized: {
      type: Boolean,
      required: true,
    },
    status: {
      type: String,
      enum: ['success', 'rejected', 'error'],
      default: 'success',
    },
    reason: {
      type: String,
      default: '',
      trim: true,
      maxlength: 200,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
    collection: 'assistant_activity_logs',
  },
)

assistantActivityLogSchema.index({ telegramUserId: 1, createdAt: -1 })
assistantActivityLogSchema.index({ authorized: 1, createdAt: -1 })
assistantActivityLogSchema.index({ eventType: 1, createdAt: -1 })

module.exports = mongoose.model('AssistantActivityLog', assistantActivityLogSchema)
