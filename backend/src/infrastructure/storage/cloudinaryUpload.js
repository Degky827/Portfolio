const multer = require('multer')
const path = require('path')
const fs = require('fs')
const { cloudinary, isCloudinaryConfigured } = require('./cloudinary')
const { getStorageProvider } = require('./storage.service')

const uploadDir = path.resolve(__dirname, '..', '..', '..', 'uploads')
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true })
}

const localImageStorage = multer.diskStorage({
  destination(_req, _file, cb) {
    cb(null, uploadDir)
  },
  filename(_req, file, cb) {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`
    const ext = path.extname(file.originalname)
    cb(null, `${uniqueSuffix}${ext}`)
  },
})

const mediaFilter = (_req, file, cb) => {
  const allowed = /\.(jpg|jpeg|png|gif|webp|svg|avif|bmp|ico|mp4|webm|ogg|mov|m4v|mkv|avi|wmv|pdf|doc|docx|xls|xlsx|txt)$/i
  if (allowed.test(file.originalname)) {
    cb(null, true)
  } else {
    cb(new Error('File format not supported. Allowed: images, videos, and documents.'), false)
  }
}

async function processUploadedFile(file, req) {
  if (!file) return file
  const provider = getStorageProvider()

  // Default local URL
  const localRelativePath = `/uploads/${file.filename}`

  if (provider === 'cloudinary' && isCloudinaryConfigured) {
    try {
      const isVideo = (file.mimetype && file.mimetype.startsWith('video/')) || /\.(mp4|webm|ogg|mov|m4v|mkv|avi|wmv)$/i.test(file.originalname)
      const isDocument = (file.mimetype && file.mimetype === 'application/pdf') || /\.(pdf|doc|docx|xls|xlsx|txt)$/i.test(file.originalname)
      const resourceType = isVideo ? 'video' : isDocument ? 'raw' : 'image'

      const folder = req.body?.folder || (isVideo ? 'portfolio_assets/videos' : isDocument ? 'portfolio_assets/documents' : 'portfolio_assets/images')

      const uploadOptions = {
        folder,
        resource_type: resourceType,
      }

      if (resourceType === 'raw') {
        uploadOptions.use_filename = true
        uploadOptions.unique_filename = true
        uploadOptions.access_mode = 'public'
      }

      if (resourceType === 'image') {
        uploadOptions.transformation = [
          { width: 2560, height: 2560, crop: 'limit', quality: 'auto' },
        ]
      }

      const result = await cloudinary.uploader.upload(file.path, uploadOptions)
      fs.promises.unlink(file.path).catch(() => {})
      file.path = result.secure_url
      file.filename = result.public_id
      return file
    } catch (err) {
      console.warn(`[storage] Cloudinary upload notice (${err.message}), using local file fallback: ${localRelativePath}`)
      file.path = localRelativePath
      return file
    }
  }

  file.path = localRelativePath
  return file
}

function createUploadMiddleware(type = 'image') {
  const limit = 100 * 1024 * 1024 // 100MB to support HD videos and documents
  return multer({
    storage: localImageStorage,
    limits: { fileSize: limit },
    fileFilter: mediaFilter,
  })
}

function wrapMulter(fieldName, type = 'image') {
  return (req, res, next) => {
    const upload = createUploadMiddleware(type)
    upload.single(fieldName)(req, res, async (err) => {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ success: false, message: 'File exceeds maximum upload size (100MB)' })
        }
        return res.status(400).json({ success: false, message: err.message })
      }
      if (err) {
        return res.status(400).json({ success: false, message: err.message })
      }

      if (req.file) {
        await processUploadedFile(req.file, req)
      }

      next()
    })
  }
}

function wrapMulterFields(fieldConfig, type = 'image') {
  return (req, res, next) => {
    const upload = createUploadMiddleware(type)
    upload.fields(fieldConfig)(req, res, async (err) => {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ success: false, message: 'File exceeds maximum upload size (100MB)' })
        }
        return res.status(400).json({ success: false, message: err.message })
      }
      if (err) {
        return res.status(400).json({ success: false, message: err.message })
      }

      if (req.files) {
        const fileList = Object.values(req.files).flat()
        for (const file of fileList) {
          await processUploadedFile(file, req)
        }
      }

      next()
    })
  }
}

function uploadSingle(fieldName) {
  return wrapMulter(fieldName, 'image')
}

function uploadFields(fieldConfig) {
  return wrapMulterFields(fieldConfig, 'image')
}

function uploadSingleDocument(fieldName) {
  return wrapMulter(fieldName, 'document')
}

module.exports = { uploadSingle, uploadFields, uploadSingleDocument, getStorageProvider }
