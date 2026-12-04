const { Certificate, CertificateSetting } = require('../../shared/models/Certificate')
const { createNotification } = require('../../admin/notifications/notifications.controller')
const { auditLog } = require('../../shared/utilities/auditLogger')
const { escapeRegex } = require('../../shared/utilities/escapeRegex')
const { emitToAll } = require('../../infrastructure/socket')
const { syncCVContent } = require('../../shared/services/cvSyncService')
const { resolveStoredFileBuffer } = require('../../infrastructure/storage/storage.service')

const DEFAULT_CREDENTIALS = [
  {
    title: 'Ethio Coders',
    type: 'Certificate of Completion',
    detail: 'Advanced Web Development',
    issuer: 'Ministry of Innovation and Technology & Udacity',
    issueDate: '2024',
    credentialId: 'ETH-WD-84920',
    skills: ['Frontend Architecture', 'Full-Stack JavaScript', 'Web Performance'],
    cardGroup: 'coders',
    iconType: 'coders',
    badgeColor: '#0284c7',
    verificationUrl: 'https://ethiocoders.et/',
    description: 'Comprehensive program covering modern full-stack web applications, component architecture, responsive layouts, and performance profiling.',
    displayOrder: 1,
    featured: true,
    status: 'active',
  },
  {
    title: 'e-SHE',
    type: 'e-SHE Online Learning',
    detail: 'Digital Skills for Professionals',
    issuer: 'Ministry of Education & Arizona State University',
    issueDate: '2023',
    credentialId: 'ESHE-DIG-59218',
    skills: ['Digital Transformation', 'Professional Computing', 'Cloud Systems'],
    cardGroup: 'eshe',
    iconType: 'eshe',
    badgeColor: '#0d9488',
    verificationUrl: 'https://eshe.edu.et/',
    description: 'Specialized coursework on digital transformation in education, digital workspace collaboration, cloud tools, and professional computing ethics.',
    displayOrder: 2,
    featured: true,
    status: 'active',
  },
  {
    title: 'Networking Designing',
    type: 'Certificate of Achievement',
    detail: 'Network Infrastructure & Security',
    issuer: 'Cisco Networking Academy',
    issueDate: '2023',
    credentialId: 'CSCO-NET-10943',
    skills: ['Routing & Switching', 'VLAN & Subnetting', 'Firewall Policies', 'Network Security'],
    cardGroup: 'network',
    iconType: 'network',
    badgeColor: '#2563eb',
    verificationUrl: 'https://www.netacad.com/',
    description: 'Rigorous certification covering enterprise routing protocols, switch configurations, VLAN isolation, firewall policies, and secure network defense.',
    displayOrder: 3,
    featured: true,
    status: 'active',
  },
  {
    title: 'Hackathon Computation in 24h',
    type: 'Certificate of Participation',
    detail: 'Innovation & Problem Solving',
    issuer: 'Bahir Dar University Innovation Hub',
    issueDate: '2024',
    credentialId: 'BDU-HACK-24HR',
    skills: ['Rapid Prototyping', 'Team Collaboration', 'Real-time Systems', 'Creative Problem Solving'],
    cardGroup: 'trophy',
    iconType: 'trophy',
    badgeColor: '#d97706',
    verificationUrl: 'https://bdu.edu.et/',
    description: 'High-intensity 24-hour engineering hackathon developing real-time software prototypes, collaborative architecture, and algorithm problem-solving under strict time constraints.',
    displayOrder: 4,
    featured: true,
    status: 'active',
  },
]

async function ensureDefaultCertificates() {
  const count = await Certificate.countDocuments()
  if (count === 0) {
    await Certificate.insertMany(DEFAULT_CREDENTIALS)
    console.log('[certificates] Seeded default credentials')
  }
}

