const Backup = require('../../shared/models/Backup')
const Project = require('../../shared/models/Project')
const Skill = require('../../shared/models/Skill')
const Category = require('../../shared/models/Category')
const { Certificate, CertificateSetting } = require('../../shared/models/Certificate')
const Experience = require('../../shared/models/Experience')
const Testimonial = require('../../shared/models/Testimonial')
const CVContent = require('../../shared/models/CVContent')
const Message = require('../../shared/models/Message')
const HomeContent = require('../../shared/models/HomeContent')
const AboutContent = require('../../shared/models/AboutContent')
const ContactContent = require('../../shared/models/ContactContent')
const FooterContent = require('../../shared/models/FooterContent')
const Settings = require('../../shared/models/Settings')
const SiteSettings = require('../../shared/models/SiteSettings')
const CustomPage = require('../../shared/models/CustomPage')
const Navigation = require('../../shared/models/Navigation')
const NavbarSettings = require('../../shared/models/NavbarSettings')
const Media = require('../../shared/models/Media')
const SecuritySettings = require('../../shared/models/SecuritySettings')
const SystemConfig = require('../../shared/models/SystemConfig')
const { createNotification } = require('../notifications/notifications.controller')
const { auditLog } = require('../../shared/utilities/auditLogger')
const { emitToAll } = require('../../infrastructure/socket')
const mongoose = require('mongoose')
const fs = require('fs')
const path = require('path')

const BACKUPS_DIR = path.resolve(__dirname, '..', '..', '..', 'backups')

const COLLECTIONS = [
  { model: Project, key: 'projects', aliases: ['project'] },
  { model: Skill, key: 'skills', aliases: ['skill'] },
  { model: Category, key: 'categories', aliases: ['category'] },
  { model: Certificate, key: 'certificates', aliases: ['certificate'] },
  { model: CertificateSetting, key: 'certificateSettings', aliases: ['certificateSetting'] },
  { model: Experience, key: 'experiences', aliases: ['experience'] },
  { model: Testimonial, key: 'testimonials', aliases: ['testimonial'] },
  { model: CVContent, key: 'cvContent', aliases: ['cv'] },
  { model: Message, key: 'messages', aliases: ['contactMessages', 'message'] },
  { model: HomeContent, key: 'homeContent', aliases: ['home'] },
  { model: AboutContent, key: 'aboutContent', aliases: ['about'] },
  { model: ContactContent, key: 'contactContent', aliases: ['contact'] },
  { model: FooterContent, key: 'footerContent', aliases: ['footer'] },
  { model: Settings, key: 'settings', aliases: [] },
  { model: SiteSettings, key: 'siteSettings', aliases: ['site_settings'] },
  { model: CustomPage, key: 'customPages', aliases: ['customPage', 'pages'] },
  { model: Navigation, key: 'navigation', aliases: ['navigations'] },
  { model: NavbarSettings, key: 'navbarSettings', aliases: ['navbar'] },
  { model: Media, key: 'media', aliases: ['medias'] },
  { model: SecuritySettings, key: 'securitySettings', aliases: ['security'] },
  { model: SystemConfig, key: 'systemConfig', aliases: ['config'] },
]

async function gatherAllData() {
  const results = await Promise.all(
    COLLECTIONS.map(({ model }) => model.find().lean()),
  )

  const data = {}
  const summary = {}

  COLLECTIONS.forEach(({ key }, i) => {
    data[key] = results[i] || []
    summary[key] = (results[i] || []).length
  })

  return { data, summary }
}

function prepareDocsForRestore(docs) {
  if (!Array.isArray(docs)) return []
  return docs.map((doc) => {
    const clean = { ...doc }
    if (clean._id && typeof clean._id === 'string' && mongoose.Types.ObjectId.isValid(clean._id)) {
      clean._id = new mongoose.Types.ObjectId(clean._id)
    }
    return clean
  })
}

async function restoreCollection(model, docs) {
  await model.deleteMany({})
  if (!Array.isArray(docs) || docs.length === 0) return 0
  const prepared = prepareDocsForRestore(docs)
  await model.collection.insertMany(prepared, { ordered: false })
  return prepared.length
}

