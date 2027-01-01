const multer = require('multer')
const os = require('os')
const path = require('path')
const fs = require('fs')
const { cloudinary, isCloudinaryConfigured } = require('./cloudinary')
const { getStorageProvider } = require('./storage.service')

const uploadDir = path.resolve(__dirname, '..', '..', '..', 'uploads')
const stagingDir = path.join(os.tmpdir(), 'portfolio-upload-staging')

function ensureDirSync(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true })
  }
}

const dynamicStorage = multer.diskStorage({
  destination(_req, _file, cb) {
    const targetDir = getStorageProvider() === 'local' ? uploadDir : stagingDir
    ensureDirSync(targetDir)
    cb(null, targetDir)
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
  const stagedFilePath = file.path

  if (provider === 'cloudinary') {
    if (!isCloudinaryConfigured) {
      if (stagedFilePath) {
        await fs.promises.unlink(stagedFilePath).catch(() => {})
      }
      throw new Error('Cloudinary storage is selected but credentials are missing.')
    }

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

      const useLargeUpload = resourceType === 'video' && Number(file.size || 0) > 10 * 1024 * 1024
      const result = useLargeUpload
        ? await cloudinary.uploader.upload_large(stagedFilePath, { ...uploadOptions, chunk_size: 6 * 1024 * 1024 })
        : await cloudinary.uploader.upload(stagedFilePath, uploadOptions)

      file.path = result.secure_url
      file.filename = result.public_id
      return file
    } finally {
      if (stagedFilePath) {
        await fs.promises.unlink(stagedFilePath).catch(() => {})
      }
    }
  }

  // Local provider stores directly inside backend/uploads/
  file.path = `/uploads/${file.filename}`
  return file
}

function createUploadMiddleware(type = 'image') {
  const limit = 100 * 1024 * 1024 // 100MB to support HD videos and documents
  return multer({
    storage: dynamicStorage,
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
        try {
          await processUploadedFile(req.file, req)
        } catch (uploadErr) {
          console.error('[storage] Upload processing failed:', uploadErr.message)
          return res.status(502).json({ success: false, message: 'Cloud media upload failed. Please try again.' })
        }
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
        try {
          for (const file of fileList) {
            await processUploadedFile(file, req)
          }
        } catch (uploadErr) {
          console.error('[storage] Multi-field upload processing failed:', uploadErr.message)
          await Promise.all(
            fileList
              .filter((f) => f?.path && !String(f.path).startsWith('http') && !String(f.path).startsWith('/uploads/'))
              .map((f) => fs.promises.unlink(f.path).catch(() => {})),
          )
          return res.status(502).json({ success: false, message: 'Cloud media upload failed. Please try again.' })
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

module.exports = { uploadSingle, uploadFields, uploadSingleDocument, getStorageProvider, processUploadedFile }
