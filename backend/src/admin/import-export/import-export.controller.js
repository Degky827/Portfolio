const mongoose = require('mongoose')
const Project = require('../../shared/models/Project')
const Skill = require('../../shared/models/Skill')
const Settings = require('../../shared/models/Settings')
const HomeContent = require('../../shared/models/HomeContent')
const AboutContent = require('../../shared/models/AboutContent')
const ContactContent = require('../../shared/models/ContactContent')
const FooterContent = require('../../shared/models/FooterContent')
const Category = require('../../shared/models/Category')
const SiteSettings = require('../../shared/models/SiteSettings')
const CustomPage = require('../../shared/models/CustomPage')
const Navigation = require('../../shared/models/Navigation')
const NavbarSettings = require('../../shared/models/NavbarSettings')
const Media = require('../../shared/models/Media')
const CVContent = require('../../shared/models/CVContent')
const Experience = require('../../shared/models/Experience')
const Testimonial = require('../../shared/models/Testimonial')
const { Certificate, CertificateSetting } = require('../../shared/models/Certificate')
const Backup = require('../../shared/models/Backup')
const { slugify } = require('../../shared/utilities/slugify')
const { auditLog } = require('../../shared/utilities/auditLogger')
const { syncCVContent } = require('../../shared/services/cvSyncService')
const { emitToAll } = require('../../infrastructure/socket')
const {
  booleanValue,
  fieldValue,
  integerValue,
  isPlainObject,
  listValue,
  numberValue,
  parseCSVDocument,
  textValue,
  toCSV,
} = require('./import-export.utils')

const MAX_IMPORT_ITEMS = 5000

const EXPORT_CONFIG = {
  projects: {
    model: Project,
    fields: [
      { key: 'title', label: 'Title' },
      { key: 'slug', label: 'Slug' },
      { key: 'shortDescription', label: 'Short Description' },
      { key: 'fullDescription', label: 'Full Description' },
      { label: 'Technologies', get: (item) => item.technologies?.join(';') || '' },
      { key: 'githubUrl', label: 'GitHub URL' },
      { key: 'liveDemoUrl', label: 'Live Demo URL' },
      { key: 'thumbnail', label: 'Thumbnail' },
      { label: 'Images', get: (item) => item.images?.join(';') || '' },
      { key: 'category', label: 'Category' },
      { key: 'featured', label: 'Featured' },
      { key: 'displayOrder', label: 'Display Order' },
      { key: 'status', label: 'Status' },
      { key: 'published', label: 'Published' },
      { key: 'archived', label: 'Archived' },
      { key: 'metaTitle', label: 'Meta Title' },
      { key: 'metaDescription', label: 'Meta Description' },
      { key: 'keywords', label: 'Keywords' },
      { key: 'platform', label: 'Platform' },
      { label: 'Features', get: (item) => item.features?.join(';') || '' },
      { key: 'rating', label: 'Rating' },
      { key: 'appUrl', label: 'App URL' },
      { key: 'icon', label: 'Icon' },
      { key: 'accentColor', label: 'Accent Color' },
    ],
  },
  skills: {
    model: Skill,
    fields: [
      { key: 'name', label: 'Name' },
      { key: 'category', label: 'Category' },
      { key: 'icon', label: 'Icon' },
      { key: 'proficiency', label: 'Proficiency' },
      { key: 'description', label: 'Description' },
      { key: 'displayOrder', label: 'Display Order' },
      { key: 'featured', label: 'Featured' },
      { key: 'status', label: 'Status' },
      { key: 'issuer', label: 'Issuer' },
      { key: 'issueDate', label: 'Issue Date' },
      { key: 'certificateUrl', label: 'Certificate URL' },
    ],
  },
}

function compactUndefined(value) {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined))
}

