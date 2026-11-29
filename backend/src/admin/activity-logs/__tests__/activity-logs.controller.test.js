jest.mock('../../../shared/models/AuditLog', () => ({
  find: jest.fn(),
  deleteMany: jest.fn(),
}))
jest.mock('../../../shared/models/User', () => ({ find: jest.fn() }))
jest.mock('../../../shared/utilities/auditLogger', () => ({ auditLog: jest.fn() }))

const AuditLog = require('../../../shared/models/AuditLog')
const { auditLog } = require('../../../shared/utilities/auditLogger')
const { exportLogs, clearLogs } = require('../activity-logs.controller')

function response() {
  return { setHeader: jest.fn(), send: jest.fn(), json: jest.fn() }
}

describe('activity log controller', () => {
  it('exports real CSV with actor snapshots, failure reasons, and safe cells', async () => {
    const logs = [{
      _id: 'log-1',
      actorName: '=HYPERLINK("https://example.com")',
      actorEmail: 'unknown@example.com',
      actorRole: '',
      action: 'LOGIN_FAILED',
      resource: 'AdminAuthentication',
      resourceId: '',
      success: false,
      details: { method: 'password', reason: 'account_not_found' },
      ipAddress: '127.0.0.1',
      userAgent: 'Jest',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    }]
    AuditLog.find.mockReturnValue({
      populate: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(logs) }),
      }),
    })
    const res = response()

    await exportLogs({ query: { format: 'csv' }, user: { _id: 'admin-1' } }, res)

    expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'text/csv; charset=utf-8')
    const csv = res.send.mock.calls[0][0]
    expect(csv).toContain('"Actor Name","Actor Email","Role","Action"')
    expect(csv).toContain('unknown@example.com')
    expect(csv).toContain('account_not_found')
    expect(csv).toContain("\"'=HYPERLINK")
    expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({
      action: 'EXPORT',
      resource: 'ActivityLog',
      details: { format: 'csv', count: 1 },
    }))
  })

  it('records who cleared the logs after deleting the old records', async () => {
    AuditLog.deleteMany.mockResolvedValue({ deletedCount: 12 })
    const res = response()

    await clearLogs({ user: { _id: 'admin-1', email: 'admin@example.com' } }, res)

    expect(AuditLog.deleteMany).toHaveBeenCalledWith({})
    expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({
      action: 'DELETE',
      resource: 'ActivityLog',
      details: { operation: 'clear_all', deletedCount: 12 },
    }))
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }))
  })
})