// ── GET ALL CERTIFICATES ──
async function getCertificates(req, res) {
  try {
    await ensureDefaultCertificates()
    const { search, status, featured } = req.query
    const query = {}

    if (status) {
      query.status = status
    }
    if (featured === 'true') {
      query.featured = true
    } else if (featured === 'false') {
      query.featured = false
    }
    if (search) {
      const safe = escapeRegex(search)
      query.$or = [
        { title: { $regex: safe, $options: 'i' } },
        { issuer: { $regex: safe, $options: 'i' } },
        { detail: { $regex: safe, $options: 'i' } },
        { description: { $regex: safe, $options: 'i' } },
        { skills: { $regex: safe, $options: 'i' } },
      ]
    }

    const certificates = await Certificate.find(query).sort({ displayOrder: 1, createdAt: -1 })
    res.json({ success: true, certificates, count: certificates.length })
  } catch (error) {
    console.error('[certificates] getCertificates error:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch certificates' })
  }
}

// ── GET SINGLE CERTIFICATE ──
async function getCertificateById(req, res) {
  try {
    const certificate = await Certificate.findById(req.params.id)
    if (!certificate) {
      return res.status(404).json({ success: false, message: 'Certificate not found' })
    }
    res.json({ success: true, certificate })
  } catch (error) {
    console.error('[certificates] getCertificateById error:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch certificate' })
  }
}

// ── CREATE CERTIFICATE ──
async function createCertificate(req, res) {
  try {
    const {
      title,
      type,
      detail,
      issuer,
      issueDate,
      credentialId,
      verificationUrl,
      description,
      skills,
      imageUrl,
      fileUrl,
      fileName,
      fileType,
      cardGroup,
      badgeColor,
      iconType,
      displayOrder,
      featured,
      status,
    } = req.body

    if (!title || !issuer) {
      return res.status(400).json({ success: false, message: 'Title and Issuer are required' })
    }

    const parsedSkills = Array.isArray(skills)
      ? skills
      : typeof skills === 'string'
        ? skills.split(',').map((s) => s.trim()).filter(Boolean)
        : []

    const count = await Certificate.countDocuments()

    const certificate = await Certificate.create({
      title,
      type: type || 'Certificate of Completion',
      detail: detail || '',
      issuer,
      issueDate: issueDate || '',
      credentialId: credentialId || '',
      verificationUrl: verificationUrl || '',
      description: description || '',
      skills: parsedSkills,
      imageUrl: imageUrl || '',
      fileUrl: fileUrl || '',
      fileName: fileName || '',
      fileType: fileType || '',
      cardGroup: cardGroup || 'coders',
      badgeColor: badgeColor || '#0284c7',
      iconType: iconType || (cardGroup || 'award'),
      displayOrder: displayOrder !== undefined ? parseInt(displayOrder, 10) : count + 1,
      featured: featured !== undefined ? Boolean(featured) : true,
      status: status || 'active',
    })

    await createNotification({
      type: 'certificate_created',
      title: 'Certificate Added',
      message: `"${title}" issued by ${issuer} has been created`,
      link: '/admin/certificates',
      metadata: { certificateId: certificate._id },
    })

    res.status(201).json({ success: true, certificate, message: 'Certificate created successfully' })
    await auditLog({
      userId: req.user?._id,
      action: 'CREATE',
      resource: 'Certificate',
      resourceId: certificate._id,
      details: { title, issuer },
      req,
    })
    emitToAll('content:updated', { type: 'certificates' })
    await syncCVContent(['certifications'], { aiAnalyze: true, trigger: 'certificates_updated' })
    emitToAll('certificates:updated')
  } catch (error) {
    console.error('[certificates] createCertificate error:', error)
    res.status(500).json({ success: false, message: error.message || 'Failed to create certificate' })
  }
}

