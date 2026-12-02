const express = require('express')
const rateLimit = require('express-rate-limit')
const { authenticateToken } = require('../../shared/middleware/auth')
const { autofillController, guideController } = require('../controllers/adminAi.controller')

const router = express.Router()

const adminAiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { success: false, message: 'Too many AI requests. Please wait a moment.' },
  standardHeaders: true,
  legacyHeaders: false,
})

router.post('/autofill', authenticateToken, adminAiLimiter, autofillController)
router.post('/guide', authenticateToken, adminAiLimiter, guideController)

module.exports = router
