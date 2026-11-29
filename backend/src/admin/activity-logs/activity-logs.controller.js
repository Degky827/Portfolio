const AuditLog = require('../../shared/models/AuditLog')
const User = require('../../shared/models/User')
const { auditLog } = require('../../shared/utilities/auditLogger')
const { escapeRegex } = require('../../shared/utilities/escapeRegex')

async function buildQuery(req) {
  const query = {}
  const { search, action, resource, startDate, endDate, success } = req.query

  if (action) query.action = action
  if (resource) query.resource = { $regex: escapeRegex(resource), $options: 'i' }
  if (success === 'true') query.success = true
  if (success === 'false') query.success = false

  if (startDate || endDate) {
    query.createdAt = {}
    if (startDate) query.createdAt.$gte = new Date(startDate)
    if (endDate) {
      const end = new Date(endDate)
      end.setHours(23, 59, 59, 999)
      query.createdAt.$lte = end
    }
  }

  if (search) {
    const safeSearch = escapeRegex(search)
    const matchingUsers = await User.find({
      $or: [
        { name: { $regex: safeSearch, $options: 'i' } },
        { displayName: { $regex: safeSearch, $options: 'i' } },
        { email: { $regex: safeSearch, $options: 'i' } },
      ],
    }).select('_id').lean()

    query.$or = [
      { user: { $in: matchingUsers.map((user) => user._id) } },
      { actorName: { $regex: safeSearch, $options: 'i' } },
      { actorEmail: { $regex: safeSearch, $options: 'i' } },
      { actorRole: { $regex: safeSearch, $options: 'i' } },
      { action: { $regex: safeSearch, $options: 'i' } },
      { resource: { $regex: safeSearch, $options: 'i' } },
      { resourceId: { $regex: safeSearch, $options: 'i' } },
      { ipAddress: { $regex: safeSearch, $options: 'i' } },
      { 'details.reason': { $regex: safeSearch, $options: 'i' } },
      { 'details.method': { $regex: safeSearch, $options: 'i' } },
    ]
  }

  return query
}

function normalizeLog(log) {
  return {
    ...log,
    actorName: log.actorName || log.user?.displayName || log.user?.name || log.user?.email || 'System',
    actorEmail: log.actorEmail || log.user?.email || '',
    actorRole: log.actorRole || log.user?.role || '',
  }
}

function csvCell(value) {
  let text = value === undefined || value === null ? '' : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

async function listLogs(req, res) {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1)
    const limit = Math.min(Math.max(1, parseInt(req.query.limit) || 20), 100)
    const query = await buildQuery(req)
    const skip = (page - 1) * limit

    const [totalCount, logs] = await Promise.all([
      AuditLog.countDocuments(query),
      AuditLog.find(query)
        .populate('user', 'name displayName email role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ])

    res.json({
      success: true,
      totalCount,
      logs: logs.map(normalizeLog),
      pagination: {
        page,
        limit,
        totalPages: Math.ceil(totalCount / limit) || 1,
        hasMore: skip + limit < totalCount,
      },
    })
  } catch (error) {
    console.error('[activityLog] list error:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch activity logs' })
  }
}

async function getLog(req, res) {
  try {
    const log = await AuditLog.findById(req.params.id)
      .populate('user', 'name displayName email role')
      .lean()
    if (!log) {
      return res.status(404).json({ success: false, message: 'Log not found' })
    }
    res.json({ success: true, log: normalizeLog(log) })
  } catch (error) {
    console.error('[activityLog] get error:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch activity log' })
  }
}

async function exportLogs(req, res) {
  try {
    const format = req.query.format || 'json'
    const query = await buildQuery(req)
    const logs = await AuditLog.find(query)
      .populate('user', 'name displayName email role')
      .sort({ createdAt: -1 })
      .lean()
    const rows = logs.map(normalizeLog)

    await auditLog({
      user: req.user,
      action: 'EXPORT',
      resource: 'ActivityLog',
      details: { format, count: rows.length },
      req,
    })

    if (format === 'csv') {
      const header = [
        'Actor Name', 'Actor Email', 'Role', 'Action', 'Module', 'Resource ID',
        'Result', 'Details', 'IP Address', 'User Agent', 'Timestamp',
      ]
      const csvRows = rows.map((log) => [
        log.actorName,
        log.actorEmail,
        log.actorRole,
        log.action,
        log.resource,
        log.resourceId,
        log.success ? 'Yes' : 'No',
        JSON.stringify(log.details || {}),
        log.ipAddress,
        log.userAgent,
        new Date(log.createdAt).toISOString(),
      ].map(csvCell).join(','))
      const csv = `\uFEFF${[header.map(csvCell).join(','), ...csvRows].join('\r\n')}`
      res.setHeader('Content-Type', 'text/csv; charset=utf-8')
      res.setHeader('Content-Disposition', 'attachment; filename="activity-logs.csv"')
      return res.send(csv)
    }

    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Content-Disposition', 'attachment; filename="activity-logs.json"')
    res.json(rows)
  } catch (error) {
    console.error('[activityLog] export error:', error)
    res.status(500).json({ success: false, message: 'Failed to export logs' })
  }
}

async function getActions(_req, res) {
  try {
    const actions = await AuditLog.distinct('action')
    res.json({ success: true, actions: actions.sort() })
  } catch (error) {
    console.error('[activityLog] actions error:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch actions' })
  }
}

async function clearLogs(req, res) {
  try {
    const result = await AuditLog.deleteMany({})
    await auditLog({
      user: req.user,
      action: 'DELETE',
      resource: 'ActivityLog',
      details: { operation: 'clear_all', deletedCount: result.deletedCount },
      req,
    })
    res.json({ success: true, message: `Cleared ${result.deletedCount} activity log records` })
  } catch (error) {
    console.error('[activityLog] clear error:', error)
    res.status(500).json({ success: false, message: 'Failed to clear activity logs' })
  }
}

module.exports = { listLogs, getLog, exportLogs, getActions, clearLogs }
