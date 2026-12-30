const mongoose = require('mongoose')

const assistantSessionSchema = new mongoose.Schema(
  {
    telegramUserId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 32,
    },
    flow: {
      type: String,
      enum: ['schedule', 'task', 'reminder'],
      required: true,
    },
    mode: { type: String, default: '' },
    step: { type: String, default: '' },
    draft: { type: mongoose.Schema.Types.Mixed, default: {} },
    targetScheduleId: { type: String, default: '' },
    targetTaskId: { type: String, default: '' },
    editScope: { type: String, default: '' },
    occurrenceDate: { type: String, default: '' },
    submitting: { type: Boolean, default: false },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
    collection: 'assistant_sessions',
  },
)

assistantSessionSchema.index({ telegramUserId: 1, flow: 1 }, { unique: true })
assistantSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

module.exports = mongoose.model('AssistantSession', assistantSessionSchema)
