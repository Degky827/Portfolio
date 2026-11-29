const mongoose = require('mongoose')

const backupSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  type: {
    type: String,
    enum: ['manual', 'uploaded', 'auto'],
    default: 'manual',
  },
  fileSize: { type: Number, default: 0 },
  summary: { type: mongoose.Schema.Types.Mixed, default: {} },
  data: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: true, strict: false })

backupSchema.index({ createdAt: -1 })

module.exports = mongoose.model('Backup', backupSchema)
