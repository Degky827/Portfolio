jest.mock('../../../infrastructure/socket', () => ({ emitToAll: jest.fn() }))
jest.mock('../../../shared/utilities/auditLogger', () => ({ auditLog: jest.fn() }))
jest.mock('../../../shared/services/cvSyncService', () => ({ syncCVContent: jest.fn(async () => null) }))

const Project = require('../../../shared/models/Project')
const Skill = require('../../../shared/models/Skill')
const Settings = require('../../../shared/models/Settings')
const SiteSettings = require('../../../shared/models/SiteSettings')
const Category = require('../../../shared/models/Category')
const CustomPage = require('../../../shared/models/CustomPage')
const Navigation = require('../../../shared/models/Navigation')
const NavbarSettings = require('../../../shared/models/NavbarSettings')
const HomeContent = require('../../../shared/models/HomeContent')
const AboutContent = require('../../../shared/models/AboutContent')
const ContactContent = require('../../../shared/models/ContactContent')
const FooterContent = require('../../../shared/models/FooterContent')
const Media = require('../../../shared/models/Media')
const CVContent = require('../../../shared/models/CVContent')
const Experience = require('../../../shared/models/Experience')
const Testimonial = require('../../../shared/models/Testimonial')
const Backup = require('../../../shared/models/Backup')
const { Certificate, CertificateSetting } = require('../../../shared/models/Certificate')
const { auditLog } = require('../../../shared/utilities/auditLogger')
const { syncCVContent } = require('../../../shared/services/cvSyncService')
const {
  executeImport,
  restoreFromUPSSnapshot,
  validateImportRows,
  validateUPSSnapshot,
} = require('../import-export.controller')

function leanQuery(value) {
  return {
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(value),
    session: jest.fn().mockReturnThis(),
  }
}

function response() {
  return {
    statusCode: 200,
    body: null,
    status: jest.fn(function setStatus(code) { this.statusCode = code; return this }),
    json: jest.fn(function setBody(body) { this.body = body; return this }),
  }
}

const project = {
  title: 'Example Project',
  shortDescription: 'A short description',
  category: 'Web',
}

afterEach(() => {
  jest.restoreAllMocks()
  jest.clearAllMocks()
})

describe('import validation', () => {
  it('accepts CSV-style headers and preserves zero and false values', () => {
    const result = validateImportRows('projects', [{
      Title: project.title,
      'Short Description': project.shortDescription,
      Category: project.category,
      'Display Order': '0',
      Published: 'false',
      Technologies: 'React; Node.js',
    }])

    expect(result.invalid).toEqual([])
    expect(result.candidates).toHaveLength(1)
    expect(result.candidates[0].item).toEqual(expect.objectContaining({
      title: project.title,
      displayOrder: 0,
      published: false,
      technologies: ['React', 'Node.js'],
    }))
    expect(result.candidates[0].item._id).toBeUndefined()
  })

  it('reports schema errors and case-insensitive in-file duplicates', () => {
    const result = validateImportRows('projects', [
      project,
      { ...project, title: '  EXAMPLE PROJECT  ' },
      { title: 'Missing fields' },
    ])

    expect(result.candidates).toHaveLength(1)
    expect(result.duplicates).toEqual([{ row: 2, title: 'EXAMPLE PROJECT' }])
    expect(result.invalid[0].errors.join(' ')).toContain('shortDescription')
    expect(result.invalid[0].errors.join(' ')).toContain('category')
  })

  it('rejects out-of-range skill proficiency instead of replacing it with a default', () => {
    const result = validateImportRows('skills', [{ name: 'React', category: 'Frontend', proficiency: '101' }])
    expect(result.candidates).toEqual([])
    expect(result.invalid[0].errors.join(' ')).toMatch(/proficiency/i)
  })
})