function parseProjectRow(row) {
  if (!isPlainObject(row)) throw new Error('Row must be an object')
  const get = (key) => fieldValue(row, key)
  return compactUndefined({
    title: textValue(get('title')),
    slug: textValue(get('slug')) ? slugify(get('slug')) : undefined,
    shortDescription: textValue(get('shortDescription')),
    fullDescription: textValue(get('fullDescription')),
    technologies: listValue(get('technologies'), 'Technologies'),
    githubUrl: textValue(get('githubUrl')),
    liveDemoUrl: textValue(get('liveDemoUrl')),
    thumbnail: textValue(get('thumbnail')),
    images: listValue(get('images'), 'Images'),
    category: textValue(get('category')),
    featured: booleanValue(get('featured'), 'Featured'),
    displayOrder: integerValue(get('displayOrder'), 'Display Order'),
    status: textValue(get('status')) || undefined,
    published: booleanValue(get('published'), 'Published'),
    archived: booleanValue(get('archived'), 'Archived'),
    metaTitle: textValue(get('metaTitle')),
    metaDescription: textValue(get('metaDescription')),
    keywords: textValue(get('keywords')),
    platform: textValue(get('platform')) || undefined,
    features: listValue(get('features'), 'Features'),
    rating: numberValue(get('rating'), 'Rating'),
    appUrl: textValue(get('appUrl')),
    icon: textValue(get('icon')),
    accentColor: textValue(get('accentColor')),
  })
}

function parseSkillRow(row) {
  if (!isPlainObject(row)) throw new Error('Row must be an object')
  const get = (key) => fieldValue(row, key)
  return compactUndefined({
    name: textValue(get('name')),
    category: textValue(get('category')),
    icon: textValue(get('icon')),
    proficiency: numberValue(get('proficiency'), 'Proficiency'),
    description: textValue(get('description')),
    displayOrder: integerValue(get('displayOrder'), 'Display Order'),
    featured: booleanValue(get('featured'), 'Featured'),
    status: textValue(get('status')) || undefined,
    issuer: textValue(get('issuer')),
    issueDate: textValue(get('issueDate')),
    certificateUrl: textValue(get('certificateUrl')),
  })
}

const IMPORT_CONFIG = {
  projects: {
    model: Project,
    titleField: 'title',
    dedupeFields: ['title'],
    parseRow: parseProjectRow,
  },
  skills: {
    model: Skill,
    titleField: 'name',
    dedupeFields: ['name', 'category'],
    parseRow: parseSkillRow,
  },
}

const UPS_COLLECTIONS = [
  { model: Settings, key: 'settings', eventType: 'settings' },
  { model: SiteSettings, key: 'siteSettings', eventType: 'site-settings' },
  { model: Skill, key: 'skills', eventType: 'skills' },
  { model: Category, key: 'categories', eventType: 'categories' },
  { model: Project, key: 'projects', eventType: 'projects' },
  { model: CustomPage, key: 'customPages', eventType: 'custom-pages' },
  { model: Navigation, key: 'navigation', eventType: 'navigation' },
  { model: NavbarSettings, key: 'navbarSettings', eventType: 'navbar' },
  { model: HomeContent, key: 'homeContent', eventType: 'homepage' },
  { model: AboutContent, key: 'aboutContent', eventType: 'about' },
  { model: ContactContent, key: 'contactContent', eventType: 'contact' },
  { model: FooterContent, key: 'footerContent', eventType: 'footer' },
  { model: Media, key: 'media', eventType: 'media' },
  { model: CVContent, key: 'cvContent', eventType: 'cv' },
  { model: Experience, key: 'experiences', eventType: 'experience' },
  { model: Testimonial, key: 'testimonials', eventType: 'testimonials' },
  { model: Certificate, key: 'certificates', eventType: 'certificates' },
  { model: CertificateSetting, key: 'certificateSettings', eventType: 'certificates' },
]

const CV_SYNC_BY_COLLECTION = {
  settings: ['personal', 'summary'],
  siteSettings: ['personal', 'summary'],
  skills: ['skills', 'certifications'],
  projects: ['projects'],
  homeContent: ['personal', 'summary', 'achievements'],
  aboutContent: ['personal', 'summary', 'education', 'experience', 'certifications', 'achievements'],
  contactContent: ['personal'],
  experiences: ['experience'],
  certificates: ['certifications'],
  certificateSettings: ['certifications'],
}

function syncRestoredCV(preparedData) {
  if (Object.prototype.hasOwnProperty.call(preparedData, 'cvContent')) return Promise.resolve(null)

  const sections = new Set()
  Object.keys(preparedData).forEach((key) => {
    const collectionSections = CV_SYNC_BY_COLLECTION[key] || []
    collectionSections.forEach((section) => sections.add(section))
  })

  return sections.size ? syncCVContent([...sections]) : Promise.resolve(null)
}

