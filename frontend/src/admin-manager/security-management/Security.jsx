import { useState, useEffect, useCallback } from 'react'
import { useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Shield, Key, Users, AlertTriangle, RefreshCw, Save, CheckCircle, XCircle,
  Smartphone, Monitor, Laptop, Copy, Check, Lock, LogOut,
} from 'lucide-react'
import PageHeader from '../shared/PageHeader'
import SettingsCard from '../shared/SettingsCard'
import PasswordInput from '../shared/PasswordInput'
import Toggle from '../shared/Toggle'
import ConfirmModal from '../shared/ConfirmModal'
import Toast from '../shared/Toast'
import { useAuth } from '../authentication/AuthContext'
import { setup2FA, verify2FASetup, disable2FA, getMe } from '../../shared/services/authService'
import {
  getSecuritySettings,
  updateSecuritySettings,
  getActiveSessions,
  revokeSession,
  revokeAllSessions,
  getSecurityAudit,
} from '../../shared/services/securityService'

const tabs = [
  { id: 'password', label: 'Password Policy', icon: Key },
  { id: 'sessions', label: 'Active Sessions', icon: Users },
  { id: '2fa', label: 'Two-Factor Auth', icon: Smartphone },
  { id: 'audit', label: 'Security Audit', icon: Shield },
]

const initialSettings = {
  passwordPolicy: {
    minLength: 8,
    requireUppercase: true,
    requireLowercase: true,
    requireNumbers: true,
    requireSpecialChars: true,
    maxAgeDays: 90,
    preventReuseCount: 5,
  },
  sessionConfig: {
    maxConcurrentSessions: 10,
    idleTimeoutMinutes: 30,
    enforceSessionTimeout: true,
  },
  twoFactorConfig: {
    enforceForAll: false,
    allowedMethods: ['authenticator'],
  },
  loginSecurity: {
    maxFailedAttempts: 5,
    lockDurationMinutes: 15,
    cooldownBetweenAttempts: 0,
  },
}

const emptyTwoFaState = { step: 'idle', qrCode: '', secret: '', totpCode: '', loading: false, copied: false }
const numberInputClass = 'w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-gray-900 transition-colors focus:border-primary focus:ring-2 focus:ring-primary/50 dark:border-slate-700 dark:bg-slate-800 dark:text-white'

function formatDate(value) {
  if (!value) return 'Unknown'
  const date = new Date(value)
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return date.toLocaleDateString()
}

function getDeviceIcon(device) {
  if (/mobile|phone/i.test(device)) return Smartphone
  if (/tablet|ipad/i.test(device)) return Monitor
  return Laptop
}

function NumberField({ label, value, onChange, min, max, hint }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className={numberInputClass}
      />
      {hint && <span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">{hint}</span>}
    </label>
  )
}

function ToggleRow({ title, description, checked, onChange, disabled = false }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-slate-700 dark:bg-slate-800">
      <div>
        <p className="text-sm font-medium text-gray-900 dark:text-white">{title}</p>
        <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{description}</p>
      </div>
      <Toggle checked={checked} onChange={onChange} label={title} disabled={disabled} />
    </div>
  )
}

