const mongoose = require('mongoose')
const fs = require('fs')
const path = require('path')
const os = require('os')
const {
  getStorageProvider,
  listStorageFiles,
  deleteStorageFile,
} = require('../../infrastructure/storage/storage.service')
const { analyzeSwaggerDocument, verifyServedSwagger } = require('../../shared/services/swaggerService')
const { auditLog } = require('../../shared/utilities/auditLogger')

const BACKUPS_DIR = path.resolve(__dirname, '..', '..', '..', 'backups')

function fmtBytes(bytes) {
  const value = Number(bytes)
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  const index = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1)
  return `${(value / Math.pow(1024, index)).toFixed(index === 0 ? 0 : 2)} ${units[index]}`
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(seconds))
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  return [days && `${days}d`, hours && `${hours}h`, minutes && `${minutes}m`, `${secs}s`]
    .filter(Boolean)
    .join(' ')
}

async function getDirectoryStats(directory) {
  if (!fs.existsSync(directory)) return { count: 0, size: 0 }

  let count = 0
  let size = 0
  async function scan(current) {
    const entries = await fs.promises.readdir(current, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name)
      if (entry.isDirectory()) {
        await scan(fullPath)
      } else if (entry.isFile()) {
        const stat = await fs.promises.stat(fullPath)
        count++
        size += stat.size
      }
    }
  }

  await scan(directory)
  return { count, size }
}

