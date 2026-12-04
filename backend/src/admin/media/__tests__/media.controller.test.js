jest.mock('../../../shared/models/Media', () => ({
  find: jest.fn(),
  deleteMany: jest.fn(),
  findById: jest.fn(),
  findByIdAndDelete: jest.fn(),
}))

jest.mock('../../../infrastructure/storage/storage.service', () => ({
  deleteFile: jest.fn(async () => {}),
}))

jest.mock('../../../shared/utilities/auditLogger', () => ({
  auditLog: jest.fn(async () => {}),
}))

const Media = require('../../../shared/models/Media')
const { deleteFile } = require('../../../infrastructure/storage/storage.service')
const { auditLog } = require('../../../shared/utilities/auditLogger')
const { bulkDeleteMedia } = require('../media.controller')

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

describe('media.controller bulkDeleteMedia', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('rejects empty or invalid ObjectId lists with HTTP 400', async () => {
    const emptyRes = createRes()
    await bulkDeleteMedia({ body: { ids: [] }, user: { _id: 'admin-1' } }, emptyRes)
    expect(emptyRes.statusCode).toBe(400)

    const invalidRes = createRes()
    await bulkDeleteMedia({ body: { ids: ['not-an-object-id'] }, user: { _id: 'admin-1' } }, invalidRes)
    expect(invalidRes.statusCode).toBe(400)
    expect(Media.find).not.toHaveBeenCalled()
  })

  it('returns HTTP 404 when no matching media items exist', async () => {
    Media.find.mockResolvedValue([])
    const res = createRes()
    await bulkDeleteMedia(
      { body: { ids: ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012'] }, user: { _id: 'admin-1' } },
      res,
    )
    expect(res.statusCode).toBe(404)
    expect(Media.deleteMany).not.toHaveBeenCalled()
  })

  it('deletes multiple media files from storage and MongoDB and writes audit log', async () => {
    const id1 = '507f1f77bcf86cd799439011'
    const id2 = '507f1f77bcf86cd799439012'
    Media.find.mockResolvedValue([
      { _id: id1, url: 'https://cdn.example.com/a.jpg', originalName: 'a.jpg' },
      { _id: id2, url: 'https://cdn.example.com/b.png', originalName: 'b.png' },
    ])
    Media.deleteMany.mockResolvedValue({ deletedCount: 2 })

    const res = createRes()
    await bulkDeleteMedia({ body: { ids: [id1, id2, id1] }, user: { _id: 'admin-1' } }, res)

    expect(res.statusCode).toBe(200)
    expect(deleteFile).toHaveBeenCalledTimes(2)
    expect(Media.deleteMany).toHaveBeenCalledWith({ _id: { $in: [id1, id2] } })
    expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({
      action: 'DELETE',
      resource: 'Media',
      details: expect.objectContaining({ bulk: true, count: 2 }),
    }))
    expect(res.body).toEqual(expect.objectContaining({
      success: true,
      deletedCount: 2,
      failedCount: 0,
      deletedIds: [id1, id2],
    }))
  })

  it('handles partial storage deletion failures without deleting failed DB records', async () => {
    const id1 = '507f1f77bcf86cd799439011'
    const id2 = '507f1f77bcf86cd799439012'
    Media.find.mockResolvedValue([
      { _id: id1, url: 'https://cdn.example.com/ok.jpg', originalName: 'ok.jpg' },
      { _id: id2, url: 'https://cdn.example.com/fail.jpg', originalName: 'fail.jpg' },
    ])
    deleteFile
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('Storage unavailable'))
    Media.deleteMany.mockResolvedValue({ deletedCount: 1 })

    const res = createRes()
    await bulkDeleteMedia({ body: { ids: [id1, id2] }, user: { _id: 'admin-1' } }, res)

    expect(res.statusCode).toBe(200)
    expect(Media.deleteMany).toHaveBeenCalledWith({ _id: { $in: [id1] } })
    expect(res.body).toEqual(expect.objectContaining({
      success: true,
      deletedCount: 1,
      failedCount: 1,
      deletedIds: [id1],
      failedIds: [id2],
    }))
  })
})
