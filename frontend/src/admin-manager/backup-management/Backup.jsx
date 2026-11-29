import { useState, useEffect, useRef, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Plus, Upload, Download, RotateCcw, Trash2,
  HardDrive, Database, AlertTriangle, X, RefreshCw,
  Clock, Cloud, Save, ShieldCheck, CheckCircle2,
  FileJson, Layers, Server, Sparkles,
} from 'lucide-react'
import PageHeader from '../shared/PageHeader'
import ConfirmModal from '../shared/ConfirmModal'
import Toast from '../shared/Toast'
import {
  listBackups, createBackup, triggerBackup,
  deleteBackup, uploadBackup, restoreBackup, downloadBackup,
} from '../../shared/services/backupService'
import { getSystemConfig, updateSystemConfig } from '../../shared/services/systemConfigService'
import { useSocket } from '../../shared/context/SocketContext'

const TYPE_STYLES = {
  manual: 'bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800',
  uploaded: 'bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-400 border-purple-200 dark:border-purple-800',
  auto: 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800',
}

const SUMMARY_LABELS = {
  projects: 'Projects',
  skills: 'Skills',
  categories: 'Categories',
  certificates: 'Certificates',
  certificateSettings: 'Cert Settings',
  experiences: 'Experience',
  testimonials: 'Testimonials',
  cvContent: 'CV Content',
  messages: 'Messages',
  homeContent: 'Home Page',
  aboutContent: 'About Page',
  contactContent: 'Contact Info',
  footerContent: 'Footer Info',
  settings: 'Site Settings',
  siteSettings: 'Theme Config',
  customPages: 'Custom Pages',
  navigation: 'Navigation',
  navbarSettings: 'Navbar Config',
  media: 'Media Library',
  securitySettings: 'Security',
  systemConfig: 'System Config',
}

const FREQUENCY_OPTIONS = [
  { value: 'disabled', label: 'Disabled (Manual Only)' },
  { value: 'every_12_hours', label: 'Every 12 Hours' },
  { value: 'daily_midnight', label: 'Daily at Midnight' },
  { value: 'weekly_sunday', label: 'Weekly on Sunday' },
]

