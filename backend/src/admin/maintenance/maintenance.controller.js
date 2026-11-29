const mongoose = require('mongoose')
const fs = require('fs')
const path = require('path')
const os = require('os')

// Read Swagger doc
let swaggerDoc = null
try {
  swaggerDoc = require('../../../swagger.json')
} catch (e) {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, '..', '..', '..', 'swagger.json'), 'utf8')
    swaggerDoc = JSON.parse(raw)
  } catch {
    swaggerDoc = null
  }
}

function fmtBytes(bytes) {
  if (!bytes || bytes === 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(1024))
  return `${(bytes / Math.pow(1024, i)).toFixed(2)} ${units[i]}`
}

function formatDuration(seconds) {
  const s = Math.floor(seconds)
  const days = Math.floor(s / 86400)
  const hours = Math.floor((s % 86400) / 3600)
  const minutes = Math.floor((s % 3600) / 60)
  const secs = s % 60

  const parts = []
  if (days > 0) parts.push(`${days}d`)
  if (hours > 0) parts.push(`${hours}h`)
  if (minutes > 0) parts.push(`${minutes}m`)
  parts.push(`${secs}s`)
  return parts.join(' ')
}

/**
 * 1. HEALTH CHECK (including verified and exact Swagger docs)
 */
async function healthCheck(_req, res) {
  try {
    const start = Date.now()
    await mongoose.connection.db.admin().ping()
    const pingLatency = Date.now() - start

    const mem = process.memoryUsage()
    const uptimeSec = process.uptime()

    // Swagger Analysis
    const swaggerAnalysis = swaggerDoc
      ? {
          verified: true,
          status: 'Verified & Serving',
          title: swaggerDoc.info?.title || 'Portfolio API',
          version: swaggerDoc.info?.version || '1.0.0',
          openapi: swaggerDoc.openapi || '3.0.3',
          description: swaggerDoc.info?.description || 'Portfolio API Documentation',
          totalEndpoints: Object.keys(swaggerDoc.paths || {}).length,
          totalTags: (swaggerDoc.tags || []).length,
          totalSchemas: Object.keys(swaggerDoc.components?.schemas || {}).length,
          docsUrl: '/api/docs',
          serverUrl: (swaggerDoc.servers && swaggerDoc.servers[0]?.url) || 'http://localhost:5001',
          contact: swaggerDoc.info?.contact?.name || 'Portkiro Backend',
        }
      : {
          verified: false,
          status: 'Documentation not loaded',
          docsUrl: '/api/docs',
        }

    const isDbConnected = mongoose.connection.readyState === 1

    res.json({
      success: true,
      health: {
        status: isDbConnected ? 'healthy' : 'degraded',
        score: isDbConnected ? 100 : 50,
        timestamp: new Date().toISOString(),
        database: {
          status: isDbConnected ? 'Connected' : 'Disconnected',
          readyState: mongoose.connection.readyState,
          pingLatency: `${pingLatency}ms`,
          dbName: mongoose.connection.name || 'unknown',
          host: mongoose.connection.host || 'unknown',
          registeredModels: Object.keys(mongoose.models).length,
        },
        server: {
          uptimeSeconds: Math.floor(uptimeSec),
          uptimeFormatted: formatDuration(uptimeSec),
          nodeVersion: process.version,
          platform: `${os.platform()} (${os.arch()})`,
          cpuCores: os.cpus().length,
          heapUsed: fmtBytes(mem.heapUsed),
          heapTotal: fmtBytes(mem.heapTotal),
          rss: fmtBytes(mem.rss),
          freeMemory: fmtBytes(os.freemem()),
          totalMemory: fmtBytes(os.totalmem()),
          memoryUsagePercent: Math.round(((os.totalmem() - os.freemem()) / os.totalmem()) * 100),
        },
        swagger: swaggerAnalysis,
      },
    })
  } catch (error) {
    console.error('[maintenance] health check error:', error)
    res.status(500).json({ success: false, message: 'Health check failed: ' + error.message })
  }
}

