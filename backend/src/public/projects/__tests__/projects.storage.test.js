jest.mock('../../../shared/models/Project', () => ({
  create: jest.fn(),
  countDocuments: jest.fn(),
  find: jest.fn(),
  findById: jest.fn(),
  findOne: jest.fn(),
  distinct: jest.fn(),
}))

jest.mock('../../../admin/notifications/notifications.controller', () => ({
  createNotification: jest.fn(async () => {}),
}))

jest.mock('../../../shared/utilities/slugify', () => ({
  slugify: jest.fn((t) => String(t || '').toLowerCase().replace(/\s+/g, '-')),
  ensureUniqueSlug: jest.fn(async (_model, slug) => slug),
}))

jest.mock('../../../shared/utilities/auditLogger', () => ({
  auditLog: jest.fn(async () => {}),
}))

jest.mock('../../../infrastructure/socket', () => ({
  emitToAll: jest.fn(),
}))

jest.mock('../../../shared/services/cvSyncService', () => ({
  syncCVContent: jest.fn(async () => {}),
}))

const Project = require('../../../shared/models/Project')
const { emitToAll } = require('../../../infrastructure/socket')
const { syncCVContent } = require('../../../shared/services/cvSyncService')
const {
  createProject,
  getProjects,
  getStorageProjects,
  getProject,
  getProjectBySlug,
  toggleFeatured,
  togglePublish,
  toggleStorage,
} = require('../projects.controller')

function createRes() {
  const res = {
    statusCode: 200,
    body: null,
    status: jest.fn(function setStatus(code) {
      res.statusCode = code
      return res
    }),
    json: jest.fn(function setJson(data) {
      res.body = data
      return res
    }),
  }
  return res
}

function mockFindChain(items) {
  return {
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(items),
  }
}

describe('projects.controller storage isolation', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('excludes inStorage projects from getProjects and distinct metadata', async () => {
    Project.countDocuments.mockResolvedValue(1)
    Project.find.mockReturnValue(mockFindChain([{ _id: '1', title: 'Public App', inStorage: false }]))
    Project.distinct.mockResolvedValue(['Web App'])

    const res = createRes()
    await getProjects({ query: { public: 'true' } }, res)

    expect(res.statusCode).toBe(200)
    expect(Project.countDocuments).toHaveBeenCalledWith(
      expect.objectContaining({
        inStorage: { $ne: true },
        published: true,
      }),
    )
    expect(Project.distinct).toHaveBeenCalledWith('category', { inStorage: { $ne: true } })
    expect(Project.distinct).toHaveBeenCalledWith('technologies', { inStorage: { $ne: true } })
  })

  it('excludes inStorage projects from getProjectBySlug', async () => {
    Project.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue(null) })
    const res = createRes()
    await getProjectBySlug({ params: { slug: 'secret-project' } }, res)

    expect(Project.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        slug: 'secret-project',
        inStorage: { $ne: true },
      }),
    )
    expect(res.statusCode).toBe(404)
  })

  it('blocks unauthenticated getProject for inStorage items and allows authenticated admin', async () => {
    Project.findById.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ _id: 'p1', title: 'Vault', inStorage: true }),
    })

    const unauthRes = createRes()
    await getProject({ params: { id: 'p1' }, cookies: {}, headers: {} }, unauthRes)
    expect(unauthRes.statusCode).toBe(404)

    const authRes = createRes()
    await getProject({ params: { id: 'p1' }, cookies: { token: 'jwt' }, headers: {} }, authRes)
    expect(authRes.statusCode).toBe(200)
    expect(authRes.body.project.title).toBe('Vault')
  })

  it('returns only inStorage projects from getStorageProjects', async () => {
    Project.countDocuments.mockResolvedValue(1)
    Project.find.mockReturnValue(mockFindChain([{ _id: 'p1', title: 'Vault', inStorage: true }]))

    const res = createRes()
    await getStorageProjects({ query: {} }, res)

    expect(res.statusCode).toBe(200)
    expect(Project.countDocuments).toHaveBeenCalledWith(
      expect.objectContaining({ inStorage: true, archived: { $ne: true } }),
    )
    expect(res.body.projects).toHaveLength(1)
  })

  it('forces published=false, featured=false and skips public emit/CV sync when creating inStorage project', async () => {
    Project.create.mockImplementation(async (data) => ({ _id: 'p2', ...data }))

    const res = createRes()
    await createProject(
      {
        body: {
          title: 'Private Tool',
          shortDescription: 'Internal only',
          category: 'Web App',
          published: true,
          featured: true,
          inStorage: true,
        },
        user: { _id: 'admin-1' },
      },
      res,
    )

    expect(res.statusCode).toBe(201)
    expect(Project.create).toHaveBeenCalledWith(
      expect.objectContaining({
        inStorage: true,
        published: false,
        featured: false,
      }),
    )
    expect(emitToAll).not.toHaveBeenCalled()
    expect(syncCVContent).not.toHaveBeenCalled()
  })

  it('rejects togglePublish and toggleFeatured while a project is inStorage', async () => {
    Project.findById.mockResolvedValue({ _id: 'p1', title: 'Vault', inStorage: true })

    const pubRes = createRes()
    await togglePublish({ params: { id: 'p1' }, user: { _id: 'admin-1' } }, pubRes)
    expect(pubRes.statusCode).toBe(400)

    const featRes = createRes()
    await toggleFeatured({ params: { id: 'p1' }, user: { _id: 'admin-1' } }, featRes)
    expect(featRes.statusCode).toBe(400)
  })

  it('toggles inStorage and clears published/featured when moving into storage', async () => {
    const doc = {
      _id: 'p1',
      title: 'App',
      inStorage: false,
      published: true,
      featured: true,
      save: jest.fn(async () => {}),
    }
    Project.findById.mockResolvedValue(doc)

    const res = createRes()
    await toggleStorage({ params: { id: 'p1' }, user: { _id: 'admin-1' } }, res)

    expect(res.statusCode).toBe(200)
    expect(doc.inStorage).toBe(true)
    expect(doc.published).toBe(false)
    expect(doc.featured).toBe(false)
    expect(doc.save).toHaveBeenCalled()
    expect(emitToAll).toHaveBeenCalledWith('content:updated', { type: 'projects' })
    expect(syncCVContent).toHaveBeenCalled()
  })
})
