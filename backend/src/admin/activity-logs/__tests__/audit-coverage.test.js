jest.mock('../../../shared/models/Visit', () => ({ deleteMany: jest.fn() }))
jest.mock('../../../shared/models/Project', () => ({ create: jest.fn() }))
jest.mock('../../../shared/models/Notification', () => ({
  create: jest.fn(),
  findByIdAndUpdate: jest.fn(),
  updateMany: jest.fn(),
  findByIdAndDelete: jest.fn(),
}))
jest.mock('../../../shared/models/SystemConfig', () => {
  const SystemConfig = jest.fn()
  SystemConfig.findOne = jest.fn()
  return SystemConfig
})
jest.mock('../../../shared/models/SecuritySettings', () => {
  const SecuritySettings = jest.fn()
  SecuritySettings.findOne = jest.fn()
  return SecuritySettings
})
jest.mock('../../../shared/models/User', () => ({ findById: jest.fn() }))
jest.mock('../../../shared/models/AuditLog', () => ({ countDocuments: jest.fn() }))
jest.mock('../../../shared/utilities/auditLogger', () => ({ auditLog: jest.fn() }))
jest.mock('../../../shared/utilities/slugify', () => ({
  slugify: jest.fn(() => 'example-project'),
  ensureUniqueSlug: jest.fn(async () => 'example-project'),
}))
jest.mock('../../../shared/utilities/ipLookup', () => ({
  extractIP: jest.fn(),
  lookupLocation: jest.fn(),
}))
jest.mock('../../../infrastructure/socket', () => ({ emitToAll: jest.fn(), emitToAdmin: jest.fn() }))
jest.mock('../../../infrastructure/config', () => ({
  nodeEnv: 'test',
  mongoUri: 'mongodb://localhost:27017/portfolio-test',
  port: 5000,
}))
jest.mock('../../../shared/services/backupScheduler', () => ({
  startScheduler: jest.fn(),
  stopScheduler: jest.fn(),
  getSchedulerStatus: jest.fn(),
  executeScheduledBackup: jest.fn(),
}))
jest.mock('../../../shared/services/healthMonitor', () => ({
  startMonitor: jest.fn(),
  stopMonitor: jest.fn(),
  getMonitorStatus: jest.fn(),
  performHealthCheck: jest.fn(),
}))
jest.mock('../../../shared/services/cvSyncService', () => ({ syncCVContent: jest.fn(async () => null) }))
jest.mock('../../../shared/middleware/maintenance', () => ({ setMaintenanceCache: jest.fn() }))

const Visit = require('../../../shared/models/Visit')
const Project = require('../../../shared/models/Project')
const Notification = require('../../../shared/models/Notification')
const SystemConfig = require('../../../shared/models/SystemConfig')
const SecuritySettings = require('../../../shared/models/SecuritySettings')
const User = require('../../../shared/models/User')
const backupScheduler = require('../../../shared/services/backupScheduler')
const healthMonitor = require('../../../shared/services/healthMonitor')
const { auditLog } = require('../../../shared/utilities/auditLogger')
const { createProject } = require('../../../public/projects/projects.controller')
const { clearAnalytics } = require('../../analytics/analytics.controller')
const { createNotification, markRead, markAllRead, deleteNotification } = require('../../notifications/notifications.controller')
const { updateConfig, triggerBackup, triggerHealthCheck } = require('../../system/system.controller')
const { updateSecuritySettings, revokeSession, revokeAllSessions } = require('../../security/security.controller')

const admin = {
  _id: 'admin-1',
  name: 'Portfolio Admin',
  email: 'admin@example.com',
  role: 'super_admin',
}

function response() {
  return {
    statusCode: 200,
    body: null,
    status: jest.fn(function setStatus(code) { this.statusCode = code; return this }),
    json: jest.fn(function setBody(body) { this.body = body; return this }),
  }
}

beforeEach(() => {
  jest.clearAllMocks()
  auditLog.mockResolvedValue({ _id: 'audit-1' })
  Notification.create.mockResolvedValue({})
})

