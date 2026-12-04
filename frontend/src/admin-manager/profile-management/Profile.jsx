import { useEffect, useState } from 'react'
import { AlertCircle, CheckCircle2, Key, Mail, RefreshCw } from 'lucide-react'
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
  const [statusMessage, setStatusMessage] = useState(null)
  const hasPassword = Boolean(user?.hasPassword)
  const isGoogleSession = user?.authMethod === 'google'
  const requiresCurrentPassword = hasPassword && !isGoogleSession
  const accountEmail = user?.email || ''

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
    if (requiresCurrentPassword && !currentPassword) nextErrors.currentPassword = 'Current password is required'
    const unmet = requirements.find((requirement) => !requirement.met)
    if (!newPassword) nextErrors.newPassword = 'New password is required'
    else if (unmet) nextErrors.newPassword = unmet.label
    if (!confirmPassword) nextErrors.confirmPassword = 'Confirm your new password'
    else if (newPassword !== confirmPassword) nextErrors.confirmPassword = 'Passwords do not match'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      const firstError = Object.values(nextErrors)[0]
      const failText = `Failed: ${firstError}`
      setStatusMessage({ type: 'error', text: failText })
      setToast({ message: failText, type: 'error' })
      return false
    }
    return true
  }

  async function handlePasswordSubmit(event) {
    event.preventDefault()
    if (!validatePassword()) return
    setSaving(true)
    setStatusMessage(null)
    try {
      const response = await updateMe({
        ...(requiresCurrentPassword ? { currentPassword } : {}),
        password: newPassword,
      })
      if (!response?.success) {
        throw new Error(response?.message || 'Failed to save password.')
      }
      if (response.user) setUserData(response.user)
      const savedEmail = response.user?.email || accountEmail
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setErrors({})
      const successText = requiresCurrentPassword
        ? 'Success! Your password has been updated.'
        : `Success! Password created for ${savedEmail}. You can now sign in with your Google email and this password.`
      setStatusMessage({ type: 'success', text: successText })
      setToast({ message: successText, type: 'success' })
    } catch (error) {
      const failText = error.response?.data?.message || error.message || 'Failed to save password.'
      setStatusMessage({ type: 'error', text: `Failed: ${failText}` })
      setToast({ message: failText, type: 'error' })
    } finally {
      setSaving(false)
    }
  }

  function handleFieldChange(setter, field) {
    return (value) => {
      setter(value)
      setErrors((previous) => ({ ...previous, [field]: '' }))
      if (statusMessage?.type === 'error') setStatusMessage(null)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        title="Profile Security"
        subtitle="Create or update your password and manage your admin sign-in credentials."
        icon={Key}
      />

      {accountEmail && (
        <SettingsCard
          title="Account Sign-In Identity"
          description="Use this exact email address when signing in with your password."
        >
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">Account Email</p>
              <p className="mt-0.5 font-mono font-semibold text-gray-900 dark:text-white break-all">{accountEmail}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(user?.provider === 'google' || isGoogleSession) && (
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

      <SettingsCard
        title={requiresCurrentPassword ? 'Change Password' : 'Create Local Password'}
        description={requiresCurrentPassword
          ? 'Use a unique password that meets the current security policy.'
          : 'Your Google email is used automatically. Create your own password to sign in with email and password too.'}
      >
        {loadingPolicy ? (
          <div className="flex justify-center py-10"><RefreshCw className="animate-spin text-primary" size={24} /></div>
        ) : (
          <form onSubmit={handlePasswordSubmit} noValidate className="space-y-5">
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="profile-login-email" className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  {(user?.provider === 'google' || isGoogleSession) ? 'Email (Google Account)' : 'Account Email'}
                </label>
                {(user?.provider === 'google' || isGoogleSession) && (
                  <span className="text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                    Auto-filled from Google
                  </span>
                )}
              </div>
              <div className="relative">
                <Mail size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  id="profile-login-email"
                  type="email"
                  value={accountEmail}
                  readOnly
                  aria-readonly="true"
                  autoComplete="username"
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 py-3 pl-10 pr-4 font-mono text-sm text-gray-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-gray-200"
                />
              </div>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Your Google email is automatically used for credential login.
              </p>
            </div>

            {requiresCurrentPassword ? (
              <PasswordInput
                label="Current Password"
                value={currentPassword}
                onChange={handleFieldChange(setCurrentPassword, 'currentPassword')}
                error={errors.currentPassword}
                disabled={saving}
                required
              />
            ) : (
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-700 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-300">
                {isGoogleSession
                  ? 'Signed in with Google. Create your password below — no current password is required.'
                  : 'Your current login has been verified. Create a local password below.'}
              </div>
            )}

            <PasswordInput
              label="New Password"
              value={newPassword}
              onChange={handleFieldChange(setNewPassword, 'newPassword')}
              error={errors.newPassword}
              disabled={saving}
              required
              autoComplete="new-password"
            />

            {newPassword && (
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
              onChange={handleFieldChange(setConfirmPassword, 'confirmPassword')}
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

            {statusMessage && (
              <div
                role={statusMessage.type === 'error' ? 'alert' : 'status'}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-sm font-medium ${
                  statusMessage.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-300'
                    : 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400'
                }`}
              >
                {statusMessage.type === 'success'
                  ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  : <AlertCircle size={18} className="mt-0.5 shrink-0 text-red-500" />}
                <span>{statusMessage.text}</span>
              </div>
            )}

            <div className="flex justify-end border-t border-gray-100 pt-5 dark:border-slate-800">
              <button
                type="submit"
                disabled={saving}
                className="flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-primary/90 disabled:opacity-50"
              >
                {saving ? <RefreshCw size={18} className="animate-spin" /> : <Key size={18} />}
                {saving ? 'Saving...' : requiresCurrentPassword ? 'Change Password' : 'Create Password'}
              </button>
            </div>
          </form>
        )}
      </SettingsCard>

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  )
}