function collectReferenceStrings(value, references) {
  if (typeof value === 'string') {
    const raw = value.trim()
    if (!raw) return
    references.add(raw)

    const clean = raw.split(/[?#]/)[0]
    references.add(clean)
    references.add(path.posix.basename(clean))

    try {
      const parsed = new URL(raw, 'http://storage.local')
      const pathname = decodeURIComponent(parsed.pathname)
      references.add(pathname)
      references.add(path.posix.basename(pathname))

      const parts = pathname.split('/').filter(Boolean)
      const uploadIndex = parts.indexOf('upload')
      if (uploadIndex >= 0) {
        const publicIdParts = parts.slice(uploadIndex + 1)
        if (/^v\d+$/.test(publicIdParts[0])) publicIdParts.shift()
        const publicId = publicIdParts.join('/')
        references.add(publicId)
        references.add(publicId.replace(/\.[^./]+$/, ''))
      }
    } catch {
      return
    }
    return
  }

  if (Array.isArray(value)) {
    value.forEach((item) => collectReferenceStrings(item, references))
  } else if (value && typeof value === 'object') {
    Object.values(value).forEach((item) => collectReferenceStrings(item, references))
  }
}

function getFileReferenceKeys(file) {
  const values = [file.key, file.name, file.publicId, file.url, file.previewUrl]
    .filter(Boolean)
    .map((value) => value.split(/[?#]/)[0])

  for (const value of [...values]) {
    try {
      const pathname = decodeURIComponent(new URL(value, 'http://storage.local').pathname)
      values.push(pathname, path.posix.basename(pathname))
    } catch {
      values.push(path.posix.basename(value))
    }
  }

  if (file.publicId) values.push(file.publicId.replace(/\.[^./]+$/, ''))
  return new Set(values.filter(Boolean))
}

async function findReferencedFiles(files) {
  if (files.length === 0) return new Set()

  const references = new Set()
  const collections = await mongoose.connection.db.listCollections().toArray()
  for (const collection of collections) {
    const cursor = mongoose.connection.db.collection(collection.name).find({}).batchSize(100)
    for await (const document of cursor) {
      collectReferenceStrings(document, references)
    }
  }

  const referenced = new Set()
  for (const file of files) {
    const keys = getFileReferenceKeys(file)
    if ([...keys].some((key) => references.has(key))) referenced.add(file.key)
  }
  return referenced
}

async function analyzeOrphanFiles() {
  const { provider, files } = await listStorageFiles()
  const referencedKeys = await findReferencedFiles(files)
  const orphanFiles = files
    .filter((file) => !referencedKeys.has(file.key))
    .map((file) => ({ ...file, sizeFormatted: fmtBytes(file.size) }))
    .sort((a, b) => b.size - a.size || a.key.localeCompare(b.key))
  const totalSize = orphanFiles.reduce((sum, file) => sum + file.size, 0)

  return {
    provider,
    files,
    referencedCount: referencedKeys.size,
    orphanFiles,
    totalCount: orphanFiles.length,
    totalSize,
    totalSizeFormatted: fmtBytes(totalSize),
    totalDiskFiles: files.length,
    totalReferencedFiles: referencedKeys.size,
    cleanupSupported: true,
    scanComplete: true,
    scannedAt: new Date().toISOString(),
  }
}

function isSafeStorageKey(key) {
  return Boolean(key) &&
    !key.includes('\0') &&
    !path.posix.isAbsolute(key) &&
    !path.win32.isAbsolute(key) &&
    !key.split(/[\\/]/).includes('..')
}

async function healthCheck(req, res) {
  const checks = []
  const start = Date.now()
  let pingLatency = 0
  let pingError = ''
  let databaseConnected = false

  try {
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.admin().ping()
      databaseConnected = true
    }
  } catch (error) {
    pingError = error.message
  }
  pingLatency = Date.now() - start

  checks.push({
    id: 'database-connection',
    label: 'MongoDB connection',
    passed: databaseConnected,
    detail: databaseConnected ? 'Connection is ready' : `MongoDB readyState is ${mongoose.connection.readyState}`,
  })
  checks.push({
    id: 'database-ping',
    label: 'MongoDB ping',
    passed: databaseConnected && !pingError,
    detail: pingError || `${pingLatency}ms latency`,
  })

  const swaggerAnalysis = analyzeSwaggerDocument()
  const { document, ...swaggerSummary } = swaggerAnalysis
  const servedSwagger = await verifyServedSwagger(req, swaggerAnalysis.specHash)
  swaggerAnalysis.checks.forEach((check) => checks.push(check))
  checks.push({
    id: 'swagger-http',
    label: 'Live Swagger JSON endpoint',
    passed: servedSwagger.matches,
    detail: servedSwagger.detail,
  })

  const memoryUsagePercent = Math.round(
    ((os.totalmem() - os.freemem()) / os.totalmem()) * 100,
  )
  checks.push({
    id: 'system-memory',
    label: 'System memory pressure',
    passed: memoryUsagePercent < 90,
    detail: `${memoryUsagePercent}% of system RAM in use`,
  })

  const passedChecks = checks.filter((check) => check.passed).length
  const score = Math.round((passedChecks / checks.length) * 100)
  const status = score === 100 ? 'healthy' : score >= 60 ? 'degraded' : 'unhealthy'
  const mem = process.memoryUsage()
  const swaggerVerified = swaggerAnalysis.verified && servedSwagger.matches

  res.json({
    success: true,
    health: {
      status,
      score,
      timestamp: new Date().toISOString(),
      summary: checks.filter((check) => !check.passed).map((check) => check.detail),
      checks,
      database: {
        status: databaseConnected ? 'Connected' : 'Disconnected',
        readyState: mongoose.connection.readyState,
        pingLatency: `${pingLatency}ms`,
        dbName: mongoose.connection.name || 'unknown',
        host: mongoose.connection.host || 'unknown',
        registeredModels: Object.keys(mongoose.models).length,
        error: pingError,
      },
      server: {
        uptimeSeconds: Math.floor(process.uptime()),
        uptimeFormatted: formatDuration(process.uptime()),
        nodeVersion: process.version,
        platform: `${os.platform()} (${os.arch()})`,
        cpuCores: os.cpus().length,
        heapUsed: fmtBytes(mem.heapUsed),
        heapTotal: fmtBytes(mem.heapTotal),
        rss: fmtBytes(mem.rss),
        freeMemory: fmtBytes(os.freemem()),
        totalMemory: fmtBytes(os.totalmem()),
        memoryUsagePercent,
      },
      swagger: {
        ...swaggerSummary,
        verified: swaggerVerified,
        liveVerified: servedSwagger.matches,
        status: swaggerVerified
          ? 'Verified & Serving'
          : swaggerAnalysis.verified
            ? 'Contract valid; live endpoint unverified'
            : 'Invalid contract',
        served: servedSwagger,
        docsUrl: '/api/docs',
        specUrl: '/api/docs.json',
      },
    },
  })
}

async function storageUsage(_req, res) {
  try {
    const [dbStats, uploads, backups] = await Promise.all([
      mongoose.connection.db.stats(),
      listStorageFiles(),
      getDirectoryStats(BACKUPS_DIR),
    ])
    const uploadSize = uploads.files.reduce((sum, file) => sum + file.size, 0)
    const mem = process.memoryUsage()

    res.json({
      success: true,
      storage: {
        provider: uploads.provider,
        database: {
          name: dbStats.db || mongoose.connection.name,
          dataSize: dbStats.dataSize || 0,
          dataSizeFormatted: fmtBytes(dbStats.dataSize),
          storageSize: dbStats.storageSize || 0,
          storageSizeFormatted: fmtBytes(dbStats.storageSize),
          indexSize: dbStats.indexSize || 0,
          indexSizeFormatted: fmtBytes(dbStats.indexSize),
          totalAllocatedSize: (dbStats.storageSize || 0) + (dbStats.indexSize || 0),
          totalAllocatedSizeFormatted: fmtBytes((dbStats.storageSize || 0) + (dbStats.indexSize || 0)),
          collectionsCount: dbStats.collections || 0,
          objectsCount: dbStats.objects || 0,
          avgObjSize: dbStats.avgObjSize ? fmtBytes(dbStats.avgObjSize) : '0 B',
        },
        disk: {
          uploadsFolder: {
            provider: uploads.provider,
            count: uploads.files.length,
            size: uploadSize,
            sizeFormatted: fmtBytes(uploadSize),
          },
          backupsFolder: {
            path: 'backups/',
            count: backups.count,
            size: backups.size,
            sizeFormatted: fmtBytes(backups.size),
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

async function collectionStats(_req, res) {
  try {
    const collections = await mongoose.connection.db.listCollections().toArray()
    const dbStats = await mongoose.connection.db.stats()
    const totalStorage = dbStats.storageSize || 1
    const results = []

    for (const collection of collections) {
      const stats = await mongoose.connection.db.command({ collStats: collection.name })
      const count = stats.count ?? 0
      const size = stats.size ?? 0
      const storageSize = stats.storageSize ?? 0
      const avgObjSize = stats.avgObjSize ?? 0
      const totalIndexSize = stats.totalIndexSize ?? 0

      results.push({
        name: collection.name,
        documentCount: count,
        size,
        sizeFormatted: fmtBytes(size),
        storageSize,
        storageSizeFormatted: fmtBytes(storageSize),
        avgObjSize: avgObjSize ? fmtBytes(avgObjSize) : '0 B',
        indexes: stats.nindexes ?? 0,
        totalIndexSize,
        totalIndexSizeFormatted: fmtBytes(totalIndexSize),
        percentOfTotal: Number(Math.min(100, Math.max(0, (storageSize / totalStorage) * 100)).toFixed(1)),
      })
    }

    results.sort((a, b) => b.storageSize - a.storageSize || b.documentCount - a.documentCount)
    res.json({
      success: true,
      totalCollections: results.length,
      totalDocuments: results.reduce((sum, collection) => sum + collection.documentCount, 0),
      collections: results,
    })
  } catch (error) {
    console.error('[maintenance] collection stats error:', error)
    res.status(500).json({ success: false, message: 'Failed to get collection stats: ' + error.message })
  }
}

async function indexStatus(_req, res) {
  try {
    const collections = await mongoose.connection.db.listCollections().toArray()
    const results = []
    let totalIndexes = 0

    for (const collection of collections) {
      const dbCollection = mongoose.connection.db.collection(collection.name)
      const indexes = await dbCollection.indexes()
      let totalIndexSize = 0
      try {
        const stats = await mongoose.connection.db.command({ collStats: collection.name })
        totalIndexSize = stats.totalIndexSize || 0
      } catch {
        totalIndexSize = 0
      }

      totalIndexes += indexes.length
      results.push({
        collection: collection.name,
        indexCount: indexes.length,
        totalIndexSize,
        totalIndexSizeFormatted: fmtBytes(totalIndexSize),
        status: 'available',
        indexes: indexes.map((index) => ({
          name: index.name,
          key: JSON.stringify(index.key),
          unique: Boolean(index.unique),
          sparse: Boolean(index.sparse),
          background: Boolean(index.background),
          expireAfterSeconds: index.expireAfterSeconds !== undefined ? `${index.expireAfterSeconds}s` : null,
          isPrimary: index.name === '_id_',
          status: 'available',
        })),
      })
    }

    results.sort((a, b) => a.collection.localeCompare(b.collection))
    res.json({ success: true, totalIndexes, collections: results })
  } catch (error) {
    console.error('[maintenance] index error:', error)
    res.status(500).json({ success: false, message: 'Failed to get index status: ' + error.message })
  }
}

async function orphanFiles(_req, res) {
  try {
    const analysis = await analyzeOrphanFiles()
    res.json({
      success: true,
      provider: analysis.provider,
      referencedCount: analysis.referencedCount,
      orphanFiles: analysis.orphanFiles,
      totalCount: analysis.totalCount,
      totalSize: analysis.totalSize,
      totalSizeFormatted: analysis.totalSizeFormatted,
      totalDiskFiles: analysis.totalDiskFiles,
      totalReferencedFiles: analysis.totalReferencedFiles,
      cleanupSupported: analysis.cleanupSupported,
      scanComplete: analysis.scanComplete,
      scannedAt: analysis.scannedAt,
    })
  } catch (error) {
    console.error('[maintenance] orphan files error:', error)
    res.status(500).json({
      success: false,
      message: 'Orphan scan failed; no files were deleted: ' + error.message,
      scanComplete: false,
    })
  }
}

async function deleteOrphanFile(req, res) {
  try {
    const key = req.body?.key
    if (!isSafeStorageKey(key)) {
      return res.status(400).json({ success: false, message: 'Invalid storage key' })
    }

    const { files } = await listStorageFiles()
    const file = files.find((item) => item.key === key)
    if (!file) return res.status(404).json({ success: false, message: 'File not found in storage' })

    const referencedKeys = await findReferencedFiles(files)
    if (referencedKeys.has(key)) {
      return res.status(409).json({ success: false, message: 'File is referenced by database records and cannot be deleted' })
    }

    await deleteStorageFile(file)
    await auditLog({
      userId: req.user?._id,
      action: 'DELETE',
      resource: 'OrphanFile',
      resourceId: key,
      details: { key, size: file.size, provider: getStorageProvider() },
      req,
    })
    res.json({ success: true, message: `Orphan file "${file.name}" deleted successfully` })
  } catch (error) {
    console.error('[maintenance] delete orphan file error:', error)
    res.status(500).json({ success: false, message: 'Failed to delete orphan file: ' + error.message })
  }
}

async function cleanAllOrphanFiles(req, res) {
  try {
    const analysis = await analyzeOrphanFiles()
    let deletedCount = 0
    let freedBytes = 0
    const failures = []

    for (const file of analysis.orphanFiles) {
      try {
        await deleteStorageFile(file)
        deletedCount++
        freedBytes += file.size
      } catch (error) {
        failures.push({ key: file.key, message: error.message })
      }
    }

    if (deletedCount > 0) {
      await auditLog({
        userId: req.user?._id,
        action: 'DELETE',
        resource: 'OrphanFiles',
        details: {
          deletedCount,
          freedBytes,
          provider: analysis.provider,
          failures,
        },
        req,
      })
    }

    if (failures.length > 0) {
      return res.status(500).json({
        success: false,
        message: `Deleted ${deletedCount} file(s), but ${failures.length} deletion(s) failed`,
        deletedCount,
        freedBytes,
        freedBytesFormatted: fmtBytes(freedBytes),
        failures,
      })
    }

    res.json({
      success: true,
      deletedCount,
      freedBytes,
      freedBytesFormatted: fmtBytes(freedBytes),
      message: `Cleaned ${deletedCount} orphan file(s), freed ${fmtBytes(freedBytes)} of storage`,
    })
  } catch (error) {
    console.error('[maintenance] clean all orphan files error:', error)
    res.status(500).json({ success: false, message: 'Orphan scan failed; no files were deleted: ' + error.message })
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
  collectReferenceStrings,
  getFileReferenceKeys,
}