describe('admin activity audit coverage', () => {
  it('uses the central actor-aware audit trail for project creation', async () => {
    const project = { _id: 'project-1', title: 'Example Project', slug: 'example-project' }
    Project.create.mockResolvedValue(project)
    const req = {
      user: admin,
      body: {
        title: project.title,
        shortDescription: 'Example description',
        category: 'Web',
      },
      headers: {},
    }
    const res = response()

    await createProject(req, res)

    expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({
      user: admin,
      action: 'CREATE',
      resource: 'Project',
      resourceId: project._id,
      details: { title: project.title, slug: project.slug },
      req,
    }))
    expect(res.statusCode).toBe(201)
  })

  it('records who cleared analytics and how many visits were deleted', async () => {
    Visit.deleteMany.mockResolvedValue({ deletedCount: 24 })
    const req = { user: admin, headers: {} }
    const res = response()

    await clearAnalytics(req, res)

    expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({
      user: admin,
      action: 'CLEANUP',
      resource: 'Analytics',
      details: { deletedCount: 24 },
      req,
    }))
    expect(res.body).toEqual({ success: true, deletedCount: 24 })
  })

  it('records notification read and delete actions without auditing internal creation', async () => {
    const notification = { _id: 'notification-1', title: 'Project updated', type: 'project_updated' }
    Notification.findByIdAndUpdate.mockResolvedValue(notification)
    Notification.findByIdAndDelete.mockResolvedValue(notification)
    const readReq = { user: admin, params: { id: notification._id }, headers: {} }

    await markRead(readReq, response())
    await deleteNotification(readReq, response())
    await createNotification({ type: 'system', title: 'System', message: 'Internal event' })

    expect(auditLog).toHaveBeenNthCalledWith(1, expect.objectContaining({
      action: 'UPDATE',
      resource: 'Notification',
      resourceId: notification._id,
      details: { title: notification.title, read: true },
    }))
    expect(auditLog).toHaveBeenNthCalledWith(2, expect.objectContaining({
      action: 'DELETE',
      resource: 'Notification',
      resourceId: notification._id,
      details: { title: notification.title, type: notification.type },
    }))
    expect(auditLog).toHaveBeenCalledTimes(2)
  })

  it('records bulk notification read counts', async () => {
    Notification.updateMany.mockResolvedValue({ modifiedCount: 7 })
    const req = { user: admin, headers: {} }

    await markAllRead(req, response())

    expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({
      user: admin,
      action: 'UPDATE',
      resource: 'Notification',
      resourceId: 'bulk',
      details: { read: true, modifiedCount: 7 },
      req,
    }))
  })

  it('records changed system configuration fields', async () => {
    const settings = {
      _id: 'config-1',
      maintenanceMode: false,
      maintenanceMessage: '',
      save: jest.fn().mockResolvedValue(undefined),
    }
    let findOneCalls = 0
    SystemConfig.findOne.mockImplementation(() => {
      findOneCalls += 1
      if (findOneCalls === 1) return Promise.resolve(settings)
      return { lean: jest.fn().mockResolvedValue(settings) }
    })
    backupScheduler.getSchedulerStatus.mockReturnValue({ running: false })
    healthMonitor.getMonitorStatus.mockReturnValue({ status: 'healthy' })
    const req = {
      user: admin,
      body: { maintenanceMode: true, cacheEnabled: true },
      headers: {},
    }
    const res = response()

    await updateConfig(req, res)

    expect(res.body.success).toBe(true)
    expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({
      user: admin,
      action: 'SETTINGS_UPDATE',
      resource: 'SystemConfig',
      resourceId: settings._id,
      details: {
        fields: ['cacheEnabled', 'maintenanceMode'],
        maintenanceMode: true,
      },
      req,
    }))
  })

  it('records manual backup and health-check operations', async () => {
    backupScheduler.executeScheduledBackup.mockResolvedValue(undefined)
    healthMonitor.performHealthCheck.mockResolvedValue(undefined)
    healthMonitor.getMonitorStatus.mockReturnValue({ status: 'healthy' })
    const backupReq = { user: admin, headers: {} }
    const healthReq = { user: admin, headers: {} }

    await triggerBackup(backupReq, response())
    await triggerHealthCheck(healthReq, response())

    expect(auditLog).toHaveBeenNthCalledWith(1, expect.objectContaining({
      user: admin,
      action: 'BACKUP',
      resource: 'SystemConfig',
      details: { trigger: 'manual' },
      req: backupReq,
    }))
    expect(auditLog).toHaveBeenNthCalledWith(2, expect.objectContaining({
      user: admin,
      action: 'UPDATE',
      resource: 'HealthMonitor',
      details: { trigger: 'manual', status: 'healthy' },
      req: healthReq,
    }))
  })

  it('records security setting changes by section', async () => {
    const settings = {
      _id: 'security-1',
      passwordPolicy: { minLength: 8 },
      sessionConfig: {},
      twoFactorConfig: {},
      loginSecurity: {},
      validate: jest.fn().mockResolvedValue(undefined),
      save: jest.fn().mockResolvedValue(undefined),
    }
    SecuritySettings.findOne.mockResolvedValue(settings)
    const req = {
      user: admin,
      body: { passwordPolicy: { minLength: 12 }, loginSecurity: { maxFailedAttempts: 5 } },
      headers: {},
    }

    await updateSecuritySettings(req, response())

    expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({
      user: admin,
      action: 'SETTINGS_UPDATE',
      resource: 'SecuritySettings',
      resourceId: settings._id,
      details: { fields: ['passwordPolicy', 'loginSecurity'] },
      req,
    }))
  })

  it('records individual and bulk session revocations', async () => {
    const user = {
      _id: admin._id,
      refreshTokens: [{ _id: 'session-1' }, { _id: 'session-2' }],
      save: jest.fn().mockResolvedValue(undefined),
    }
    User.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(user) })
    const singleReq = {
      user: admin,
      params: { sessionId: 'session-1' },
      headers: {},
    }
    const allReq = { user: admin, cookies: {}, headers: {} }

    await revokeSession(singleReq, response())
    await revokeAllSessions(allReq, response())

    expect(auditLog).toHaveBeenNthCalledWith(1, expect.objectContaining({
      action: 'UPDATE',
      resource: 'ActiveSession',
      resourceId: 'session-1',
      details: { operation: 'revoke' },
      req: singleReq,
    }))
    expect(auditLog).toHaveBeenNthCalledWith(2, expect.objectContaining({
      action: 'UPDATE',
      resource: 'ActiveSession',
      resourceId: 'all',
      details: { operation: 'revoke_all', revokedCount: 1 },
      req: allReq,
    }))
  })
})
