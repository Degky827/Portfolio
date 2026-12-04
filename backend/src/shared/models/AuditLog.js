const mongoose = require('mongoose')

const auditLogSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    actorName: {
      type: String,
      default: '',
    },
    actorEmail: {
      type: String,
      default: '',
    },
    actorRole: {
      type: String,
      default: '',
    },
    action: {
      type: String,
      required: [true, 'Action is required'],
      enum: [
        'LOGIN_SUCCESS',
        'LOGIN_FAILED',
        'LOGOUT',
        'TOKEN_REFRESH',
        'CREATE',
        'UPDATE',
        'DELETE',
        'ACCOUNT_LOCKED',
        'PASSWORD_CHANGE',
        'PASSWORD_RESET_REQUESTED',
        'PASSWORD_RESET',
        'ROLE_CHANGE',
        'ACCOUNT_DISABLED',
        'ACCOUNT_ENABLED',
        'GOOGLE_LOGIN',
        'TELEGRAM_LOGIN',
        'PUBLISH',
        'UNPUBLISH',
        'ARCHIVE',
        'RESTORE',
        'BACKUP',
        'IMPORT',
        'EXPORT',
        'CLEANUP',
        'SETTINGS_UPDATE',
      ],
    },
    resource: {
      type: String,
      default: '',
    },
    resourceId: {
      type: String,
      default: '',
    },
    details: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    ipAddress: {
      type: String,
      default: '',
    },
    userAgent: {
      type: String,
      default: '',
    },
    success: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  },
)

auditLogSchema.index({ createdAt: -1 })
auditLogSchema.index({ user: 1, createdAt: -1 })
auditLogSchema.index({ action: 1 })

module.exports = mongoose.model('AuditLog', auditLogSchema)
