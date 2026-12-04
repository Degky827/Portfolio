const express = require('express')
const router = express.Router()
const { authenticateToken } = require('../../shared/middleware/auth')
const {
  getCertificates,
  getCertificateById,
  createCertificate,
  updateCertificate,
  deleteCertificate,
  reorderCertificates,
  getCertificateSettings,
  updateCertificateSettings,
  serveCertificateFile,
} = require('./certificate.controller')

// Public routes
router.get('/', getCertificates)
router.get('/settings', getCertificateSettings)
router.get('/:id/file', serveCertificateFile)
router.get('/:id', getCertificateById)

// Authenticated admin routes
router.post('/', authenticateToken, createCertificate)
router.put('/settings', authenticateToken, updateCertificateSettings)
router.put('/reorder/all', authenticateToken, reorderCertificates)
router.put('/:id', authenticateToken, updateCertificate)
router.delete('/:id', authenticateToken, deleteCertificate)

module.exports = router
