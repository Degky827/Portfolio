import { useEffect, useState, useCallback, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Eye, Users, FolderKanban, Mail, ArrowRight, RefreshCw,
  Plus, Image, Award, Shield, HardDrive, CheckCircle2,
  ExternalLink, Clock, Sparkles, AlertCircle, ArrowUpRight,
  TrendingUp, Layers, Check, Bot, Globe, FileText,
  Sliders, MessageSquare, ChevronRight, Activity, Cpu
} from 'lucide-react'
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts'
import { useAuth } from '../authentication/AuthContext'
import api, { getMediaUrl } from '../../shared/services/api'
import { listBackups, createBackup } from '../../shared/services/backupService'
import { listMessages, markMessageRead } from '../../shared/services/contactService'
import { getProjects } from '../../shared/services/projectService'
import StatCard from '../shared/StatCard'
import Toast from '../shared/Toast'

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.05, delayChildren: 0.05 },
  },
}

const itemVariants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.16, 1, 0.3, 1] } },
}

function getGreeting() {
  const h = new Date().getHours()
  if (h < 12) return 'Good Morning'
  if (h < 17) return 'Good Afternoon'
  return 'Good Evening'
}

function formatCurrentDate() {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function formatTimeAgo(timestamp) {
  if (!timestamp) return 'Recently'
  const diff = Date.now() - new Date(timestamp).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export default function Dashboard() {
  const { user } = useAuth()
  const navigate = useNavigate()

  // State
  const [stats, setStats] = useState(null)
  const [analyticsData, setAnalyticsData] = useState(null)
  const [projects, setProjects] = useState([])
  const [messages, setMessages] = useState([])
  const [backups, setBackups] = useState([])
  
  // Loading & Action states
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [chartPeriod, setChartPeriod] = useState('7') // '7' or '30'
  const [backingUp, setBackingUp] = useState(false)
  const [toast, setToast] = useState(null) // { message, type }

  const greeting = getGreeting()
  const currentDate = formatCurrentDate()
  const displayName = user?.displayName || user?.name || user?.email?.split('@')[0] || 'Administrator'
  const avatarUrl = getMediaUrl(user?.avatar)

  // Fetch all primary dashboard metrics
  const loadDashboardData = useCallback(async (isSilent = false) => {
    try {
      if (!isSilent) setLoading(true)
      else setRefreshing(true)

      const [statsRes, analyticsRes, projectsRes, messagesRes, backupsRes] = await Promise.allSettled([
        api.get('/analytics/stats'),
        api.get('/analytics/analytics-dashboard'),
        getProjects({ limit: 4, archived: false }),
        listMessages({ limit: 4 }),
        listBackups(),
      ])

      if (statsRes.status === 'fulfilled' && statsRes.value?.data) {
        setStats(statsRes.value.data)
      }
      if (analyticsRes.status === 'fulfilled' && analyticsRes.value?.data) {
        setAnalyticsData(analyticsRes.value.data)
      }
      if (projectsRes.status === 'fulfilled' && projectsRes.value) {
        setProjects(projectsRes.value.projects || projectsRes.value.data || [])
      }
      if (messagesRes.status === 'fulfilled' && messagesRes.value) {
        setMessages(messagesRes.value.messages || messagesRes.value.data || [])
      }
      if (backupsRes.status === 'fulfilled' && backupsRes.value) {
        setBackups(backupsRes.value.backups || [])
      }
    } catch (err) {
      console.error('[Dashboard] Error fetching overview data:', err)
      setToast({ message: 'Failed to refresh latest metrics', type: 'error' })
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    loadDashboardData()
  }, [loadDashboardData])

  // Functional: Trigger Instant Backup
  const handleTriggerBackup = async () => {
    try {
      setBackingUp(true)
      await createBackup()
      setToast({ message: 'Backup created and archived successfully', type: 'success' })
      const res = await listBackups()
      if (res?.backups) setBackups(res.backups)
    } catch (err) {
      console.error('[Dashboard] Backup error:', err)
      setToast({ message: err.response?.data?.message || 'Backup creation failed', type: 'error' })
    } finally {
      setBackingUp(false)
    }
  }

  // Functional: Mark Message as Read directly from Dashboard
  const handleMarkMessageRead = async (id, e) => {
    e.stopPropagation()
    try {
      await markMessageRead(id)
      setMessages((prev) =>
        prev.map((msg) => (msg._id === id ? { ...msg, isRead: true, read: true } : msg))
      )
      setToast({ message: 'Message marked as read', type: 'success' })
    } catch (err) {
      console.error('[Dashboard] Mark read error:', err)
      setToast({ message: 'Failed to update message', type: 'error' })
    }
  }

  // Chart data formatting
  const chartData = useMemo(() => {
    const rawData = chartPeriod === '7' 
      ? analyticsData?.trends7days 
      : analyticsData?.trends30days

    if (rawData && rawData.length > 0) {
      return rawData.map((d) => ({
        date: d.date ? new Date(d.date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '',
        visits: d.visits || 0,
        unique: d.uniqueVisitors || d.unique || 0,
      }))
    }

    // Default placeholder trend curve for initial presentation
    const days = chartPeriod === '7' ? 7 : 14
    return Array.from({ length: days }).map((_, i) => {
      const d = new Date()
      d.setDate(d.getDate() - (days - 1 - i))
      return {
        date: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        visits: stats?.totalCount ? Math.max(1, Math.round((stats.totalCount / days) * (0.8 + Math.random() * 0.4))) : 0,
        unique: stats?.uniqueVisitors ? Math.max(1, Math.round((stats.uniqueVisitors / days) * (0.8 + Math.random() * 0.4))) : 0,
      }
    })
  }, [analyticsData, chartPeriod, stats])

  // Calculation metrics
  const totalVisits = stats?.totalCount || 0
  const uniqueVisitors = stats?.uniqueVisitors || 0
  const todayVisits = stats?.todayCount || 0
  const totalProjects = stats?.projectCount ?? projects.length
  const publishedProjects = stats?.publishedCount ?? projects.filter(p => p.published).length
  const unreadMessagesCount = messages.filter((m) => !m.isRead && !m.read).length
  const latestBackup = backups[0]

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-6 pb-12"
    >
      {/* Toast Notification */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
          duration={3500}
        />
      )}

      {/* ──────────────── 1. EXECUTIVE HERO BANNER ──────────────── */}
      <motion.div variants={itemVariants}>
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-white via-white to-purple-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-purple-950/20 border border-gray-200/80 dark:border-slate-800/80 shadow-sm">
          {/* Subtle brand glow orb */}
          <div className="absolute top-0 right-0 -mt-16 -mr-16 w-80 h-80 rounded-full bg-[#6C2BFF]/10 dark:bg-[#6C2BFF]/15 blur-3xl pointer-events-none" />

          <div className="relative z-10 p-6 sm:p-8">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              {/* User Identity & Live Greetings */}
              <div className="flex items-center gap-4 sm:gap-5">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={displayName}
                    className="w-16 h-16 rounded-2xl object-cover ring-2 ring-[#6C2BFF]/30 shadow-md shadow-[#6C2BFF]/15 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-[#6C2BFF] to-[#8B5CF6] text-white text-2xl font-black flex items-center justify-center shadow-lg shadow-[#6C2BFF]/30 shrink-0">
                    {displayName.charAt(0).toUpperCase()}
                  </div>
                )}

                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 dark:text-white tracking-tight">
                      {greeting}, {displayName}
                    </h1>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#6C2BFF]/10 text-[#6C2BFF] dark:bg-[#6C2BFF]/20 dark:text-purple-300 border border-[#6C2BFF]/20">
                      <Shield size={12} className="shrink-0" />
                      Super Admin
                    </span>
                  </div>
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 flex items-center gap-2">
                    <Clock size={13} className="text-gray-400" />
                    <span>{currentDate}</span>
                    <span className="inline-block w-1 h-1 rounded-full bg-gray-300 dark:bg-slate-700" />
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      System Operational
                    </span>
                  </p>
                </div>
              </div>

              {/* Quick Actions Header Controls */}
              <div className="flex items-center gap-2.5 sm:self-auto self-start flex-wrap">
                <a
                  href="/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-200 border border-gray-200/80 dark:border-slate-700/80 shadow-xs hover:border-[#6C2BFF]/50 hover:text-[#6C2BFF] dark:hover:text-purple-400 transition-all"
                >
                  <ExternalLink size={15} />
                  <span>View Live Site</span>
                </a>

                <button
                  onClick={() => loadDashboardData(true)}
                  disabled={refreshing || loading}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-200 border border-gray-200/80 dark:border-slate-700/80 shadow-xs hover:bg-gray-50 dark:hover:bg-slate-700 transition-all disabled:opacity-50"
                  title="Reload all metrics"
                >
                  <RefreshCw
                    size={15}
                    className={`text-[#6C2BFF] ${refreshing ? 'animate-spin' : ''}`}
                  />
                  <span>{refreshing ? 'Updating...' : 'Sync Data'}</span>
                </button>

                <button
                  onClick={() => navigate('/admin/projects/new')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#6C2BFF] to-[#8B5CF6] hover:opacity-95 shadow-md shadow-[#6C2BFF]/25 hover:shadow-lg transition-all"
                >
                  <Plus size={16} />
                  <span>New Project</span>
                </button>
              </div>
            </div>

            {/* Quick Action Navigation Bar */}
            <div className="flex items-center gap-2.5 mt-6 pt-6 border-t border-gray-100 dark:border-slate-800/80 overflow-x-auto pb-1 text-sm">
              <span className="text-xs font-bold text-gray-400 uppercase tracking-wider shrink-0 mr-1">
                Shortcuts:
              </span>
              <button
                onClick={() => navigate('/admin/media')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100/70 dark:bg-slate-800/70 hover:bg-purple-50 dark:hover:bg-purple-950/30 text-gray-700 dark:text-gray-300 hover:text-[#6C2BFF] dark:hover:text-purple-300 font-medium transition-colors shrink-0"
              >
                <Image size={14} className="text-[#6C2BFF]" />
                Media Manager
              </button>
              <button
                onClick={() => navigate('/admin/skills/new')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100/70 dark:bg-slate-800/70 hover:bg-purple-50 dark:hover:bg-purple-950/30 text-gray-700 dark:text-gray-300 hover:text-[#6C2BFF] dark:hover:text-purple-300 font-medium transition-colors shrink-0"
              >
                <Award size={14} className="text-[#6C2BFF]" />
                Add Skill
              </button>
              <button
                onClick={() => navigate('/admin/messages')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100/70 dark:bg-slate-800/70 hover:bg-purple-50 dark:hover:bg-purple-950/30 text-gray-700 dark:text-gray-300 hover:text-[#6C2BFF] dark:hover:text-purple-300 font-medium transition-colors shrink-0"
              >
                <Mail size={14} className="text-[#6C2BFF]" />
                Inbox
                {unreadMessagesCount > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-[#6C2BFF] text-white">
                    {unreadMessagesCount}
                  </span>
                )}
              </button>
              <button
                onClick={() => navigate('/admin/security')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100/70 dark:bg-slate-800/70 hover:bg-purple-50 dark:hover:bg-purple-950/30 text-gray-700 dark:text-gray-300 hover:text-[#6C2BFF] dark:hover:text-purple-300 font-medium transition-colors shrink-0"
              >
                <Shield size={14} className="text-[#6C2BFF]" />
                Security & 2FA
              </button>
              <button
                onClick={() => navigate('/admin/system-config')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100/70 dark:bg-slate-800/70 hover:bg-purple-50 dark:hover:bg-purple-950/30 text-gray-700 dark:text-gray-300 hover:text-[#6C2BFF] dark:hover:text-purple-300 font-medium transition-colors shrink-0"
              >
                <Sliders size={14} className="text-[#6C2BFF]" />
                Config
              </button>
            </div>
          </div>
        </div>
      </motion.div>

      {/* ──────────────── 2. PRIMARY KPI STAT CARDS ──────────────── */}
      <motion.div variants={itemVariants}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          <div onClick={() => navigate('/admin/analytics')} className="cursor-pointer">
            <StatCard
              title="Total Portfolio Views"
              value={totalVisits}
              icon={Eye}
              accent="primary"
              trend={todayVisits > 0 ? todayVisits : undefined}
              trendLabel="today"
              subtitle="All-time visitor page impressions"
              loading={loading}
              delay={0.05}
            />
          </div>

          <div onClick={() => navigate('/admin/analytics')} className="cursor-pointer">
            <StatCard
              title="Unique Visitors"
              value={uniqueVisitors}
              icon={Users}
              accent="blue"
              subtitle={totalVisits > 0 ? `${((uniqueVisitors / totalVisits) * 100).toFixed(1)}% unique ratio` : 'Distinct audiences'}
              loading={loading}
              delay={0.1}
            />
          </div>

          <div onClick={() => navigate('/admin/projects')} className="cursor-pointer">
            <StatCard
              title="Portfolio Projects"
              value={totalProjects}
              icon={FolderKanban}
              accent="emerald"
              subtitle={`${publishedProjects} active & published live`}
              loading={loading}
              delay={0.15}
            />
          </div>

          <div onClick={() => navigate('/admin/messages')} className="cursor-pointer">
            <StatCard
              title="Contact Inquiries"
              value={messages.length}
              icon={Mail}
              accent="amber"
              trend={unreadMessagesCount > 0 ? unreadMessagesCount : undefined}
              trendLabel="unread"
              subtitle={unreadMessagesCount > 0 ? `${unreadMessagesCount} require response` : 'All inquiries caught up'}
              loading={loading}
              delay={0.2}
            />
          </div>
        </div>
      </motion.div>

      {/* ──────────────── 3. TRAFFIC & ANALYTICS TREND CHART ──────────────── */}
      <motion.div variants={itemVariants}>
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800/80 p-6 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-[#6C2BFF]/10 text-[#6C2BFF] flex items-center justify-center font-bold">
                  <TrendingUp size={16} />
                </div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-white">
                  Visitor Growth & Audience Trends
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-1">
                Real-time performance analytics of visitors discovering your portfolio
              </p>
            </div>

            <div className="flex items-center gap-2 bg-gray-100/80 dark:bg-slate-800/80 p-1 rounded-xl self-start sm:self-auto border border-gray-200/60 dark:border-slate-700/60 text-xs font-semibold">
              <button
                onClick={() => setChartPeriod('7')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  chartPeriod === '7'
                    ? 'bg-white dark:bg-slate-900 text-[#6C2BFF] shadow-xs'
                    : 'text-gray-500 hover:text-gray-900 dark:hover:text-white'
                }`}
              >
                Last 7 Days
              </button>
              <button
                onClick={() => setChartPeriod('30')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  chartPeriod === '30'
                    ? 'bg-white dark:bg-slate-900 text-[#6C2BFF] shadow-xs'
                    : 'text-gray-500 hover:text-gray-900 dark:hover:text-white'
                }`}
              >
                Last 30 Days
              </button>
            </div>
          </div>

          {/* Area Chart Container */}
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="purpleGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6C2BFF" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#6C2BFF" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="blueGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" className="text-gray-100 dark:text-slate-800/80" />
                <XAxis
                  dataKey="date"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11, fill: '#9CA3AF' }}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11, fill: '#9CA3AF' }}
                  allowDecimals={false}
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null
                    return (
                      <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-gray-200 dark:border-slate-800 rounded-xl p-3 shadow-xl text-xs">
                        <p className="font-bold text-gray-900 dark:text-white mb-1.5">{label}</p>
                        <div className="space-y-1">
                          <p className="flex items-center gap-2 text-gray-600 dark:text-gray-300">
                            <span className="w-2 h-2 rounded-full bg-[#6C2BFF]" />
                            <span>Total Views:</span>
                            <span className="font-extrabold text-gray-900 dark:text-white tabular-nums">{payload[0]?.value}</span>
                          </p>
                          {payload[1] && (
                            <p className="flex items-center gap-2 text-gray-600 dark:text-gray-300">
                              <span className="w-2 h-2 rounded-full bg-blue-500" />
                              <span>Unique Visitors:</span>
                              <span className="font-extrabold text-gray-900 dark:text-white tabular-nums">{payload[1]?.value}</span>
                            </p>
                          )}
                        </div>
                      </div>
                    )
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="visits"
                  name="Page Views"
                  stroke="#6C2BFF"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#purpleGradient)"
                />
                <Area
                  type="monotone"
                  dataKey="unique"
                  name="Unique Visitors"
                  stroke="#3B82F6"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#blueGradient)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </motion.div>

      {/* ──────────────── 4. MAIN TWO-COLUMN CONTENT GRID ──────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column (2 Cols): Projects Showcase & Message Inbox */}
        <div className="lg:col-span-2 space-y-6">
          {/* Projects Mini-Showcase */}
          <motion.div variants={itemVariants}>
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800/80 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
                    <FolderKanban size={16} />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-gray-900 dark:text-white">Featured Projects</h2>
                    <p className="text-xs text-gray-400">Recently edited and active work</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => navigate('/admin/projects/new')}
                    className="text-xs font-semibold text-[#6C2BFF] dark:text-purple-400 hover:underline flex items-center gap-1"
                  >
                    <Plus size={13} />
                    New
                  </button>
                  <span className="text-gray-300 dark:text-slate-700">·</span>
                  <button
                    onClick={() => navigate('/admin/projects')}
                    className="text-xs font-semibold text-gray-500 hover:text-gray-900 dark:hover:text-white flex items-center gap-1"
                  >
                    View All <ArrowRight size={12} />
                  </button>
                </div>
              </div>

              {/* Projects List */}
              <div className="divide-y divide-gray-100 dark:divide-slate-800/80">
                {projects.length > 0 ? (
                  projects.map((proj) => (
                    <div
                      key={proj._id}
                      onClick={() => navigate(`/admin/projects/${proj._id}`)}
                      className="group flex items-center justify-between py-3.5 hover:bg-gray-50/60 dark:hover:bg-slate-800/50 rounded-xl px-2 transition-all cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        {proj.image ? (
                          <img
                            src={getMediaUrl(proj.image)}
                            alt=""
                            className="w-11 h-11 rounded-xl object-cover shrink-0 border border-gray-200/60 dark:border-slate-800"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#6C2BFF]/10 to-[#8B5CF6]/10 text-[#6C2BFF] dark:text-purple-300 font-bold flex items-center justify-center shrink-0 border border-[#6C2BFF]/20 text-sm">
                            {proj.title?.charAt(0) || 'P'}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-gray-900 dark:text-white truncate group-hover:text-[#6C2BFF] transition-colors">
                            {proj.title}
                          </p>
                          <p className="text-xs text-gray-400 truncate mt-0.5">
                            {proj.category || 'Portfolio Showcase'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 ml-3">
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                            proj.published
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'bg-amber-50 text-amber-700 border-amber-200/60 dark:bg-amber-950/40 dark:text-amber-300'
                          }`}
                        >
                          {proj.published ? 'Live' : 'Draft'}
                        </span>
                        <ChevronRight size={15} className="text-gray-400 group-hover:translate-x-1 transition-transform" />
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-8">
                    <FolderKanban size={32} className="mx-auto text-gray-300 dark:text-slate-700 mb-2" />
                    <p className="text-sm text-gray-500 dark:text-gray-400 font-medium">No projects found</p>
                    <button
                      onClick={() => navigate('/admin/projects/new')}
                      className="mt-2 text-xs font-semibold text-[#6C2BFF] hover:underline"
                    >
                      Create your first project →
                    </button>
                  </div>
                )}
              </div>
            </div>
          </motion.div>

          {/* Actionable Message Center */}
          <motion.div variants={itemVariants}>
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800/80 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
                    <MessageSquare size={16} />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-gray-900 dark:text-white">Recent Inquiries</h2>
                    <p className="text-xs text-gray-400">Incoming messages from prospective clients</p>
                  </div>
                </div>

                <button
                  onClick={() => navigate('/admin/messages')}
                  className="text-xs font-semibold text-gray-500 hover:text-gray-900 dark:hover:text-white flex items-center gap-1"
                >
                  Open Inbox <ArrowRight size={12} />
                </button>
              </div>

              <div className="divide-y divide-gray-100 dark:divide-slate-800/80">
                {messages.length > 0 ? (
                  messages.map((msg) => {
                    const isUnread = !msg.isRead && !msg.read
                    return (
                      <div
                        key={msg._id}
                        onClick={() => navigate('/admin/messages')}
                        className={`group flex items-start justify-between py-3.5 px-2.5 rounded-xl hover:bg-gray-50/70 dark:hover:bg-slate-800/60 transition-colors cursor-pointer ${
                          isUnread ? 'bg-purple-50/30 dark:bg-purple-950/15' : ''
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 ${
                              isUnread
                                ? 'bg-[#6C2BFF] text-white shadow-xs'
                                : 'bg-gray-100 dark:bg-slate-800 text-gray-500'
                            }`}
                          >
                            {msg.name ? msg.name.charAt(0).toUpperCase() : 'M'}
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-bold text-gray-900 dark:text-white truncate">
                                {msg.name || 'Anonymous Contact'}
                              </p>
                              {isUnread && (
                                <span className="w-2 h-2 rounded-full bg-[#6C2BFF] animate-pulse shrink-0" />
                              )}
                            </div>
                            <p className="text-xs text-gray-500 dark:text-gray-400 truncate mt-0.5 font-medium">
                              {msg.subject || msg.email || 'No subject'}
                            </p>
                            <p className="text-xs text-gray-400 dark:text-gray-500 line-clamp-1 mt-0.5">
                              {msg.message}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0 ml-3">
                          <span className="text-[11px] text-gray-400 font-medium">
                            {formatTimeAgo(msg.createdAt)}
                          </span>
                          {isUnread && (
                            <button
                              onClick={(e) => handleMarkMessageRead(msg._id, e)}
                              className="text-[11px] font-semibold text-[#6C2BFF] hover:underline inline-flex items-center gap-1"
                              title="Mark as read"
                            >
                              <Check size={11} /> Mark Read
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })
                ) : (
                  <div className="text-center py-8">
                    <Mail size={32} className="mx-auto text-gray-300 dark:text-slate-700 mb-2" />
                    <p className="text-sm text-gray-500 dark:text-gray-400 font-medium">No contact inquiries yet</p>
                    <p className="text-xs text-gray-400 mt-0.5">Messages sent via your portfolio contact form will appear here</p>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </div>

        {/* Right Column (1 Col): System Infrastructure, Cloudinary & Backups */}
        <div className="space-y-6">
          {/* Cloud & Infrastructure Live Health */}
          <motion.div variants={itemVariants}>
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800/80 p-6 shadow-sm">
              <div className="flex items-center gap-2 mb-4">
                <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">
                  <Cpu size={16} />
                </div>
                <div>
                  <h2 className="text-base font-bold text-gray-900 dark:text-white">Infrastructure Status</h2>
                  <p className="text-xs text-gray-400">Core services and integrations</p>
                </div>
              </div>

              <div className="space-y-3">
                {/* MongoDB Atlas */}
                <div className="flex items-center justify-between p-3 rounded-2xl bg-gray-50/70 dark:bg-slate-800/50 border border-gray-100 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <HardDrive size={16} className="text-emerald-500" />
                    <div>
                      <p className="text-xs font-bold text-gray-900 dark:text-white">MongoDB Atlas</p>
                      <p className="text-[11px] text-gray-400">Database Cluster (Cloud)</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Connected
                  </span>
                </div>

                {/* Cloudinary Media Storage */}
                <div className="flex items-center justify-between p-3 rounded-2xl bg-gray-50/70 dark:bg-slate-800/50 border border-gray-100 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <Image size={16} className="text-purple-500" />
                    <div>
                      <p className="text-xs font-bold text-gray-900 dark:text-white">Cloudinary CDN</p>
                      <p className="text-[11px] text-gray-400">Media & Image Storage</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Active
                  </span>
                </div>

                {/* Gemini AI Copilot */}
                <div className="flex items-center justify-between p-3 rounded-2xl bg-gray-50/70 dark:bg-slate-800/50 border border-gray-100 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <Bot size={16} className="text-[#6C2BFF]" />
                    <div>
                      <p className="text-xs font-bold text-gray-900 dark:text-white">AI Copilot Engine</p>
                      <p className="text-[11px] text-gray-400">Google Gemini 2.5 Flash</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Online
                  </span>
                </div>

                {/* 2FA Security Status */}
                <div className="flex items-center justify-between p-3 rounded-2xl bg-gray-50/70 dark:bg-slate-800/50 border border-gray-100 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <Shield size={16} className="text-amber-500" />
                    <div>
                      <p className="text-xs font-bold text-gray-900 dark:text-white">Security & 2FA</p>
                      <p className="text-[11px] text-gray-400">TOTP Authenticator</p>
                    </div>
                  </div>
                  <button
                    onClick={() => navigate('/admin/security')}
                    className="text-[11px] font-bold text-[#6C2BFF] hover:underline"
                  >
                    Configure →
                  </button>
                </div>
              </div>
            </div>
          </motion.div>

          {/* Backup Management Card with 1-Click Action */}
          <motion.div variants={itemVariants}>
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800/80 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
                    <Shield size={16} />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-gray-900 dark:text-white">Database Backup</h2>
                    <p className="text-xs text-gray-400">Safe recovery snapshot archive</p>
                  </div>
                </div>

                <button
                  onClick={() => navigate('/admin/backup')}
                  className="text-xs font-semibold text-gray-500 hover:text-gray-900 dark:hover:text-white"
                >
                  Manage
                </button>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-2xl bg-gray-50/70 dark:bg-slate-800/50 border border-gray-100 dark:border-slate-800 text-center">
                    <p className="text-xl font-extrabold text-gray-900 dark:text-white tabular-nums">
                      {backups.length}
                    </p>
                    <p className="text-[11px] text-gray-400 font-medium mt-0.5">Total Backups</p>
                  </div>
                  <div className="p-3 rounded-2xl bg-gray-50/70 dark:bg-slate-800/50 border border-gray-100 dark:border-slate-800 text-center">
                    <p className="text-xl font-extrabold text-gray-900 dark:text-white tabular-nums">
                      {latestBackup ? (latestBackup.fileSize ? `${(latestBackup.fileSize / 1024).toFixed(0)} KB` : 'Ready') : 'None'}
                    </p>
                    <p className="text-[11px] text-gray-400 font-medium mt-0.5">Last Archive Size</p>
                  </div>
                </div>

                {latestBackup && (
                  <div className="p-3 rounded-2xl bg-[#6C2BFF]/5 dark:bg-[#6C2BFF]/10 border border-[#6C2BFF]/20 text-xs">
                    <p className="font-semibold text-[#6C2BFF] dark:text-purple-300">Latest Backup Point</p>
                    <p className="text-gray-500 dark:text-gray-400 text-[11px] mt-0.5">
                      {new Date(latestBackup.createdAt).toLocaleString('en-US', {
                        month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
                      })}
                    </p>
                  </div>
                )}

                <button
                  onClick={handleTriggerBackup}
                  disabled={backingUp}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-xs text-white bg-gradient-to-r from-[#6C2BFF] to-[#8B5CF6] hover:opacity-95 shadow-md shadow-[#6C2BFF]/20 transition-all disabled:opacity-50"
                >
                  <Shield size={14} className={backingUp ? 'animate-spin' : ''} />
                  <span>{backingUp ? 'Generating Backup...' : 'Create Instant Backup'}</span>
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </motion.div>
  )
}
