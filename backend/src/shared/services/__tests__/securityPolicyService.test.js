const bcrypt = require('bcryptjs')
const {
  getPasswordChangeErrors,
  isPasswordExpired,
  validatePassword,
} = require('../securityPolicyService')

const passwordPolicy = {
  minLength: 8,
  requireUppercase: true,
  requireLowercase: true,
  requireNumbers: true,
  requireSpecialChars: true,
  maxAgeDays: 90,
  preventReuseCount: 1,
}
const policy = { passwordPolicy }

describe('securityPolicyService', () => {
  it('validates every configured password requirement', () => {
    expect(validatePassword('weak', passwordPolicy)).toEqual(expect.arrayContaining([
      'Password must be at least 8 characters.',
      'Password must contain an uppercase letter.',
      'Password must contain a number.',
      'Password must contain a special character.',
    ]))
    expect(validatePassword('StrongPass1!', passwordPolicy)).toEqual([])
  })

  it('rejects the current password and the configured number of previous passwords', async () => {
    const currentHash = await bcrypt.hash('CurrentPass1!', 4)
    const previousHash = await bcrypt.hash('PreviousPass1!', 4)
    const olderHash = await bcrypt.hash('OlderPass1!', 4)
    const user = {
      password: currentHash,
      passwordHistory: [
        { passwordHash: currentHash },
        { passwordHash: previousHash },
        { passwordHash: olderHash },
      ],
    }

    await expect(getPasswordChangeErrors(user, 'CurrentPass1!', policy)).resolves.toEqual([
      'Password cannot be reused from the last 1 password(s).',
    ])
    await expect(getPasswordChangeErrors(user, 'PreviousPass1!', policy)).resolves.toEqual([
      'Password cannot be reused from the last 1 password(s).',
    ])
    await expect(getPasswordChangeErrors(user, 'OlderPass1!', policy)).resolves.toEqual([])
  })

  it('expires passwords only when a maximum age is configured and exceeded', () => {
    const now = Date.now()
    const oldPassword = { password: 'hashed-password', passwordChangedAt: new Date(now - 91 * 24 * 60 * 60 * 1000) }
    const recentPassword = { password: 'hashed-password', passwordChangedAt: new Date(now - 89 * 24 * 60 * 60 * 1000) }

    expect(isPasswordExpired(oldPassword, passwordPolicy)).toBe(true)
    expect(isPasswordExpired(recentPassword, passwordPolicy)).toBe(false)
    expect(isPasswordExpired(oldPassword, { maxAgeDays: 0 })).toBe(false)
    expect(isPasswordExpired({}, passwordPolicy)).toBe(false)
  })

  it('uses account creation as a safe expiry fallback for legacy passwords', () => {
    const user = {
      password: 'hashed-password',
      createdAt: new Date(Date.now() - 91 * 24 * 60 * 60 * 1000),
    }

    expect(isPasswordExpired(user, passwordPolicy)).toBe(true)
    expect(isPasswordExpired({ createdAt: user.createdAt }, passwordPolicy)).toBe(false)
  })
})
