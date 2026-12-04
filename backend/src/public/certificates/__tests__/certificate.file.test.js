jest.mock('axios', () => ({
  get: jest.fn(),
}))

jest.mock('../../../infrastructure/storage/cloudinary', () => ({
  isCloudinaryConfigured: true,
  cloudinary: {
    utils: {
      private_download_url: jest.fn(() => 'https://api.cloudinary.com/v1_1/demo/raw/download?signature=signed123'),
    },
    url: jest.fn(() => 'https://res.cloudinary.com/demo/raw/upload/s--signed--/portfolio_assets/cert.pdf'),
    uploader: { destroy: jest.fn() },
  },
}))

jest.mock('../../../infrastructure/storage/minio', () => ({
  isMinioConfigured: false,
  minioClient: {},
  BUCKET: 'portfolio',
}))

jest.mock('../../../shared/models/Certificate', () => ({
  Certificate: { findById: jest.fn() },
  CertificateSetting: { findOne: jest.fn() },
}))

jest.mock('../../../admin/notifications/notifications.controller', () => ({ createNotification: jest.fn() }))
jest.mock('../../../shared/utilities/auditLogger', () => ({ auditLog: jest.fn() }))
jest.mock('../../../infrastructure/socket', () => ({ emitToAll: jest.fn() }))
jest.mock('../../../shared/services/cvSyncService', () => ({ syncCVContent: jest.fn() }))

const axios = require('axios')
const { Certificate } = require('../../../shared/models/Certificate')
const { serveCertificateFile } = require('../certificate.controller')
const { proxyMediaFile } = require('../../../admin/media/media.controller')

function createMockRes() {
  const headers = {}
  const res = {
    statusCode: 200,
    headers,
    body: null,
    setHeader: jest.fn((k, v) => { headers[k] = v }),
    status: jest.fn((code) => {
      res.statusCode = code
      return res
    }),
    json: jest.fn((data) => {
      res.body = data
      return res
    }),
    send: jest.fn((buf) => {
      res.body = buf
      return res
    }),
  }
  return res
}

describe('Certificate PDF delivery & Media Proxy security', () => {
  const origCloudName = process.env.CLOUDINARY_CLOUD_NAME

  beforeEach(() => {
    jest.clearAllMocks()
    process.env.CLOUDINARY_CLOUD_NAME = 'demo'
  })

  afterAll(() => {
    process.env.CLOUDINARY_CLOUD_NAME = origCloudName
  })

  it('falls back to signed Cloudinary download URL when public CDN blocks PDF delivery (401) and streams inline or attachment', async () => {
    const pdfBytes = Buffer.from('%PDF-1.4 test certificate')
    Certificate.findById.mockReturnValue({
      lean: jest.fn().mockResolvedValue({
        _id: '507f1f77bcf86cd799439020',
        title: 'CCNA: Introduction to Networks',
        fileUrl: 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio_assets/certificates/ccna.pdf',
        fileName: 'ccna.pdf',
        fileType: 'pdf',
      }),
    })

    axios.get
      .mockRejectedValueOnce({ response: { status: 401 }, message: 'Request failed with status code 401' })
      .mockResolvedValueOnce({ data: pdfBytes, headers: { 'content-type': 'application/octet-stream' } })

    const res = createMockRes()
    await serveCertificateFile({ params: { id: '507f1f77bcf86cd799439020' }, query: { download: '1' } }, res)

    expect(res.statusCode).toBe(200)
    expect(res.headers['Content-Type']).toBe('application/pdf')
    expect(res.headers['Content-Disposition']).toBe('attachment; filename="ccna.pdf"')
    expect(Buffer.compare(res.body, pdfBytes)).toBe(0)
  })

  it('blocks SSRF / unowned external URLs in proxyMediaFile and serves owned Cloudinary PDFs', async () => {
    const blockedRes = createMockRes()
    await proxyMediaFile({ query: { url: 'https://evil.example.com/secret.pdf' } }, blockedRes)
    expect(blockedRes.statusCode).toBe(400)

    const pdfBytes = Buffer.from('%PDF-1.4 resume')
    axios.get.mockResolvedValueOnce({ data: pdfBytes, headers: { 'content-type': 'application/pdf' } })

    const okRes = createMockRes()
    await proxyMediaFile({
      query: {
        url: 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio_assets/documents/cv.pdf',
        download: '1',
        filename: 'Desalegn_CV.pdf',
      },
    }, okRes)

    expect(okRes.statusCode).toBe(200)
    expect(okRes.headers['Content-Type']).toBe('application/pdf')
    expect(okRes.headers['Content-Disposition']).toBe('attachment; filename="Desalegn_CV.pdf"')
  })
})
