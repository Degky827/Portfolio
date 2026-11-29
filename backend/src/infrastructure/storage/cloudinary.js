const cloudinary = require('cloudinary').v2
const { CloudinaryStorage } = require('multer-storage-cloudinary')

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME || '',
  api_key: process.env.CLOUDINARY_API_KEY || '',
  api_secret: process.env.CLOUDINARY_API_SECRET || '',
})

const isCloudinaryConfigured = Boolean(
  process.env.CLOUDINARY_CLOUD_NAME &&
  process.env.CLOUDINARY_API_KEY &&
  process.env.CLOUDINARY_API_SECRET,
)

const portfolioStorage = new CloudinaryStorage({
  cloudinary,
  params: async (req, file) => {
    const isVideo = (file.mimetype && file.mimetype.startsWith('video/')) || /\.(mp4|webm|ogg|mov|m4v|mkv|avi)$/i.test(file.originalname)
    const isDocument = (file.mimetype && file.mimetype === 'application/pdf') || /\.(pdf|doc|docx|xls|xlsx|txt)$/i.test(file.originalname)
    const folder = req.body?.folder || (isVideo ? 'portfolio_assets/videos' : isDocument ? 'portfolio_assets/documents' : 'portfolio_assets/images')

    if (isVideo) {
      return {
        folder,
        resource_type: 'video',
      }
    }

    if (isDocument) {
      return {
        folder,
        resource_type: 'raw',
      }
    }

    return {
      folder,
      resource_type: 'image',
      transformation: [
        { width: 2560, height: 2560, crop: 'limit', quality: 'auto' },
      ],
    }
  },
})

module.exports = { cloudinary, isCloudinaryConfigured, portfolioStorage }