function validationMessages(error) {
  return Object.values(error.errors || {}).map((item) => `${item.path}: ${item.message}`)
}

function validateImportRows(type, rows) {
  const config = IMPORT_CONFIG[type]
  if (!Array.isArray(rows)) throw new Error('Import data must be an array')
  if (rows.length > MAX_IMPORT_ITEMS) throw new Error(`A maximum of ${MAX_IMPORT_ITEMS} rows can be imported at once`)

  const candidates = []
  const invalid = []
  const duplicates = []
  const seen = new Set()

  rows.forEach((row, index) => {
    const rowNumber = index + 1
    try {
      if (!isPlainObject(row)) throw new Error('Row must be an object')
      const parsed = config.parseRow(row)
      const document = new config.model(parsed)
      const error = document.validateSync()
      if (error) throw new Error(validationMessages(error).join('; '))

      const dedupeKey = config.dedupeFields
        .map((field) => String(document[field] || '').trim().toLowerCase())
        .join('\u0000')
      if (seen.has(dedupeKey)) {
        duplicates.push({ row: rowNumber, title: document[config.titleField] })
        return
      }
      seen.add(dedupeKey)

      const clean = document.toObject()
      delete clean._id
      delete clean.__v
      candidates.push({ row: rowNumber, item: clean })
    } catch (rowError) {
      invalid.push({
        row: rowNumber,
        title: isPlainObject(row) ? textValue(fieldValue(row, config.titleField)) : '',
        errors: [rowError.message],
      })
    }
  })

  return { candidates, invalid, duplicates }
}

async function removeExistingDuplicates(type, candidates) {
  const config = IMPORT_CONFIG[type]
  const existing = await config.model.find().select(config.dedupeFields.join(' ')).lean()
  const existingKeys = new Set(existing.map((item) => config.dedupeFields
    .map((field) => String(item[field] || '').trim().toLowerCase())
    .join('\u0000')))
  const duplicates = []
  const accepted = []

  candidates.forEach((candidate) => {
    const key = config.dedupeFields
      .map((field) => String(candidate.item[field] || '').trim().toLowerCase())
      .join('\u0000')
    if (existingKeys.has(key)) {
      duplicates.push({ row: candidate.row, title: candidate.item[config.titleField] })
    } else {
      accepted.push(candidate)
    }
  })

  return { accepted, duplicates }
}

async function assignProjectSlugs(candidates) {
  const existing = await Project.find().select('slug').lean()
  const used = new Set(existing.map((item) => String(item.slug || '').toLowerCase()).filter(Boolean))

  candidates.forEach(({ item }) => {
    const base = item.slug || slugify(item.title) || 'project'
    let slug = base
    let counter = 1
    while (used.has(slug.toLowerCase())) {
      slug = `${base}-${counter}`
      counter++
    }
    item.slug = slug
    used.add(slug.toLowerCase())
  })
}

async function prepareImport(type, rows) {
  const validated = validateImportRows(type, rows)
  const deduplicated = await removeExistingDuplicates(type, validated.candidates)
  if (type === 'projects') await assignProjectSlugs(deduplicated.accepted)
  return {
    candidates: deduplicated.accepted,
    valid: deduplicated.accepted.map(({ item }) => item),
    invalid: validated.invalid,
    duplicates: [...validated.duplicates, ...deduplicated.duplicates]
      .sort((a, b) => a.row - b.row),
  }
}

async function buildUPSSnapshot(session) {
  const results = await Promise.all(UPS_COLLECTIONS.map(({ model }) => {
    const query = model.find().lean()
    return session ? query.session(session) : query
  }))

  const snapshot = {
    format: 'ups',
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    includesFiles: false,
    summary: {},
    data: {},
  }

  UPS_COLLECTIONS.forEach(({ key }, index) => {
    snapshot.data[key] = results[index]
    snapshot.summary[key] = results[index].length
  })

  return snapshot
}

