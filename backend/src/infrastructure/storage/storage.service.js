const fs = require('fs')
const path = require('path')
const { cloudinary, isCloudinaryConfigured } = require('./cloudinary')
const { minioClient, isMinioConfigured, BUCKET } = require('./minio')

const UPLOADS_DIR = path.resolve(__dirname, '..', '..', '..', 'uploads')

function getStorageProvider() {
  const provider = (process.env.STORAGE_PROVIDER || '').toLowerCase()

  if (provider === 'minio' && isMinioConfigured) return 'minio'
  if (provider === 'cloudinary') return 'cloudinary'
  if (provider === 'local') return 'local'

  if (isCloudinaryConfigured) return 'cloudinary'
  return 'local'
}

async function listLocalFiles(directory = UPLOADS_DIR, relativeDir = '') {
  if (!fs.existsSync(directory)) return []

  const entries = await fs.promises.readdir(directory, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const relativePath = path.posix.join(relativeDir, entry.name)
    const fullPath = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      files.push(...await listLocalFiles(fullPath, relativePath))
    } else if (entry.isFile()) {
      const stat = await fs.promises.stat(fullPath)
      files.push({
        key: relativePath,
        name: entry.name,
        size: stat.size,
        modified: stat.mtime,
        url: `/uploads/${relativePath.split('/').map(encodeURIComponent).join('/')}`,
        previewUrl: `/uploads/${relativePath.split('/').map(encodeURIComponent).join('/')}`,
      })
    }
  }
  return files
}

async function listStorageFiles() {
  const provider = getStorageProvider()

  if (provider === 'minio') {
    const files = []
    for await (const item of minioClient.listObjectsV2(BUCKET, '', true)) {
      files.push({
        key: item.name,
        name: path.posix.basename(item.name),
        size: item.size || 0,
        modified: item.lastModified,
        url: `/minio/${BUCKET}/${item.name.split('/').map(encodeURIComponent).join('/')}`,
        previewUrl: `/minio/${BUCKET}/${item.name.split('/').map(encodeURIComponent).join('/')}`,
      })
    }
    return { provider, files }
  }

  if (provider === 'cloudinary') {
    const files = []
    let nextCursor
    do {
      const result = await cloudinary.api.resources({
        type: 'upload',
        max_results: 500,
        ...(nextCursor ? { next_cursor: nextCursor } : {}),
      })
      for (const resource of result.resources || []) {
        const filename = resource.format && !resource.public_id.endsWith(`.${resource.format}`)
          ? `${resource.public_id}.${resource.format}`
          : resource.public_id
        files.push({
          key: resource.public_id,
          publicId: resource.public_id,
          resourceType: resource.resource_type,
          name: path.posix.basename(filename),
          size: resource.bytes || 0,
          modified: resource.created_at,
          url: resource.secure_url,
          previewUrl: resource.secure_url,
        })
      }
      nextCursor = result.next_cursor
    } while (nextCursor)
    return { provider, files }
  }

  return { provider, files: await listLocalFiles() }
}

async function deleteStorageFile(file) {
  const provider = getStorageProvider()
  if (provider === 'minio') {
    await minioClient.removeObject(BUCKET, file.key)
    return
  }
  if (provider === 'cloudinary') {
    await cloudinary.uploader.destroy(file.publicId || file.key, {
      resource_type: file.resourceType || 'image',
    })
    return
  }

  const filePath = path.resolve(UPLOADS_DIR, file.key)
  if (filePath !== UPLOADS_DIR && !filePath.startsWith(`${UPLOADS_DIR}${path.sep}`)) {
    throw new Error('Invalid local storage path')
  }
  await fs.promises.unlink(filePath)
}

async function deleteFile(fileUrl) {
  if (!fileUrl) return

  const provider = getStorageProvider()

  if (fileUrl.includes('cloudinary.com')) {
    if (!isCloudinaryConfigured) return
    try {
      const parts = fileUrl.split('/')
      const uploadIndex = parts.indexOf('upload')
      if (uploadIndex > -1) {
        const publicIdWithVersion = parts.slice(uploadIndex + 1).join('/')
        const publicId = publicIdWithVersion.replace(/^v\d+\//, '')
        await cloudinary.uploader.destroy(publicId)
      }
    } catch (err) {
      console.error('[storage] Cloudinary delete error:', err.message)
    }
    return
  }

  if (fileUrl.startsWith('/minio/')) {
    if (!isMinioConfigured) return
    try {
      const objectKey = fileUrl.replace(`/minio/${BUCKET}/`, '')
      await minioClient.removeObject(BUCKET, objectKey)
    } catch (err) {
      console.error('[storage] MinIO delete error:', err.message)
    }
    return
  }

  if (fileUrl.startsWith('/uploads/')) {
    try {
      const filePath = path.resolve(__dirname, '..', '..', fileUrl)
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath)
      }
    } catch (err) {
      console.error('[storage] Local delete error:', err.message)
    }
  }
}

function getFileUrl(file) {
  const provider = getStorageProvider()

  if (provider === 'local') {
    return `/uploads/${file.filename}`
  }

  return file.path
}

module.exports = {
  getStorageProvider,
  listStorageFiles,
  deleteStorageFile,
  deleteFile,
  getFileUrl,
}
