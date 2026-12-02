const { Router } = require('express')
const { authenticateToken } = require('../../shared/middleware/auth')
const { getFooterContent, updateFooterContent } = require('./footer.controller')

const router = Router()

router.get('/', getFooterContent)
router.put('/', authenticateToken, updateFooterContent)

module.exports = router
