import { useState, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  RefreshCw, Eye, Users, UserCheck, TrendingUp,
  Monitor, Globe, Link, Filter, X, ChevronDown, Download,
  MessageSquare, Bot, Trash2, Calendar, MapPin, Smartphone,
  Layers, ExternalLink, ShieldAlert, CheckCircle2, FileText,
  Compass, PieChart as PieChartIcon
} from 'lucide-react'
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  Area, AreaChart
} from 'recharts'
import { clearAnalyticsData } from '../../shared/services/api'
import PageHeader from '../shared/PageHeader'
import StatCard from '../shared/StatCard'
import VisitorLogTable from './components/VisitorLogTable'
import useAnalyticsFilters from './hooks/useAnalyticsFilters'
import ConfirmModal from '../shared/ConfirmModal'
import Toast from '../shared/Toast'

const DEVICE_COLORS = { Desktop: '#6C2BFF', Mobile: '#3B82F6', Tablet: '#10B981', Unknown: '#9CA3AF' }
const BROWSER_COLORS = ['#6C2BFF', '#3B82F6', '#10B981', '#F59E0B', '#EC4899', '#8B5CF6', '#64748B']
const PIE_COLORS = ['#6C2BFF', '#3B82F6', '#10B981', '#F59E0B', '#EC4899', '#8B5CF6', '#06B6D4', '#F97316']

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.05, delayChildren: 0.05 } },
}

const itemVariants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.35, ease: 'easeOut' } },
}

function formatDateLabel(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr + 'T00:00:00')
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function CustomChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-gray-200 dark:border-slate-800 rounded-xl px-4 py-3 shadow-xl text-xs">
      <p className="text-gray-500 dark:text-gray-400 font-semibold mb-1.5">{label}</p>
      {payload.map((p, i) => (
        <p key={i} className="font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color || p.stroke || '#6C2BFF' }} />
          <span>{p.name}:</span>
          <span className="tabular-nums">{p.value.toLocaleString()}</span>
        </p>
      ))}
    </div>
  )
}

function AnalyticsCard({ title, subtitle, icon: Icon, children, headerAction }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl border border-gray-200/80 dark:border-slate-800/80 p-6 shadow-sm flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#6C2BFF]/10 text-[#6C2BFF] dark:text-purple-300 flex items-center justify-center font-bold">
              <Icon size={16} />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-white">{title}</h3>
              {subtitle && <p className="text-xs text-gray-400 mt-0.5">{subtitle}</p>}
            </div>
          </div>
          {headerAction}
        </div>
        {children}
      </div>
    </div>
  )
}

