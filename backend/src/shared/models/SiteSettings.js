const mongoose = require('mongoose')

const siteSettingsSchema = new mongoose.Schema({
  brandName: { type: String, default: '' },
  professionalBadge: { type: String, default: '' },
  logoText: { type: String, default: '' },
  logoImage: { type: String, default: '' },
  logoSvg: { type: String, default: '' },
  logoSubtitle: { type: String, default: '' },
  logoEnabled: { type: Boolean, default: true },
  logoWidth: { type: Number, default: 40 },
  logoHeight: { type: Number, default: 40 },
  logoBorderRadius: { type: Number, default: 8 },
  logoBgColor: { type: String, default: 'transparent' },
  logoPosition: { type: String, enum: ['left', 'center', 'right'], default: 'left' },
  greeting: { type: String, default: "Hi, I'm" },
  typingWords: { type: [String], default: [] },
  shortIntroduction: { type: String, default: '' },

  email: { type: String, default: '' },
  phone: { type: String, default: '' },
  contactButtonText: { type: String, default: '' },
  contactButtonLink: { type: String, default: '' },

  resume: {
    url: { type: String, default: '' },
    fileName: { type: String, default: '' },
    buttonText: { type: String, default: '' },
  },

  socialLinks: {
    github: { type: String, default: '' },
    linkedin: { type: String, default: '' },
    twitter: { type: String, default: '' },
    telegram: { type: String, default: '' },
    facebook: { type: String, default: '' },
    instagram: { type: String, default: '' },
    youtube: { type: String, default: '' },
  },

  brandDescription: { type: String, default: '' },
  copyrightText: { type: String, default: '' },

  theme: {
    primaryColor: { type: String, default: '#6366f1' },
    secondaryColor: { type: String, default: '#10b981' },
  },

  skillsViewMode: {
    type: String,
    enum: ['3d', 'balanced'],
    default: '3d',
  },
}, { timestamps: true })

module.exports = mongoose.model('SiteSettings', siteSettingsSchema)
