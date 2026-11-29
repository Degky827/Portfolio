const Media = require('../../shared/models/Media')
const { deleteFile } = require('../../infrastructure/storage/storage.service')
const { auditLog } = require('../../shared/utilities/auditLogger')
const { escapeRegex } = require('../../shared/utilities/escapeRegex')

async function uploadMedia(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file provided' })
    }

    const file = req.file
    const url = file.path
    const publicId = file.filename
    const isVideo = (file.mimetype && file.mimetype.startsWith('video/')) || /\.(mp4|webm|ogg|mov|m4v|mkv|avi|wmv)$/i.test(file.originalname)
    const isImage = (file.mimetype && file.mimetype.startsWith('image/')) || /\.(jpg|jpeg|png|gif|webp|svg|avif|bmp|ico)$/i.test(file.originalname)
    const fileType = isVideo ? 'video' : isImage ? 'image' : 'document'

    const media = await Media.create({
      filename: publicId || file.filename,
      originalName: file.originalname,
      publicId,
      url,
      fileType,
      mimeType: file.mimetype || (isVideo ? 'video/mp4' : isImage ? 'image/jpeg' : 'application/octet-stream'),
      fileSize: file.size || 0,
      folder: req.body.folder || 'general',
      uploadedBy: req.user?._id || null,
    })

    res.status(201).json({ success: true, media })
    await auditLog({ userId: req.user?._id, action: 'CREATE', resource: 'Media', resourceId: media._id, details: { filename: media.originalName }, req })
  } catch (error) {
    console.error('[media] upload error:', error)
    res.status(500).json({ success: false, message: 'Failed to upload media' })
  }
}

async function getMedia(req, res) {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1)
    const limit = Math.min(Math.max(1, parseInt(req.query.limit) || 20), 50)
    const search = req.query.search || ''
    const fileType = req.query.fileType || ''
    const folder = req.query.folder || ''

    const skip = (page - 1) * limit
    const query = {}

    if (search) {
      query.originalName = { $regex: escapeRegex(search), $options: 'i' }
    }
    if (fileType) {
      query.fileType = fileType
    }
    if (folder) {
      query.folder = folder
    }

    const [totalCount, media] = await Promise.all([
      Media.countDocuments(query),
      Media.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ])

    res.json({
      success: true,
      totalCount,
      media,
      pagination: {
        page,
        limit,
        totalPages: Math.ceil(totalCount / limit) || 1,
        hasMore: skip + limit < totalCount,
      },
    })
  } catch (error) {
    console.error('[media] get error:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch media' })
  }
}

async function getMediaItem(req, res) {
  try {
    const media = await Media.findById(req.params.id).lean()
    if (!media) {
      return res.status(404).json({ success: false, message: 'Media not found' })
    }
    res.json({ success: true, media })
  } catch (error) {
    console.error('[media] getById error:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch media' })
  }
}

async function updateMedia(req, res) {
  try {
    const media = await Media.findById(req.params.id)
    if (!media) {
      return res.status(404).json({ success: false, message: 'Media not found' })
    }

    if (req.body.originalName !== undefined) {
      media.originalName = req.body.originalName
    }
    if (req.body.folder !== undefined) {
      media.folder = req.body.folder
    }

    await media.save()
    await auditLog({ userId: req.user?._id, action: 'UPDATE', resource: 'Media', resourceId: media._id, details: { filename: media.originalName }, req })
    res.json({ success: true, media })
  } catch (error) {
    console.error('[media] update error:', error)
    res.status(500).json({ success: false, message: 'Failed to update media' })
  }
}

async function deleteMedia(req, res) {
  try {
    const media = await Media.findById(req.params.id)
    if (!media) {
      return res.status(404).json({ success: false, message: 'Media not found' })
    }

    await deleteFile(media.url)

    await Media.findByIdAndDelete(req.params.id)
    await auditLog({ userId: req.user?._id, action: 'DELETE', resource: 'Media', resourceId: media._id, details: { filename: media.originalName }, req })
    res.json({ success: true, message: 'Media deleted successfully' })
  } catch (error) {
    console.error('[media] delete error:', error)
    res.status(500).json({ success: false, message: 'Failed to delete media' })
  }
}

async function uploadDocument(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file provided' })
    }

    const file = req.file
    const url = file.path
    const publicId = file.filename

    res.status(201).json({ success: true, url, publicId, originalName: file.originalname })
  } catch (error) {
    console.error('[media] uploadDocument error:', error)
    res.status(500).json({ success: false, message: 'Failed to upload document' })
  }
}

module.exports = { uploadMedia, getMedia, getMediaItem, updateMedia, deleteMedia, uploadDocument }