export default function Analytics() {
  const [showFilters, setShowFilters] = useState(false)
  const [showClearConfirm, setShowClearConfirm] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [toast, setToast] = useState(null)
  const [chartView, setChartView] = useState('7') // '7' or '30'

  const {
    data, visits, totalCount, loading, visitsLoading, error,
    filters, activeFilterCount,
    handleFilterChange, clearFilters, refresh,
  } = useAnalyticsFilters()

  const stats = data?.stats
  const trends7 = data?.trends7days || []
  const trends30 = data?.trends30days || []
  const deviceDist = data?.deviceDistribution || []
  const browserDist = data?.browserDistribution || []
  const osDist = data?.osDistribution || []
  const topCountries = data?.topCountries || []
  const topCities = data?.topCities || []
  const topPages = data?.topPages || []
  const trafficSources = data?.trafficSources || []

  // Preset Date Handlers
  const handleSetPreset = (preset) => {
    const now = new Date()
    if (preset === 'today') {
      const today = now.toISOString().slice(0, 10)
      handleFilterChange('dateFrom', today)
      handleFilterChange('dateTo', today)
    } else if (preset === '7d') {
      const past = new Date(now)
      past.setDate(now.getDate() - 6)
      handleFilterChange('dateFrom', past.toISOString().slice(0, 10))
      handleFilterChange('dateTo', now.toISOString().slice(0, 10))
    } else if (preset === '30d') {
      const past = new Date(now)
      past.setDate(now.getDate() - 29)
      handleFilterChange('dateFrom', past.toISOString().slice(0, 10))
      handleFilterChange('dateTo', now.toISOString().slice(0, 10))
    } else if (preset === 'all') {
      clearFilters()
    }
  }

  // Handle Clear Data
  const handleClearAnalytics = async () => {
    try {
      setClearing(true)
      await clearAnalyticsData()
      setToast({ message: 'All analytics and visitor records cleared successfully', type: 'success' })
      setShowClearConfirm(false)
      refresh()
    } catch (err) {
      console.error('[Analytics] Clear error:', err)
      setToast({ message: 'Failed to clear analytics records', type: 'error' })
    } finally {
      setClearing(false)
    }
  }

  // KPI Cards
  const statCards = [
    {
      title: 'Total Impressions',
      value: stats?.totalViews || 0,
      icon: Eye,
      accent: 'primary',
      subtitle: 'Real human page views (bots excluded)',
      loading,
    },
    {
      title: 'Unique Visitors',
      value: stats?.uniqueVisitors || 0,
      icon: Users,
      accent: 'blue',
      subtitle: 'Distinct human audience reach',
      loading,
    },
    {
      title: "Today's Traffic",
      value: stats?.todayCount || 0,
      icon: UserCheck,
      accent: 'emerald',
      subtitle: 'Active visitor sessions today',
      loading,
    },
    {
      title: 'CV / Resume Downloads',
      value: stats?.cvDownloads || 0,
      icon: Download,
      accent: 'primary',
      subtitle: 'Career resume download clicks',
      loading,
    },
    {
      title: 'Contact Form Leads',
      value: stats?.contactInquiries || 0,
      icon: MessageSquare,
      accent: 'amber',
      subtitle: 'Inquiries & message submissions',
      loading,
    },
  ]

  return (
    <motion.div variants={containerVariants} initial="hidden" animate="visible" className="space-y-6 pb-12">
      {/* Toast */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
          duration={3500}
        />
      )}

      {/* Confirmation Modal */}
      <ConfirmModal
        isOpen={showClearConfirm}
        onClose={() => setShowClearConfirm(false)}
        onConfirm={handleClearAnalytics}
        title="Reset Analytics Data?"
        message="Are you sure you want to permanently delete all recorded visitor logs, IP geolocations, and telemetry? This action cannot be undone."
        confirmText="Yes, Clear All"
        cancelText="Cancel"
        loading={clearing}
        danger
      />

      {/* ──────────────── 1. HEADER & CONTROLS ──────────────── */}
      <motion.div variants={itemVariants}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 dark:text-white tracking-tight">
                Analytics & Telemetry
              </h1>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/60">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live Tracking Active
              </span>
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              Real-time audience geolocation, device intelligence, and page journey analytics
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {stats?.botCount > 0 && (
              <div className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200/60 dark:border-amber-800/60">
                <Bot size={13} />
                <span>{stats.botCount} Bots Filtered</span>
              </div>
            )}

            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all ${
                showFilters || activeFilterCount > 0
                  ? 'bg-[#6C2BFF]/10 border-[#6C2BFF] text-[#6C2BFF]'
                  : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-slate-700 hover:bg-gray-50'
              }`}
            >
              <Filter size={13} />
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span className="ml-1 w-4 h-4 rounded-full bg-[#6C2BFF] text-white text-[10px] font-bold flex items-center justify-center">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <button
              onClick={refresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700 transition-all disabled:opacity-50"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin text-[#6C2BFF]' : 'text-[#6C2BFF]'} />
              <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
            </button>

            <button
              onClick={() => setShowClearConfirm(true)}
              disabled={clearing || totalCount === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200/60 dark:border-rose-800/60 hover:bg-rose-100 transition-all disabled:opacity-40"
              title="Reset visitor records"
            >
              <Trash2 size={13} />
              <span>Clear</span>
            </button>
          </div>
        </div>
      </motion.div>

      {/* ──────────────── 2. FILTER DRAWER & PRESETS ──────────────── */}
      <AnimatePresence>
        {showFilters && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="bg-white dark:bg-slate-900 rounded-3xl border border-gray-200/80 dark:border-slate-800/80 p-5 shadow-sm space-y-4">
              {/* Quick Presets */}
              <div className="flex items-center gap-2 flex-wrap text-xs">
                <span className="font-bold text-gray-400 uppercase tracking-wider text-[11px] mr-1">Time Presets:</span>
                <button
                  onClick={() => handleSetPreset('all')}
                  className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-slate-800 hover:bg-purple-50 text-gray-700 dark:text-gray-300 font-medium"
                >
                  All Time
                </button>
                <button
                  onClick={() => handleSetPreset('today')}
                  className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-slate-800 hover:bg-purple-50 text-gray-700 dark:text-gray-300 font-medium"
                >
                  Today
                </button>
                <button
                  onClick={() => handleSetPreset('7d')}
                  className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-slate-800 hover:bg-purple-50 text-gray-700 dark:text-gray-300 font-medium"
                >
                  Last 7 Days
                </button>
                <button
                  onClick={() => handleSetPreset('30d')}
                  className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-slate-800 hover:bg-purple-50 text-gray-700 dark:text-gray-300 font-medium"
                >
                  Last 30 Days
                </button>
              </div>

              {/* Advanced Filter Inputs */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 dark:text-gray-400 mb-1">Date From</label>
                  <input
                    type="date"
                    value={filters.dateFrom}
                    onChange={(e) => handleFilterChange('dateFrom', e.target.value)}
                    className="w-full px-3 py-1.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 text-xs text-gray-900 dark:text-white focus:ring-2 focus:ring-[#6C2BFF]/30"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 dark:text-gray-400 mb-1">Date To</label>
                  <input
                    type="date"
                    value={filters.dateTo}
                    onChange={(e) => handleFilterChange('dateTo', e.target.value)}
                    className="w-full px-3 py-1.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 text-xs text-gray-900 dark:text-white focus:ring-2 focus:ring-[#6C2BFF]/30"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 dark:text-gray-400 mb-1">Country</label>
                  <input
                    type="text"
                    value={filters.country}
                    onChange={(e) => handleFilterChange('country', e.target.value)}
                    placeholder="e.g. Ethiopia"
                    className="w-full px-3 py-1.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 text-xs text-gray-900 dark:text-white focus:ring-2 focus:ring-[#6C2BFF]/30"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 dark:text-gray-400 mb-1">Device Type</label>
                  <select
                    value={filters.deviceType}
                    onChange={(e) => handleFilterChange('deviceType', e.target.value)}
                    className="w-full px-3 py-1.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 text-xs text-gray-900 dark:text-white focus:ring-2 focus:ring-[#6C2BFF]/30"
                  >
                    <option value="">All Devices</option>
                    <option value="desktop">Desktop</option>
                    <option value="mobile">Mobile</option>
                    <option value="tablet">Tablet</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 dark:text-gray-400 mb-1">Browser</label>
                  <select
                    value={filters.browser}
                    onChange={(e) => handleFilterChange('browser', e.target.value)}
                    className="w-full px-3 py-1.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 text-xs text-gray-900 dark:text-white focus:ring-2 focus:ring-[#6C2BFF]/30"
                  >
                    <option value="">All Browsers</option>
                    <option value="Chrome">Chrome</option>
                    <option value="Safari">Safari</option>
                    <option value="Edge">Edge</option>
                    <option value="Firefox">Firefox</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 dark:text-gray-400 mb-1">Traffic Source</label>
                  <select
                    value={filters.source}
                    onChange={(e) => handleFilterChange('source', e.target.value)}
                    className="w-full px-3 py-1.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 text-xs text-gray-900 dark:text-white focus:ring-2 focus:ring-[#6C2BFF]/30"
                  >
                    <option value="">All Sources</option>
                    <option value="Direct Link / Bookmarks">Direct</option>
                    <option value="LinkedIn Referral">LinkedIn</option>
                    <option value="GitHub Profile">GitHub</option>
                    <option value="Google Search">Google</option>
                    <option value="Resume QR Code">Resume QR</option>
                  </select>
                </div>
              </div>

              {activeFilterCount > 0 && (
                <div className="flex justify-end pt-2 border-t border-gray-100 dark:border-slate-800">
                  <button
                    onClick={clearFilters}
                    className="text-xs font-semibold text-rose-600 hover:underline inline-flex items-center gap-1"
                  >
                    <X size={12} /> Clear all filters
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ──────────────── 3. EXECUTIVE KPI METRICS ──────────────── */}
      <motion.div variants={itemVariants}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {statCards.map((card, idx) => (
            <StatCard key={card.title} {...card} delay={idx * 0.04} />
          ))}
        </div>
      </motion.div>

      {/* ──────────────── 4. PERFORMANCE TRENDS (AREA CHART) ──────────────── */}
      <motion.div variants={itemVariants}>
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-gray-200/80 dark:border-slate-800/80 p-6 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#6C2BFF]/10 text-[#6C2BFF] flex items-center justify-center font-bold">
                  <TrendingUp size={16} />
                </div>
                <h2 className="text-base font-bold text-gray-900 dark:text-white">
                  Audience Growth & Engagement Curve
                </h2>
              </div>
              <p className="text-xs text-gray-400 mt-0.5">
                Daily timeline of visitor interactions and impressions
              </p>
            </div>

            <div className="flex items-center gap-1.5 bg-gray-100 dark:bg-slate-800 p-1 rounded-xl self-start sm:self-auto text-xs font-semibold">
              <button
                onClick={() => setChartView('7')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  chartView === '7' ? 'bg-white dark:bg-slate-900 text-[#6C2BFF] shadow-xs' : 'text-gray-500'
                }`}
              >
                Last 7 Days
              </button>
              <button
                onClick={() => setChartView('30')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  chartView === '30' ? 'bg-white dark:bg-slate-900 text-[#6C2BFF] shadow-xs' : 'text-gray-500'
                }`}
              >
                Last 30 Days
              </button>
            </div>
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartView === '7' ? trends7 : trends30} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="curveGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6C2BFF" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#6C2BFF" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" className="text-gray-100 dark:text-slate-800/80" />
                <XAxis dataKey="date" tickFormatter={formatDateLabel} tick={{ fontSize: 11, fill: '#9CA3AF' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#9CA3AF' }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip content={<CustomChartTooltip />} />
                <Area type="monotone" dataKey="count" name="Interactions" stroke="#6C2BFF" strokeWidth={2.5} fill="url(#curveGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </motion.div>

      {/* ──────────────── 5. WHICH PAGES SEE + EXACT GEOLOCATION ──────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* WHICH PAGES SEES (Leaderboard) */}
        <motion.div variants={itemVariants}>
          <AnalyticsCard
            title="Most Viewed Pages & Routes"
            subtitle="Traffic distribution across portfolio pages"
            icon={Eye}
          >
            <div className="space-y-3 mt-4">
              {topPages.length > 0 ? (
                topPages.map((p, idx) => {
                  const maxCount = topPages[0]?.count || 1
                  const pct = Math.round((p.count / maxCount) * 100)
                  return (
                    <div key={idx} className="p-3 rounded-2xl bg-gray-50/70 dark:bg-slate-800/50 border border-gray-100 dark:border-slate-800">
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-5 h-5 rounded-md bg-[#6C2BFF]/10 text-[#6C2BFF] text-[10px] font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <span className="font-mono font-bold text-gray-900 dark:text-white truncate">
                            {p.page}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-extrabold text-gray-900 dark:text-white tabular-nums">
                            {p.count} views
                          </span>
                          <a
                            href={p.page}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-gray-400 hover:text-[#6C2BFF]"
                            title="Open page"
                          >
                            <ExternalLink size={12} />
                          </a>
                        </div>
                      </div>
                      <div className="h-1.5 w-full bg-gray-200 dark:bg-slate-700 rounded-full overflow-hidden">
                        <div className="h-full bg-[#6C2BFF] rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )
                })
              ) : (
                <p className="text-xs text-gray-400 py-6 text-center">No page visit data recorded yet</p>
              )}
            </div>
          </AnalyticsCard>
        </motion.div>

        {/* EXACT GEOLOCATION (Top Cities & Countries) */}
        <motion.div variants={itemVariants}>
          <AnalyticsCard
            title="Exact Geographic Reach"
            subtitle="Top cities and countries exploring your portfolio"
            icon={MapPin}
          >
            <div className="space-y-3 mt-4">
              {topCities.length > 0 ? (
                topCities.map((item, idx) => {
                  const maxCity = topCities[0]?.count || 1
                  const pct = Math.round((item.count / maxCity) * 100)
                  return (
                    <div key={idx} className="p-3 rounded-2xl bg-gray-50/70 dark:bg-slate-800/50 border border-gray-100 dark:border-slate-800">
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <MapPin size={13} className="text-[#6C2BFF] shrink-0" />
                          <span className="font-bold text-gray-900 dark:text-white truncate">
                            {item.city}{item.country ? `, ${item.country}` : ''}
                          </span>
                        </div>
                        <span className="font-extrabold text-gray-900 dark:text-white tabular-nums">
                          {item.count} {item.count === 1 ? 'visitor' : 'visitors'}
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-gray-200 dark:bg-slate-700 rounded-full overflow-hidden">
                        <div className="h-full bg-blue-500 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )
                })
              ) : topCountries.length > 0 ? (
                topCountries.map((c, idx) => (
                  <div key={idx} className="flex items-center justify-between p-3 rounded-2xl bg-gray-50/70 dark:bg-slate-800/50 border border-gray-100 dark:border-slate-800 text-xs font-bold text-gray-800 dark:text-gray-200">
                    <span className="flex items-center gap-2"><Globe size={13} className="text-[#6C2BFF]" /> {c.country}</span>
                    <span className="text-[#6C2BFF] tabular-nums">{c.count} visits</span>
                  </div>
                ))
              ) : (
                <p className="text-xs text-gray-400 py-6 text-center">No location records available yet</p>
              )}
            </div>
          </AnalyticsCard>
        </motion.div>
      </div>

      {/* ──────────────── 6. DEVICE, BROWSER & TRAFFIC SOURCES ──────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Device Distribution */}
        <motion.div variants={itemVariants}>
          <AnalyticsCard title="Device Breakdown" subtitle="Mobile vs Desktop" icon={Monitor}>
            <div className="h-[200px] w-full flex items-center justify-center">
              {deviceDist.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={deviceDist}
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={75}
                      dataKey="value"
                      nameKey="name"
                      paddingAngle={3}
                    >
                      {deviceDist.map((entry, idx) => (
                        <Cell key={idx} fill={DEVICE_COLORS[entry.name] || PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip content={<CustomChartTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <p className="text-xs text-gray-400">No device data</p>
              )}
            </div>
            <div className="flex items-center justify-center gap-3 flex-wrap mt-2 text-xs">
              {deviceDist.map((d, i) => (
                <span key={i} className="inline-flex items-center gap-1.5 font-semibold text-gray-700 dark:text-gray-300">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: DEVICE_COLORS[d.name] || PIE_COLORS[i] }} />
                  {d.name}: {d.value}
                </span>
              ))}
            </div>
          </AnalyticsCard>
        </motion.div>

        {/* Browser Intelligence */}
        <motion.div variants={itemVariants}>
          <AnalyticsCard title="Browser Engines" subtitle="Client platforms" icon={Compass}>
            <div className="space-y-2.5 mt-2">
              {browserDist.length > 0 ? (
                browserDist.slice(0, 5).map((b, idx) => (
                  <div key={idx} className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-gray-50/70 dark:bg-slate-800/50">
                    <span className="font-semibold text-gray-700 dark:text-gray-300">{b.name}</span>
                    <span className="font-extrabold text-[#6C2BFF] dark:text-purple-300 tabular-nums">{b.value}</span>
                  </div>
                ))
              ) : (
                <p className="text-xs text-gray-400 py-8 text-center">No browser data</p>
              )}
            </div>
          </AnalyticsCard>
        </motion.div>

        {/* Discovery Channels */}
        <motion.div variants={itemVariants}>
          <AnalyticsCard title="Discovery Channels" subtitle="Referrer attribution" icon={Link}>
            <div className="space-y-2.5 mt-2">
              {trafficSources.length > 0 ? (
                trafficSources.slice(0, 5).map((s, idx) => (
                  <div key={idx} className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-gray-50/70 dark:bg-slate-800/50">
                    <span className="font-semibold text-gray-700 dark:text-gray-300 truncate mr-2">{s.source}</span>
                    <span className="font-extrabold text-blue-600 dark:text-blue-400 tabular-nums shrink-0">{s.count}</span>
                  </div>
                ))
              ) : (
                <p className="text-xs text-gray-400 py-8 text-center">No referrer data</p>
              )}
            </div>
          </AnalyticsCard>
        </motion.div>
      </div>

      {/* ──────────────── 7. REAL-TIME VISITOR STREAM LOG TABLE ──────────────── */}
      <motion.div variants={itemVariants}>
        <VisitorLogTable visits={visits} loading={visitsLoading} totalCount={totalCount} />
      </motion.div>
    </motion.div>
  )
}