function fmtBytes(bytes) {
  if (!bytes || bytes === 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1048576).toFixed(1)} MB`
}

export default function Backup() {
  const fileRef = useRef(null)
  const [backups, setBackups] = useState([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [toast, setToast] = useState(null)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const [restoreTarget, setRestoreTarget] = useState(null)
  const [restoreAck, setRestoreAck] = useState(false)
  const [restoring, setRestoring] = useState(false)

  const [schedule, setSchedule] = useState({
    frequency: 'disabled',
    retention: 7,
    cloudUpload: { enabled: false, provider: 's3', bucket: '', region: '', accessKeyId: '', secretAccessKey: '', endpoint: '' },
  })
  const [scheduleLoading, setScheduleLoading] = useState(true)
  const [savingSchedule, setSavingSchedule] = useState(false)
  const [triggeringNow, setTriggeringNow] = useState(false)
  const { on } = useSocket()

  const loadBackups = useCallback(async () => {
    setLoading(true)
    try {
      const data = await listBackups()
      setBackups(Array.isArray(data?.backups) ? data.backups : [])
    } catch {
      setToast({ message: 'Failed to load backups list', type: 'error' })
    } finally {
      setLoading(false)
    }
  }, [])

  const loadSchedule = useCallback(async () => {
    setScheduleLoading(true)
    try {
      const res = await getSystemConfig()
      if (res.success && res.config?.backupSchedule) {
        setSchedule((prev) => ({ ...prev, ...res.config.backupSchedule }))
      }
    } catch {
      // non-critical
    } finally {
      setScheduleLoading(false)
    }
  }, [])

  useEffect(() => {
    loadBackups()
    loadSchedule()
  }, [loadBackups, loadSchedule])

  useEffect(() => {
    const cleanup = on('backup:restored', loadBackups)
    return cleanup
  }, [on, loadBackups])

  const handleCreate = async () => {
    setCreating(true)
    try {
      const res = await createBackup()
      if (res && res.success) {
        const name = res.filename || res.backup?.name || 'New Backup'
        const size = res.fileSize || res.backup?.fileSize
        setToast({ message: `Backup created: ${name} (${fmtBytes(size)})`, type: 'success' })
        await loadBackups()
      } else {
        throw new Error(res?.message || 'Failed to create backup')
      }
    } catch (err) {
      setToast({ message: err?.response?.data?.message || err?.message || 'Failed to create backup', type: 'error' })
    } finally {
      setCreating(false)
    }
  }

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const { backup } = await uploadBackup(file)
      setToast({ message: 'Backup file uploaded and verified successfully!', type: 'success' })
      await loadBackups()
      setRestoreTarget(backup)
      setRestoreAck(false)
    } catch (err) {
      setToast({
        message: err.response?.data?.message || err.message || 'Failed to upload backup JSON file',
        type: 'error',
      })
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const handleDownload = async (backup) => {
    if (!backup) return
    try {
      const blob = await downloadBackup(backup._id)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      const safeName = (backup.name || 'portfolio_backup').replace(/[^a-zA-Z0-9_\-]/g, '_')
      a.download = `${safeName}.json`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      setToast({ message: 'Backup downloaded successfully', type: 'success' })
    } catch {
      setToast({ message: 'Failed to download backup file', type: 'error' })
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteBackup(deleteTarget._id)
      setToast({ message: 'Backup deleted successfully', type: 'success' })
      setDeleteTarget(null)
      await loadBackups()
    } catch {
      setToast({ message: 'Failed to delete backup', type: 'error' })
    } finally {
      setDeleting(false)
    }
  }

  const handleRestore = async () => {
    if (!restoreTarget || !restoreAck) return
    setRestoring(true)
    try {
      const res = await restoreBackup(restoreTarget._id)
      setToast({
        message: res.message || 'Backup restored successfully! All data and live site updated.',
        type: 'success',
      })
      setRestoreTarget(null)
      setRestoreAck(false)
      await loadBackups()
    } catch (err) {
      setToast({ message: err?.response?.data?.message || 'Failed to restore backup', type: 'error' })
    } finally {
      setRestoring(false)
    }
  }

  const handleSaveSchedule = async () => {
    setSavingSchedule(true)
    try {
      const res = await updateSystemConfig({ backupSchedule: schedule })
      if (res.success) {
        setToast({ message: 'Backup schedule configuration saved!', type: 'success' })
      }
    } catch {
      setToast({ message: 'Failed to save backup schedule', type: 'error' })
    } finally {
      setSavingSchedule(false)
    }
  }

  const handleTriggerNow = async () => {
    setTriggeringNow(true)
    try {
      await triggerBackup()
      setToast({ message: 'Manual backup triggered and created!', type: 'success' })
      await loadBackups()
    } catch {
      setToast({ message: 'Failed to trigger backup', type: 'error' })
    } finally {
      setTriggeringNow(false)
    }
  }

  const scheduleActive = schedule.frequency !== 'disabled'
  const totalBackups = backups.length
  const manualCount = backups.filter((b) => b.type === 'manual').length
  const autoCount = backups.filter((b) => b.type === 'auto').length
  const totalStorage = backups.reduce((acc, b) => acc + (b.fileSize || 0), 0)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Backup & Restore"
        subtitle="Create real snapshots of your entire database, upload/download JSON backups, and restore seamlessly."
        actions={
          <div className="flex items-center gap-2">
            <button
              onClick={handleCreate}
              disabled={creating}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {creating ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Creating...
                </>
              ) : (
                <>
                  <Plus size={16} />
                  Create Backup
                </>
              )}
            </button>
            <button
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer"
            >
              {uploading ? (
                <div className="w-4 h-4 border-2 border-slate-400/30 border-t-slate-400 rounded-full animate-spin" />
              ) : (
                <Upload size={16} />
              )}
              Upload Backup
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,.ups"
              className="hidden"
              onChange={handleFileChange}
            />
          </div>
        }
      />

      {/* Stats Counter Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: 'Total Backups', value: totalBackups, icon: Database, color: 'text-indigo-600 dark:text-indigo-400', bg: 'bg-indigo-50 dark:bg-indigo-500/10' },
          { label: 'Manual Snapshots', value: manualCount, icon: HardDrive, color: 'text-blue-600 dark:text-blue-400', bg: 'bg-blue-50 dark:bg-blue-500/10' },
          { label: 'Auto Restore Points', value: autoCount, icon: RotateCcw, color: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-50 dark:bg-amber-500/10' },
          { label: 'Storage Used', value: fmtBytes(totalStorage), icon: Server, color: 'text-purple-600 dark:text-purple-400', bg: 'bg-purple-50 dark:bg-purple-500/10' },
        ].map(({ label, value, icon: Icon, color, bg }) => (
          <div key={label} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
            <div className="flex items-center gap-3">
              <div className={`w-9 h-9 rounded-xl ${bg} flex items-center justify-center shrink-0`}>
                <Icon size={18} className={color} />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{label}</p>
                <p className="text-xl font-bold text-slate-900 dark:text-white truncate">{value}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Schedule Configuration Card */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center shrink-0">
              <Clock size={20} className="text-indigo-600 dark:text-indigo-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Automated Schedule & Retention</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {scheduleActive
                  ? 'Scheduled background cron backups are currently enabled.'
                  : 'Automatic background backups are currently disabled.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleTriggerNow}
              disabled={triggeringNow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {triggeringNow ? <RefreshCw size={13} className="animate-spin" /> : <Sparkles size={13} className="text-indigo-500" />}
              <span>Trigger Now</span>
            </button>
            <div className={`px-2.5 py-1 rounded-full text-xs font-semibold flex items-center gap-1.5 ${
              scheduleActive
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
            }`}>
              <span className={`w-2 h-2 rounded-full ${scheduleActive ? 'bg-emerald-500' : 'bg-slate-400'}`} />
              <span>{scheduleActive ? 'Active' : 'Disabled'}</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Backup Frequency
            </label>
            <select
              value={schedule.frequency}
              onChange={(e) => setSchedule((prev) => ({ ...prev, frequency: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            >
              {FREQUENCY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Auto Retention Count
            </label>
            <input
              type="number"
              min={1}
              max={60}
              value={schedule.retention || 7}
              onChange={(e) => setSchedule((prev) => ({ ...prev, retention: parseInt(e.target.value, 10) || 7 }))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              placeholder="7 backups retained"
            />
          </div>

          <div className="flex items-end">
            <button
              onClick={handleSaveSchedule}
              disabled={savingSchedule}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {savingSchedule ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
              <span>Save Schedule</span>
            </button>
          </div>
        </div>

        {/* Optional Cloud Storage Accordion */}
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
          <label className="flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={schedule.cloudUpload?.enabled || false}
              onChange={(e) => setSchedule((prev) => ({
                ...prev,
                cloudUpload: { ...(prev.cloudUpload || {}), enabled: e.target.checked },
              }))}
              className="rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
            />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Cloud size={14} className="text-indigo-500" />
              Enable S3 / Cloud Bucket Mirroring
            </span>
          </label>

          {schedule.cloudUpload?.enabled && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 mt-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Bucket</label>
                <input
                  type="text"
                  value={schedule.cloudUpload.bucket || ''}
                  onChange={(e) => setSchedule((p) => ({ ...p, cloudUpload: { ...p.cloudUpload, bucket: e.target.value } }))}
                  placeholder="my-portfolio-backups"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Region</label>
                <input
                  type="text"
                  value={schedule.cloudUpload.region || ''}
                  onChange={(e) => setSchedule((p) => ({ ...p, cloudUpload: { ...p.cloudUpload, region: e.target.value } }))}
                  placeholder="us-east-1"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Access Key ID</label>
                <input
                  type="text"
                  value={schedule.cloudUpload.accessKeyId || ''}
                  onChange={(e) => setSchedule((p) => ({ ...p, cloudUpload: { ...p.cloudUpload, accessKeyId: e.target.value } }))}
                  placeholder="AKIA..."
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">Secret Key</label>
                <input
                  type="password"
                  value={schedule.cloudUpload.secretAccessKey || ''}
                  onChange={(e) => setSchedule((p) => ({ ...p, cloudUpload: { ...p.cloudUpload, secretAccessKey: e.target.value } }))}
                  placeholder="••••••••"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs bg-white dark:bg-slate-900"
                />
              </div>
            </div>
          )}
        </div>
      </motion.div>

      {/* Backup Snapshots Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-900 dark:text-white text-base">Available Database Snapshots</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Click Restore on any snapshot to safely rollback or recover your full portfolio content.
            </p>
          </div>
          <button
            onClick={loadBackups}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
            title="Refresh List"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-8 h-8 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
          </div>
        ) : backups.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center px-4">
            <HardDrive size={44} className="text-slate-300 dark:text-slate-700 mb-3" />
            <h4 className="text-base font-bold text-slate-900 dark:text-white mb-1">No Snapshots Yet</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mb-4">
              Click &quot;Create Backup&quot; to generate your first full database snapshot with all projects, experience, certificates, and settings.
            </p>
            <button
              onClick={handleCreate}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
            >
              <Plus size={14} /> Create First Backup
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3.5">Backup Name</th>
                  <th className="px-4 py-3.5">Type</th>
                  <th className="px-4 py-3.5">Created</th>
                  <th className="px-4 py-3.5">Size</th>
                  <th className="px-4 py-3.5">Content Scope</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {backups.map((b) => (
                  <tr key={b._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-5 py-4 font-semibold text-slate-900 dark:text-white max-w-[220px]">
                      <div className="flex items-center gap-2.5 truncate">
                        <FileJson size={16} className="text-indigo-500 shrink-0" />
                        <span className="truncate" title={b.name}>{b.name || 'Unnamed Snapshot'}</span>
                      </div>
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${TYPE_STYLES[b.type] || TYPE_STYLES.manual}`}>
                        {b.type === 'manual' ? 'Manual' : b.type === 'uploaded' ? 'Uploaded' : 'Auto Restore Point'}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {b.createdAt ? new Date(b.createdAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                    </td>
                    <td className="px-4 py-4 text-xs font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {fmtBytes(b.fileSize)}
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex flex-wrap gap-1 max-w-md">
                        {Object.entries(b.summary || {}).map(([key, count]) =>
                          count > 0 ? (
                            <span
                              key={key}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-300 font-medium"
                              title={`${count} ${SUMMARY_LABELS[key] || key}`}
                            >
                              <span>{SUMMARY_LABELS[key] || key}:</span>
                              <span className="font-bold text-indigo-600 dark:text-indigo-400">{count}</span>
                            </span>
                          ) : null
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => handleDownload(b)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition-colors cursor-pointer"
                          title="Download JSON Snapshot"
                        >
                          <Download size={15} />
                        </button>
                        <button
                          onClick={() => { setRestoreTarget(b); setRestoreAck(false) }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-500/10 transition-colors cursor-pointer"
                          title="Restore Entire Database to this Snapshot"
                        >
                          <RotateCcw size={15} />
                        </button>
                        <button
                          onClick={() => setDeleteTarget(b)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors cursor-pointer"
                          title="Delete Snapshot"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Comprehensive Real Restore Modal */}
      <AnimatePresence>
        {restoreTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 16 }}
              className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            >
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/40 flex items-center justify-center text-amber-600 dark:text-amber-400">
                    <RotateCcw size={18} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">Confirm Real Database Restore</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{restoreTarget.name}</p>
                  </div>
                </div>
                <button
                  onClick={() => !restoring && setRestoreTarget(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
                {/* Automatic Restore Point Guarantee */}
                <div className="flex gap-3 p-3.5 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 text-xs leading-relaxed text-blue-800 dark:text-blue-300">
                  <ShieldCheck size={18} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Zero Data-Loss Safety Guarantee</p>
                    <p className="mt-0.5 text-blue-700 dark:text-blue-300">
                      An automatic restore point of your current live database will be created before restoring. You can roll back anytime.
                    </p>
                  </div>
                </div>

                {/* Items to be Restored Breakdown */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-2.5 flex items-center gap-1.5">
                    <Layers size={14} className="text-indigo-500" />
                    Collections in this Snapshot
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {Object.entries(restoreTarget.summary || {}).map(([key, count]) => (
                      <div
                        key={key}
                        className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800"
                      >
                        <span className="text-xs font-medium text-slate-600 dark:text-slate-400 truncate mr-2">
                          {SUMMARY_LABELS[key] || key}
                        </span>
                        <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                          {count}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Warning Card */}
                <div className="flex gap-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
                  <AlertTriangle size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Overwriting Existing Content</p>
                    <p className="mt-0.5">
                      This restore operation will wipe current records in the restored collections and repopulate them with this snapshot&apos;s data. All live sockets will emit real-time refresh signals across the app.
                    </p>
                  </div>
                </div>

                {/* Confirmation Checkbox */}
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={restoreAck}
                    onChange={(e) => setRestoreAck(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300 leading-normal">
                    I understand this will restore my database to this snapshot. Proceed with auto-restore point and data replacement.
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
                <button
                  onClick={() => setRestoreTarget(null)}
                  disabled={restoring}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleRestore}
                  disabled={!restoreAck || restoring}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 transition-colors disabled:opacity-50 cursor-pointer shadow-sm"
                >
                  {restoring ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Restoring Database...</span>
                    </>
                  ) : (
                    <>
                      <RotateCcw size={14} />
                      <span>Execute Full Restore</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Snapshot"
        message={`Are you sure you want to delete "${deleteTarget?.name}"? This action cannot be undone.`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
        loading={deleting}
      />

      {toast && (
        <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />
      )}
    </div>
  )
}
