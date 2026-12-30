const mongoose = require('mongoose')

const assistantTaskSchema = new mongoose.Schema(
  {
    telegramUserId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 32,
    },
    title: {
      type: String,
      required: [true, 'Task title is required'],
      trim: true,
      maxlength: [200, 'Task title cannot exceed 200 characters'],
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: [2000, 'Description cannot exceed 2000 characters'],
    },
    status: {
      type: String,
      enum: ['pending', 'in_progress', 'completed', 'cancelled'],
      default: 'pending',
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high'],
      default: 'medium',
    },
    dueDate: {
      type: Date,
      default: null,
    },
    category: {
      type: String,
      default: '',
      trim: true,
      maxlength: [80, 'Category cannot exceed 80 characters'],
    },
    completedAt: {
      type: Date,
      default: null,
    },
    linkedScheduleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AssistantSchedule',
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'assistant_tasks',
  },
)

assistantTaskSchema.index({ telegramUserId: 1, status: 1, dueDate: 1 })
assistantTaskSchema.index({ telegramUserId: 1, priority: 1, createdAt: -1 })
assistantTaskSchema.index({ telegramUserId: 1, category: 1 })
assistantTaskSchema.index({ telegramUserId: 1, linkedScheduleId: 1 }, { sparse: true })

module.exports = mongoose.model('AssistantTask', assistantTaskSchema)
