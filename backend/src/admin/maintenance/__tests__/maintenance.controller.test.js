const mongoose = require('mongoose')

jest.mock('../../../infrastructure/storage/storage.service', () => ({
  getStorageProvider: jest.fn(() => 'local'),
  listStorageFiles: jest.fn(),
  deleteStorageFile: jest.fn(),
}))

jest.mock('../../../shared/services/swaggerService', () => ({
  analyzeSwaggerDocument: jest.fn(),
  verifyServedSwagger: jest.fn(),
}))

jest.mock('../../../shared/utilities/auditLogger', () => ({
  auditLog: jest.fn(),
}))

const {
  getStorageProvider,
  listStorageFiles,
  deleteStorageFile,
} = require('../../../infrastructure/storage/storage.service')
const {
  collectionStats,
  indexStatus,
  deleteOrphanFile,
} = require('../maintenance.controller')

function createMockRes() {
  const res = { statusCode: 200, body: null }
  res.status = (code) => { res.statusCode = code; return res }
  res.json = (data) => { res.body = data; return res }
  return res
}

describe('Maintenance diagnostics', () => {
  const originalDb = mongoose.connection.db

  beforeEach(() => {
    jest.clearAllMocks()
  })

  afterEach(() => {
    mongoose.connection.db = originalDb
  })

  it('loads collection statistics with the MongoDB collStats command', async () => {
    const db = {
      listCollections: jest.fn(() => ({ toArray: async () => [{ name: 'users' }] })),
      stats: async () => ({ storageSize: 1024 }),
      command: jest.fn(async () => ({
        count: 2,
        size: 512,
        storageSize: 1024,
        avgObjSize: 256,
        nindexes: 3,
        totalIndexSize: 256,
      })),
      collection: jest.fn(() => ({ stats: jest.fn() })),
    }
    mongoose.connection.db = db
    const res = createMockRes()

    await collectionStats({}, res)

    expect(db.command).toHaveBeenCalledWith({ collStats: 'users' })
    expect(db.collection).not.toHaveBeenCalled()
    expect(res.body.success).toBe(true)
    expect(res.body.totalDocuments).toBe(2)
    expect(res.body.collections[0]).toMatchObject({ name: 'users', indexes: 3, percentOfTotal: 100 })
  })

  it('loads index sizes with the MongoDB collStats command', async () => {
    const db = {
      listCollections: jest.fn(() => ({ toArray: async () => [{ name: 'users' }] })),
      collection: jest.fn(() => ({
        indexes: async () => [{ name: '_id_', key: { _id: 1 } }],
        stats: jest.fn(),
      })),
      command: jest.fn(async () => ({ totalIndexSize: 128 })),
    }
    mongoose.connection.db = db
    const res = createMockRes()

    await indexStatus({}, res)

    expect(db.command).toHaveBeenCalledWith({ collStats: 'users' })
    expect(res.body.totalIndexes).toBe(1)
    expect(res.body.collections[0].totalIndexSize).toBe(128)
  })

  it('deletes an unreferenced orphan whose storage key contains slashes', async () => {
    const key = 'uploads/2026/old image.png'
    const file = { key, name: 'old image.png', size: 512 }
    listStorageFiles.mockResolvedValue({ files: [file] })
    mongoose.connection.db = {
      listCollections: jest.fn(() => ({ toArray: async () => [] })),
    }
    const res = createMockRes()

    await deleteOrphanFile({ body: { key }, user: { _id: 'admin-id' } }, res)

    expect(getStorageProvider()).toBe('local')
    expect(deleteStorageFile).toHaveBeenCalledWith(file)
    expect(res.body.success).toBe(true)
  })

  it('rejects unsafe storage keys before reading or deleting files', async () => {
    const res = createMockRes()

    await deleteOrphanFile({ body: { key: '../secret' } }, res)

    expect(res.statusCode).toBe(400)
    expect(listStorageFiles).not.toHaveBeenCalled()
    expect(deleteStorageFile).not.toHaveBeenCalled()
  })
})
