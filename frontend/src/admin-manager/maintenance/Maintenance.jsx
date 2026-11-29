import { useState, useEffect, useMemo, useCallback } from 'react'
import { motion } from 'framer-motion'
import {
  HeartPulse, HardDrive, Database, TableProperties, FileWarning, RefreshCw,
  CheckCircle2, AlertTriangle, ExternalLink, ShieldCheck, Server,
  Layers, Trash2, Eye, Search, Clock, Activity, FileCode,
} from 'lucide-react'
import PageHeader from '../shared/PageHeader'
import ConfirmModal from '../shared/ConfirmModal'
import Toast from '../shared/Toast'
import { getMediaUrl } from '../../shared/services/api'
import {
  getHealth, getStorage, getCollections, getIndexes, getOrphanFiles,
  deleteOrphanFile, cleanAllOrphanFiles,
} from '../../shared/services/maintenanceService'

const tabs = [
  { id: 'health', label: 'Health Check', icon: HeartPulse },
  { id: 'storage', label: 'Storage Usage', icon: HardDrive },
  { id: 'collections', label: 'Collection Stats', icon: Database },
  { id: 'indexes', label: 'Index Status', icon: TableProperties },
  { id: 'orphan', label: 'Orphan Files', icon: FileWarning },
]

const healthTones = {
  healthy: {
    banner: 'from-emerald-500/10 via-teal-500/10 to-indigo-500/10 border-emerald-500/20',
    icon: 'bg-emerald-500/20 text-emerald-500',
    badge: 'bg-emerald-500 text-white',
    dot: 'bg-emerald-500',
    text: 'text-emerald-600 dark:text-emerald-400',
  },
  degraded: {
    banner: 'from-amber-500/10 via-orange-500/10 to-indigo-500/10 border-amber-500/30',
    icon: 'bg-amber-500/20 text-amber-500',
    badge: 'bg-amber-500 text-white',
    dot: 'bg-amber-500',
    text: 'text-amber-600 dark:text-amber-400',
  },
  unhealthy: {
    banner: 'from-red-500/10 via-rose-500/10 to-indigo-500/10 border-red-500/30',
    icon: 'bg-red-500/20 text-red-500',
    badge: 'bg-red-500 text-white',
    dot: 'bg-red-500',
    text: 'text-red-600 dark:text-red-400',
  },
}

function providerLabel(provider) {
  return { local: 'Local filesystem', minio: 'MinIO object storage', cloudinary: 'Cloudinary' }[provider] || provider || 'Unknown'
}

