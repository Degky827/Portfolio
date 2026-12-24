const http = require('http')
const path = require('path')
const fs = require('fs')
const express = require('express')
const helmet = require('helmet')
const cookieParser = require('cookie-parser')
const cors = require('cors')
const swaggerUi = require('swagger-ui-express')
const { swaggerDocument } = require('./shared/services/swaggerService')
const config = require('./infrastructure/config')
const connectDB = require('./infrastructure/database/db')
const { initSocket } = require('./infrastructure/socket')
const { csrfProtection } = require('./shared/middleware/csrf')
const { sanitizeMongo } = require('./shared/middleware/sanitize')
const { globalLimiter } = require('./shared/middleware/globalRateLimiter')
const { isMinioConfigured, minioClient, BUCKET, ensureBucket } = require('./infrastructure/storage/minio')
const { maintenanceMiddleware } = require('./shared/middleware/maintenance')
const analyticsRoutes = require('./admin/analytics/analytics.routes')
const authRoutes = require('./admin/auth/auth.routes')
const userRoutes = require('./admin/users/users.routes')
const projectRoutes = require('./public/projects/projects.routes')
const skillRoutes = require('./public/skills/skills.routes')
const categoryRoutes = require('./public/skills/categories.routes')
const homeContentRoutes = require('./public/homepage/homepage.routes')
const aboutRoutes = require('./public/about/about.routes')
const contactRoutes = require('./public/contact/contact.routes')
const contactMessageRoutes = require('./public/contact/contact-messages.routes')
const footerRoutes = require('./public/footer/footer.routes')
const siteSettingsRoutes = require('./public/site-settings/siteSettings.routes')
const chatRoutes = require('./ai/routes/chat.routes')
const adminAiRoutes = require('./ai/routes/adminAi.routes')
const mediaRoutes = require('./admin/media/media.routes')
const settingsRoutes = require('./public/settings/settings.routes')
const backupRoutes = require('./admin/backups/backups.routes')
const activityLogRoutes = require('./admin/activity-logs/activity-logs.routes')
const importExportRoutes = require('./admin/import-export/import-export.routes')
const systemConfigRoutes = require('./admin/system/system.routes')
const maintenanceRoutes = require('./admin/maintenance/maintenance.routes')
const notificationRoutes = require('./admin/notifications/notifications.routes')
const securityRoutes = require('./admin/security/security.routes')
const navigationRoutes = require('./public/navigation/navigation.routes')
const customPageAdminRoutes = require('./admin/custom-pages/custom-pages.routes')
const customPagePublicRoutes = require('./public/custom-pages/custom-pages-public.routes')
const testimonialRoutes = require('./public/testimonials/testimonials.routes')
const experienceRoutes = require('./public/experience/experience.routes')
const cvRoutes = require('./public/cv/cv.routes')
const certificateRoutes = require('./public/certificates/certificate.routes')
const telegramBotRoutes = require('./infrastructure/telegram/telegramBot.routes')
const { notifyBackendError } = require('./infrastructure/telegram/telegramBot.service')

const app = express()

app.set('trust proxy', config.nodeEnv === 'production' ? 1 : 'loopback')

app.use(cookieParser())

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", 'https://accounts.google.com', 'https://apis.google.com'],
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://accounts.google.com'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https:', ...(config.nodeEnv !== 'production' ? ['http://localhost:9000', 'http://localhost:*'] : [])],
      mediaSrc: ["'self'", 'data:', 'blob:', 'https:', ...(config.nodeEnv !== 'production' ? ['http://localhost:9000', 'http://localhost:*'] : [])],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      connectSrc: ["'self'", config.frontendUrl, ...(config.nodeEnv !== 'production' ? ['http://localhost:9000', 'http://localhost:*'] : []), 'https://accounts.google.com', 'https://oauth2.googleapis.com', 'https://www.googleapis.com'].filter(Boolean),
      frameSrc: ["'self'", 'https://accounts.google.com'],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      // Allow inline styles for dashboard widgets
      styleSrcElem: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://accounts.google.com'],
    },
  },
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: false,
  crossOriginResourcePolicy: false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
  noSniff: true,
  xssFilter: true,
}))

const allowedOrigins = [...new Set([
  ...config.corsOrigins,
  config.frontendUrl,
  config.renderExternalUrl,
  ...(config.nodeEnv !== 'production'
    ? ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://[::1]:5173', 'http://localhost:3000']
    : []),
].filter(Boolean).map((origin) => origin.replace(/\/+$/, '')))]

