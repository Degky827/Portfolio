const bcrypt = require('bcryptjs')
const config = require('../../infrastructure/config')
const SecuritySettings = require('../models/SecuritySettings')

async function getPolicySettings() {
  const settings = await SecuritySettings.findOne().lean()
  if (settings) return settings
  return new SecuritySettings().toObject()
}

function validatePassword(password, policy) {
  if (typeof password !== 'string' || password.length === 0) {
    return ['Password is required.']
  }

  const errors = []
  if (password.length < policy.minLength) {
    errors.push(`Password must be at least ${policy.minLength} characters.`)
  }
  if (policy.requireUppercase && !/[A-Z]/.test(password)) {
    errors.push('Password must contain an uppercase letter.')
  }
  if (policy.requireLowercase && !/[a-z]/.test(password)) {
    errors.push('Password must contain a lowercase letter.')
  }
  if (policy.requireNumbers && !/\d/.test(password)) {
    errors.push('Password must contain a number.')
  }
  if (policy.requireSpecialChars && !/[^A-Za-z0-9\s]/.test(password)) {
    errors.push('Password must contain a special character.')
  }
  return errors
}

async function passwordMatches(candidate, hash) {
  if (!hash) return false
  try {
    return await bcrypt.compare(candidate, hash)
  } catch {
    return false
  }
}

async function getPasswordChangeErrors(user, password, policy) {
  const activePolicy = policy || await getPolicySettings()
  const errors = validatePassword(password, activePolicy.passwordPolicy)
  if (errors.length > 0 || !user || activePolicy.passwordPolicy.preventReuseCount <= 0) {
    return errors
  }

  const previousHashes = (user.passwordHistory || [])
    .filter((entry) => entry.passwordHash && entry.passwordHash !== user.password)
    .slice(0, activePolicy.passwordPolicy.preventReuseCount)
    .map((entry) => entry.passwordHash)
  const hashes = [user.password, ...previousHashes].filter(Boolean)
  const matches = await Promise.all(hashes.map((hash) => passwordMatches(password, hash)))
  if (matches.some(Boolean)) {
    errors.push(`Password cannot be reused from the last ${activePolicy.passwordPolicy.preventReuseCount} password(s).`)
  }
  return errors
}

function isPasswordExpired(user, policy) {
  const maxAgeDays = policy.maxAgeDays
  if (!maxAgeDays || !user.password) return false
  const changedAt = user.passwordChangedAt || user.createdAt
  if (!changedAt) return false
  return Date.now() - new Date(changedAt).getTime() > maxAgeDays * 24 * 60 * 60 * 1000
}

async function getAccessRequirements(user) {
  const settings = await getPolicySettings()
  const is2FAEnforced = config.twoFactorEnabled === true && settings.twoFactorConfig.enforceForAll
  return {
    settings,
    passwordChangeRequired: isPasswordExpired(user, settings.passwordPolicy),
    twoFactorSetupRequired: Boolean(is2FAEnforced && !user.twoFactorEnabled),
  }
}

function buildUserPayload(user, requirements = {}) {
  const is2FADisabled = config.twoFactorEnabled === false
  return {
    _id: user._id,
    name: user.name,
    displayName: user.displayName,
    email: user.email,
    role: user.role,
    avatar: user.avatar,
    provider: user.provider,
    ...(requirements.authMethod ? { authMethod: requirements.authMethod } : {}),
    hasPassword: Boolean(user.password),
    isActive: user.isActive,
    twoFactorEnabled: is2FADisabled ? false : Boolean(user.twoFactorEnabled),
    passwordChangedAt: user.passwordChangedAt,
    passwordChangeRequired: Boolean(requirements.passwordChangeRequired),
    twoFactorSetupRequired: is2FADisabled ? false : Boolean(requirements.twoFactorSetupRequired),
    lastLogin: user.lastLogin,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  }
}

module.exports = {
  getPolicySettings,
  validatePassword,
  getPasswordChangeErrors,
  isPasswordExpired,
  getAccessRequirements,
  buildUserPayload,
}