// ── UPDATE CERTIFICATE ──
async function updateCertificate(req, res) {
  try {
    const certificate = await Certificate.findById(req.params.id)
    if (!certificate) {
      return res.status(404).json({ success: false, message: 'Certificate not found' })
    }

    const fields = [
      'title', 'type', 'detail', 'issuer', 'issueDate',
      'credentialId', 'verificationUrl', 'description',
      'imageUrl', 'fileUrl', 'fileName', 'fileType', 'cardGroup',
      'badgeColor', 'iconType', 'status',
    ]

    fields.forEach((f) => {
      if (req.body[f] !== undefined) {
        certificate[f] = req.body[f]
      }
    })

    if (req.body.skills !== undefined) {
      certificate.skills = Array.isArray(req.body.skills)
        ? req.body.skills
        : typeof req.body.skills === 'string'
          ? req.body.skills.split(',').map((s) => s.trim()).filter(Boolean)
          : []
    }

    if (req.body.displayOrder !== undefined) {
      certificate.displayOrder = parseInt(req.body.displayOrder, 10) || 0
    }

    if (req.body.featured !== undefined) {
      certificate.featured = Boolean(req.body.featured)
    }

    await certificate.save()

    res.json({ success: true, certificate, message: 'Certificate updated successfully' })
    await auditLog({
      userId: req.user?._id,
      action: 'UPDATE',
      resource: 'Certificate',
      resourceId: certificate._id,
      details: { title: certificate.title },
      req,
    })
    emitToAll('content:updated', { type: 'certificates' })
    await syncCVContent(['certifications'], { aiAnalyze: true, trigger: 'certificates_updated' })
    emitToAll('certificates:updated')
  } catch (error) {
    console.error('[certificates] updateCertificate error:', error)
    res.status(500).json({ success: false, message: error.message || 'Failed to update certificate' })
  }
}

// ── DELETE CERTIFICATE ──
async function deleteCertificate(req, res) {
  try {
    const certificate = await Certificate.findById(req.params.id)
    if (!certificate) {
      return res.status(404).json({ success: false, message: 'Certificate not found' })
    }

    const title = certificate.title
    await Certificate.findByIdAndDelete(req.params.id)

    res.json({ success: true, message: 'Certificate deleted successfully' })
    await auditLog({
      userId: req.user?._id,
      action: 'DELETE',
      resource: 'Certificate',
      resourceId: req.params.id,
      details: { title },
      req,
    })
    emitToAll('content:updated', { type: 'certificates' })
    await syncCVContent(['certifications'], { aiAnalyze: true, trigger: 'certificates_updated' })
    emitToAll('certificates:updated')
  } catch (error) {
    console.error('[certificates] deleteCertificate error:', error)
    res.status(500).json({ success: false, message: 'Failed to delete certificate' })
  }
}

// ── REORDER ALL CERTIFICATES ──
async function reorderCertificates(req, res) {
  try {
    const { order } = req.body
    if (!Array.isArray(order)) {
      return res.status(400).json({ success: false, message: 'Order array is required' })
    }

    const ops = order.map((item, idx) => ({
      updateOne: {
        filter: { _id: item.id || item._id },
        update: { displayOrder: idx + 1 },
      },
    }))

    if (ops.length > 0) {
      await Certificate.bulkWrite(ops)
    }

    res.json({ success: true, message: 'Certificates reordered successfully' })
    emitToAll('content:updated', { type: 'certificates' })
    await syncCVContent(['certifications'], { aiAnalyze: true, trigger: 'certificates_updated' })
    emitToAll('certificates:updated')
  } catch (error) {
    console.error('[certificates] reorder error:', error)
    res.status(500).json({ success: false, message: 'Failed to reorder certificates' })
  }
}

const DEFAULT_CATEGORIES = [
  {
    key: 'coders',
    title: 'Ethio Coders',
    type: 'Certificate of Completion',
    detail: 'Advanced Web Development',
    issuer: 'Ministry of Innovation and Technology & Udacity',
    issueDate: '2024',
    iconType: 'coders',
    badgeColor: '#0284c7',
    displayOrder: 1,
  },
  {
    key: 'eshe',
    title: 'e-SHE',
    type: 'e-SHE Online Learning',
    detail: 'Digital Skills for Professionals',
    issuer: 'Ministry of Education & Arizona State University',
    issueDate: '2023',
    iconType: 'eshe',
    badgeColor: '#0d9488',
    displayOrder: 2,
  },
  {
    key: 'network',
    title: 'Networking Designing',
    type: 'Certificate of Achievement',
    detail: 'Network Infrastructure & Security',
    issuer: 'Cisco Networking Academy',
    issueDate: '2023',
    iconType: 'network',
    badgeColor: '#2563eb',
    displayOrder: 3,
  },
  {
    key: 'trophy',
    title: 'Hackathon Computation in 24h',
    type: 'Certificate of Participation',
    detail: 'Innovation & Problem Solving',
    issuer: 'Bahir Dar University Innovation Hub',
    issueDate: '2024',
    iconType: 'trophy',
    badgeColor: '#d97706',
    displayOrder: 4,
  },
]