/**
 * 2. STORAGE USAGE
 */
async function storageUsage(_req, res) {
  try {
    const dbStats = await mongoose.connection.db.stats()

    // Calculate physical disk uploads
    const uploadDir = path.resolve(__dirname, '..', '..', '..', 'uploads')
    let uploadFilesCount = 0
    let uploadFilesSize = 0
    if (fs.existsSync(uploadDir)) {
      const files = fs.readdirSync(uploadDir)
      for (const f of files) {
        try {
          const st = fs.statSync(path.join(uploadDir, f))
          if (st.isFile()) {
            uploadFilesCount++
            uploadFilesSize += st.size
          }
        } catch { /* skip */ }
      }
    }

    // Calculate backups directory if exists
    const backupDir = path.resolve(__dirname, '..', '..', '..', 'backups')
    let backupFilesCount = 0
    let backupFilesSize = 0
    if (fs.existsSync(backupDir)) {
      const bFiles = fs.readdirSync(backupDir)
      for (const bf of bFiles) {
        try {
          const st = fs.statSync(path.join(backupDir, bf))
          if (st.isFile()) {
            backupFilesCount++
            backupFilesSize += st.size
          }
        } catch { /* skip */ }
      }
    }

    const mem = process.memoryUsage()

    res.json({
      success: true,
      storage: {
        database: {
          name: dbStats.db || mongoose.connection.name,
          dataSize: dbStats.dataSize || 0,
          dataSizeFormatted: fmtBytes(dbStats.dataSize || 0),
          storageSize: dbStats.storageSize || 0,
          storageSizeFormatted: fmtBytes(dbStats.storageSize || 0),
          indexSize: dbStats.indexSize || 0,
          indexSizeFormatted: fmtBytes(dbStats.indexSize || 0),
          totalAllocatedSize: (dbStats.storageSize || 0) + (dbStats.indexSize || 0),
          totalAllocatedSizeFormatted: fmtBytes((dbStats.storageSize || 0) + (dbStats.indexSize || 0)),
          collectionsCount: dbStats.collections || 0,
          objectsCount: dbStats.objects || 0,
          avgObjSize: dbStats.avgObjSize ? fmtBytes(dbStats.avgObjSize) : '0 B',
        },
        disk: {
          uploadsFolder: {
            path: 'uploads/',
            count: uploadFilesCount,
            size: uploadFilesSize,
            sizeFormatted: fmtBytes(uploadFilesSize),
          },
          backupsFolder: {
            path: 'backups/',
            count: backupFilesCount,
            size: backupFilesSize,
            sizeFormatted: fmtBytes(backupFilesSize),
          },
        },
        process: {
          heapUsed: fmtBytes(mem.heapUsed),
          heapTotal: fmtBytes(mem.heapTotal),
          rss: fmtBytes(mem.rss),
        },
      },
    })
  } catch (error) {
    console.error('[maintenance] storage error:', error)
    res.status(500).json({ success: false, message: 'Failed to get storage stats: ' + error.message })
  }
}

/**
 * 3. COLLECTION STATS
 */
