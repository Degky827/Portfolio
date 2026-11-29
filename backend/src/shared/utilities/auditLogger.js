const AuditLog = require('../models/AuditLog')
const User = require('../models/User')
const { emitToAdmin } = require('../../infrastructure/socket')

async function auditLog({
  user,
  userId,
  actorName,
  actorEmail,
  actorRole,
  action,
  resource,
  resourceId,
  details,
  req,
  success = true,
}) {
  try {
    const actor = user && typeof user === 'object' && user._id ? user : req?.user || null
    const actorId = actor?._id || user || userId || null
    let storedActor = null

    if (actorId && (
      !(actorName || actor?.displayName || actor?.name) ||
      !(actorEmail || actor?.email) ||
      !(actorRole || actor?.role)
    )) {
      storedActor = await User.findById(actorId).select('name displayName email role').lean()
    }

    const resolvedName = actorName || actor?.displayName || actor?.name || storedActor?.displayName || storedActor?.name || ''
    const resolvedEmail = actorEmail || actor?.email || storedActor?.email || ''
    const resolvedRole = actorRole || actor?.role || storedActor?.role || ''

    const log = await AuditLog.create({
      user: actorId || null,
      actorName: resolvedName || resolvedEmail || 'System',
      actorEmail: resolvedEmail,
      actorRole: resolvedRole,
      action,
      resource: resource || '',
      resourceId: resourceId === undefined || resourceId === null ? '' : String(resourceId),
      details: details || {},
      ipAddress: req?.ip || req?.headers?.['x-forwarded-for'] || '',
      userAgent: req?.headers?.['user-agent'] || '',
      success: success !== false,
    })

    emitToAdmin('activity:updated', {
      id: log._id,
      action: log.action,
      resource: log.resource,
      actorName: log.actorName,
      createdAt: log.createdAt,
    })

    return log
  } catch (err) {
    console.error('[audit] Failed to create audit log:', err.message)
    return null
  }
}

module.exports = { auditLog }