function validateUPSSnapshot(snapshot) {
  if (!isPlainObject(snapshot) || snapshot.format !== 'ups' || !isPlainObject(snapshot.data)) {
    throw new Error('Not a valid .ups snapshot file')
  }
  if (typeof snapshot.version !== 'string' || !/^1\./.test(snapshot.version)) {
    throw new Error('Unsupported UPS snapshot version')
  }

  const knownKeys = new Set(UPS_COLLECTIONS.map(({ key }) => key))
  const unknownKeys = Object.keys(snapshot.data).filter((key) => !knownKeys.has(key))
  if (unknownKeys.length) {
    throw new Error(`Snapshot contains unsupported collections: ${unknownKeys.join(', ')}`)
  }

  const preparedData = {}
  const summary = {}
  const emptyCollections = []
  const errors = []
  let totalDocuments = 0

  UPS_COLLECTIONS.forEach(({ model, key }) => {
    if (!Object.prototype.hasOwnProperty.call(snapshot.data, key)) return
    const docs = snapshot.data[key]
    if (!Array.isArray(docs)) {
      errors.push(`${key}: expected an array`)
      return
    }

    summary[key] = docs.length
    totalDocuments += docs.length
    if (docs.length === 0) emptyCollections.push(key)
    preparedData[key] = []
    const ids = new Set()
    const slugs = new Set()

    docs.forEach((raw, index) => {
      if (!isPlainObject(raw)) {
        errors.push(`${key}[${index + 1}]: document must be an object`)
        return
      }
      try {
        const document = new model(raw)
        const error = document.validateSync()
        if (error) throw new Error(validationMessages(error).join('; '))

        if ((key === 'projects' || key === 'customPages') && !document.slug) {
          document.slug = slugify(document.title) || key
        }
        const id = String(document._id)
        if (ids.has(id)) throw new Error(`duplicate _id ${id}`)
        ids.add(id)
        if (document.slug) {
          const slug = String(document.slug).toLowerCase()
          if (slugs.has(slug)) throw new Error(`duplicate slug ${document.slug}`)
          slugs.add(slug)
        }
        preparedData[key].push(document.toObject())
      } catch (documentError) {
        errors.push(`${key}[${index + 1}]: ${documentError.message}`)
      }
    })
  })

  if (!Object.keys(summary).length) throw new Error('Snapshot does not contain any supported collections')
  if (errors.length) {
    const error = new Error(`Snapshot validation failed: ${errors.slice(0, 8).join('; ')}`)
    error.details = errors.slice(0, 50)
    throw error
  }

  return {
    preparedData,
    summary,
    emptyCollections,
    totalDocuments,
    version: snapshot.version,
    exportedAt: snapshot.exportedAt || null,
  }
}

async function supportsTransactions() {
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 })
    return Boolean(hello.setName || hello.msg === 'isdbgrid')
  } catch {
    return false
  }
}

async function createAutoRestorePoint(session) {
  const snapshot = await buildUPSSnapshot(session)
  const data = JSON.stringify(snapshot.data)
  const document = {
    name: `Auto UPS Restore Point - ${new Date().toLocaleString()}`,
    type: 'auto',
    fileSize: Buffer.byteLength(data, 'utf8'),
    summary: snapshot.summary,
    data: snapshot.data,
  }
  const created = session
    ? await Backup.create([document], { session })
    : await Backup.create(document)
  return Array.isArray(created) ? created[0] : created
}

async function restoreCollections(preparedData, session) {
  const results = []
  for (const { model, key } of UPS_COLLECTIONS) {
    if (!Object.prototype.hasOwnProperty.call(preparedData, key)) continue
    const docs = preparedData[key]
    const options = session ? { session } : {}
    await model.collection.deleteMany({}, options)
    if (docs.length) await model.collection.insertMany(docs, { ordered: true, ...options })
    results.push({ collection: key, count: docs.length })
  }
  return results
}

async function restoreFromUPSSnapshot(snapshot) {
  const validated = validateUPSSnapshot(snapshot)
  if (await supportsTransactions()) {
    const session = await mongoose.startSession()
    try {
      session.startTransaction()
      const restorePoint = await createAutoRestorePoint(session)
      const results = await restoreCollections(validated.preparedData, session)
      await session.commitTransaction()
      await syncRestoredCV(validated.preparedData)
      return { ...validated, results, restorePoint }
    } catch (error) {
      await session.abortTransaction()
      throw error
    } finally {
      await session.endSession()
    }
  }

  const restorePoint = await createAutoRestorePoint()
  try {
    const results = await restoreCollections(validated.preparedData)
    await syncRestoredCV(validated.preparedData)
    return { ...validated, results, restorePoint }
  } catch (error) {
    error.restorePointId = restorePoint._id
    throw error
  }
}

