const mongoose = require('mongoose')

const certificateSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Certificate title is required'],
      trim: true,
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    type: {
      type: String,
      default: 'Certificate of Completion',
      trim: true,
    },
    detail: {
      type: String,
      default: '',
      trim: true,
    },
    issuer: {
      type: String,
      required: [true, 'Issuer organization is required'],
      trim: true,
    },
    issueDate: {
      type: String,
      default: '',
      trim: true,
    },
    credentialId: {
      type: String,
      default: '',
      trim: true,
    },
    verificationUrl: {
      type: String,
      default: '',
      trim: true,
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    skills: [{
      type: String,
      trim: true,
    }],
    imageUrl: {
      type: String,
      default: '',
      trim: true,
    },
    fileUrl: {
      type: String,
      default: '',
      trim: true,
    },
    fileName: {
      type: String,
      default: '',
      trim: true,
    },
    fileType: {
      type: String,
      default: '',
      trim: true,
    },
    cardGroup: {
      type: String,
      default: 'coders',
      trim: true,
    },
    badgeColor: {
      type: String,
      default: '#0284c7',
      trim: true,
    },
    iconType: {
      type: String,
      default: 'award',
      trim: true,
    },
    displayOrder: {
      type: Number,
      default: 0,
    },
    featured: {
      type: Boolean,
      default: true,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
  },
  {
    timestamps: true,
  }
)

certificateSchema.index({ displayOrder: 1, createdAt: -1 })

const certificateSettingSchema = new mongoose.Schema(
  {
    sectionTitle: {
      type: String,
      default: 'Certifications & Recognitions',
      trim: true,
    },
    sectionSubtitle: {
      type: String,
      default: 'A testament to my skills, dedication, and commitment to continuous learning.',
      trim: true,
    },
    categories: [
      {
        key: { type: String, required: true, trim: true },
        title: { type: String, required: true, trim: true },
        type: { type: String, default: 'Certificate of Achievement', trim: true },
        detail: { type: String, default: '', trim: true },
        issuer: { type: String, default: '', trim: true },
        issueDate: { type: String, default: '', trim: true },
        iconType: { type: String, default: 'award', trim: true },
        badgeColor: { type: String, default: '#0284c7', trim: true },
        imageUrl: { type: String, default: '', trim: true },
        displayOrder: { type: Number, default: 0 },
      },
    ],
  },
  {
    timestamps: true,
  }
)

const Certificate = mongoose.model('Certificate', certificateSchema)
const CertificateSetting = mongoose.model('CertificateSetting', certificateSettingSchema)

module.exports = {
  Certificate,
  CertificateSetting,
}
