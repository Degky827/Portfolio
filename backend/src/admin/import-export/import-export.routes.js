const { Router } = require('express')
const { authenticateToken } = require('../../shared/middleware/auth')
const importUpload = require('./import-upload')
const { exportData, previewImport, executeImport, previewUPSSnapshot, importUPSSnapshot } = require('./import-export.controller')

const router = Router()

router.use(authenticateToken)

router.get('/export', exportData)
router.post('/preview', importUpload.single('file'), previewImport)
router.post('/import', executeImport)
router.post('/preview-ups', importUpload.single('file'), previewUPSSnapshot)
router.post('/import-ups', importUpload.single('file'), importUPSSnapshot)

module.exports = router
