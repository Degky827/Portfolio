const express = require('express')
const rateLimit = require('express-rate-limit')
const router = express.Router()
const { authenticateToken } = require('../../shared/middleware/auth')
const userController = require('../users/users.controller')
const {
  loginStep1, verify2FA, logout, refresh, getMe, setup2FA, verify2FASetup, disable2FA,
  forgotPassword, resetPassword,
} = require('./auth.controller')
const { googleLogin } = require('./google-auth.controller')
const { telegramLoginStart, telegramCallback } = require('./telegram-auth.controller')

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { success: false, message: 'Too many login attempts. Try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
})

const totpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { success: false, message: 'Too many 2FA attempts. Try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
})

const googleLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: { success: false, message: 'Too many Google sign-in attempts. Try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
})

const telegramLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { success: false, message: 'Too many Telegram sign-in attempts. Try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
})

const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { success: false, message: 'Too many password reset requests. Try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
})

const resetPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { success: false, message: 'Too many password reset attempts. Try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
})

router.post('/login', loginLimiter, loginStep1)
router.post('/verify-2fa', totpLimiter, verify2FA)
router.post('/google', googleLimiter, googleLogin)
router.get('/telegram/login', telegramLimiter, telegramLoginStart)
router.get('/telegram/callback', telegramLimiter, telegramCallback)
router.post('/forgot-password', forgotPasswordLimiter, forgotPassword)
router.post('/reset-password', resetPasswordLimiter, resetPassword)
router.post('/logout', authenticateToken, logout)
router.post('/refresh', refresh)
router.get('/csrf', (_req, res) => res.json({ success: true }))
router.get('/me', authenticateToken, getMe)
router.patch('/me', authenticateToken, userController.updateMe)
router.post('/setup-2fa', authenticateToken, setup2FA)
router.post('/verify-2fa-setup', authenticateToken, verify2FASetup)
router.post('/disable-2fa', authenticateToken, disable2FA)

module.exports = router