async function createAutoRestorePoint() {
  const { data, summary } = await gatherAllData()
  return Backup.create({
    name: `Auto Restore Point - ${new Date().toLocaleString()}`,
    type: 'auto',
    fileSize: Buffer.byteLength(JSON.stringify(data), 'utf8'),
    summary,
    data,
  })
}

async function listBackups(req, res) {
  try {
    const backups = await Backup.find()
      .select('-data')
      .sort({ createdAt: -1 })
      .lean()
    res.json({ success: true, backups })
  } catch (error) {
    console.error('Backup Error:', error)
    res.status(500).json({ success: false, message: error.message || 'Failed to list backups' })
  }
}

async function createBackup(req, res) {
  try {
    if (!mongoose.connection || mongoose.connection.readyState !== 1) {
      const msg = 'MongoDB connection failed'
      return res.status(500).json({ success: false, message: msg })
    }

    const { data, summary } = await gatherAllData()
    const body = req && req.body ? req.body : {}
    const name = (typeof body.name === 'string' && body.name.trim()) ? body.name.trim() : `Manual Backup - ${new Date().toLocaleString()}`

    try {
      await fs.promises.mkdir(BACKUPS_DIR, { recursive: true })
    } catch (err) {
      console.error('Backup Error: failed to create backups directory', err)
      return res.status(500).json({ success: false, message: 'Permission denied while creating backups directory' })
    }

    const d = new Date()
    const pad = (n) => String(n).padStart(2, '0')
    const ts = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`
    const filename = `backup-${ts}.json`
    const filepath = path.join(BACKUPS_DIR, filename)

    const fileData = JSON.stringify(data, null, 2)

    try {
      await fs.promises.writeFile(filepath, fileData, 'utf8')
    } catch (err) {
      console.error('Backup Error: failed to write backup file', err)
      return res.status(500).json({ success: false, message: 'Permission denied while writing backup file' })
    }

    const fileSize = Buffer.byteLength(fileData, 'utf8')

    let backup
    try {
      backup = await Backup.create({
        name,
        type: 'manual',
        fileSize,
        summary,
        data,
      })
    } catch (createErr) {
      console.error('Backup Error: Backup.create failed:', createErr && createErr.stack ? createErr.stack : createErr)
      return res.status(500).json({ success: false, message: 'Database error saving backup record' })
    }

    const obj = backup.toObject ? backup.toObject() : backup
    delete obj.data

    createNotification({
      type: 'backup_completed',
      title: 'Backup Created',
      message: `Backup "${name}" was created successfully.`,
      link: '/admin/backup',
    })

    await auditLog({ userId: req.user?._id, action: 'CREATE', resource: 'Backup', resourceId: backup._id, details: { name, fileSize }, req })

    return res.status(201).json({
      success: true,
      message: 'Backup created successfully',
      filename,
      fileSize,
      backup: obj,
    })
  } catch (error) {
    console.error('Backup Error:', error)
    res.status(500).json({ success: false, message: error.message || 'Failed to create backup' })
  }
}

async function getBackup(req, res) {
  try {
    const backup = await Backup.findById(req.params.id).lean()
    if (!backup) {
      return res.status(404).json({ success: false, message: 'Backup not found' })
    }
    res.json({ success: true, backup })
  } catch (error) {
    console.error('Backup Error:', error)
    res.status(500).json({ success: false, message: error.message || 'Failed to fetch backup' })
  }
}

async function downloadBackup(req, res) {
  try {
    const backup = await Backup.findById(req.params.id).lean()
    if (!backup) {
      return res.status(404).json({ success: false, message: 'Backup not found' })
    }
    const safeName = backup.name.replace(/[^a-zA-Z0-9_\- ]/g, '_')
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}.json"`)
    res.json(backup.data)
  } catch (error) {
    console.error('Backup Error:', error)
    res.status(500).json({ success: false, message: error.message || 'Failed to download backup' })
  }
}