async function collectionStats(_req, res) {
  try {
    const collections = await mongoose.connection.db.listCollections().toArray()
    const dbStats = await mongoose.connection.db.stats()
    const totalStorage = dbStats.storageSize || 1

    const results = []

    for (const col of collections) {
      try {
        let stats = null
        try {
          stats = await mongoose.connection.db.command({ collStats: col.name })
        } catch {
          stats = await mongoose.connection.db.collection(col.name).stats()
        }

        const count = stats.count ?? 0
        const size = stats.size ?? 0
        const storageSize = stats.storageSize ?? 0
        const avgObjSize = stats.avgObjSize ?? 0
        const nindexes = stats.nindexes ?? 0
        const totalIndexSize = stats.totalIndexSize ?? 0

        const percentOfTotal = Math.min(100, Math.max(0, ((storageSize / totalStorage) * 100))).toFixed(1)

        results.push({
          name: col.name,
          documentCount: count,
          size,
          sizeFormatted: fmtBytes(size),
          storageSize,
          storageSizeFormatted: fmtBytes(storageSize),
          avgObjSize: avgObjSize ? fmtBytes(avgObjSize) : '0 B',
          indexes: nindexes,
          totalIndexSize,
          totalIndexSizeFormatted: fmtBytes(totalIndexSize),
          percentOfTotal: Number(percentOfTotal),
        })
      } catch {
        // Fallback for collections without full stats
        try {
          const count = await mongoose.connection.db.collection(col.name).countDocuments()
          results.push({
            name: col.name,
            documentCount: count,
            size: 0,
            sizeFormatted: '0 B',
            storageSize: 0,
            storageSizeFormatted: '0 B',
            avgObjSize: '0 B',
            indexes: 1,
            totalIndexSize: 0,
            totalIndexSizeFormatted: '0 B',
            percentOfTotal: 0,
          })
        } catch { /* skip */ }
      }
    }

    results.sort((a, b) => b.storageSize - a.storageSize || b.documentCount - a.documentCount)

    res.json({
      success: true,
      totalCollections: results.length,
      totalDocuments: results.reduce((acc, c) => acc + c.documentCount, 0),
      collections: results,
    })
  } catch (error) {
    console.error('[maintenance] collection stats error:', error)
    res.status(500).json({ success: false, message: 'Failed to get collection stats: ' + error.message })
  }
}

/**
 * 4. INDEX STATUS
 */
async function indexStatus(_req, res) {
  try {
    const collections = await mongoose.connection.db.listCollections().toArray()
    const results = []
    let totalIndexesCount = 0

    for (const col of collections) {
      try {
        const indexes = await mongoose.connection.db.collection(col.name).indexes()
        totalIndexesCount += indexes.length

        results.push({
          collection: col.name,
          indexCount: indexes.length,
          indexes: indexes.map((idx) => ({
            name: idx.name,
            key: JSON.stringify(idx.key),
            unique: Boolean(idx.unique),
            sparse: Boolean(idx.sparse),
            background: Boolean(idx.background),
            expireAfterSeconds: idx.expireAfterSeconds !== undefined ? `${idx.expireAfterSeconds}s` : null,
            isPrimary: idx.name === '_id_',
          })),
        })
      } catch { /* skip */ }
    }

    results.sort((a, b) => a.collection.localeCompare(b.collection))

    res.json({
      success: true,
      totalIndexes: totalIndexesCount,
      collections: results,
    })
  } catch (error) {
    console.error('[maintenance] index error:', error)
    res.status(500).json({ success: false, message: 'Failed to get index status: ' + error.message })
  }
}

/**
 * 5. ORPHAN FILES
 */
async function orphanFiles(_req, res) {
  try {
    const uploadDir = path.resolve(__dirname, '..', '..', '..', 'uploads')
    if (!fs.existsSync(uploadDir)) {
      return res.json({
        success: true,
        orphanFiles: [],
        totalSize: 0,
        totalSizeFormatted: '0 B',
        totalCount: 0,
        totalDiskFiles: 0,
      })
    }

    const files = fs.readdirSync(uploadDir)
    const diskFiles = []
    for (const f of files) {
      const filePath = path.join(uploadDir, f)
      try {
        const st = fs.statSync(filePath)
        if (st.isFile()) {
          diskFiles.push({
            name: f,
            size: st.size,
            sizeFormatted: fmtBytes(st.size),
            modified: st.mtime,
            previewUrl: `/uploads/${encodeURIComponent(f)}`,
          })
        }
      } catch { /* skip */ }
    }

    // Comprehensive scan of all collections to find referenced filenames
    const referencedFiles = new Set()
    const collections = await mongoose.connection.db.listCollections().toArray()

    for (const col of collections) {
      try {
        const docs = await mongoose.connection.db
          .collection(col.name)
          .find({})
          .project({ _id: 1, image: 1, images: 1, thumbnail: 1, avatar: 1, logo: 1, fileUrl: 1, url: 1, badgeImage: 1, 'hero.profilePhoto.url': 1, logoImage: 1, 'cta.backgroundImage': 1, gallery: 1, media: 1, pdfUrl: 1 })
          .toArray()

        for (const doc of docs) {
          const str = JSON.stringify(doc)
          for (const df of diskFiles) {
            if (str.includes(df.name)) {
              referencedFiles.add(df.name)
            }
          }
        }
      } catch { /* skip */ }
    }

    const orphans = diskFiles.filter((df) => !referencedFiles.has(df.name))
    orphans.sort((a, b) => b.size - a.size)

    const totalOrphanSize = orphans.reduce((sum, f) => sum + f.size, 0)

    res.json({
      success: true,
      orphanFiles: orphans,
      totalCount: orphans.length,
      totalSize: totalOrphanSize,
      totalSizeFormatted: fmtBytes(totalOrphanSize),
      totalDiskFiles: diskFiles.length,
      totalReferencedFiles: referencedFiles.size,
    })
  } catch (error) {
    console.error('[maintenance] orphan files error:', error)
    res.status(500).json({ success: false, message: 'Failed to detect orphan files: ' + error.message })
  }
}

