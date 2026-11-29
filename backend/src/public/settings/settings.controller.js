const Settings = require('../../shared/models/Settings')
const { auditLog } = require('../../shared/utilities/auditLogger')
const { deleteFile } = require('../../infrastructure/storage/storage.service')
const { emitToAll } = require('../../infrastructure/socket')
const { syncCVContent } = require('../../shared/services/cvSyncService')

async function getSettings(_req, res) {
  try {
    let settings = await Settings.findOne().lean()
    if (!settings) {
      settings = await Settings.create({})
    }
    res.json({ success: true, settings })
  } catch (error) {
    console.error('[settings] get error:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch settings' })
  }
}

async function getGlobalAppearance(_req, res) {
  try {
    let settings = await Settings.findOne().lean()
    if (!settings) {
      settings = await Settings.create({})
    }
    res.json({
      success: true,
      appearance: settings.globalAppearance || { mode: 'dark' },
    })
  } catch (error) {
    console.error('[settings] getGlobalAppearance error:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch global appearance' })
  }
}

async function updateGlobalAppearance(req, res) {
  try {
    let settings = await Settings.findOne()
    if (!settings) settings = new Settings()

    const { mode } = req.body
    if (mode && ['light', 'dark', 'system'].includes(mode)) {
      if (!settings.globalAppearance) settings.globalAppearance = {}
      settings.globalAppearance.mode = mode
      settings.globalAppearance.syncedAt = new Date()
    }

    await settings.save()
    await auditLog({ userId: req.user?._id, action: 'UPDATE', resource: 'Settings', resourceId: settings._id, details: { updatedFields: Object.keys(req.body) }, req })
    res.json({ success: true, appearance: settings.globalAppearance })
    emitToAll('settings:updated', { type: 'appearance', mode: settings.globalAppearance.mode })
    emitToAll('content:updated', { type: 'settings' })
  } catch (error) {
    console.error('[settings] updateGlobalAppearance error:', error)
    res.status(500).json({ success: false, message: 'Failed to update global appearance' })
  }
}

async function updateSettings(req, res) {
  try {
    let settings = await Settings.findOne()
    if (!settings) {
      settings = new Settings()
    }

    const textFields = [
      'ownerName', 'title', 'description',
      'defaultTheme', 'projectsPerPage', 'certificatesPerPage',
      'enableAnalytics', 'enableContactForm',
      'publicEmail', 'publicPhone', 'publicAddress', 'responseMessageTemplate',
    ]

    textFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        if (field === 'projectsPerPage' || field === 'certificatesPerPage') {
          settings[field] = parseInt(req.body[field], 10) || 6
        } else if (field === 'enableAnalytics' || field === 'enableContactForm') {
          settings[field] = req.body[field] === 'true' || req.body[field] === true
        } else {
          settings[field] = req.body[field]
        }
      }
    })

    if (req.body.defaultTheme !== undefined && ['light', 'dark'].includes(req.body.defaultTheme)) {
      if (!settings.globalAppearance) settings.globalAppearance = {}
      settings.globalAppearance.mode = req.body.defaultTheme
      settings.globalAppearance.syncedAt = new Date()
    }

    if (req.body.branding) {
      let branding = req.body.branding
      if (typeof branding === 'string') {
        try { branding = JSON.parse(branding) } catch { /* ignore */ }
      }
      if (typeof branding === 'object' && branding !== null) {
        settings.branding = {
          ...(settings.branding?.toObject?.() || settings.branding || {}),
          ...branding,
        }
      }
    }

    if (req.body.globalAppearance) {
      let ga = req.body.globalAppearance
      if (typeof ga === 'string') {
        try { ga = JSON.parse(ga) } catch { /* ignore */ }
      }
      if (typeof ga === 'object' && ga !== null) {
        if (!settings.globalAppearance) settings.globalAppearance = {}
        if (ga.mode) settings.globalAppearance.mode = ga.mode
        settings.globalAppearance.syncedAt = new Date()
      }
    }

    if (req.body.socialLinks) {
      let socialLinks = req.body.socialLinks
      if (typeof socialLinks === 'string') {
        try { socialLinks = JSON.parse(socialLinks) } catch { /* ignore */ }
      }
      if (!settings.socialLinks) settings.socialLinks = {}
      ;['github', 'linkedin', 'telegram', 'twitter', 'facebook', 'instagram', 'youtube'].forEach((key) => {
        if (socialLinks[key] !== undefined) {
          settings.socialLinks[key] = socialLinks[key]
        }
      })
    }

    const imageFields = ['logo', 'favicon']
    imageFields.forEach((field) => {
      if (req.files?.[field]?.[0]) {
        if (settings[field]) {
          deleteFile(settings[field])
        }
        settings[field] = req.files[field][0].path
      } else if (req.body[`${field}Url`]) {
        settings[field] = req.body[`${field}Url`]
      }
    })

    await settings.save()
    await auditLog({ userId: req.user?._id, action: 'UPDATE', resource: 'Settings', resourceId: settings._id, details: { updatedFields: Object.keys(req.body) }, req })
    res.json({ success: true, settings })
    emitToAll('settings:updated', { type: 'portfolio', settings: { projectsPerPage: settings.projectsPerPage, certificatesPerPage: settings.certificatesPerPage, enableAnalytics: settings.enableAnalytics, enableContactForm: settings.enableContactForm } })
    emitToAll('content:updated', { type: 'settings' })
    await syncCVContent(['personal', 'summary'])
  } catch (error) {
    console.error('[settings] update error:', error)
    res.status(500).json({ success: false, message: 'Failed to update settings' })
  }
}

module.exports = { getSettings, updateSettings, getGlobalAppearance, updateGlobalAppearance }
