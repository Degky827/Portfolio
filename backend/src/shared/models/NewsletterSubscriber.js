const crypto = require('crypto')
const mongoose = require('mongoose')

const newsletterSubscriberSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, 'Email address is required'],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: [254, 'Email address is too long'],
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address'],
    },
    status: {
      type: String,
      enum: ['active', 'unsubscribed'],
      default: 'active',
    },
    source: {
      type: String,
      default: 'footer',
      trim: true,
    },
    unsubscribeToken: {
      type: String,
      default: () => crypto.randomBytes(24).toString('hex'),
    },
    subscribedAt: {
      type: Date,
      default: Date.now,
    },
    unsubscribedAt: {
      type: Date,
      default: null,
    },
    lastNotifiedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
)

newsletterSubscriberSchema.index({ status: 1, subscribedAt: -1 })
newsletterSubscriberSchema.index({ unsubscribeToken: 1 })

module.exports = mongoose.model('NewsletterSubscriber', newsletterSubscriberSchema)
