const mongoose = require('mongoose')

const assistantUserSchema = new mongoose.Schema(
  {
    telegramUserId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      maxlength: 32,
    },
    firstName: {
      type: String,
      default: '',
      trim: true,
      maxlength: 100,
    },
    lastName: {
      type: String,
      default: '',
      trim: true,
      maxlength: 100,
    },
    // Stored for display/audit only — never used for authentication
    username: {
      type: String,
      default: '',
      trim: true,
      maxlength: 100,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    lastInteractionAt: {
      type: Date,
      default: Date.now,
    },
    interactionCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    collection: 'assistant_users',
  },
)

assistantUserSchema.index({ lastInteractionAt: -1 })

module.exports = mongoose.model('AssistantUser', assistantUserSchema)
