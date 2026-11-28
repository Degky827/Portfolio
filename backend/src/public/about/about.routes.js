const { Router } = require('express')
const { authenticateToken } = require('../../shared/middleware/auth')
const { uploadSingle } = require('../../infrastructure/storage/cloudinaryUpload')
const {
  getAboutContent,
  getAboutContentDraft,
  publishAboutContent,
  updateAboutContent,
} = require('./about.controller')

const router = Router()

router.get('/', getAboutContent)
router.get('/admin', authenticateToken, getAboutContentDraft)
router.post('/publish', authenticateToken, publishAboutContent)
router.put('/', authenticateToken, uploadSingle('profileImage'), updateAboutContent)

module.exports = router