async function deleteBackup(req, res) {
  try {
    const backup = await Backup.findByIdAndDelete(req.params.id)
    if (!backup) {
      return res.status(404).json({ success: false, message: 'Backup not found' })
    }
    await auditLog({ userId: req.user?._id, action: 'DELETE', resource: 'Backup', resourceId: backup._id, details: { name: backup.name }, req })
    res.json({ success: true, message: 'Backup deleted successfully' })
  } catch (error) {
    console.error('Backup Error:', error)
    res.status(500).json({ success: false, message: error.message || 'Failed to delete backup' })
  }
}

async function uploadBackup(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded' })
    }

    let parsed
    try {
      parsed = JSON.parse(req.file.buffer.toString('utf8'))
    } catch {
      return res.status(400).json({ success: false, message: 'Invalid JSON file' })
    }

    if (parsed.format === 'ups' && parsed.data) {
      parsed = parsed.data
    }

    const summary = {}
    COLLECTIONS.forEach(({ key, aliases }) => {
      let docs = parsed[key]
      if (!Array.isArray(docs) && aliases) {
        for (const alias of aliases) {
          if (Array.isArray(parsed[alias])) {
            docs = parsed[alias]
            break
          }
        }
      }
      if (Array.isArray(docs)) {
        summary[key] = docs.length
        parsed[key] = docs
      } else {
        summary[key] = 0
        parsed[key] = []
      }
    })

    const backup = await Backup.create({
      name: `Uploaded - ${new Date().toLocaleString()}`,
      type: 'uploaded',
      fileSize: req.file.size,
      summary,
      data: parsed,
    })

    await auditLog({ userId: req.user?._id, action: 'CREATE', resource: 'Backup', resourceId: backup._id, details: { name: backup.name, type: 'uploaded' }, req })

    res.status(201).json({ success: true, backup })
  } catch (error) {
    console.error('Backup Error:', error)
    res.status(500).json({ success: false, message: error.message || 'Failed to process uploaded backup' })
  }
}

async function restoreBackup(req, res) {
  try {
    const backup = await Backup.findById(req.params.id)
    if (!backup) {
      return res.status(404).json({ success: false, message: 'Backup not found' })
    }

    // 1. Create an automatic restore point before wiping/modifying current state
    const autoRP = await createAutoRestorePoint()

    // 2. Restore each collection
    const restoredSummary = {}
    for (const { model, key, aliases } of COLLECTIONS) {
      let docs = backup.data ? backup.data[key] : null
      if (!Array.isArray(docs) && aliases && backup.data) {
        for (const alias of aliases) {
          if (Array.isArray(backup.data[alias])) {
            docs = backup.data[alias]
            break
          }
        }
      }

      if (Array.isArray(docs)) {
        const count = await restoreCollection(model, docs)
        restoredSummary[key] = count
      }
    }

    // 3. Emit real-time socket events so public pages & admin dashboards refresh immediately
    emitToAll('content:updated', { type: 'all' })
    emitToAll('backup:restored')
    emitToAll('about:updated')
    emitToAll('certificates:updated')
    emitToAll('testimonials:updated')
    emitToAll('experience:updated')
    emitToAll('footer:updated')
    emitToAll('contact:updated')
    emitToAll('site-settings:updated')
    emitToAll('skills:updated')
    emitToAll('projects:updated')
    emitToAll('customPage:updated')
    emitToAll('new_contact_message')

    createNotification({
      type: 'restore_completed',
      title: 'Restore Completed',
      message: `Backup "${backup.name}" was restored successfully.`,
      link: '/admin/backup',
    })

    await auditLog({
      userId: req.user?._id,
      action: 'UPDATE',
      resource: 'Backup',
      resourceId: backup._id,
      details: { action: 'restore', name: backup.name, restoredSummary },
      req,
    })

    res.json({
      success: true,
      message: 'Backup restored successfully! All collections and live sockets updated.',
      restorePointId: autoRP._id,
      summary: restoredSummary,
    })
  } catch (error) {
    console.error('Backup Error:', error)
    res.status(500).json({ success: false, message: error.message || 'Failed to restore backup' })
  }
}

module.exports = {
  listBackups, createBackup, getBackup, downloadBackup, deleteBackup, uploadBackup, restoreBackup,
}
