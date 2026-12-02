const AboutContent = require('../../shared/models/AboutContent')
const { auditLog } = require('../../shared/utilities/auditLogger')
const { deleteFile } = require('../../infrastructure/storage/storage.service')
const { emitToAll } = require('../../infrastructure/socket')
const { syncCVContent } = require('../../shared/services/cvSyncService')

async function getAboutContent(_req, res) {
  try {
    let content = await AboutContent.findOne()
    if (!content) {
      content = await AboutContent.create({})
    }
    const publicData = content.publishedContent || content.toObject()
    res.json({ success: true, content: publicData })
  } catch (error) {
    console.error('[about] get error:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch about content' })
  }
}

async function getAboutContentDraft(_req, res) {
  try {
    let content = await AboutContent.findOne()
    if (!content) {
      content = await AboutContent.create({})
    }
    res.json({ success: true, content })
  } catch (error) {
    console.error('[about] get draft error:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch draft about content' })
  }
}

async function publishAboutContent(req, res) {
  try {
    let content = await AboutContent.findOne()
    if (!content) {
      return res.status(404).json({ success: false, message: 'No about content found' })
    }
    const draft = content.toObject()
    delete draft._id
    delete draft.__v
    delete draft.createdAt
    delete draft.updatedAt
    content.publishedContent = draft
    content.published = true
    content.lastPublishedAt = new Date()
    await content.save()
    res.json({ success: true, content, message: 'About content published successfully' })
    await auditLog({ userId: req.user?._id, action: 'PUBLISH', resource: 'AboutContent', resourceId: content._id, details: { publishedAt: content.lastPublishedAt }, req })
    emitToAll('content:updated', { type: 'about' })
    emitToAll('about:updated')
    await syncCVContent(['personal', 'summary', 'education', 'experience', 'certifications', 'achievements'], { aiAnalyze: true, trigger: 'about_published' })
  } catch (error) {
    console.error('[about] publish error:', error)
    res.status(500).json({ success: false, message: 'Failed to publish about content' })
  }
}

function parseArrayField(value) {
  if (value === undefined) return undefined
  if (typeof value === 'string') {
    try { return JSON.parse(value) } catch { return undefined }
  }
  return Array.isArray(value) ? value : undefined
}

async function updateAboutContent(req, res) {
  try {
    let content = await AboutContent.findOne()
    if (!content) {
      content = new AboutContent()
    }

    const textFields = [
      'title', 'titleAm', 'subtitle', 'subtitleAm', 'location', 'status',
      'badgeName', 'badgeTitle', 'photoFit', 'photoPosition',
    ]
    textFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        content[field] = req.body[field]
      }
    })

    if (req.body.showBottomBadge !== undefined) {
      content.showBottomBadge = req.body.showBottomBadge === true || req.body.showBottomBadge === 'true'
    }

    if (req.body.yearsOfExperience !== undefined) {
      content.yearsOfExperience = parseInt(req.body.yearsOfExperience, 10) || 0
    }

    if (req.body.education) {
      const parsed = parseArrayField(req.body.education)
      if (parsed) {
        content.education = parsed.map((e) => ({
          degree: e.degree || '',
          institution: e.institution || '',
          year: e.year || '',
        }))
      }
    }

    if (req.body.experience) {
      const parsed = parseArrayField(req.body.experience)
      if (parsed) {
        content.experience = parsed.map((e) => ({
          role: e.role || '',
          company: e.company || '',
          duration: e.duration || '',
          description: e.description || '',
        }))
      }
    }

    if (req.body.certifications) {
      const parsed = parseArrayField(req.body.certifications)
      if (parsed) {
        content.certifications = parsed.map((c) => ({
          title: c.title || '',
          verificationUrl: c.verificationUrl || '',
          displayOrder: parseInt(c.displayOrder, 10) || 0,
        }))
      }
    }

    if (req.body.storyPillars) {
      const parsed = parseArrayField(req.body.storyPillars)
      if (parsed) {
        content.storyPillars = parsed.map((p, idx) => ({
          id: p.id || `pillar-${idx + 1}`,
          number: p.number || `0${idx + 1}.`,
          title: p.title || '',
          titleAm: p.titleAm || '',
          description: p.description || p.content || '',
          content: p.content || p.description || '',
          contentAm: p.contentAm || '',
          icon: p.icon || '',
          details: Array.isArray(p.details) ? p.details.filter(Boolean).map(String) : [],
          targetUrl: p.targetUrl || '',
          targetLabel: p.targetLabel || '',
          position: p.position || '',
        }))
      }
    }

    if (req.body.idePresentation) {
      let ide = req.body.idePresentation
      if (typeof ide === 'string') {
        try { ide = JSON.parse(ide) } catch { ide = null }
      }
      if (ide && typeof ide === 'object') {
        if (Array.isArray(ide.skills)) content.idePresentation.skills = ide.skills
        if (ide.available !== undefined) content.idePresentation.available = Boolean(ide.available)
        if (ide.location !== undefined) content.idePresentation.location = String(ide.location)
      }
    }

    if (req.body.highlightMetrics) {
      const parsed = parseArrayField(req.body.highlightMetrics)
      if (parsed) {
        content.highlightMetrics = parsed.map((m) => ({
          icon: m.icon || '',
          title: m.title || '',
          titleAm: m.titleAm || '',
          value: m.value || '',
        }))
      }
    }

    if (req.file) {
      if (content.profileImage) {
        await deleteFile(content.profileImage)
      }
      content.profileImage = req.file.path
    } else if (req.body.profileImageUrl) {
      content.profileImage = req.body.profileImageUrl
    } else if (req.body.profileImage !== undefined) {
      content.profileImage = req.body.profileImage
    }

    await content.save()
    res.json({ success: true, content })
    await auditLog({ userId: req.user?._id, action: 'UPDATE', resource: 'AboutContent', resourceId: content._id, details: { updatedFields: Object.keys(req.body) }, req })
    emitToAll('content:updated', { type: 'about' })
    emitToAll('about:updated')
    emitToAll('about:draft-updated')
  } catch (error) {
    console.error('[about] update error:', error.message, error.errors || '')
    res.status(500).json({ success: false, message: 'Failed to update about content' })
  }
}

module.exports = {
  getAboutContent,
  getAboutContentDraft,
  publishAboutContent,
  updateAboutContent,
}