describe('server-side import execution', () => {
  it('revalidates client items, strips identifiers, and generates a unique slug', async () => {
    jest.spyOn(Project, 'find').mockReturnValue(leanQuery([]))
    const insert = jest.spyOn(Project, 'insertMany').mockResolvedValue([{ _id: 'created-1' }])
    const res = response()

    await executeImport({
      body: {
        type: 'projects',
        items: [{ ...project, _id: 'client-controlled', displayOrder: 0, published: false }],
      },
      user: { _id: 'admin-1', email: 'admin@example.com' },
    }, res)

    expect(insert).toHaveBeenCalledWith([
      expect.objectContaining({ title: project.title, slug: 'example-project', displayOrder: 0, published: false }),
    ], { ordered: true })
    expect(insert.mock.calls[0][0][0]._id).toBeUndefined()
    expect(res.body.count).toBe(1)
    expect(syncCVContent).toHaveBeenCalledWith(['projects'])
    expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({ action: 'IMPORT', resource: 'Project' }))
  })

  it('does not insert rows that became duplicates after the preview', async () => {
    jest.spyOn(Project, 'find').mockReturnValue(leanQuery([{ title: 'EXAMPLE PROJECT' }]))
    const insert = jest.spyOn(Project, 'insertMany')
    const res = response()

    await executeImport({ body: { type: 'projects', items: [project] }, user: { _id: 'admin-1' } }, res)

    expect(insert).not.toHaveBeenCalled()
    expect(res.body.count).toBe(0)
    expect(res.body.summary.duplicates).toBe(1)
  })
})

describe('UPS snapshots', () => {
  it('preserves explicit empty collections and generates missing project slugs', () => {
    const preview = validateUPSSnapshot({
      format: 'ups',
      version: '1.0.0',
      data: { projects: [{ ...project, slug: '' }], skills: [] },
    })

    expect(preview.summary).toEqual({ projects: 1, skills: 0 })
    expect(preview.emptyCollections).toEqual(['skills'])
    expect(preview.preparedData.skills).toEqual([])
    expect(preview.preparedData.projects[0].slug).toBe('example-project')
  })

  it('rejects unsupported collections before any restore work starts', () => {
    expect(() => validateUPSSnapshot({
      format: 'ups',
      version: '1.0.0',
      data: { users: [] },
    })).toThrow('unsupported collections: users')
  })

  it('creates an automatic restore point and clears explicitly empty collections', async () => {
    const models = [
      Project, Skill, Settings, SiteSettings, Category, CustomPage, Navigation,
      NavbarSettings, HomeContent, AboutContent, ContactContent, FooterContent,
      Media, CVContent, Experience, Testimonial, Certificate, CertificateSetting,
    ]
    models.forEach((model) => jest.spyOn(model, 'find').mockReturnValue(leanQuery([])))
    const deletes = models.map((model) => jest.spyOn(model.collection, 'deleteMany').mockResolvedValue({ deletedCount: 0 }))
    const projectInsert = jest.spyOn(Project.collection, 'insertMany').mockResolvedValue({ insertedCount: 1 })
    const skillInsert = jest.spyOn(Skill.collection, 'insertMany')
    const backupCreate = jest.spyOn(Backup, 'create').mockResolvedValue({ _id: 'restore-point-1' })

    const restored = await restoreFromUPSSnapshot({
      format: 'ups',
      version: '1.0.0',
      data: { projects: [project], skills: [] },
    })

    expect(backupCreate).toHaveBeenCalledWith(expect.objectContaining({ type: 'auto', data: expect.any(Object) }))
    expect(deletes[0]).toHaveBeenCalledWith({}, {})
    expect(deletes[1]).toHaveBeenCalledWith({}, {})
    expect(deletes[2]).not.toHaveBeenCalled()
    expect(projectInsert).toHaveBeenCalled()
    expect(skillInsert).not.toHaveBeenCalled()
    expect(restored.restorePoint._id).toBe('restore-point-1')
    expect(restored.summary).toEqual({ projects: 1, skills: 0 })
    expect(syncCVContent).toHaveBeenCalledWith(expect.arrayContaining(['projects', 'skills', 'certifications']))
  })

  it('preserves an explicitly restored CV instead of regenerating it', async () => {
    const models = [
      Project, Skill, Settings, SiteSettings, Category, CustomPage, Navigation,
      NavbarSettings, HomeContent, AboutContent, ContactContent, FooterContent,
      Media, CVContent, Experience, Testimonial, Certificate, CertificateSetting,
    ]
    models.forEach((model) => jest.spyOn(model, 'find').mockReturnValue(leanQuery([])))
    models.forEach((model) => jest.spyOn(model.collection, 'deleteMany').mockResolvedValue({ deletedCount: 0 }))
    jest.spyOn(Project.collection, 'insertMany').mockResolvedValue({ insertedCount: 1 })
    jest.spyOn(Backup, 'create').mockResolvedValue({ _id: 'restore-point-2' })

    await restoreFromUPSSnapshot({
      format: 'ups',
      version: '1.0.0',
      data: { projects: [project], cvContent: [] },
    })

    expect(syncCVContent).not.toHaveBeenCalled()
  })
})