export default function Security() {
  const { user, setUserData } = useAuth()
  const location = useLocation()
  const [activeTab, setActiveTab] = useState(location.state?.tab || 'password')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [toast, setToast] = useState(null)
  const [settings, setSettings] = useState(initialSettings)
  const [sessions, setSessions] = useState([])
  const [sessionsLoading, setSessionsLoading] = useState(false)
  const [showRevokeAll, setShowRevokeAll] = useState(false)
  const [audit, setAudit] = useState(null)
  const [auditLoading, setAuditLoading] = useState(false)
  const [twoFaState, setTwoFaState] = useState(emptyTwoFaState)
  const [twoFactorGloballyDisabled, setTwoFactorGloballyDisabled] = useState(false)
  const [showDisableConfirm, setShowDisableConfirm] = useState(false)
  const [disablePassword, setDisablePassword] = useState('')
  const [disableCode, setDisableCode] = useState('')
  const [disableLoading, setDisableLoading] = useState(false)

  useEffect(() => {
    if (location.state?.tab) setActiveTab(location.state.tab)
  }, [location.state])

  const fetchSettings = useCallback(async () => {
    try {
      const response = await getSecuritySettings()
      if (response.success) {
        setSettings({
          passwordPolicy: { ...initialSettings.passwordPolicy, ...response.settings.passwordPolicy },
          sessionConfig: { ...initialSettings.sessionConfig, ...response.settings.sessionConfig },
          twoFactorConfig: { ...initialSettings.twoFactorConfig, ...response.settings.twoFactorConfig },
          loginSecurity: { ...initialSettings.loginSecurity, ...response.settings.loginSecurity },
        })
        setTwoFactorGloballyDisabled(Boolean(response.twoFactorGloballyDisabled))
      }
    } catch (error) {
      setToast({ message: error.response?.data?.message || 'Failed to load security settings.', type: 'error' })
    }
  }, [])

  const fetchSessions = useCallback(async () => {
    setSessionsLoading(true)
    try {
      const response = await getActiveSessions()
      if (response.success) setSessions(response.sessions)
    } catch (error) {
      setToast({ message: error.response?.data?.message || 'Failed to load sessions.', type: 'error' })
    } finally {
      setSessionsLoading(false)
    }
  }, [])

  const fetchAudit = useCallback(async () => {
    setAuditLoading(true)
    try {
      const response = await getSecurityAudit()
      if (response.success) setAudit(response.audit)
    } catch (error) {
      setToast({ message: error.response?.data?.message || 'Failed to load security audit.', type: 'error' })
    } finally {
      setAuditLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    getSecuritySettings()
      .then((response) => {
        if (cancelled || !response.success) return
        setSettings({
          passwordPolicy: { ...initialSettings.passwordPolicy, ...response.settings.passwordPolicy },
          sessionConfig: { ...initialSettings.sessionConfig, ...response.settings.sessionConfig },
          twoFactorConfig: { ...initialSettings.twoFactorConfig, ...response.settings.twoFactorConfig },
          loginSecurity: { ...initialSettings.loginSecurity, ...response.settings.loginSecurity },
        })
        setTwoFactorGloballyDisabled(Boolean(response.twoFactorGloballyDisabled))
      })
      .catch((error) => {
        if (!cancelled) setToast({ message: error.response?.data?.message || 'Failed to load security settings.', type: 'error' })
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (activeTab === 'sessions') fetchSessions()
    if (activeTab === 'audit') fetchAudit()
  }, [activeTab, fetchSessions, fetchAudit])

  function updateSection(section, field, value) {
    setSettings((previous) => ({
      ...previous,
      [section]: { ...previous[section], [field]: value },
    }))
    setDirty(true)
  }

  async function handleSave() {
    setSaving(true)
    try {
      const response = await updateSecuritySettings(settings)
      if (response.success) {
        setSettings(response.settings)
        setDirty(false)
        setToast({ message: 'Security settings saved and applied.', type: 'success' })
        if (activeTab === 'sessions') fetchSessions()
      }
    } catch (error) {
      setToast({ message: error.response?.data?.message || 'Failed to save security settings.', type: 'error' })
    } finally {
      setSaving(false)
    }
  }

  async function handleTwoFactorPolicy(enforceForAll) {
    setSaving(true)
    const nextConfig = { enforceForAll, allowedMethods: ['authenticator'] }
    setSettings((previous) => ({ ...previous, twoFactorConfig: nextConfig }))
    try {
      const response = await updateSecuritySettings({ twoFactorConfig: nextConfig })
      if (response.success) {
        setSettings((previous) => ({ ...previous, twoFactorConfig: response.settings.twoFactorConfig }))
        setToast({ message: enforceForAll ? '2FA is now required for all admin users.' : 'Mandatory 2FA policy updated.', type: 'success' })
      }
    } catch (error) {
      setToast({ message: error.response?.data?.message || 'Failed to update 2FA policy.', type: 'error' })
      fetchSettings()
    } finally {
      setSaving(false)
    }
  }

  async function handleRevokeSession(sessionId) {
    try {
      await revokeSession(sessionId)
      await fetchSessions()
      setToast({ message: 'Session revoked.', type: 'success' })
    } catch (error) {
      setToast({ message: error.response?.data?.message || 'Failed to revoke session.', type: 'error' })
    }
  }

  async function handleRevokeAll() {
    try {
      await revokeAllSessions()
      await fetchSessions()
      setShowRevokeAll(false)
      setToast({ message: 'All other sessions were revoked.', type: 'success' })
    } catch (error) {
      setToast({ message: error.response?.data?.message || 'Failed to revoke sessions.', type: 'error' })
    }
  }

  async function refreshCurrentUser() {
    const response = await getMe()
    if (response.success && response.user) setUserData(response.user)
  }

  async function handleSetup2FA() {
    setTwoFaState((previous) => ({ ...previous, loading: true, step: 'loading' }))
    try {
      const response = await setup2FA()
      if (response.success) {
        setTwoFaState((previous) => ({
          ...previous,
          loading: false,
          step: 'qr',
          qrCode: response.qrCode,
          secret: response.secret,
          totpCode: '',
        }))
      }
    } catch (error) {
      setTwoFaState(emptyTwoFaState)
      setToast({ message: error.response?.data?.message || 'Failed to initialize 2FA setup.', type: 'error' })
    }
  }

  async function handleVerify2FA() {
    if (!/^\d{6}$/.test(twoFaState.totpCode)) {
      setToast({ message: 'Enter the 6-digit code from your authenticator app.', type: 'error' })
      return
    }
    setTwoFaState((previous) => ({ ...previous, loading: true }))
    try {
      const response = await verify2FASetup(twoFaState.totpCode)
      if (response.user) setUserData(response.user)
      else await refreshCurrentUser()
      setTwoFaState(emptyTwoFaState)
      setToast({ message: 'Two-factor authentication enabled.', type: 'success' })
    } catch (error) {
      setTwoFaState((previous) => ({ ...previous, loading: false }))
      setToast({ message: error.response?.data?.message || 'Invalid authenticator code.', type: 'error' })
    }
  }

  async function handleDisable2FA() {
    if (!/^\d{6}$/.test(disableCode)) {
      setToast({ message: 'Enter the 6-digit code from your authenticator app.', type: 'error' })
      return
    }
    if (user?.hasPassword && !disablePassword) {
      setToast({ message: 'Enter your current password.', type: 'error' })
      return
    }
    setDisableLoading(true)
    try {
      await disable2FA({ currentPassword: disablePassword, totpCode: disableCode })
      await refreshCurrentUser()
      setShowDisableConfirm(false)
      setDisablePassword('')
      setDisableCode('')
      setToast({ message: 'Two-factor authentication disabled.', type: 'success' })
    } catch (error) {
      setToast({ message: error.response?.data?.message || 'Failed to disable 2FA.', type: 'error' })
    } finally {
      setDisableLoading(false)
    }
  }

  async function copySecret() {
    try {
      await navigator.clipboard.writeText(twoFaState.secret)
      setTwoFaState((previous) => ({ ...previous, copied: true }))
      setTimeout(() => setTwoFaState((previous) => ({ ...previous, copied: false })), 2000)
    } catch {
      setToast({ message: 'Could not copy the setup key.', type: 'error' })
    }
  }

  const saveButton = activeTab === 'password' ? (
    <button
      onClick={handleSave}
      disabled={saving || !dirty}
      className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white shadow-lg shadow-primary/25 transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
    >
      {saving ? <RefreshCw size={18} className="animate-spin" /> : <Save size={18} />}
      {saving ? 'Saving...' : 'Save Changes'}
    </button>
  ) : null

  return (
    <div>
      <PageHeader
        title="Security Settings"
        subtitle="Enforced password, session, and authenticator policies for the admin area."
        icon={Shield}
        actions={saveButton}
      />

      <div className="mb-6 flex gap-2 overflow-x-auto pb-2" role="tablist" aria-label="Security sections">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => setActiveTab(id)}
            className={`flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-medium transition-colors ${
              activeTab === id
                ? 'bg-primary text-white shadow-lg shadow-primary/25'
                : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-100 dark:border-slate-800 dark:bg-slate-900 dark:text-gray-400 dark:hover:bg-slate-800'
            }`}
          >
            <Icon size={18} />
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-20"><RefreshCw size={24} className="animate-spin text-primary" /></div>
      ) : (
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="space-y-6"
        >
          {activeTab === 'password' && (
            <>
              <SettingsCard
                title="Password Policy"
                description="Applied to profile changes and passwords created by administrators."
                icon={Key}
              >
                <div className="grid gap-6 md:grid-cols-3">
                  <NumberField label="Minimum Length" value={settings.passwordPolicy.minLength} min={8} max={128} onChange={(value) => updateSection('passwordPolicy', 'minLength', value)} />
                  <NumberField label="Maximum Age (days)" value={settings.passwordPolicy.maxAgeDays} min={0} max={365} hint="0 disables password expiration." onChange={(value) => updateSection('passwordPolicy', 'maxAgeDays', value)} />
                  <NumberField label="Prevent Reuse (passwords)" value={settings.passwordPolicy.preventReuseCount} min={0} max={24} hint="0 disables reuse checks." onChange={(value) => updateSection('passwordPolicy', 'preventReuseCount', value)} />
                </div>
                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  {[
                    ['requireUppercase', 'Require uppercase letters'],
                    ['requireLowercase', 'Require lowercase letters'],
                    ['requireNumbers', 'Require numbers'],
                    ['requireSpecialChars', 'Require special characters'],
                  ].map(([field, label]) => (
                    <ToggleRow
                      key={field}
                      title={label}
                      description="Validated by the server on every password change."
                      checked={settings.passwordPolicy[field]}
                      onChange={(value) => updateSection('passwordPolicy', field, value)}
                    />
                  ))}
                </div>
              </SettingsCard>

              <SettingsCard title="Login Security" description="Controls failed password and authenticator-code attempts." icon={Lock}>
                <div className="grid gap-6 md:grid-cols-3">
                  <NumberField label="Max Failed Attempts" value={settings.loginSecurity.maxFailedAttempts} min={3} max={20} onChange={(value) => updateSection('loginSecurity', 'maxFailedAttempts', value)} />
                  <NumberField label="Lock Duration (minutes)" value={settings.loginSecurity.lockDurationMinutes} min={5} max={1440} onChange={(value) => updateSection('loginSecurity', 'lockDurationMinutes', value)} />
                  <NumberField label="Attempt Cooldown (seconds)" value={settings.loginSecurity.cooldownBetweenAttempts} min={0} max={60} hint="Delay required after a failed attempt." onChange={(value) => updateSection('loginSecurity', 'cooldownBetweenAttempts', value)} />
                </div>
              </SettingsCard>

              <SettingsCard title="Session Policy" description="Limits refresh sessions and enforces inactivity expiry." icon={Users}>
                <div className="grid gap-6 md:grid-cols-2">
                  <NumberField label="Max Concurrent Sessions" value={settings.sessionConfig.maxConcurrentSessions} min={1} max={50} onChange={(value) => updateSection('sessionConfig', 'maxConcurrentSessions', value)} />
                  <NumberField label="Idle Timeout (minutes)" value={settings.sessionConfig.idleTimeoutMinutes} min={5} max={1440} onChange={(value) => updateSection('sessionConfig', 'idleTimeoutMinutes', value)} />
                </div>
                <div className="mt-6">
                  <ToggleRow
                    title="Enforce idle timeout"
                    description="Revoke inactive sessions and reject expired access tokens."
                    checked={settings.sessionConfig.enforceSessionTimeout}
                    onChange={(value) => updateSection('sessionConfig', 'enforceSessionTimeout', value)}
                  />
                </div>
              </SettingsCard>
            </>
          )}

          {activeTab === 'sessions' && (
            <SettingsCard
              title="Active Sessions"
              description="Each row is a refresh-token session. Revoked sessions cannot access the API."
              icon={Users}
              actions={(
                <>
                  <button onClick={fetchSessions} disabled={sessionsLoading} className="rounded-xl border border-gray-200 p-2.5 text-gray-600 hover:bg-gray-100 disabled:opacity-50 dark:border-slate-700 dark:text-gray-400 dark:hover:bg-slate-800" aria-label="Refresh sessions">
                    <RefreshCw size={18} className={sessionsLoading ? 'animate-spin' : ''} />
                  </button>
                  <button onClick={() => setShowRevokeAll(true)} disabled={!sessions.some((session) => !session.isCurrent)} className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-100 disabled:opacity-40 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400">
                    <LogOut size={16} /> Revoke All Others
                  </button>
                </>
              )}
            >
              {sessionsLoading ? (
                <div className="flex justify-center py-12"><RefreshCw size={20} className="animate-spin text-primary" /></div>
              ) : sessions.length === 0 ? (
                <div className="py-12 text-center text-sm text-gray-500 dark:text-gray-400">No active sessions found.</div>
              ) : (
                <div className="space-y-3">
                  {sessions.map((session) => {
                    const DeviceIcon = getDeviceIcon(session.device)
                    return (
                      <div key={session.id} className={`flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${session.isCurrent ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-900/10' : 'border-gray-200 bg-gray-50 dark:border-slate-700 dark:bg-slate-800'}`}>
                        <div className="flex items-center gap-3">
                          <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${session.isCurrent ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30' : 'bg-gray-200 text-gray-500 dark:bg-slate-700 dark:text-gray-400'}`}>
                            <DeviceIcon size={20} />
                          </div>
                          <div>
                            <p className="text-sm font-medium text-gray-900 dark:text-white">
                              {session.device} · {session.browser}
                              {session.isCurrent && <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">Current</span>}
                            </p>
                            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                              {session.os} · {session.ipAddress} · Active {formatDate(session.lastActiveAt)}
                            </p>
                          </div>
                        </div>
                        {!session.isCurrent && (
                          <button onClick={() => handleRevokeSession(session.id)} className="self-start text-sm font-medium text-red-500 hover:text-red-700 dark:text-red-400">Revoke</button>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </SettingsCard>
          )}

          {activeTab === '2fa' && (
            <>
              <SettingsCard title="Two-Factor Authentication" description="Protect your account with a time-based authenticator code." icon={Smartphone}>
                {twoFactorGloballyDisabled && (
                  <div className="mb-6 flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800 dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-300">
                    <AlertTriangle size={18} className="mt-0.5 shrink-0" />
                    <p>Two-factor authentication is currently disabled globally. Sign-in via email/password and Google will proceed directly without a 2FA prompt.</p>
                  </div>
                )}

                {user?.twoFactorSetupRequired && !twoFactorGloballyDisabled && (
                  <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
                    <AlertTriangle size={18} className="mt-0.5 shrink-0" />
                    <p>Your security policy requires 2FA. Complete setup to regain access to the rest of the admin area.</p>
                  </div>
                )}

                <div className={`flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${user?.twoFactorEnabled ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-900/10' : 'border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-900/10'}`}>
                  <div className="flex items-center gap-3">
                    <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${user?.twoFactorEnabled ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30' : 'bg-amber-100 text-amber-600 dark:bg-amber-900/30'}`}>
                      {user?.twoFactorEnabled ? <CheckCircle size={20} /> : <AlertTriangle size={20} />}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-gray-900 dark:text-white">{user?.twoFactorEnabled ? 'Authenticator protection is active' : 'Authenticator protection is not active'}</p>
                      <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{user?.twoFactorEnabled ? 'A new code is required after password or Google sign-in.' : 'Add a second verification step before leaving this page.'}</p>
                    </div>
                  </div>
                  <span className={`self-start rounded-full px-2.5 py-1 text-xs font-medium ${user?.twoFactorEnabled ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'}`}>
                    {user?.twoFactorEnabled ? 'Active' : 'Inactive'}
                  </span>
                </div>

                {!user?.twoFactorEnabled && twoFaState.step === 'idle' && (
                  <div className="mt-6 rounded-xl border border-gray-200 bg-gray-50 p-6 text-center dark:border-slate-700 dark:bg-slate-800">
                    <Smartphone size={36} className="mx-auto mb-3 text-gray-400" />
                    <p className="mb-4 text-sm text-gray-600 dark:text-gray-300">
                      {twoFactorGloballyDisabled
                        ? '2FA setup is paused while two-factor authentication is disabled.'
                        : 'Use Google Authenticator, Authy, 1Password, or another TOTP app.'}
                    </p>
                    <button
                      onClick={handleSetup2FA}
                      disabled={twoFactorGloballyDisabled}
                      className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Smartphone size={16} /> Start 2FA Setup
                    </button>
                  </div>
                )}

                {twoFaState.step === 'loading' && <div className="flex justify-center py-12"><RefreshCw size={24} className="animate-spin text-primary" /></div>}

                {twoFaState.step === 'qr' && (
                  <div className="mt-6 space-y-6">
                    <div className="rounded-xl border border-blue-200 bg-blue-50 p-6 dark:border-blue-800 dark:bg-blue-900/10">
                      <h3 className="mb-2 text-sm font-semibold text-blue-800 dark:text-blue-300">1. Scan the QR code</h3>
                      <p className="mb-4 text-xs text-blue-600 dark:text-blue-400">Add this account to your authenticator app.</p>
                      <div className="flex flex-col items-center gap-4">
                        <div className="rounded-xl bg-white p-3 shadow-md"><img src={twoFaState.qrCode} alt="Two-factor authentication QR code" className="h-48 w-48" /></div>
                        <div className="flex w-full max-w-sm items-center gap-2">
                          <code className="min-w-0 flex-1 select-all break-all rounded-lg border border-gray-200 bg-gray-100 px-3 py-2 text-center font-mono text-sm dark:border-slate-700 dark:bg-slate-800">{twoFaState.secret}</code>
                          <button onClick={copySecret} className="rounded-lg border border-gray-200 p-2 hover:bg-gray-100 dark:border-slate-700 dark:hover:bg-slate-800" aria-label="Copy setup key">
                            {twoFaState.copied ? <Check size={16} className="text-emerald-500" /> : <Copy size={16} />}
                          </button>
                        </div>
                      </div>
                    </div>
                    <div className="rounded-xl border border-gray-200 bg-gray-50 p-6 dark:border-slate-700 dark:bg-slate-800">
                      <h3 className="mb-2 text-sm font-semibold text-gray-900 dark:text-white">2. Verify the code</h3>
                      <p className="mb-4 text-xs text-gray-500 dark:text-gray-400">Enter the current 6-digit code to activate 2FA.</p>
                      <div className="flex flex-col gap-3 sm:flex-row">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={twoFaState.totpCode}
                          onChange={(event) => setTwoFaState((previous) => ({ ...previous, totpCode: event.target.value.replace(/\D/g, '') }))}
                          className="flex-1 rounded-xl border border-gray-200 bg-white px-4 py-3 text-center font-mono text-2xl tracking-[0.4em] focus:border-primary focus:ring-2 focus:ring-primary/50 dark:border-slate-700 dark:bg-slate-900"
                          placeholder="000000"
                          autoFocus
                        />
                        <button onClick={handleVerify2FA} disabled={twoFaState.loading || twoFaState.totpCode.length !== 6} className="rounded-xl bg-emerald-600 px-6 py-3 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
                          {twoFaState.loading ? <RefreshCw size={16} className="animate-spin" /> : 'Verify & Enable'}
                        </button>
                      </div>
                      <button onClick={() => setTwoFaState(emptyTwoFaState)} className="mt-4 text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400">Cancel setup</button>
                    </div>
                  </div>
                )}

                {user?.twoFactorEnabled && (
                  <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5 dark:border-red-800 dark:bg-red-900/10">
                    <h3 className="text-sm font-semibold text-red-800 dark:text-red-300">Disable two-factor authentication</h3>
                    <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                      {settings.twoFactorConfig.enforceForAll ? 'Disabled by policy. An administrator must first turn off mandatory 2FA.' : 'Reauthentication with your password and authenticator code is required.'}
                    </p>
                    <button onClick={() => setShowDisableConfirm(true)} disabled={settings.twoFactorConfig.enforceForAll} className="mt-4 rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-red-900/20 dark:text-red-400">
                      Disable 2FA
                    </button>
                  </div>
                )}
              </SettingsCard>

              <SettingsCard title="2FA Policy" description="Mandatory 2FA is enforced by the API for every admin account." icon={Shield}>
                <ToggleRow
                  title="Require 2FA for all admin users"
                  description="Accounts without 2FA are restricted to setup until verification is complete."
                  checked={twoFactorGloballyDisabled ? false : settings.twoFactorConfig.enforceForAll}
                  onChange={handleTwoFactorPolicy}
                  disabled={saving || twoFactorGloballyDisabled}
                />
                <div className="mt-4 rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-slate-700 dark:bg-slate-800">
                  <p className="text-sm font-medium text-gray-900 dark:text-white">Allowed method: Authenticator app (TOTP)</p>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">SMS is not offered because no SMS delivery provider is configured.</p>
                </div>
              </SettingsCard>
            </>
          )}

          {activeTab === 'audit' && (
            <SettingsCard
              title="Security Audit"
              description="Live posture checks from the enforced security configuration."
              icon={Shield}
              actions={(
                <button onClick={fetchAudit} disabled={auditLoading} className="flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 disabled:opacity-50 dark:border-slate-700 dark:text-gray-400 dark:hover:bg-slate-800">
                  <RefreshCw size={16} className={auditLoading ? 'animate-spin' : ''} /> Refresh
                </button>
              )}
            >
              {auditLoading ? (
                <div className="flex justify-center py-12"><RefreshCw size={20} className="animate-spin text-primary" /></div>
              ) : audit ? (
                <>
                  <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
                    {[
                      ['Security Score', `${audit.summary.score}/${audit.summary.total}`, 'text-primary'],
                      ['Users with 2FA', `${audit.summary.usersWith2FA}/${audit.summary.totalUsers}`, 'text-blue-500'],
                      ['Expired Passwords', audit.summary.expiredPasswords, 'text-amber-500'],
                      ['Failed Logins (24h)', audit.summary.recentFailures, 'text-red-500'],
                    ].map(([label, value, color]) => (
                      <div key={label} className="rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-slate-700 dark:bg-slate-800">
                        <p className="text-xs text-gray-500 dark:text-gray-400">{label}</p>
                        <p className={`mt-1 text-2xl font-bold ${color}`}>{value}</p>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-3">
                    {audit.checks.map((check) => (
                      <div key={check.id} className="flex items-center justify-between gap-4 rounded-xl border border-gray-200 bg-gray-50 p-3 dark:border-slate-700 dark:bg-slate-800">
                        <div>
                          <p className="text-sm font-medium text-gray-700 dark:text-gray-300">{check.label}</p>
                          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{check.detail}</p>
                        </div>
                        {check.status === 'pass' ? (
                          <span className="flex shrink-0 items-center gap-1.5 text-sm text-emerald-600 dark:text-emerald-400"><CheckCircle size={16} /> Pass</span>
                        ) : check.status === 'warn' ? (
                          <span className="flex shrink-0 items-center gap-1.5 text-sm text-amber-600 dark:text-amber-400"><AlertTriangle size={16} /> Warn</span>
                        ) : (
                          <span className="flex shrink-0 items-center gap-1.5 text-sm text-red-600 dark:text-red-400"><XCircle size={16} /> Fail</span>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="py-12 text-center text-sm text-gray-500 dark:text-gray-400">Refresh to run the security audit.</div>
              )}
            </SettingsCard>
          )}
        </motion.div>
      )}

      <ConfirmModal
        open={showRevokeAll}
        title="Revoke all other sessions?"
        message="Other devices will need to sign in again. This session will remain active."
        confirmText="Revoke All Others"
        onConfirm={handleRevokeAll}
        onCancel={() => setShowRevokeAll(false)}
      />

      <ConfirmModal
        open={showDisableConfirm}
        title="Disable two-factor authentication?"
        message="Confirm your identity to remove the extra verification step from this account."
        confirmText="Disable 2FA"
        loading={disableLoading}
        onConfirm={handleDisable2FA}
        onCancel={() => { setShowDisableConfirm(false); setDisablePassword(''); setDisableCode('') }}
      >
        <div className="mb-6 space-y-4">
          {user?.hasPassword && (
            <PasswordInput label="Current Password" value={disablePassword} onChange={setDisablePassword} disabled={disableLoading} required />
          )}
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">Authenticator Code</span>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={disableCode}
              onChange={(event) => setDisableCode(event.target.value.replace(/\D/g, ''))}
              disabled={disableLoading}
              className="w-full rounded-xl border border-gray-300 bg-white px-4 py-3 text-center font-mono text-xl tracking-[0.35em] focus:border-primary focus:ring-2 focus:ring-primary/50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800"
              placeholder="000000"
              required
            />
          </label>
        </div>
      </ConfirmModal>

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  )
}
