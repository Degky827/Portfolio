import { useEffect, useState } from 'react'
import { AlertCircle, Key, RefreshCw } from 'lucide-react'
import { useAuth } from '../authentication/AuthContext'
import PageHeader from '../shared/PageHeader'
import PasswordInput from '../shared/PasswordInput'
import SettingsCard from '../shared/SettingsCard'
import Toast from '../shared/Toast'
import { updateMe } from '../../shared/services/userService'
import { getSecuritySettings } from '../../shared/services/securityService'

const defaultPolicy = {
  minLength: 8,
  requireUppercase: true,
  requireLowercase: true,
  requireNumbers: true,
  requireSpecialChars: true,
  preventReuseCount: 5,
}

export default function Profile() {
  const { user, setUserData } = useAuth()
  const [policy, setPolicy] = useState(defaultPolicy)
  const [loadingPolicy, setLoadingPolicy] = useState(true)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState(null)
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const hasPassword = user?.hasPassword !== false

  useEffect(() => {
    let cancelled = false
    getSecuritySettings()
      .then((response) => {
        if (!cancelled && response.success) setPolicy(response.settings.passwordPolicy)
      })
      .catch(() => {
        if (!cancelled) setToast({ message: 'Could not load the current password policy.', type: 'error' })
      })
      .finally(() => { if (!cancelled) setLoadingPolicy(false) })
    return () => { cancelled = true }
  }, [])

  const requirements = [
    { label: `At least ${policy.minLength} characters`, met: newPassword.length >= policy.minLength },
    ...(policy.requireLowercase ? [{ label: 'One lowercase letter', met: /[a-z]/.test(newPassword) }] : []),
    ...(policy.requireUppercase ? [{ label: 'One uppercase letter', met: /[A-Z]/.test(newPassword) }] : []),
    ...(policy.requireNumbers ? [{ label: 'One number', met: /\d/.test(newPassword) }] : []),
    ...(policy.requireSpecialChars ? [{ label: 'One special character', met: /[^A-Za-z0-9\s]/.test(newPassword) }] : []),
  ]

  function validatePassword() {
    const nextErrors = {}
    if (hasPassword && !currentPassword) nextErrors.currentPassword = 'Current password is required'
    const unmet = requirements.find((requirement) => !requirement.met)
    if (!newPassword) nextErrors.newPassword = 'New password is required'
    else if (unmet) nextErrors.newPassword = unmet.label
    if (newPassword !== confirmPassword) nextErrors.confirmPassword = 'Passwords do not match'
    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  async function handlePasswordSubmit(event) {
    event.preventDefault()
    if (!validatePassword()) return
    setSaving(true)
    setServerError('')
    try {
      const response = await updateMe({
        ...(hasPassword ? { currentPassword } : {}),
        password: newPassword,
      })
      if (response.user) setUserData(response.user)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setToast({
        message: hasPassword ? 'Password changed successfully.' : 'Password set successfully. You can now sign in with email and password.',
        type: 'success',
      })
    } catch (error) {
      setServerError(error.response?.data?.message || 'Failed to change password.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        title="Profile Security"
        subtitle="Change your password and keep your admin account secure."
        icon={Key}
      />

      {user?.email && (
        <SettingsCard
          title="Account Sign-In Identity"
          description="Use this exact email address when signing in with your password."
        >
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">Account Email</p>
              <p className="mt-0.5 font-mono font-semibold text-gray-900 dark:text-white break-all">{user.email}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {user.provider === 'google' && (
                <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-700 dark:bg-sky-900/40 dark:text-sky-300">
                  Google Sign-In Linked
                </span>
              )}
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                hasPassword
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
              }`}>
                {hasPassword ? 'Password Configured' : 'No Password Set'}
              </span>
            </div>
          </div>
        </SettingsCard>
      )}

      {user?.passwordChangeRequired && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          <p>Your password has expired. Set a new password to restore access to the admin dashboard.</p>
        </div>
      )}

      {serverError && (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400">
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          <span>{serverError}</span>
        </div>
      )}

      <SettingsCard
        title={hasPassword ? 'Change Password' : 'Set Local Password'}
        description={hasPassword
          ? 'Use a unique password that meets the current security policy.'
          : 'This account has no local password yet. You can set one without replacing Google sign-in.'}
      >
        {loadingPolicy ? (
          <div className="flex justify-center py-10"><RefreshCw className="animate-spin text-primary" size={24} /></div>
        ) : (
          <form onSubmit={handlePasswordSubmit} className="space-y-5">
            {hasPassword ? (
              <PasswordInput
                label="Current Password"
                value={currentPassword}
                onChange={(value) => { setCurrentPassword(value); setErrors((previous) => ({ ...previous, currentPassword: '' })) }}
                error={errors.currentPassword}
                disabled={saving}
                required
              />
            ) : (
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-700 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-300">
                Your current login has been verified. Set a local password within 15 minutes of signing in.
              </div>
            )}

            <PasswordInput
              label="New Password"
              value={newPassword}
              onChange={(value) => { setNewPassword(value); setErrors((previous) => ({ ...previous, newPassword: '' })) }}
              error={errors.newPassword}
              disabled={saving}
              required
              autoComplete="new-password"
            />

            {newPassword && !errors.newPassword && (
              <ul className="grid gap-1.5 text-xs text-gray-500 sm:grid-cols-2 dark:text-gray-400">
                {requirements.map((requirement) => (
                  <li key={requirement.label} className={requirement.met ? 'text-emerald-600 dark:text-emerald-400' : ''}>
                    {requirement.met ? '✓' : '○'} {requirement.label}
                  </li>
                ))}
              </ul>
            )}

            <PasswordInput
              label="Confirm New Password"
              value={confirmPassword}
              onChange={(value) => { setConfirmPassword(value); setErrors((previous) => ({ ...previous, confirmPassword: '' })) }}
              error={errors.confirmPassword}
              disabled={saving}
              required
              autoComplete="new-password"
            />

            {policy.preventReuseCount > 0 && (
              <p className="text-xs text-gray-500 dark:text-gray-400">
                The last {policy.preventReuseCount} password{policy.preventReuseCount === 1 ? '' : 's'} cannot be reused.
              </p>
            )}

            <div className="flex justify-end border-t border-gray-100 pt-5 dark:border-slate-800">
              <button
                type="submit"
                disabled={saving}
                className="flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-primary/90 disabled:opacity-50"
              >
                {saving ? <RefreshCw size={18} className="animate-spin" /> : <Key size={18} />}
                {saving ? 'Updating...' : hasPassword ? 'Change Password' : 'Set Password'}
              </button>
            </div>
          </form>
        )}
      </SettingsCard>

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  )
}
