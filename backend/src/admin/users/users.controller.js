const User = require('../../shared/models/User')
const config = require('../../infrastructure/config')
const HomeContent = require('../../shared/models/HomeContent')
const AboutContent = require('../../shared/models/AboutContent')
const { createAuditLog, generate2FASecret, generateQRCodeDataURL } = require('../auth/auth.controller')
const { escapeRegex } = require('../../shared/utilities/escapeRegex')
const { getPolicySettings, validatePassword, getPasswordChangeErrors } = require('../../shared/services/securityPolicyService')
const { revokeOtherSessions } = require('../../shared/services/sessionService')
const { emitToAll } = require('../../infrastructure/socket')

const FIRST_PASSWORD_REAUTH_WINDOW_MS = 15 * 60 * 1000

async function getUsers(req, res) {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1)
    const limit = Math.min(Math.max(1, parseInt(req.query.limit) || 10), 50)
    const search = req.query.search || ''
    const status = req.query.status || ''

    const skip = (page - 1) * limit
    const query = {}

    if (search) {
      const safeSearch = escapeRegex(search)
      query.$or = [
        { name: { $regex: safeSearch, $options: 'i' } },
        { email: { $regex: safeSearch, $options: 'i' } },
      ]
    }
    if (status === 'active') {
      query.isActive = true
    } else if (status === 'disabled') {
      query.isActive = false
    }

    const [totalCount, users] = await Promise.all([
      User.countDocuments(query),
      User.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).select('+twoFactorEnabled'),
    ])

    res.json({
      success: true,
      totalCount,
      users: users.map((u) => {
        const obj = u.toJSON()
        obj.twoFactorEnabled = u.twoFactorEnabled
        return obj
      }),
      pagination: {
        page,
        limit,
        totalPages: Math.ceil(totalCount / limit) || 1,
        hasMore: skip + limit < totalCount,
      },
    })
  } catch (error) {
    console.error('[users] getUsers error:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch users.' })
  }
}

async function getUser(req, res) {
  try {
    const user = await User.findById(req.params.id).select('+twoFactorEnabled +failedLoginAttempts +lockedUntil')
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' })
    }
    const data = user.toJSON()
    data.twoFactorEnabled = user.twoFactorEnabled
    data.failedLoginAttempts = user.failedLoginAttempts
    data.lockedUntil = user.lockedUntil
    res.json({ success: true, user: data })
  } catch (error) {
    console.error('[users] getUser error:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch user.' })
  }
}

async function createUser(req, res) {
  try {
    const { name, email, password } = req.body

    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: 'Name, email, and password are required.' })
    }

    const settings = await getPolicySettings()
    const passwordErrors = validatePassword(password, settings.passwordPolicy)
    if (passwordErrors.length > 0) {
      return res.status(400).json({ success: false, message: passwordErrors.join(' ') })
    }

    const existing = await User.findOne({ email: email.toLowerCase() })
    if (existing) {
      return res.status(409).json({ success: false, message: 'A user with this email already exists.' })
    }

    const { base32, otpauthUrl } = generate2FASecret(email)
    const qrCodeDataURL = await generateQRCodeDataURL(otpauthUrl)

    const user = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password,
      twoFactorSecret: base32,
      twoFactorEnabled: false,
    })

    await createAuditLog({
      user: req.user._id,
      action: 'CREATE',
      resource: 'User',
      resourceId: user._id,
      details: { email: user.email, role: user.role, twoFactorGenerated: true },
      req,
    })

    const responseData = user.toJSON()
    responseData.twoFactorEnabled = user.twoFactorEnabled
    responseData.twoFactorSecret = base32
    responseData.twoFactorQrCode = qrCodeDataURL

    res.status(201).json({ success: true, user: responseData })
  } catch (error) {
    console.error('[users] createUser error:', error)
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map((e) => e.message)
      return res.status(400).json({ success: false, message: messages.join(', ') })
    }
    res.status(500).json({ success: false, message: 'Failed to create user.' })
  }
}

