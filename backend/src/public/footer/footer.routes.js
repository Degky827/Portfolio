const { Router } = require('express')
const rateLimit = require('express-rate-limit')
const { body } = require('express-validator')
const { authenticateToken } = require('../../shared/middleware/auth')
const { handleValidation } = require('../../shared/middleware/validate')
const { getFooterContent, updateFooterContent } = require('./footer.controller')
const {
  subscribeNewsletter,
  unsubscribeNewsletter,
  getNewsletterSubscribers,
  deleteNewsletterSubscriber,
  broadcastNewsletter,
} = require('./newsletter.controller')

const router = Router()

const newsletterLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: { success: false, message: 'Too many subscription attempts. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
})

router.get('/', getFooterContent)
router.put('/', authenticateToken, updateFooterContent)

router.post(
  '/newsletter/subscribe',
  newsletterLimiter,
  [body('email').trim().notEmpty().withMessage('Email is required').isEmail().withMessage('Please enter a valid email address')],
  handleValidation,
  subscribeNewsletter,
)
router.get('/newsletter/unsubscribe', unsubscribeNewsletter)
router.post('/newsletter/unsubscribe', unsubscribeNewsletter)
router.get('/newsletter/subscribers', authenticateToken, getNewsletterSubscribers)
router.delete('/newsletter/subscribers/:id', authenticateToken, deleteNewsletterSubscriber)
router.post(
  '/newsletter/broadcast',
  authenticateToken,
  [
    body('subject').trim().notEmpty().withMessage('Subject is required').isLength({ max: 200 }),
    body('message').trim().notEmpty().withMessage('Message is required').isLength({ max: 10000 }),
  ],
  handleValidation,
  broadcastNewsletter,
)

module.exports = router