export default function Maintenance() {
  const [activeTab, setActiveTab] = useState('health')
  const [loading, setLoading] = useState(false)
  const [actionLoading, setActionLoading] = useState(false)
  const [health, setHealth] = useState(null)
  const [storage, setStorage] = useState(null)
  const [collections, setCollections] = useState([])
  const [indexData, setIndexData] = useState([])
  const [orphanData, setOrphanData] = useState({
    orphanFiles: [], totalCount: 0, totalSizeFormatted: '0 B',
    totalDiskFiles: 0, totalReferencedFiles: 0, provider: '', scannedAt: null,
  })
  const [toast, setToast] = useState(null)

  // Filters
  const [collectionSearch, setCollectionSearch] = useState('')
  const [indexSearch, setIndexSearch] = useState('')

  // Confirmation Modals
  const [confirmCleanAll, setConfirmCleanAll] = useState(false)
  const [fileToDelete, setFileToDelete] = useState(null)

  const fetchData = useCallback(async (tab) => {
    setLoading(true)
    try {
      if (tab === 'health') {
        const r = await getHealth()
        setHealth(r.health)
      } else if (tab === 'storage') {
        const r = await getStorage()
        setStorage(r.storage)
      } else if (tab === 'collections') {
        const r = await getCollections()
        setCollections(r.collections || [])
      } else if (tab === 'indexes') {
        const r = await getIndexes()
        setIndexData(r.collections || [])
      } else if (tab === 'orphan') {
        const r = await getOrphanFiles()
        setOrphanData({
          orphanFiles: r.orphanFiles || [],
          totalCount: r.totalCount || 0,
          totalSizeFormatted: r.totalSizeFormatted || '0 B',
          totalDiskFiles: r.totalDiskFiles || 0,
          totalReferencedFiles: r.totalReferencedFiles || 0,
          provider: r.provider || '',
          scannedAt: r.scannedAt || null,
        })
      }
    } catch (err) {
      setToast({ message: 'Failed to retrieve diagnostic data: ' + (err.message || 'Error'), type: 'error' })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchData(activeTab)
  }, [activeTab, fetchData])

  const handleDeleteSingleFile = async () => {
    if (!fileToDelete) return
    setActionLoading(true)
    try {
      const res = await deleteOrphanFile(fileToDelete.key)
      setToast({ message: res.message || `Deleted ${fileToDelete.name}`, type: 'success' })
      setFileToDelete(null)
      fetchData('orphan')
    } catch (err) {
      setToast({ message: err.response?.data?.message || 'Failed to delete orphan file', type: 'error' })
    } finally {
      setActionLoading(false)
    }
  }

  const handleCleanAllFiles = async () => {
    setActionLoading(true)
    try {
      const res = await cleanAllOrphanFiles()
      setToast({ message: res.message || 'Cleaned all orphan files', type: 'success' })
      setConfirmCleanAll(false)
      fetchData('orphan')
    } catch (err) {
      setToast({ message: err.response?.data?.message || 'Failed to clean orphan files', type: 'error' })
    } finally {
      setActionLoading(false)
    }
  }

  const filteredCollections = useMemo(() => {
    if (!collectionSearch.trim()) return collections
    const q = collectionSearch.toLowerCase()
    return collections.filter((c) => c.name.toLowerCase().includes(q))
  }, [collections, collectionSearch])

  const filteredIndexes = useMemo(() => {
    if (!indexSearch.trim()) return indexData
    const q = indexSearch.toLowerCase()
    return indexData.filter((col) =>
      col.collection.toLowerCase().includes(q) ||
      col.indexes.some((idx) => idx.name.toLowerCase().includes(q) || idx.key.toLowerCase().includes(q)),
    )
  }, [indexData, indexSearch])

  const tone = healthTones[health?.status] || healthTones.unhealthy
  const HealthyIcon = health?.status === 'healthy' ? CheckCircle2 : AlertTriangle

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Maintenance & Diagnostics"
        subtitle="Real-time analysis, database telemetry, OpenAPI Swagger verification, and storage management."
      />

      {/* ── Top Navigation Tabs ── */}
      <div className="flex items-center justify-between gap-3 overflow-x-auto pb-1 border-b border-gray-200 dark:border-slate-800">
        <div className="flex gap-2 min-w-max">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                activeTab === id
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                  : 'bg-white dark:bg-slate-900 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-slate-800 hover:bg-gray-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <button
          onClick={() => fetchData(activeTab)}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-white dark:bg-slate-900 text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-slate-800 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 shrink-0 cursor-pointer shadow-sm"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin text-indigo-500' : ''} />
          <span>Refresh Analysis</span>
        </button>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-24 space-y-3">
          <div className="w-10 h-10 border-4 border-indigo-500/25 border-t-indigo-600 rounded-full animate-spin" />
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400">Performing live analysis...</p>
        </div>
      ) : (
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          {/* ══════════════════════════════════════════════════════════════
              TAB 1: HEALTH CHECK (Including Verified Swagger Docs)
              ══════════════════════════════════════════════════════════════ */}
          {activeTab === 'health' && health && (
            <div className="space-y-6">
              {/* Overall Status Banner */}
              <div className={`p-6 rounded-2xl bg-gradient-to-r border flex flex-col md:flex-row items-start md:items-center justify-between gap-4 ${tone.banner}`}>
                <div className="flex items-start gap-4">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${tone.icon}`}>
                    <HealthyIcon size={26} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h2 className="text-xl font-extrabold text-gray-900 dark:text-white">
                        System Health Status: {health.status.toUpperCase()}
                      </h2>
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${tone.badge}`}>
                        Score: {health.score}/100
                      </span>
                    </div>
                    {health.summary?.length > 0 ? (
                      <ul className="text-sm text-gray-600 dark:text-gray-300 mt-2 space-y-1 list-disc list-inside">
                        {health.summary.map((issue) => <li key={issue}>{issue}</li>)}
                      </ul>
                    ) : (
                      <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">
                        All database, runtime, OpenAPI contract, and live documentation checks passed.
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 flex-wrap">
                  <div className="px-3.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-xs font-semibold text-gray-600 dark:text-gray-300 flex items-center gap-2">
                    <Activity size={14} className={health.database?.status === 'Connected' ? 'text-emerald-500' : 'text-red-500'} />
                    <span>Ping: {health.database?.pingLatency}</span>
                  </div>
                  <div className="px-3.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-xs font-semibold text-gray-600 dark:text-gray-300 flex items-center gap-2">
                    <Clock size={14} className="text-indigo-500" />
                    <span>Uptime: {health.server?.uptimeFormatted}</span>
                  </div>
                </div>
              </div>

              {/* 3 Detailed Cards: Database, Server Runtime, and Verified Swagger Docs */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Card 1: MongoDB Diagnostics */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 p-6 flex flex-col justify-between shadow-sm">
                  <div>
                    <div className="flex items-center gap-3 mb-4">
                      <div className="p-2.5 rounded-xl bg-indigo-500/10 text-indigo-500">
                        <Database size={20} />
                      </div>
                      <div>
                        <h3 className="font-bold text-gray-900 dark:text-white">MongoDB Atlas Database</h3>
                        <p className="text-xs text-gray-500 dark:text-gray-400">Connection & telemetry</p>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="flex justify-between items-center py-2 border-b border-gray-100 dark:border-slate-800/80 text-sm">
                        <span className="text-gray-500 dark:text-gray-400">State</span>
                        <span className={`font-semibold flex items-center gap-1.5 ${health.database?.status === 'Connected' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                          <span className={`w-2 h-2 rounded-full ${health.database?.status === 'Connected' ? 'bg-emerald-500' : 'bg-red-500'}`} />
                          {health.database?.status}
                        </span>
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-gray-100 dark:border-slate-800/80 text-sm">
                        <span className="text-gray-500 dark:text-gray-400">Database Name</span>
                        <span className="font-mono text-xs font-bold text-gray-900 dark:text-white">{health.database?.dbName}</span>
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-gray-100 dark:border-slate-800/80 text-sm">
                        <span className="text-gray-500 dark:text-gray-400">Ping Latency</span>
                        <span className="font-bold text-indigo-600 dark:text-indigo-400">{health.database?.pingLatency}</span>
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-gray-100 dark:border-slate-800/80 text-sm">
                        <span className="text-gray-500 dark:text-gray-400">Registered Models</span>
                        <span className="font-bold text-gray-900 dark:text-white">{health.database?.registeredModels} Models</span>
                      </div>
                      {health.database?.error && (
                        <div className="py-2 text-xs text-red-600 dark:text-red-400 break-all">
                          {health.database.error}
                        </div>
                      )}
                      <div className="py-2 text-sm">
                        <span className="text-gray-500 dark:text-gray-400 block mb-1">Host Cluster</span>
                        <span className="font-mono text-[11px] text-gray-700 dark:text-gray-300 break-all bg-gray-50 dark:bg-slate-800 p-2 rounded-lg block">
                          {health.database?.host}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Card 2: Server & Runtime */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 p-6 flex flex-col justify-between shadow-sm">
                  <div>
                    <div className="flex items-center gap-3 mb-4">
                      <div className="p-2.5 rounded-xl bg-purple-500/10 text-purple-500">
                        <Server size={20} />
                      </div>
                      <div>
                        <h3 className="font-bold text-gray-900 dark:text-white">Server & Environment</h3>
                        <p className="text-xs text-gray-500 dark:text-gray-400">Node process metrics</p>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="flex justify-between items-center py-2 border-b border-gray-100 dark:border-slate-800/80 text-sm">
                        <span className="text-gray-500 dark:text-gray-400">Node Runtime</span>
                        <span className="font-mono text-xs font-bold text-gray-900 dark:text-white">{health.server?.nodeVersion}</span>
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-gray-100 dark:border-slate-800/80 text-sm">
                        <span className="text-gray-500 dark:text-gray-400">Platform</span>
                        <span className="text-xs font-bold text-gray-900 dark:text-white">{health.server?.platform}</span>
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-gray-100 dark:border-slate-800/80 text-sm">
                        <span className="text-gray-500 dark:text-gray-400">CPU Cores</span>
                        <span className="font-bold text-gray-900 dark:text-white">{health.server?.cpuCores} Threads</span>
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-gray-100 dark:border-slate-800/80 text-sm">
                        <span className="text-gray-500 dark:text-gray-400">Node Heap (Used / Total)</span>
                        <span className="font-mono text-xs font-bold text-purple-600 dark:text-purple-400">
                          {health.server?.heapUsed} / {health.server?.heapTotal}
                        </span>
                      </div>
                      <div className="flex justify-between items-center py-2 text-sm">
                        <span className="text-gray-500 dark:text-gray-400">System RAM (Free / Total)</span>
                        <span className="font-mono text-xs font-bold text-gray-900 dark:text-white">
                          {health.server?.freeMemory} / {health.server?.totalMemory}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Card 3: Exact & Verified Swagger Docs */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 p-6 flex flex-col justify-between shadow-sm relative overflow-hidden">
                  <div className="absolute top-0 right-0 w-28 h-28 bg-indigo-500/5 rounded-full blur-2xl pointer-events-none" />
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-4">
                      <div className="flex items-center gap-3">
                        <div className={`p-2.5 rounded-xl ${health.swagger?.verified ? 'bg-emerald-500/10 text-emerald-500' : 'bg-red-500/10 text-red-500'}`}>
                          <FileCode size={20} />
                        </div>
                        <div>
                          <h3 className="font-bold text-gray-900 dark:text-white">API Swagger Documentation</h3>
                          <p className="text-xs text-gray-500 dark:text-gray-400">Loaded contract vs live served JSON</p>
                        </div>
                      </div>
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                        health.swagger?.verified
                          ? 'bg-emerald-500/20 text-emerald-500 border-emerald-500/30'
                          : 'bg-red-500/20 text-red-500 border-red-500/30'
                      }`}>
                        {health.swagger?.status}
                      </span>
                    </div>

                    <div className="space-y-3">
                      <div className="flex justify-between items-center gap-3 py-2 border-b border-gray-100 dark:border-slate-800/80 text-sm">
                        <span className="text-gray-500 dark:text-gray-400">API Title / Version</span>
                        <span className="font-bold text-xs text-right text-gray-900 dark:text-white">{health.swagger?.title} v{health.swagger?.version}</span>
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-gray-100 dark:border-slate-800/80 text-sm">
                        <span className="text-gray-500 dark:text-gray-400">OpenAPI Spec</span>
                        <span className={`font-mono text-xs font-bold ${health.swagger?.verified ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>{health.swagger?.openapi}</span>
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-gray-100 dark:border-slate-800/80 text-sm">
                        <span className="text-gray-500 dark:text-gray-400">Paths / Operations</span>
                        <span className="font-bold text-indigo-600 dark:text-indigo-400">{health.swagger?.totalEndpoints} / {health.swagger?.totalOperations}</span>
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-gray-100 dark:border-slate-800/80 text-sm">
                        <span className="text-gray-500 dark:text-gray-400">Tags / Schemas</span>
                        <span className="font-bold text-gray-900 dark:text-white">{health.swagger?.totalTags} / {health.swagger?.totalSchemas}</span>
                      </div>
                      <div className="py-2 text-sm">
                        <span className="text-gray-500 dark:text-gray-400 block mb-1">Contract SHA-256</span>
                        <span className="font-mono text-[10px] text-gray-700 dark:text-gray-300 break-all bg-gray-50 dark:bg-slate-800 p-2 rounded-lg block">
                          {health.swagger?.specHash}
                        </span>
                      </div>
                      <p className={`text-xs ${health.swagger?.liveVerified ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                        {health.swagger?.served?.detail}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-gray-100 dark:border-slate-800 grid grid-cols-2 gap-2">
                    <a
                      href={getMediaUrl(health.swagger?.docsUrl || '/api/docs')}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-md shadow-indigo-600/20 transition-all cursor-pointer"
                    >
                      <span>Swagger UI</span>
                      <ExternalLink size={14} />
                    </a>
                    <a
                      href={getMediaUrl(health.swagger?.specUrl || '/api/docs.json')}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-slate-700 transition-all"
                    >
                      <span>OpenAPI JSON</span>
                      <ExternalLink size={14} />
                    </a>
                  </div>
                </div>

              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 p-6 shadow-sm">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <ShieldCheck size={18} className="text-indigo-500" />
                    Live Diagnostic Checks
                  </h3>
                  <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                    {health.checks.filter((check) => check.passed).length}/{health.checks.length} passed
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {health.checks.map((check) => (
                    <div key={check.id} className={`p-3.5 rounded-xl border flex items-start gap-3 ${
                      check.passed
                        ? 'bg-emerald-500/5 border-emerald-500/20'
                        : 'bg-red-500/5 border-red-500/20'
                    }`}>
                      {check.passed
                        ? <CheckCircle2 size={17} className="text-emerald-500 shrink-0 mt-0.5" />
                        : <AlertTriangle size={17} className="text-red-500 shrink-0 mt-0.5" />}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-gray-900 dark:text-white">{check.label}</p>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 break-words">{check.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════
              TAB 2: STORAGE USAGE
              ══════════════════════════════════════════════════════════════ */}
          {activeTab === 'storage' && storage && (
            <div className="space-y-6">
              {/* Summary Stats Row */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 shadow-sm">
                  <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    Total DB Storage
                  </span>
                  <p className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
                    {storage.database?.totalAllocatedSizeFormatted}
                  </p>
                  <span className="text-[11px] text-gray-500 mt-1 block">Data + Indexes on Disk</span>
                </div>

                <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 shadow-sm">
                  <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    Database Data Size
                  </span>
                  <p className="text-2xl font-black text-gray-900 dark:text-white mt-1">
                    {storage.database?.dataSizeFormatted}
                  </p>
                  <span className="text-[11px] text-gray-500 mt-1 block">Uncompressed records</span>
                </div>

                <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 shadow-sm">
                  <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    Total Indexes Size
                  </span>
                  <p className="text-2xl font-black text-purple-600 dark:text-purple-400 mt-1">
                    {storage.database?.indexSizeFormatted}
                  </p>
                  <span className="text-[11px] text-gray-500 mt-1 block">Database indexes</span>
                </div>

                <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 shadow-sm">
                  <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    Total Documents
                  </span>
                  <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                    {storage.database?.objectsCount?.toLocaleString()}
                  </p>
                  <span className="text-[11px] text-gray-500 mt-1 block">Across {storage.database?.collectionsCount} collections</span>
                </div>
              </div>

              {/* Breakdown Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Database Metrics */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 p-6 shadow-sm">
                  <h3 className="text-base font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                    <Database size={18} className="text-indigo-500" />
                    <span>Database Telemetry Breakdown</span>
                  </h3>
                  <div className="space-y-3">
                    <div className="flex justify-between py-2 border-b border-gray-100 dark:border-slate-800 text-sm">
                      <span className="text-gray-500">Database Name</span>
                      <span className="font-bold text-gray-900 dark:text-white">{storage.database?.name}</span>
                    </div>
                    <div className="flex justify-between py-2 border-b border-gray-100 dark:border-slate-800 text-sm">
                      <span className="text-gray-500">Storage Size (Allocated)</span>
                      <span className="font-bold text-gray-900 dark:text-white">{storage.database?.storageSizeFormatted}</span>
                    </div>
                    <div className="flex justify-between py-2 border-b border-gray-100 dark:border-slate-800 text-sm">
                      <span className="text-gray-500">Index Allocation</span>
                      <span className="font-bold text-purple-600 dark:text-purple-400">{storage.database?.indexSizeFormatted}</span>
                    </div>
                    <div className="flex justify-between py-2 border-b border-gray-100 dark:border-slate-800 text-sm">
                      <span className="text-gray-500">Average Object Size</span>
                      <span className="font-bold text-gray-900 dark:text-white">{storage.database?.avgObjSize}</span>
                    </div>
                    <div className="flex justify-between py-2 text-sm">
                      <span className="text-gray-500">Total Collections</span>
                      <span className="font-bold text-gray-900 dark:text-white">{storage.database?.collectionsCount}</span>
                    </div>
                  </div>
                </div>

                {/* Disk & Runtime Memory */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 p-6 shadow-sm">
                  <h3 className="text-base font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                    <HardDrive size={18} className="text-purple-500" />
                    <span>Storage Provider & Process Memory</span>
                  </h3>
                  <div className="space-y-3">
                    <div className="flex justify-between items-center gap-3 py-2 border-b border-gray-100 dark:border-slate-800 text-sm">
                      <span className="text-gray-500">Media Storage Provider</span>
                      <span className="font-bold text-gray-900 dark:text-white text-right">{providerLabel(storage.provider)}</span>
                    </div>
                    <div className="flex justify-between items-center py-2 border-b border-gray-100 dark:border-slate-800 text-sm">
                      <span className="text-gray-500">Stored Media Objects</span>
                      <span className="font-bold text-gray-900 dark:text-white">
                        {storage.disk?.uploadsFolder?.count} files ({storage.disk?.uploadsFolder?.sizeFormatted})
                      </span>
                    </div>
                    <div className="flex justify-between py-2 border-b border-gray-100 dark:border-slate-800 text-sm">
                      <span className="text-gray-500">Backups Folder Archive</span>
                      <span className="font-bold text-gray-900 dark:text-white">
                        {storage.disk?.backupsFolder?.count} archives ({storage.disk?.backupsFolder?.sizeFormatted})
                      </span>
                    </div>
                    <div className="flex justify-between py-2 border-b border-gray-100 dark:border-slate-800 text-sm">
                      <span className="text-gray-500">Node Heap Memory In Use</span>
                      <span className="font-mono text-xs font-bold text-indigo-500">{storage.process?.heapUsed}</span>
                    </div>
                    <div className="flex justify-between py-2 border-b border-gray-100 dark:border-slate-800 text-sm">
                      <span className="text-gray-500">Node Heap Total Allocated</span>
                      <span className="font-mono text-xs font-bold text-gray-900 dark:text-white">{storage.process?.heapTotal}</span>
                    </div>
                    <div className="flex justify-between py-2 text-sm">
                      <span className="text-gray-500">Process RSS (Resident Memory)</span>
                      <span className="font-mono text-xs font-bold text-gray-900 dark:text-white">{storage.process?.rss}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════
              TAB 3: COLLECTION STATS
              ══════════════════════════════════════════════════════════════ */}
          {activeTab === 'collections' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 overflow-hidden shadow-sm">
              <div className="p-4 sm:p-6 border-b border-gray-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-lg font-bold text-gray-900 dark:text-white">Database Collections Telemetry</h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                    Live document counts, allocated storage, and index sizes for every MongoDB collection
                  </p>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                  <input
                    type="text"
                    value={collectionSearch}
                    onChange={(e) => setCollectionSearch(e.target.value)}
                    placeholder="Filter collections..."
                    className="w-full h-9 pl-9 pr-3 text-xs rounded-xl bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50/75 dark:bg-slate-800/50 border-b border-gray-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-gray-500 dark:text-gray-400 font-bold">
                      <th className="text-left px-5 py-3">Collection</th>
                      <th className="text-right px-4 py-3">Documents</th>
                      <th className="text-right px-4 py-3">Data Size</th>
                      <th className="text-right px-4 py-3">Storage (On Disk)</th>
                      <th className="text-left px-4 py-3 w-36">DB Share</th>
                      <th className="text-right px-4 py-3">Avg Doc</th>
                      <th className="text-right px-5 py-3">Indexes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
                    {filteredCollections.map((col) => (
                      <tr key={col.name} className="hover:bg-gray-50 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="px-5 py-3.5 font-bold text-gray-900 dark:text-white flex items-center gap-2">
                          <Layers size={14} className="text-indigo-500 shrink-0" />
                          <span className="font-mono text-xs">{col.name}</span>
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold text-gray-900 dark:text-white">
                          {col.documentCount?.toLocaleString()}
                        </td>
                        <td className="px-4 py-3.5 text-right text-gray-600 dark:text-gray-300 font-mono text-xs">
                          {col.sizeFormatted}
                        </td>
                        <td className="px-4 py-3.5 text-right text-indigo-600 dark:text-indigo-400 font-mono text-xs font-bold">
                          {col.storageSizeFormatted}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 rounded-full bg-gray-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-indigo-500"
                                style={{ width: `${Math.max(col.percentOfTotal, 4)}%` }}
                              />
                            </div>
                            <span className="text-[10px] font-mono text-gray-500 shrink-0 w-8 text-right">
                              {col.percentOfTotal}%
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right text-gray-500 dark:text-gray-400 font-mono text-xs">
                          {col.avgObjSize}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-xs text-purple-600 dark:text-purple-400 font-bold">
                          {col.indexes} ({col.totalIndexSizeFormatted})
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════
              TAB 4: INDEX STATUS
              ══════════════════════════════════════════════════════════════ */}
          {activeTab === 'indexes' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <h3 className="font-bold text-gray-900 dark:text-white">Index Integrity & Optimization</h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Live MongoDB index definitions, key patterns, constraints, and allocation sizes
                  </p>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                  <input
                    type="text"
                    value={indexSearch}
                    onChange={(e) => setIndexSearch(e.target.value)}
                    placeholder="Search indexes..."
                    className="w-full h-9 pl-9 pr-3 text-xs rounded-xl bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredIndexes.map((col) => (
                  <div
                    key={col.collection}
                    className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 p-5 shadow-sm"
                  >
                    <div className="flex items-center justify-between mb-3 pb-2 border-b border-gray-100 dark:border-slate-800">
                      <span className="font-bold font-mono text-sm text-gray-900 dark:text-white flex items-center gap-2">
                        <TableProperties size={15} className="text-indigo-500" />
                        {col.collection}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-indigo-500/15 text-indigo-500">
                        {col.indexCount} index{col.indexCount !== 1 ? 'es' : ''}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {col.indexes.map((idx) => (
                        <div
                          key={idx.name}
                          className="p-3 rounded-xl bg-gray-50 dark:bg-slate-800/60 border border-gray-100 dark:border-slate-800 flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold text-gray-900 dark:text-white truncate">
                                {idx.name}
                              </span>
                              {idx.isPrimary && (
                                <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-gray-300">
                                  PRIMARY
                                </span>
                              )}
                              {idx.unique && (
                                <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-500/20 text-emerald-500">
                                  UNIQUE
                                </span>
                              )}
                              {idx.sparse && (
                                <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-sky-500/20 text-sky-500">
                                  SPARSE
                                </span>
                              )}
                              {idx.expireAfterSeconds && (
                                <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-500/20 text-amber-500">
                                  TTL {idx.expireAfterSeconds}
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-[11px] text-gray-500 dark:text-gray-400 block mt-1">
                              Keys: {idx.key}
                            </span>
                          </div>
                          <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 shrink-0 capitalize">
                            {idx.status || 'Available'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════
              TAB 5: ORPHAN FILES
              ══════════════════════════════════════════════════════════════ */}
          {activeTab === 'orphan' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 overflow-hidden shadow-sm">
              <div className="p-6 border-b border-gray-200 dark:border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white">Orphan Files Analysis</h3>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                      orphanData.totalCount > 0 ? 'bg-amber-500/20 text-amber-500' : 'bg-emerald-500/20 text-emerald-500'
                    }`}>
                      {orphanData.totalCount} detected
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    Scanned {orphanData.totalDiskFiles} objects in {providerLabel(orphanData.provider)} against database references across every MongoDB collection.
                    {orphanData.scannedAt && ` Last scan: ${new Date(orphanData.scannedAt).toLocaleString()}.`}
                  </p>
                </div>

                {orphanData.totalCount > 0 && (
                  <button
                    onClick={() => setConfirmCleanAll(true)}
                    disabled={actionLoading}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-700 text-white shadow-md shadow-red-600/20 transition-all cursor-pointer"
                  >
                    <Trash2 size={14} />
                    <span>Clean All Orphan Files ({orphanData.totalSizeFormatted})</span>
                  </button>
                )}
              </div>

              {orphanData.orphanFiles.length === 0 ? (
                <div className="py-20 text-center space-y-3">
                  <div className="w-12 h-12 rounded-full bg-emerald-500/15 text-emerald-500 mx-auto flex items-center justify-center">
                    <CheckCircle2 size={24} />
                  </div>
                  <h4 className="text-base font-bold text-gray-900 dark:text-white">No Orphan Files Detected</h4>
                  <p className="text-xs text-gray-500 dark:text-gray-400 max-w-md mx-auto">
                    {orphanData.totalDiskFiles > 0
                      ? `All ${orphanData.totalDiskFiles} stored objects are referenced by database records. No storage cleanup is needed.`
                      : `No media objects were found in ${providerLabel(orphanData.provider)}.`}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-gray-50/75 dark:bg-slate-800/50 border-b border-gray-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-gray-500 dark:text-gray-400 font-bold">
                        <th className="text-left px-5 py-3">File</th>
                        <th className="text-right px-4 py-3">File Size</th>
                        <th className="text-right px-4 py-3">Last Modified</th>
                        <th className="text-right px-5 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
                      {orphanData.orphanFiles.map((file) => (
                        <tr key={file.key} className="hover:bg-gray-50 dark:hover:bg-slate-800/50 transition-colors">
                          <td className="px-5 py-3 font-mono text-xs text-gray-900 dark:text-white">
                            <div className="flex items-center gap-3">
                              {/\.(jpg|jpeg|png|webp|gif|svg)$/i.test(file.name) ? (
                                <img
                                  src={getMediaUrl(file.previewUrl)}
                                  alt=""
                                  className="w-9 h-9 rounded-lg object-cover border border-gray-200 dark:border-slate-700 shrink-0 bg-gray-100 dark:bg-slate-800"
                                  onError={(e) => { e.target.style.display = 'none' }}
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-lg bg-gray-100 dark:bg-slate-800 flex items-center justify-center text-gray-400 shrink-0">
                                  <FileWarning size={16} />
                                </div>
                              )}
                              <div className="min-w-0">
                                <span className="block truncate max-w-xs">{file.name}</span>
                                <span className="block truncate max-w-xs text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">{file.key}</span>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs text-gray-700 dark:text-gray-300 font-bold">
                            {file.sizeFormatted}
                          </td>
                          <td className="px-4 py-3 text-right text-gray-500 dark:text-gray-400 text-xs">
                            {file.modified ? new Date(file.modified).toLocaleString() : 'Unknown'}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <a
                                href={getMediaUrl(file.previewUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1.5 rounded-lg text-gray-500 hover:text-indigo-600 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
                                title="Preview file"
                              >
                                <Eye size={15} />
                              </a>
                              <button
                                onClick={() => setFileToDelete(file)}
                                className="p-1.5 rounded-lg text-gray-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors cursor-pointer"
                                title="Delete orphan file"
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
          )}
        </motion.div>
      )}

      <ConfirmModal
        open={confirmCleanAll}
        title="Clean All Orphan Files?"
        message={`This will permanently delete ${orphanData.totalCount} orphan file(s) from ${providerLabel(orphanData.provider)}, freeing ${orphanData.totalSizeFormatted}. References will be rechecked before deletion. This action cannot be reversed.`}
        onConfirm={handleCleanAllFiles}
        onCancel={() => setConfirmCleanAll(false)}
        loading={actionLoading}
        confirmText="Confirm Clean All"
      />

      <ConfirmModal
        open={Boolean(fileToDelete)}
        title="Delete Orphan File?"
        message={fileToDelete
          ? `Are you sure you want to delete ${fileToDelete.key} (${fileToDelete.sizeFormatted})? The server will recheck all database references before deleting it.`
          : ''}
        onConfirm={handleDeleteSingleFile}
        onCancel={() => setFileToDelete(null)}
        loading={actionLoading}
        confirmText="Delete File"
      />

      {toast && (
        <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />
      )}
    </div>
  )
}