// ── GET SECTION SETTINGS (Title, Subtitle & Card Categories) ──
async function getCertificateSettings(_req, res) {
  try {
    let settings = await CertificateSetting.findOne()
    if (!settings) {
      settings = await CertificateSetting.create({
        sectionTitle: 'Certifications & Recognitions',
        sectionSubtitle: 'A testament to my skills, dedication, and commitment to continuous learning.',
        categories: DEFAULT_CATEGORIES,
      })
    } else if (!settings.categories || settings.categories.length === 0) {
      settings.categories = DEFAULT_CATEGORIES
      await settings.save()
    }
    res.json({ success: true, settings })
  } catch (error) {
    console.error('[certificates] getSettings error:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch settings' })
  }
}

// ── UPDATE SECTION SETTINGS (Title, Subtitle & Card Categories) ──
async function updateCertificateSettings(req, res) {
  try {
    let settings = await CertificateSetting.findOne()
    if (!settings) {
      settings = new CertificateSetting()
    }

    if (req.body.sectionTitle !== undefined) {
      settings.sectionTitle = req.body.sectionTitle
    }
    if (req.body.sectionSubtitle !== undefined) {
      settings.sectionSubtitle = req.body.sectionSubtitle
    }
    if (req.body.categories !== undefined && Array.isArray(req.body.categories)) {
      settings.categories = req.body.categories
    }

    await settings.save()

    res.json({ success: true, settings, message: 'Certificate section settings updated successfully' })
    await auditLog({
      userId: req.user?._id,
      action: 'UPDATE',
      resource: 'CertificateSetting',
      details: { sectionTitle: settings.sectionTitle, categoriesCount: settings.categories?.length },
      req,
    })
    emitToAll('content:updated', { type: 'certificates' })
    await syncCVContent(['certifications'], { aiAnalyze: true, trigger: 'certificates_updated' })
    emitToAll('certificates:updated')
  } catch (error) {
    console.error('[certificates] updateSettings error:', error)
    res.status(500).json({ success: false, message: 'Failed to update settings' })
  }
}

// ── SERVE / DOWNLOAD CERTIFICATE ATTACHMENT SAFELY ──
async function serveCertificateFile(req, res) {
  try {
    const certificate = await Certificate.findById(req.params.id).lean()
    if (!certificate) {
      return res.status(404).json({ success: false, message: 'Certificate not found' })
    }

    const targetUrl = (certificate.fileUrl || certificate.imageUrl || '').trim()
    if (!targetUrl) {
      return res.status(404).json({ success: false, message: 'No certificate file attached.' })
    }

    const { buffer, contentType } = await resolveStoredFileBuffer(targetUrl)
    const isPdf = certificate.fileType === 'pdf' || /\.pdf($|\?)/i.test(targetUrl) || /\.pdf$/i.test(certificate.fileName || '')
    const resolvedType = isPdf ? 'application/pdf' : contentType
    const rawName = certificate.fileName || `${(certificate.title || 'certificate').replace(/[^\w.-]+/g, '_')}${isPdf ? '.pdf' : ''}`
    const safeFilename = rawName.replace(/["\\\r\n]/g, '_')
    const disposition = req.query.download === '1' || req.query.download === 'true' ? 'attachment' : 'inline'

    res.setHeader('Content-Type', resolvedType)
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeFilename}"`)
    res.setHeader('Cache-Control', 'public, max-age=3600')
    return res.send(buffer)
  } catch (error) {
    console.error('[certificates] serveCertificateFile error:', error.message)
    return res.status(error.status || 502).json({
      success: false,
      message: 'Failed to load certificate file.',
    })
  }
}

module.exports = {
  getCertificates,
  getCertificateById,
  createCertificate,
  updateCertificate,
  deleteCertificate,
  reorderCertificates,
  getCertificateSettings,
  updateCertificateSettings,
  serveCertificateFile,
}
