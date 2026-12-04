const { Router } = require('express')
const { authenticateToken } = require('../../shared/middleware/auth')
const { uploadSingle, uploadSingleDocument } = require('../../infrastructure/storage/cloudinaryUpload')
const {
  uploadMedia, getMedia, getMediaItem, updateMedia, deleteMedia, bulkDeleteMedia, uploadDocument, proxyMediaFile,
} = require('./media.controller')

const router = Router()

router.post('/upload', authenticateToken, uploadSingle('file'), uploadMedia)
router.post('/upload-document', authenticateToken, uploadSingleDocument('file'), uploadDocument)
router.post('/bulk-delete', authenticateToken, bulkDeleteMedia)
router.get('/proxy', proxyMediaFile)
router.get('/', getMedia)
router.get('/:id', getMediaItem)
router.put('/:id', authenticateToken, updateMedia)
router.delete('/:id', authenticateToken, deleteMedia)

module.exports = router