/**
 * DELETE INDIVIDUAL ORPHAN FILE
 */
async function deleteOrphanFile(req, res) {
  try {
    const { filename } = req.params
    if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
      return res.status(400).json({ success: false, message: 'Invalid filename' })
    }

    const uploadDir = path.resolve(__dirname, '..', '..', '..', 'uploads')
    const filePath = path.join(uploadDir, filename)

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: 'File not found on disk' })
    }

    fs.unlinkSync(filePath)
    res.json({ success: true, message: `Orphan file "${filename}" deleted successfully` })
  } catch (error) {
    console.error('[maintenance] delete orphan file error:', error)
    res.status(500).json({ success: false, message: 'Failed to delete orphan file: ' + error.message })
  }
}

/**
 * CLEAN ALL ORPHAN FILES
 */
async function cleanAllOrphanFiles(_req, res) {
  try {
    const uploadDir = path.resolve(__dirname, '..', '..', '..', 'uploads')
    if (!fs.existsSync(uploadDir)) {
      return res.json({ success: true, deletedCount: 0, freedBytes: 0, freedBytesFormatted: '0 B' })
    }

    const files = fs.readdirSync(uploadDir)
    const diskFiles = []
    for (const f of files) {
      const filePath = path.join(uploadDir, f)
      try {
        const st = fs.statSync(filePath)
        if (st.isFile()) {
          diskFiles.push({ name: f, size: st.size, path: filePath })
        }
      } catch { /* skip */ }
    }

    const referencedFiles = new Set()
    const collections = await mongoose.connection.db.listCollections().toArray()

    for (const col of collections) {
      try {
        const docs = await mongoose.connection.db.collection(col.name).find({}).toArray()
        for (const doc of docs) {
          const str = JSON.stringify(doc)
          for (const df of diskFiles) {
            if (str.includes(df.name)) {
              referencedFiles.add(df.name)
            }
          }
        }
      } catch { /* skip */ }
    }

    let deletedCount = 0
    let freedBytes = 0

    for (const df of diskFiles) {
      if (!referencedFiles.has(df.name)) {
        try {
          fs.unlinkSync(df.path)
          deletedCount++
          freedBytes += df.size
        } catch { /* skip */ }
      }
    }

    res.json({
      success: true,
      deletedCount,
      freedBytes,
      freedBytesFormatted: fmtBytes(freedBytes),
      message: `Cleaned ${deletedCount} orphan file(s), freed ${fmtBytes(freedBytes)} of disk space`,
    })
  } catch (error) {
    console.error('[maintenance] clean all orphan files error:', error)
    res.status(500).json({ success: false, message: 'Failed to clean orphan files: ' + error.message })
  }
}

module.exports = {
  healthCheck,
  storageUsage,
  collectionStats,
  indexStatus,
  orphanFiles,
  deleteOrphanFile,
  cleanAllOrphanFiles,
}