const corsOptions = {
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true)
    } else {
      console.warn(`[cors] Blocked origin: ${origin}`)
      console.warn(`[cors] Allowed origins: ${JSON.stringify(allowedOrigins)}`)
      callback(null, false)
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'X-CSRF-Token'],
  exposedHeaders: ['X-CSRF-Token'],
}

app.use(cors(corsOptions))

app.use(express.json({ strict: true, limit: '10mb' }))
app.use(express.urlencoded({ extended: true, limit: '10mb' }))

app.use(sanitizeMongo)
// Rate limiter: 1000 requests per 15 minutes per IP
app.use(globalLimiter)
// CSRF protection: token-based verification for unsafe methods,
// skipped for auth endpoints and chat/contact routes
app.use(csrfProtection)
app.use(maintenanceMiddleware)

// Middleware order important:
// 1. sanitizeMongo - sanitize all incoming payloads
// 2. globalLimiter - rate limit requests per IP
// 3. csrfProtection - verify CSRF tokens on unsafe methods
// 4. maintenanceMiddleware - feature flag control

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    message: 'Server running smoothly',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  })
})

function setNoCacheHeaders(res, includeSurrogate = false) {
  res.setHeader('Cache-Control', includeSurrogate ? 'no-store, no-cache, must-revalidate, proxy-revalidate' : 'no-cache, no-store, must-revalidate')
  res.setHeader('Pragma', 'no-cache')
  res.setHeader('Expires', '0')
  if (includeSurrogate) {
    res.setHeader('Surrogate-Control', 'no-store')
  }
}

app.use('/api', (_req, res, next) => {
  setNoCacheHeaders(res, true)
  next()
})
app.use('/api/analytics', analyticsRoutes)

