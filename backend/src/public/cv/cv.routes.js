const express = require('express')
const router = express.Router()
const { authenticateToken } = require('../../shared/middleware/auth')
const { getCVContent, updateCVContent, aiSyncCV } = require('./cv.controller')

router.get('/', getCVContent)
router.put('/', authenticateToken, updateCVContent)
router.post('/ai-sync', authenticateToken, aiSyncCV)

module.exports = router
