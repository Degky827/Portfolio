const mongoose = require('mongoose')
const Media = require('../../shared/models/Media')
const { deleteFile, isOwnedStorageUrl, resolveStoredFileBuffer } = require('../../infrastructure/storage/storage.service')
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

async function bulkDeleteMedia(req, res) {
  try {
    const rawIds = req.body?.ids
    if (!Array.isArray(rawIds) || rawIds.length === 0) {
      return res.status(400).json({ success: false, message: 'Please select at least one file to delete.' })
    }

    const uniqueIds = [...new Set(rawIds.map((id) => String(id || '').trim()).filter(Boolean))]
    if (uniqueIds.length > 100) {
      return res.status(400).json({ success: false, message: 'Cannot delete more than 100 files at once.' })
    }

    const validIds = uniqueIds.filter((id) => mongoose.Types.ObjectId.isValid(id))
    if (validIds.length !== uniqueIds.length || validIds.length === 0) {
      return res.status(400).json({ success: false, message: 'One or more selected media IDs are invalid.' })
    }

    const items = await Media.find({ _id: { $in: validIds } })
    if (!items || items.length === 0) {
      return res.status(404).json({ success: false, message: 'No matching media files found.' })
    }

    const deletedIds = []
    const failedIds = []
    const deletedNames = []

    const results = await Promise.allSettled(
      items.map(async (item) => {
        await deleteFile(item.url)
        return item
      }),
    )

    for (let i = 0; i < results.length; i += 1) {
      if (results[i].status === 'fulfilled') {
        const item = results[i].value
        deletedIds.push(item._id)
        deletedNames.push(item.originalName)
      } else {
        failedIds.push(String(items[i]._id))
        console.error(`[media] bulk delete storage error for ${items[i]._id}:`, results[i].reason?.message || results[i].reason)
      }
    }

    if (deletedIds.length > 0) {
      await Media.deleteMany({ _id: { $in: deletedIds } })
      await auditLog({
        userId: req.user?._id,
        action: 'DELETE',
        resource: 'Media',
        details: { bulk: true, count: deletedIds.length, filenames: deletedNames.slice(0, 20) },
        req,
      })
    }

    if (deletedIds.length === 0) {
      return res.status(500).json({ success: false, message: 'Failed to delete selected media files from storage.' })
    }

    res.json({
      success: true,
      deletedCount: deletedIds.length,
      deletedIds: deletedIds.map((id) => String(id)),
      failedCount: failedIds.length,
      failedIds,
      message: failedIds.length > 0
        ? `Deleted ${deletedIds.length} file(s); ${failedIds.length} failed.`
        : `${deletedIds.length} file(s) deleted successfully.`,
    })
  } catch (error) {
    console.error('[media] bulkDelete error:', error)
    res.status(500).json({ success: false, message: 'Failed to delete selected media files' })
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

async function proxyMediaFile(req, res) {
  try {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : ''
    if (!rawUrl || !isOwnedStorageUrl(rawUrl)) {
      return res.status(400).json({ success: false, message: 'Unsupported media proxy URL.' })
    }

    const { buffer, contentType } = await resolveStoredFileBuffer(rawUrl)
    const isPdf = /\.pdf($|\?)/i.test(rawUrl) || contentType === 'application/pdf'
    const fallbackName = rawUrl.split('?')[0].split('/').pop() || (isPdf ? 'document.pdf' : 'file')
    const requestedName = typeof req.query.filename === 'string' && req.query.filename.trim()
      ? req.query.filename.trim()
      : fallbackName
    const safeFilename = requestedName.replace(/["\\\r\n]/g, '_')
    const disposition = req.query.download === '1' || req.query.download === 'true' ? 'attachment' : 'inline'

    res.setHeader('Content-Type', isPdf ? 'application/pdf' : contentType)
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeFilename}"`)
    res.setHeader('Cache-Control', 'public, max-age=3600')
    return res.send(buffer)
  } catch (error) {
    console.error('[media] proxy error:', error.message)
    return res.status(error.status || 502).json({ success: false, message: 'Failed to retrieve media file.' })
  }
}

module.exports = { uploadMedia, getMedia, getMediaItem, updateMedia, deleteMedia, bulkDeleteMedia, uploadDocument, proxyMediaFile }
