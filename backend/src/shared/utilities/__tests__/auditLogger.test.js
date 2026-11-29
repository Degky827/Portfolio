jest.mock('../../models/AuditLog', () => ({ create: jest.fn() }))
jest.mock('../../models/User', () => ({ findById: jest.fn() }))
jest.mock('../../../infrastructure/socket', () => ({ emitToAdmin: jest.fn() }))

const AuditLog = require('../../models/AuditLog')
const User = require('../../models/User')
const { emitToAdmin } = require('../../../infrastructure/socket')
const { auditLog } = require('../auditLogger')

function createdLog(values = {}) {
  return {
    _id: 'log-1',
    action: 'UPDATE',
    resource: 'Project',
    actorName: 'Ada',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    ...values,
  }
}

describe('auditLogger', () => {
  it('snapshots the actor identity and emits an admin activity event', async () => {
    AuditLog.create.mockResolvedValue(createdLog())
    const user = {
      _id: 'user-1',
      name: 'Administrator',
      displayName: 'Ada Admin',
      email: 'ada@example.com',
      role: 'super_admin',
    }

    await auditLog({
      user,
      action: 'UPDATE',
      resource: 'Project',
      resourceId: 42,
      details: { title: 'Portfolio' },
      req: { ip: '127.0.0.1', headers: { 'user-agent': 'Jest' } },
    })

    expect(User.findById).not.toHaveBeenCalled()
    expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      user: 'user-1',
      actorName: 'Ada Admin',
      actorEmail: 'ada@example.com',
      actorRole: 'super_admin',
      resourceId: '42',
      success: true,
    }))
    expect(emitToAdmin).toHaveBeenCalledWith('activity:updated', expect.objectContaining({
      id: 'log-1',
      actorName: 'Ada',
    }))
  })

  it('resolves identity for existing callers that only provide a user ID', async () => {
    AuditLog.create.mockResolvedValue(createdLog())
    User.findById.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          name: 'Grace',
          email: 'grace@example.com',
          role: 'super_admin',
        }),
      }),
    })

    await auditLog({ userId: 'user-2', action: 'DELETE', resource: 'Skill' })

    expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      user: 'user-2',
      actorName: 'Grace',
      actorEmail: 'grace@example.com',
      actorRole: 'super_admin',
    }))
  })

  it('records unknown failed-login identities without inventing a user account', async () => {
    AuditLog.create.mockResolvedValue(createdLog({ action: 'LOGIN_FAILED' }))

    await auditLog({
      actorEmail: 'unknown@example.com',
      action: 'LOGIN_FAILED',
      resource: 'AdminAuthentication',
      details: { reason: 'account_not_found' },
      success: false,
    })

    expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      user: null,
      actorName: 'unknown@example.com',
      actorEmail: 'unknown@example.com',
      actorRole: '',
      success: false,
    }))
    expect(User.findById).not.toHaveBeenCalled()
  })

  it('does not break the requested operation when audit persistence fails', async () => {
    AuditLog.create.mockRejectedValue(new Error('database unavailable'))
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {})

    const result = await auditLog({ action: 'LOGOUT' })

    expect(result).toBeNull()
    expect(emitToAdmin).not.toHaveBeenCalled()
    expect(consoleSpy).toHaveBeenCalled()
  })
})
