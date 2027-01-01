const fs = require('fs')
const path = require('path')
const axios = require('axios')
const { cloudinary, isCloudinaryConfigured } = require('./cloudinary')
const { minioClient, isMinioConfigured, BUCKET } = require('./minio')

const UPLOADS_DIR = path.resolve(__dirname, '..', '..', '..', 'uploads')

const MIME_BY_EXT = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
}

function guessContentType(urlOrName = '', fallback = 'application/octet-stream') {
  const clean = String(urlOrName).split('?')[0].split('#')[0]
  const ext = path.extname(clean).toLowerCase()
  return MIME_BY_EXT[ext] || fallback
}

function parseCloudinaryUrl(fileUrl) {
  try {
    const parsed = new URL(fileUrl)
    if (!parsed.hostname.endsWith('cloudinary.com')) return null
    const segments = parsed.pathname.split('/').filter(Boolean)
    const uploadIdx = segments.indexOf('upload')
    if (uploadIdx < 1) return null
    const cloudName = segments[0]
    const resourceType = ['image', 'video', 'raw'].includes(segments[uploadIdx - 1])
      ? segments[uploadIdx - 1]
      : 'image'
    let tail = segments.slice(uploadIdx + 1)
    if (tail[0] && /^v\d+$/.test(tail[0])) {
      tail = tail.slice(1)
    }
    const rawPublicId = decodeURIComponent(tail.join('/'))
    const ext = path.extname(rawPublicId).replace(/^\./, '').toLowerCase()
    const publicId = resourceType === 'raw'
      ? rawPublicId
      : rawPublicId.replace(/\.[^./]+$/, '')
    return { cloudName, resourceType, publicId, rawPublicId, format: ext }
  } catch {
    return null
  }
}

function isOwnedStorageUrl(fileUrl) {
  if (!fileUrl || typeof fileUrl !== 'string') return false
  const trimmed = fileUrl.trim()
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/minio/')) return true
  const parsedCloud = parseCloudinaryUrl(trimmed)
  if (!parsedCloud) return false
  const configuredCloud = (process.env.CLOUDINARY_CLOUD_NAME || '').trim()
  return Boolean(configuredCloud && parsedCloud.cloudName === configuredCloud)
}

async function resolveStoredFileBuffer(fileUrl) {
  if (!fileUrl || typeof fileUrl !== 'string') {
    throw new Error('Missing file URL')
  }
  const trimmed = fileUrl.trim()

  if (trimmed.startsWith('/uploads/')) {
    const relative = trimmed.replace(/^\/uploads\//, '').split('?')[0]
    const decoded = decodeURIComponent(relative)
    const filePath = path.resolve(UPLOADS_DIR, decoded)
    if (filePath !== UPLOADS_DIR && !filePath.startsWith(`${UPLOADS_DIR}${path.sep}`)) {
      throw new Error('Invalid local file path')
    }
    if (!fs.existsSync(filePath)) {
      const err = new Error('Stored file not found on disk')
      err.status = 404
      throw err
    }
    const buffer = await fs.promises.readFile(filePath)
    return { buffer, contentType: guessContentType(filePath) }
  }

  if (trimmed.startsWith('/minio/')) {
    if (!isMinioConfigured) {
      const err = new Error('Object storage is not configured')
      err.status = 503
      throw err
    }
    const objectKey = decodeURIComponent(trimmed.replace(`/minio/${BUCKET}/`, '').split('?')[0])
    const stream = await minioClient.getObject(BUCKET, objectKey)
    const chunks = []
    for await (const chunk of stream) chunks.push(chunk)
    return { buffer: Buffer.concat(chunks), contentType: guessContentType(objectKey) }
  }

  const cloudMeta = parseCloudinaryUrl(trimmed)
  if (cloudMeta) {
    try {
      const direct = await axios.get(trimmed, { responseType: 'arraybuffer', timeout: 15000 })
      return {
        buffer: Buffer.from(direct.data),
        contentType: direct.headers['content-type'] || guessContentType(trimmed),
      }
    } catch (directErr) {
      if (!isCloudinaryConfigured) throw directErr
      const signedUrls = []
      try {
        signedUrls.push(
          cloudinary.utils.private_download_url(cloudMeta.publicId, cloudMeta.format || 'pdf', {
            resource_type: cloudMeta.resourceType,
            type: 'upload',
          }),
        )
      } catch { /* ignore */ }
      try {
        signedUrls.push(
          cloudinary.url(cloudMeta.rawPublicId, {
            resource_type: cloudMeta.resourceType,
            type: 'upload',
            sign_url: true,
            secure: true,
          }),
        )
      } catch { /* ignore */ }

      for (const signedUrl of signedUrls) {
        try {
          const signedRes = await axios.get(signedUrl, { responseType: 'arraybuffer', timeout: 15000 })
          return {
            buffer: Buffer.from(signedRes.data),
            contentType: signedRes.headers['content-type'] || guessContentType(trimmed, 'application/pdf'),
          }
        } catch {
          // try next fallback URL
        }
      }
      const err = new Error('Unable to retrieve document from cloud storage')
      err.status = directErr?.response?.status || 502
      throw err
    }
  }

  const response = await axios.get(trimmed, { responseType: 'arraybuffer', timeout: 15000 })
  return {
    buffer: Buffer.from(response.data),
    contentType: response.headers['content-type'] || guessContentType(trimmed),
  }
}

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
    for (const resourceType of ['image', 'video', 'raw']) {
      let nextCursor
      do {
        const result = await cloudinary.api.resources({
          type: 'upload',
          resource_type: resourceType,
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
            resourceType: resource.resource_type || resourceType,
            name: path.posix.basename(filename),
            size: resource.bytes || 0,
            modified: resource.created_at,
            url: resource.secure_url,
            previewUrl: resource.secure_url,
          })
        }
        nextCursor = result.next_cursor
      } while (nextCursor)
    }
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
      const parsed = parseCloudinaryUrl(fileUrl)
      if (parsed) {
        await cloudinary.uploader.destroy(parsed.publicId, { resource_type: parsed.resourceType })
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
      const relative = fileUrl.replace(/^\/uploads\//, '').split('?')[0]
      const filePath = path.resolve(UPLOADS_DIR, decodeURIComponent(relative))
      if (filePath.startsWith(`${UPLOADS_DIR}${path.sep}`) && fs.existsSync(filePath)) {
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
  guessContentType,
  isOwnedStorageUrl,
  resolveStoredFileBuffer,
}