// Analytics routes initialized with visit tracking and engagement logging
// Routes: /api/analytics/log-visit, /api/analytics/log-engagement
app.use('/api/auth', authRoutes)
app.use('/api/users', userRoutes)
app.use('/api/projects', projectRoutes)
app.use('/api/skills', skillRoutes)
app.use('/api/categories', categoryRoutes)
app.use('/api/home-content', homeContentRoutes)
app.use('/api/about', aboutRoutes)
app.use('/api/contact', contactRoutes)
app.use('/api/contact-messages', contactMessageRoutes)
app.use('/api/footer', footerRoutes)
app.use('/api/site-settings', siteSettingsRoutes)
app.use('/api/media', mediaRoutes)
app.use('/api/settings', settingsRoutes)
app.use('/api/backups', backupRoutes)
app.use('/api/activity-logs', activityLogRoutes)
app.use('/api/import-export', importExportRoutes)
app.use('/api/system-config', systemConfigRoutes)
app.use('/api/maintenance', maintenanceRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api/security', securityRoutes)
app.use('/api', chatRoutes)
app.use('/api/admin/ai', adminAiRoutes)
app.use('/api', navigationRoutes)
app.use('/api', customPageAdminRoutes)
app.use('/api', customPagePublicRoutes)
app.use('/api/testimonials', testimonialRoutes)
app.use('/api/experiences', experienceRoutes)
app.use('/api/cv', cvRoutes)
app.use('/api/certificates', certificateRoutes)
app.use('/api/telegram', telegramBotRoutes)

app.use('/uploads', express.static('uploads', { maxAge: '1d' }))

if (isMinioConfigured) {
  app.get('/minio/*key', async (req, res) => {
    try {
      const fullKey = Array.isArray(req.params.key) ? req.params.key.join('/') : req.params.key
      const prefix = BUCKET + '/'
      const objectKey = fullKey.startsWith(prefix) ? fullKey.slice(prefix.length) : fullKey
      const stat = await minioClient.statObject(BUCKET, objectKey)
      const totalSize = stat.size
      const contentType = stat.metaData['content-type'] || 'application/octet-stream'

      res.setHeader('Content-Type', contentType)
      res.setHeader('Accept-Ranges', 'bytes')
      res.setHeader('Cache-Control', 'public, max-age=86400')

      const rangeHeader = req.headers.range
      if (rangeHeader && /^bytes=\d*-\d*$/i.test(rangeHeader)) {
        const [startStr, endStr] = rangeHeader.replace(/^bytes=/i, '').split('-')
        const start = startStr ? parseInt(startStr, 10) : 0
        const end = endStr ? Math.min(parseInt(endStr, 10), totalSize - 1) : totalSize - 1

        if (isNaN(start) || isNaN(end) || start > end || start >= totalSize) {
          res.setHeader('Content-Range', `bytes */${totalSize}`)
          return res.status(416).end()
        }

        const chunkSize = end - start + 1
        res.status(206)
        res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`)
        res.setHeader('Content-Length', chunkSize)
        const stream = await minioClient.getPartialObject(BUCKET, objectKey, start, chunkSize)
        return stream.pipe(res)
      }

      res.setHeader('Content-Length', totalSize)
      const stream = await minioClient.getObject(BUCKET, objectKey)
      stream.pipe(res)
    } catch (err) {
      console.error('[minio-proxy] Error:', err.message)
      res.status(404).json({ success: false, message: 'File not found' })
    }
  })
}

app.get('/api/docs.json', (_req, res) => res.json(swaggerDocument))

app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument, {
  customSiteTitle: 'Portkiro API Docs',
  customCss: '.swagger-ui .topbar { display: none }',
  // Enable deep link support and persist auth credentials
  persistAuthorization: true,
}))

const publicDir = path.resolve(__dirname, '..', 'public')
if (fs.existsSync(publicDir)) {
  const sendNoCacheHtml = (res) => {
    setNoCacheHeaders(res)
    return res.sendFile(path.join(publicDir, 'index.html'))
  }

  app.use(express.static(publicDir, {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.html')) {
        setNoCacheHeaders(res)
      } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      }
    },
  }))
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      return next()
    }
    return sendNoCacheHtml(res)
  })
}

app.use((_req, res) => {
  if (_req.path.startsWith('/api')) {
    return res.status(404).json({ error: 'Route not found' })
  }
  if (fs.existsSync(publicDir)) {
    setNoCacheHeaders(res)
    return res.sendFile(path.join(publicDir, 'index.html'))
  }
  res.status(404).json({ error: 'Route not found' })
})

app.use((err, req, res, _next) => {
  console.error('[server] Unhandled error:', err)
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ success: false, message: 'Request body too large. Max 10MB allowed.' })
  }
  if (err.name === 'SyntaxError' && err.status === 400) {
    return res.status(400).json({ success: false, message: 'Invalid JSON in request body.' })
  }
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ success: false, message: 'File exceeds size limit.' })
  }
  const statusCode = err.status || 500
  if (statusCode >= 500) {
    notifyBackendError({
      source: 'server.errorHandler',
      message: err.message || 'Unhandled server error',
      statusCode,
      path: req?.originalUrl || '',
    }).catch(() => {})
  }
  res.status(statusCode).json({ success: false, message: 'Internal server error', error: process.env.NODE_ENV === 'development' ? err.message : undefined })
})

async function start() {
  await connectDB()

  if (isMinioConfigured) {
    await ensureBucket()
  }

  const { migrateOldCategories } = require('./public/skills/skills.controller')
  await migrateOldCategories()

  const backupScheduler = require('./shared/services/backupScheduler')
  const healthMonitor = require('./shared/services/healthMonitor')
  const { initializeTelegramBot } = require('./infrastructure/telegram/telegramBot.lifecycle')
  await backupScheduler.initializeScheduler()
  await healthMonitor.initializeMonitor()
  initializeTelegramBot().catch((err) => {
    console.warn('[telegram-bot] Initialization notice:', err.message)
  })

  let server

  async function attemptStart(port, retries = 3) {
    server = http.createServer(app)
    initSocket(server)

    server.on('error', (err) => {
      if (err && err.code === 'EADDRINUSE') {
        if (retries > 0) {
          const next = port + 1
          console.warn(`[server] Port ${port} in use — retrying on port ${next} (${retries} attempts left)`)
          setTimeout(() => attemptStart(next, retries - 1), 500)
          return
        }
        console.error(`[server] Port ${port} already in use. No retries left.`)
        process.exit(1)
      }
      console.error('[server] Server error:', err)
      process.exit(1)
    })

    server.listen(port, () => {
      console.log(`Server running on port ${port} [${config.nodeEnv}]`)
    })
  }

  // Start server with configured port, allow a few automatic fallbacks
  await attemptStart(config.port, 3)

  const shutdown = async (signal) => {
    console.log(`\n${signal} received. Shutting down gracefully...`)
    server.close(() => {
      console.log('HTTP server closed.')
      process.exit(0)
    })
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}

start()
// Server startup logged at port startup: `Server running on port ${port} [${config.nodeEnv}]`