async function updateUser(req, res) {
  try {
    const user = await User.findById(req.params.id).select('+password +passwordHistory +twoFactorSecret +twoFactorEnabled +refreshTokens')
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' })
    }

    const {
      name, email, isActive, password, currentPassword,
      displayName, phone, bio, location, socialLinks, theme, avatar,
    } = req.body
    const changes = []

    if (name !== undefined) {
      user.name = name.trim()
      changes.push('name')
    }
    if (displayName !== undefined) {
      user.displayName = displayName.trim()
      changes.push('displayName')
    }
    if (phone !== undefined) {
      user.phone = phone.trim()
      changes.push('phone')
    }
    if (bio !== undefined) {
      user.bio = bio
      changes.push('bio')
    }
    if (location !== undefined) {
      user.location = location.trim()
      changes.push('location')
    }
    if (socialLinks !== undefined) {
      if (typeof socialLinks === 'object') {
        Object.assign(user.socialLinks, socialLinks)
        changes.push('socialLinks')
      }
    }
    if (theme !== undefined) {
      user.theme = theme
      changes.push('theme')
    }
    if (avatar !== undefined) {
      user.avatar = avatar
      changes.push('avatar')
    }
    if (email !== undefined) {
      user.email = email.toLowerCase().trim()
      changes.push('email')
    }
    if (isActive !== undefined) {
      user.isActive = isActive
      changes.push(isActive ? 'enabled' : 'disabled')
      await createAuditLog({
        user: req.user._id,
        action: isActive ? 'ACCOUNT_ENABLED' : 'ACCOUNT_DISABLED',
        resource: 'User',
        resourceId: user._id,
        details: { email: user.email },
        req,
      })
    }
    if (password) {
      const passwordErrors = await getPasswordChangeErrors(user, password)
      if (passwordErrors.length > 0) {
        return res.status(400).json({ success: false, message: passwordErrors.join(' ') })
      }
      const isSelf = req.user._id.toString() === req.params.id
      if (isSelf) {
        if (!currentPassword) {
          return res.status(400).json({ success: false, message: 'Current password is required to change your password.' })
        }
        const isMatch = await user.comparePassword(currentPassword)
        if (!isMatch) {
          return res.status(400).json({ success: false, message: 'Current password is incorrect.' })
        }
      }
      user.password = password
      changes.push('password')
      user.failedLoginAttempts = 0
      user.lockedUntil = null
      user.lastFailedLoginAt = null
      revokeOtherSessions(user, req.tokenPayload?.sessionId)
    }

    await user.save()

    await createAuditLog({
      user: req.user._id,
      action: 'UPDATE',
      resource: 'User',
      resourceId: user._id,
      details: { changes },
      req,
    })

    const responseData = user.toJSON()
    responseData.twoFactorEnabled = user.twoFactorEnabled

    res.json({ success: true, user: responseData })
  } catch (error) {
    console.error('[users] updateUser error:', error)
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map((e) => e.message)
      return res.status(400).json({ success: false, message: messages.join(', ') })
    }
    res.status(500).json({ success: false, message: 'Failed to update user.' })
  }
}

async function deleteUser(req, res) {
  try {
    const user = await User.findById(req.params.id)
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' })
    }

    if (user.role === 'super_admin') {
      return res.status(403).json({ success: false, message: 'Cannot delete a super admin.' })
    }

    const userEmail = user.email
    const userId = user._id
    await User.findByIdAndDelete(userId)

    await createAuditLog({
      user: req.user._id,
      action: 'DELETE',
      resource: 'User',
      resourceId: userId,
      details: { email: userEmail },
      req,
    })

    res.json({ success: true, message: 'User deleted successfully.' })
  } catch (error) {
    console.error('[users] deleteUser error:', error)
    res.status(500).json({ success: false, message: 'Failed to delete user.' })
  }
}

