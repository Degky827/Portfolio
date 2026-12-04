const mongoose = require('mongoose')
const bcrypt = require('bcryptjs')

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      minlength: [8, 'Password must be at least 8 characters'],
    },
    googleId: {
      type: String,
      default: '',
    },
    telegramId: {
      type: String,
      default: '',
    },
    telegramUsername: {
      type: String,
      default: '',
    },
    provider: {
      type: String,
      enum: ['local', 'google', 'telegram'],
      default: 'local',
    },
    role: {
      type: String,
      enum: ['super_admin'],
      default: 'super_admin',
    },
    avatar: {
      type: String,
      default: '',
    },
    displayName: {
      type: String,
      default: '',
      trim: true,
    },
    phone: {
      type: String,
      default: '',
      trim: true,
    },
    bio: {
      type: String,
      default: '',
    },
    location: {
      type: String,
      default: '',
      trim: true,
    },
    socialLinks: {
      linkedin: { type: String, default: '' },
      github: { type: String, default: '' },
      portfolioUrl: { type: String, default: '' },
    },
    theme: {
      type: String,
      enum: ['light', 'dark', 'system'],
      default: 'system',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    lastLogin: {
      type: Date,
      default: null,
    },
    failedLoginAttempts: {
      type: Number,
      default: 0,
    },
    lockedUntil: {
      type: Date,
      default: null,
    },
    lastFailedLoginAt: {
      type: Date,
      default: null,
    },
    passwordChangedAt: {
      type: Date,
      default: null,
    },
    passwordHistory: {
      type: [{
        passwordHash: { type: String, required: true },
        changedAt: { type: Date, default: Date.now },
      }],
      default: [],
      select: false,
    },
    resetPasswordTokenHash: {
      type: String,
      default: '',
      select: false,
    },
    resetPasswordExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
    refreshTokens: [{
      token: String,
      authMethod: { type: String, default: '' },
      device: { type: String, default: '' },
      browser: { type: String, default: '' },
      os: { type: String, default: '' },
      ipAddress: { type: String, default: '' },
      createdAt: { type: Date, default: Date.now },
      lastActiveAt: { type: Date, default: Date.now },
    }],
    twoFactorSecret: {
      type: String,
      default: '',
    },
    twoFactorEnabled: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  },
)

userSchema.pre('save', async function () {
  if (!this.isModified('password') || !this.password) return
  const salt = await bcrypt.genSalt(12)
  this.password = await bcrypt.hash(this.password, salt)
  this.passwordChangedAt = new Date()
  this.passwordHistory = [
    { passwordHash: this.password, changedAt: this.passwordChangedAt },
    ...(this.passwordHistory || []),
  ].slice(0, 24)
})

userSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.password || typeof candidatePassword !== 'string') return false
  return bcrypt.compare(candidatePassword, this.password)
}

userSchema.methods.toJSON = function () {
  const obj = this.toObject()
  delete obj.password
  delete obj.refreshTokens
  delete obj.failedLoginAttempts
  delete obj.lockedUntil
  delete obj.lastFailedLoginAt
  delete obj.passwordHistory
  delete obj.resetPasswordTokenHash
  delete obj.resetPasswordExpiresAt
  delete obj.twoFactorSecret
  delete obj.googleId
  delete obj.telegramId
  return obj
}

module.exports = mongoose.model('User', userSchema)
