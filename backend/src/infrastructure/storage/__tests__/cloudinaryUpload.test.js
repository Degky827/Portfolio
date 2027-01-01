const fs = require('fs')
const os = require('os')
const path = require('path')

jest.mock('../cloudinary', () => ({
  isCloudinaryConfigured: true,
  cloudinary: {
    uploader: {
      upload: jest.fn(),
      upload_large: jest.fn(),
      destroy: jest.fn(),
    },
    api: {
      resources: jest.fn(),
    },
    utils: {
      private_download_url: jest.fn(),
    },
    url: jest.fn(),
  },
}))

jest.mock('../minio', () => ({
  isMinioConfigured: false,
  minioClient: {},
  BUCKET: 'portfolio',
}))

const { cloudinary } = require('../cloudinary')
const { listStorageFiles, getStorageProvider } = require('../storage.service')
const { processUploadedFile } = require('../cloudinaryUpload')

describe('Cloudinary storage pipeline', () => {
  const origProvider = process.env.STORAGE_PROVIDER

  beforeEach(() => {
    jest.clearAllMocks()
    cloudinary.uploader.upload.mockReset()
    cloudinary.uploader.upload_large.mockReset()
    cloudinary.api.resources.mockReset()
    process.env.STORAGE_PROVIDER = 'cloudinary'
  })

  afterAll(() => {
    process.env.STORAGE_PROVIDER = origProvider
  })

  it('uploads images, videos, and raw documents to Cloudinary and cleans temporary staged files', async () => {
    expect(getStorageProvider()).toBe('cloudinary')

    const tmpStage = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'cu-test-'))
    const imgPath = path.join(tmpStage, 'sample.png')
    const vidPath = path.join(tmpStage, 'demo.mp4')
    const pdfPath = path.join(tmpStage, 'resume.pdf')
    await Promise.all([
      fs.promises.writeFile(imgPath, Buffer.from('png')),
      fs.promises.writeFile(vidPath, Buffer.from('mp4')),
      fs.promises.writeFile(pdfPath, Buffer.from('pdf')),
    ])

    cloudinary.uploader.upload
      .mockResolvedValueOnce({ secure_url: 'https://res.cloudinary.com/demo/image/upload/v1/portfolio_assets/images/sample.png', public_id: 'portfolio_assets/images/sample' })
      .mockResolvedValueOnce({ secure_url: 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio_assets/documents/resume.pdf', public_id: 'portfolio_assets/documents/resume.pdf' })
    cloudinary.uploader.upload_large
      .mockResolvedValueOnce({ secure_url: 'https://res.cloudinary.com/demo/video/upload/v1/portfolio_assets/videos/demo.mp4', public_id: 'portfolio_assets/videos/demo' })

    const imgFile = await processUploadedFile(
      { path: imgPath, filename: 'sample.png', originalname: 'sample.png', mimetype: 'image/png', size: 1024 },
      { body: {} },
    )
    expect(imgFile.path).toContain('https://res.cloudinary.com/demo/image/upload/')
    expect(fs.existsSync(imgPath)).toBe(false)

    const vidFile = await processUploadedFile(
      { path: vidPath, filename: 'demo.mp4', originalname: 'demo.mp4', mimetype: 'video/mp4', size: 15 * 1024 * 1024 },
      { body: {} },
    )
    expect(cloudinary.uploader.upload_large).toHaveBeenCalledWith(
      vidPath,
      expect.objectContaining({ folder: 'portfolio_assets/videos', resource_type: 'video' }),
    )
    expect(vidFile.path).toContain('https://res.cloudinary.com/demo/video/upload/')
    expect(fs.existsSync(vidPath)).toBe(false)

    const docFile = await processUploadedFile(
      { path: pdfPath, filename: 'resume.pdf', originalname: 'resume.pdf', mimetype: 'application/pdf', size: 2048 },
      { body: {} },
    )
    expect(cloudinary.uploader.upload).toHaveBeenLastCalledWith(
      pdfPath,
      expect.objectContaining({ folder: 'portfolio_assets/documents', resource_type: 'raw', access_mode: 'public' }),
    )
    expect(docFile.path).toContain('https://res.cloudinary.com/demo/raw/upload/')
    expect(fs.existsSync(pdfPath)).toBe(false)

    await fs.promises.rm(tmpStage, { recursive: true, force: true }).catch(() => {})
  })

  it('rejects explicitly without keeping temp files when Cloudinary upload fails', async () => {
    const tmpStage = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'cu-fail-'))
    const imgPath = path.join(tmpStage, 'fail.jpg')
    await fs.promises.writeFile(imgPath, Buffer.from('jpg'))
    cloudinary.uploader.upload.mockRejectedValueOnce(new Error('Network timeout'))

    await expect(
      processUploadedFile(
        { path: imgPath, filename: 'fail.jpg', originalname: 'fail.jpg', mimetype: 'image/jpeg', size: 512 },
        { body: {} },
      ),
    ).rejects.toThrow('Network timeout')
    expect(fs.existsSync(imgPath)).toBe(false)

    await fs.promises.rm(tmpStage, { recursive: true, force: true }).catch(() => {})
  })

  it('lists images, videos, and raw documents from Cloudinary in listStorageFiles', async () => {
    cloudinary.api.resources
      .mockResolvedValueOnce({ resources: [{ public_id: 'portfolio_assets/images/a', format: 'jpg', resource_type: 'image', bytes: 100, created_at: '2026-01-01', secure_url: 'https://res.cloudinary.com/demo/image/upload/v1/a.jpg' }] })
      .mockResolvedValueOnce({ resources: [{ public_id: 'portfolio_assets/videos/b', format: 'mp4', resource_type: 'video', bytes: 200, created_at: '2026-01-01', secure_url: 'https://res.cloudinary.com/demo/video/upload/v1/b.mp4' }] })
      .mockResolvedValueOnce({ resources: [{ public_id: 'portfolio_assets/documents/c.pdf', resource_type: 'raw', bytes: 300, created_at: '2026-01-01', secure_url: 'https://res.cloudinary.com/demo/raw/upload/v1/c.pdf' }] })

    const res = await listStorageFiles()
    expect(res.provider).toBe('cloudinary')
    expect(res.files).toHaveLength(3)
    expect(res.files.map((f) => f.resourceType)).toEqual(['image', 'video', 'raw'])
  })
})