async function updateMe(req, res) {
  try {
    const allowed = ['name', 'displayName', 'phone', 'bio', 'location', 'socialLinks', 'avatar', 'theme']
    const user = await User.findById(req.user._id).select('+password +passwordHistory +twoFactorEnabled +refreshTokens')
    if (!user) return res.status(404).json({ success: false, message: 'User not found.' })

    const changes = []

    for (const field of allowed) {
      if (req.body[field] !== undefined) {
        if (field === 'socialLinks' && typeof req.body.socialLinks === 'object') {
          Object.assign(user.socialLinks, req.body.socialLinks)
        } else if (field === 'name' || field === 'displayName' || field === 'phone' || field === 'location') {
          user[field] = String(req.body[field]).trim()
        } else {
          user[field] = req.body[field]
        }
        changes.push(field)
      }
    }

    if (req.body.password) {
      const passwordErrors = await getPasswordChangeErrors(user, req.body.password)
      if (passwordErrors.length > 0) {
        return res.status(400).json({ success: false, message: passwordErrors.join(' ') })
      }
      const isGoogleSession = req.tokenPayload?.authMethod === 'google'
      if (user.password) {
        if (req.body.currentPassword) {
          const isMatch = await user.comparePassword(req.body.currentPassword)
          if (!isMatch) {
            return res.status(400).json({ success: false, message: 'Current password is incorrect.' })
          }
        } else if (!isGoogleSession) {
          return res.status(400).json({ success: false, message: 'Current password is required to change your password.' })
        }
      } else if (!isGoogleSession) {
        const lastLoginAt = user.lastLogin ? new Date(user.lastLogin).getTime() : 0
        if (!lastLoginAt || Date.now() - lastLoginAt > FIRST_PASSWORD_REAUTH_WINDOW_MS) {
          return res.status(403).json({
            success: false,
            code: 'REAUTHENTICATION_REQUIRED',
            message: 'Sign in again before setting a password for this account.',
          })
        }
      }
      user.password = req.body.password
      user.failedLoginAttempts = 0
      user.lockedUntil = null
      user.lastFailedLoginAt = null
      revokeOtherSessions(user, req.tokenPayload?.sessionId)
      changes.push('password')
    }

    if (changes.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid fields to update.' })
    }

    await user.save()

    try {
      const syncHome = {}
      if (changes.includes('name')) syncHome['hero.fullName'] = user.name
      if (changes.includes('avatar')) syncHome['hero.profilePhoto.url'] = user.avatar
      if (changes.includes('location')) syncHome['about.location'] = user.location
      if (changes.includes('socialLinks')) {
        if (user.socialLinks?.linkedin !== undefined) syncHome['socialLinks.linkedin'] = user.socialLinks.linkedin
        if (user.socialLinks?.github !== undefined) syncHome['socialLinks.github'] = user.socialLinks.github
      }
      if (Object.keys(syncHome).length > 0) {
        await HomeContent.findOneAndUpdate({}, { $set: syncHome }, { upsert: true })
        emitToAll('content:updated', { type: 'homepage' })
        emitToAll('home-content:updated')
      }
    } catch (syncErr) {
      console.error('[profile] Failed to sync HomeContent:', syncErr)
    }

    try {
      const syncAbout = {}
      if (changes.includes('bio')) syncAbout.description = user.bio
      if (changes.includes('avatar')) syncAbout.profileImage = user.avatar
      if (changes.includes('location')) syncAbout.location = user.location
      if (Object.keys(syncAbout).length > 0) {
        await AboutContent.findOneAndUpdate({}, { $set: syncAbout }, { upsert: true })
        emitToAll('content:updated', { type: 'about' })
      }
    } catch (syncErr) {
      console.error('[profile] Failed to sync AboutContent:', syncErr)
    }

    await createAuditLog({
      user: req.user._id,
      action: changes.includes('password') ? 'PASSWORD_CHANGE' : 'UPDATE',
      resource: 'User',
      resourceId: user._id,
      details: { updatedFields: changes },
      req,
    })

    const json = user.toJSON()
    json.hasPassword = Boolean(user.password)
    json.twoFactorEnabled = config.twoFactorEnabled === false ? false : Boolean(user.twoFactorEnabled)
    json.authMethod = req.tokenPayload?.authMethod || (user.provider === 'google' && !user.password ? 'google' : 'password')
    json.passwordChangeRequired = changes.includes('password')
      ? false
      : req.accessRequirements?.passwordChangeRequired || false
    json.twoFactorSetupRequired = config.twoFactorEnabled === false ? false : (req.accessRequirements?.twoFactorSetupRequired || false)
    res.json({
      success: true,
      user: json,
      message: changes.includes('password')
        ? `Password saved successfully. You can now sign in with ${user.email} and your new password.`
        : 'Profile updated successfully.',
    })
  } catch (error) {
    console.error('[users] updateMe error:', JSON.stringify(error, Object.getOwnPropertyNames(error)))
    if (error.code === 11000) {
      return res.status(400).json({ success: false, message: 'Email already in use.' })
    }
    res.status(500).json({ success: false, message: 'Failed to update profile.' })
  }
}

module.exports = { getUsers, getUser, createUser, updateUser, deleteUser, updateMe }