function emitContentUpdates(collections) {
  const directEvents = {
    aboutContent: 'about:updated',
    contactContent: 'contact:updated',
    customPages: 'customPage:updated',
    experiences: 'experience:updated',
    certificates: 'certificates:updated',
    certificateSettings: 'certificates:updated',
    footerContent: 'footer:updated',
    homeContent: 'home-content:updated',
    siteSettings: 'site-settings:updated',
    testimonials: 'testimonials:updated',
  }
  const eventTypes = new Set()
  collections.forEach((key) => {
    const config = UPS_COLLECTIONS.find((item) => item.key === key)
    if (config) eventTypes.add(config.eventType)
    if (directEvents[key]) emitToAll(directEvents[key])
  })
  eventTypes.forEach((type) => emitToAll('content:updated', { type }))
}

async function exportData(req, res) {
  try {
    const type = req.query.type || 'all'
    const format = type === 'ups' ? 'ups' : req.query.format || 'json'
    if (type !== 'all' && type !== 'ups' && !EXPORT_CONFIG[type]) {
      return res.status(400).json({ success: false, message: 'Invalid export type' })
    }
    if (!['json', 'csv', 'ups'].includes(format) || (type === 'ups' && format !== 'ups')) {
      return res.status(400).json({ success: false, message: 'Invalid export format' })
    }

    if (type === 'ups') {
      const snapshot = await buildUPSSnapshot()
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('Content-Disposition', 'attachment; filename="portfolio-snapshot.ups"')
      await auditLog({
        user: req.user,
        action: 'EXPORT',
        resource: 'UPSSnapshot',
        details: { format: 'ups', count: Object.values(snapshot.summary).reduce((sum, count) => sum + count, 0) },
        req,
      })
      return res.send(JSON.stringify(snapshot, null, 2))
    }

    const types = type === 'all' ? Object.keys(EXPORT_CONFIG) : [type]
    const result = {}
    const summary = {}
    for (const currentType of types) {
      const config = EXPORT_CONFIG[currentType]
      result[currentType] = await config.model.find().lean()
      summary[currentType] = result[currentType].length
    }

    if (format === 'csv') {
      const parts = types.flatMap((currentType) => {
        const table = toCSV(result[currentType], EXPORT_CONFIG[currentType].fields)
        return type === 'all' ? [`--- ${currentType.toUpperCase()} ---`, table] : [table]
      })
      const csv = `\uFEFF${parts.join('\r\n\r\n')}\r\n`
      res.setHeader('Content-Type', 'text/csv; charset=utf-8')
      res.setHeader('Content-Disposition', `attachment; filename="portfolio-${type}-export.csv"`)
      await auditLog({
        user: req.user,
        action: 'EXPORT',
        resource: 'ImportExport',
        details: { type, format, summary },
        req,
      })
      return res.send(csv)
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="portfolio-${type}-export.json"`)
    await auditLog({
      user: req.user,
      action: 'EXPORT',
      resource: 'ImportExport',
      details: { type, format, summary },
      req,
    })
    return res.json(type === 'all' ? result : result[type])
  } catch (error) {
    console.error('[importExport] export error:', error)
    res.status(500).json({ success: false, message: 'Failed to export data' })
  }
}

async function previewUPSSnapshot(req, res) {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: 'No file uploaded' })
    let parsed
    try {
      parsed = JSON.parse(req.file.buffer.toString('utf8'))
    } catch {
      return res.status(400).json({ success: false, message: 'Invalid JSON file' })
    }

    const preview = validateUPSSnapshot(parsed)
    res.json({
      success: true,
      type: 'ups',
      version: preview.version,
      exportedAt: preview.exportedAt,
      summary: preview.summary,
      emptyCollections: preview.emptyCollections,
      totalDocuments: preview.totalDocuments,
      includesFiles: false,
    })
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message || 'Failed to preview snapshot',
      details: error.details || [],
    })
  }
}

async function importUPSSnapshot(req, res) {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: 'No file uploaded' })
    let parsed
    try {
      parsed = JSON.parse(req.file.buffer.toString('utf8'))
    } catch {
      return res.status(400).json({ success: false, message: 'Invalid JSON file' })
    }

    const restored = await restoreFromUPSSnapshot(parsed)
    emitContentUpdates(Object.keys(restored.preparedData))
    emitToAll('backup:restored')
    await auditLog({
      user: req.user,
      action: 'IMPORT',
      resource: 'UPSSnapshot',
      resourceId: restored.restorePoint._id,
      details: {
        operation: 'restore',
        summary: restored.summary,
        totalDocuments: restored.totalDocuments,
        restorePointId: String(restored.restorePoint._id),
      },
      req,
    })

    res.json({
      success: true,
      message: 'UPS snapshot restored successfully. An automatic restore point was saved in Backups.',
      results: restored.results,
      summary: restored.summary,
      restorePointId: restored.restorePoint._id,
    })
  } catch (error) {
    console.error('[importExport] UPS import error:', error)
    if (error.details) {
      return res.status(400).json({ success: false, message: error.message, details: error.details })
    }
    res.status(500).json({
      success: false,
      message: 'Failed to import snapshot',
      ...(error.restorePointId ? { restorePointId: error.restorePointId } : {}),
    })
  }
}

async function previewImport(req, res) {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: 'No file uploaded' })
    const type = req.body.type
    if (!type || !IMPORT_CONFIG[type]) {
      return res.status(400).json({ success: false, message: 'Invalid or missing import type' })
    }

    const raw = req.file.buffer.toString('utf8')
    const isCSV = /\.csv$/i.test(req.file.originalname)
    let rows
    try {
      if (isCSV) {
        const parsed = parseCSVDocument(raw)
        if (parsed.sections) {
          if (!Object.prototype.hasOwnProperty.call(parsed.sections, type)) {
            return res.status(400).json({ success: false, message: `CSV does not contain a ${type} section` })
          }
          rows = parsed.sections[type]
        } else {
          rows = parsed.records
        }
      } else {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) {
          rows = parsed
        } else if (isPlainObject(parsed) && Array.isArray(parsed[type])) {
          rows = parsed[type]
        } else if (isPlainObject(parsed)) {
          rows = [parsed]
        } else {
          throw new Error('Import data must be an array or object')
        }
      }
    } catch (parseError) {
      return res.status(400).json({
        success: false,
        message: `Invalid ${isCSV ? 'CSV' : 'JSON'} file: ${parseError.message}`,
      })
    }

    const prepared = await prepareImport(type, rows)
    res.json({
      success: true,
      type,
      summary: {
        total: rows.length,
        valid: prepared.valid.length,
        invalid: prepared.invalid.length,
        duplicates: prepared.duplicates.length,
      },
      ...prepared,
    })
  } catch (error) {
    res.status(400).json({ success: false, message: error.message || 'Failed to preview import' })
  }
}

async function executeImport(req, res) {
  try {
    const { type, items } = req.body
    if (!type || !IMPORT_CONFIG[type]) {
      return res.status(400).json({ success: false, message: 'Invalid import type' })
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'No items to import' })
    }

    const prepared = await prepareImport(type, items)
    if (!prepared.candidates.length) {
      return res.json({
        success: true,
        message: 'No new items to import; all rows were invalid or duplicates',
        count: 0,
        summary: {
          total: items.length,
          valid: 0,
          invalid: prepared.invalid.length,
          duplicates: prepared.duplicates.length,
        },
      })
    }

    const created = await IMPORT_CONFIG[type].model.insertMany(
      prepared.candidates.map(({ item }) => item),
      { ordered: true },
    )
    emitContentUpdates([type])
    await syncCVContent(type === 'projects' ? ['projects'] : ['skills', 'certifications'])
    await auditLog({
      user: req.user,
      action: 'IMPORT',
      resource: type === 'projects' ? 'Project' : 'Skill',
      details: { type, imported: created.length, skipped: prepared.duplicates.length + prepared.invalid.length },
      req,
    })

    res.json({
      success: true,
      message: `Successfully imported ${created.length} ${type}`,
      count: created.length,
      summary: {
        total: items.length,
        valid: created.length,
        invalid: prepared.invalid.length,
        duplicates: prepared.duplicates.length,
      },
    })
  } catch (error) {
    console.error('[importExport] import error:', error)
    res.status(500).json({ success: false, message: 'Failed to import data' })
  }
}

module.exports = {
  buildUPSSnapshot,
  executeImport,
  exportData,
  importUPSSnapshot,
  previewImport,
  previewUPSSnapshot,
  restoreFromUPSSnapshot,
  validateImportRows,
  validateUPSSnapshot,
}
