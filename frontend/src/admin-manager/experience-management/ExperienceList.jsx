import { useState, useEffect, useCallback, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Plus, Search, X, Edit2, Trash2, Briefcase, RefreshCw,
  Eye, EyeOff, ChevronDown, ChevronUp, Star, MapPin, Calendar,
  Globe, Building2, CheckCircle2, ArrowUp, ArrowDown, Sparkles,
  Filter, Layers, ExternalLink, Hash, Check,
} from 'lucide-react'
import PageHeader from '../shared/PageHeader'
import ConfirmModal from '../shared/ConfirmModal'
import Toast from '../shared/Toast'
import ImageUpload from '../shared/ImageUpload'
import RichTextarea from '../shared/RichTextarea'
import AdminAIFillBar from '../shared/AdminAIFillBar'
import { useAdminAIForm } from '../context/AdminContext'
import { applyExperienceFields } from '../shared/aiFieldMappers'
import FormattedText from '../../shared/components/FormattedText'
import ProjectTechPill from '../../components/projects3d/ProjectTechPill'
import { useSocketRefresh } from '../../shared/hooks/useSocketRefresh'
import {
  getExperiences, createExperience, updateExperience, deleteExperience,
} from '../../shared/services/experienceService'

const statusOptions = [
  { value: 'DRAFT', label: 'Draft', color: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border-amber-300 dark:border-amber-800' },
  { value: 'PUBLISHED', label: 'Published', color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800' },
  { value: 'ARCHIVED', label: 'Archived', color: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-300 dark:border-slate-700' },
]

const BADGE_PRESETS = [
  'Full-Time',
  'Internship',
  'Part-Time',
  'Contract',
  'Education',
  'Freelance',
  'Leadership',
  'Open Source',
]

const emptyForm = {
  badge: 'Full-Time',
  role: '',
  company: '',
  companyUrl: '',
  logo: '',
  period: '',
  dateYear: '',
  dateSub: 'Present',
  location: '',
  summary: '',
  primaryTags: [],
  extraTags: [],
  contributions: [],
  featured: false,
  status: 'PUBLISHED',
  displayOrder: 0,
  analyticsEnabled: true,
  viewCount: 0,
}

export default function ExperienceList() {
  const [experiences, setExperiences] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [badgeFilter, setBadgeFilter] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [toast, setToast] = useState(null)
  const [expandedCards, setExpandedCards] = useState({})

  // Form input states
  const [tagInput, setTagInput] = useState('')
  const [extraTagInput, setExtraTagInput] = useState('')
  const [contributionInput, setContributionInput] = useState('')

  useAdminAIForm({
    featureType: 'experience',
    label: 'Experience Form',
    getCurrentValues: () => (showForm ? { role: form.role, company: form.company, period: form.period } : {}),
    onFileUploaded: (url, _file, info) => {
      if (info?.isImage && url) setForm((p) => ({ ...p, logo: url }))
    },
    onApplyFields: (fields) => {
      setForm((prev) => applyExperienceFields(showForm ? prev : { ...emptyForm, displayOrder: experiences.length + 1 }, fields))
      if (!showForm) {
        setEditId(null)
        setTagInput('')
        setExtraTagInput('')
        setContributionInput('')
        setShowForm(true)
      }
      setToast({ type: 'success', message: 'AI scanned file & filled Experience form! Review and save.' })
    },
  })

  const fetchExperiences = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = {}
      if (statusFilter) params.status = statusFilter
      const data = await getExperiences(params)
      let list = data.experiences || []

      if (badgeFilter) {
        list = list.filter((e) => e.badge?.trim().toLowerCase() === badgeFilter.toLowerCase())
      }

      if (search) {
        const q = search.toLowerCase()
        list = list.filter((e) =>
          e.role?.toLowerCase().includes(q) ||
          e.company?.toLowerCase().includes(q) ||
          e.location?.toLowerCase().includes(q) ||
          e.summary?.toLowerCase().includes(q) ||
          e.primaryTags?.some((t) => t.toLowerCase().includes(q))
        )
      }

      setExperiences(list)
    } catch {
      setError('Failed to load experiences')
    } finally {
      setLoading(false)
    }
  }, [statusFilter, badgeFilter, search])

  useEffect(() => {
    fetchExperiences()
  }, [fetchExperiences])

  // Real-time socket refresh
  useSocketRefresh('content:updated', fetchExperiences, { type: 'experience' })
  useSocketRefresh('experience:updated', fetchExperiences)

  // Stats
  const stats = useMemo(() => {
    const total = experiences.length
    const published = experiences.filter((e) => e.status === 'PUBLISHED').length
    const featured = experiences.filter((e) => e.featured).length
    const drafts = experiences.filter((e) => e.status === 'DRAFT').length
    return { total, published, featured, drafts }
  }, [experiences])

  // Distinct badges for filter
  const distinctBadges = useMemo(() => {
    const badges = experiences.map((e) => e.badge?.trim()).filter(Boolean)
    return Array.from(new Set(badges))
  }, [experiences])

  const openCreate = () => {
    setForm({
      ...emptyForm,
      displayOrder: experiences.length + 1,
    })
    setEditId(null)
    setTagInput('')
    setExtraTagInput('')
    setContributionInput('')
    setShowForm(true)
  }

  const openEdit = (exp) => {
    setForm({
      badge: exp.badge || 'Full-Time',
      role: exp.role || '',
      company: exp.company || '',
      companyUrl: exp.companyUrl || '',
      logo: exp.logo || '',
      period: exp.period || '',
      dateYear: exp.dateYear || '',
      dateSub: exp.dateSub || '',
      location: exp.location || '',
      summary: exp.summary || '',
      primaryTags: exp.primaryTags || [],
      extraTags: exp.extraTags || [],
      contributions: exp.contributions || [],
      featured: exp.featured || false,
      status: exp.status || 'PUBLISHED',
      displayOrder: exp.displayOrder ?? 0,
      analyticsEnabled: exp.analyticsEnabled ?? true,
      viewCount: exp.viewCount || 0,
    })
    setEditId(exp._id)
    setTagInput('')
    setExtraTagInput('')
    setContributionInput('')
    setShowForm(true)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!form.role.trim() || !form.company.trim()) {
      setToast({ type: 'error', message: 'Role and Company are required' })
      return
    }

    setSaving(true)
    try {
      const payload = {
        ...form,
        badge: form.badge.trim() || 'Experience',
        dateYear: form.dateYear.trim() || form.period.trim() || '2024',
      }

      if (editId) {
        await updateExperience(editId, payload)
        setToast({ type: 'success', message: 'Experience updated successfully' })
      } else {
        await createExperience(payload)
        setToast({ type: 'success', message: 'Experience created successfully' })
      }

      setShowForm(false)
      fetchExperiences()
    } catch (err) {
      setToast({ type: 'error', message: err.response?.data?.message || 'Failed to save experience' })
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteExperience(deleteTarget._id)
      setToast({ type: 'success', message: 'Experience deleted' })
      setDeleteTarget(null)
      fetchExperiences()
    } catch {
      setToast({ type: 'error', message: 'Failed to delete experience' })
    } finally {
      setDeleting(false)
    }
  }

  const toggleFeatured = async (exp) => {
    try {
      const next = !exp.featured
      await updateExperience(exp._id, { featured: next })
      setToast({
        type: 'success',
        message: next ? 'Marked as featured' : 'Removed from featured',
      })
      fetchExperiences()
    } catch {
      setToast({ type: 'error', message: 'Failed to update featured status' })
    }
  }

  const cycleStatus = async (exp) => {
    const sequence = ['DRAFT', 'PUBLISHED', 'ARCHIVED']
    const nextIdx = (sequence.indexOf(exp.status) + 1) % sequence.length
    const nextStatus = sequence[nextIdx]
    try {
      await updateExperience(exp._id, { status: nextStatus })
      setToast({ type: 'success', message: `Status changed to ${nextStatus}` })
      fetchExperiences()
    } catch {
      setToast({ type: 'error', message: 'Failed to update status' })
    }
  }

  const toggleExpand = (id) => {
    setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  // Tag helper
  const addTag = (type) => {
    const inputVal = type === 'primary' ? tagInput.trim() : extraTagInput.trim()
    if (!inputVal) return

    const field = type === 'primary' ? 'primaryTags' : 'extraTags'
    if (form[field].includes(inputVal)) return

    setForm((prev) => ({
      ...prev,
      [field]: [...prev[field], inputVal],
    }))

    if (type === 'primary') setTagInput('')
    else setExtraTagInput('')
  }

  const removeTag = (type, idx) => {
    const field = type === 'primary' ? 'primaryTags' : 'extraTags'
    setForm((prev) => ({
      ...prev,
      [field]: prev[field].filter((_, i) => i !== idx),
    }))
  }

  // Contribution helper
  const addContribution = () => {
    if (!contributionInput.trim()) return
    setForm((prev) => ({
      ...prev,
      contributions: [...prev.contributions, contributionInput.trim()],
    }))
    setContributionInput('')
  }

  const removeContribution = (idx) => {
    setForm((prev) => ({
      ...prev,
      contributions: prev.contributions.filter((_, i) => i !== idx),
    }))
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4 sm:px-6 py-6">
      {/* ── Page Header ── */}
      <PageHeader
        title="Experience Management"
        subtitle="Manage professional milestones, production roles, achievements, and tech stacks"
        action={{ label: 'Add Experience', icon: Plus, onClick: openCreate }}
      />

      {/* ── Live Metric Counter Cards ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-wider">
            <span>Total Roles</span>
            <Briefcase size={16} className="text-indigo-600 dark:text-indigo-400" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white mt-1">
            {stats.total}
          </p>
        </div>

        <div className="rounded-2xl p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-wider">
            <span>Published</span>
            <Eye size={16} className="text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {stats.published}
          </p>
        </div>

        <div className="rounded-2xl p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-wider">
            <span>Featured</span>
            <Star size={16} className="text-amber-500" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-amber-500 mt-1">
            {stats.featured}
          </p>
        </div>

        <div className="rounded-2xl p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-wider">
            <span>Drafts</span>
            <Layers size={16} className="text-slate-400" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-slate-600 dark:text-slate-300 mt-1">
            {stats.drafts}
          </p>
        </div>
      </div>

      {/* ── Filters & Search Toolbar ── */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by role, company, location, tech stack..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 transition-all shadow-xs"
          />
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3.5 py-2.5 text-xs sm:text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 shadow-xs"
          >
            <option value="">All Statuses</option>
            {statusOptions.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>

          {/* Badge Filter */}
          {distinctBadges.length > 0 && (
            <select
              value={badgeFilter}
              onChange={(e) => setBadgeFilter(e.target.value)}
              className="px-3.5 py-2.5 text-xs sm:text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 shadow-xs"
            >
              <option value="">All Badges</option>
              {distinctBadges.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          )}

          {/* Refresh Button */}
          <button
            type="button"
            onClick={fetchExperiences}
            className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-indigo-600 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-xs"
            title="Refresh list"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* ── Experience Cards List ── */}
      {loading ? (
        <div className="grid gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-40 rounded-2xl bg-slate-100 dark:bg-slate-800 animate-pulse border border-slate-200 dark:border-slate-700/50" />
          ))}
        </div>
      ) : error ? (
        <div className="text-center py-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8">
          <p className="text-rose-500 mb-4 font-semibold">{error}</p>
          <button
            type="button"
            onClick={fetchExperiences}
            className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs"
          >
            <RefreshCw size={14} className="inline mr-1.5" /> Retry Loading
          </button>
        </div>
      ) : experiences.length === 0 ? (
        <div className="text-center py-16 bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8">
          <Briefcase size={48} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
          <h3 className="text-base font-bold text-slate-900 dark:text-white mb-1">
            No experiences found
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mb-5 max-w-sm mx-auto">
            {search || statusFilter || badgeFilter
              ? 'No experiences matched your search criteria.'
              : 'Add your professional milestones, roles, and company achievements.'}
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm transition-colors cursor-pointer"
          >
            <Plus size={15} />
            <span>Add Experience</span>
          </button>
        </div>
      ) : (
        <div className="grid gap-4">
          {experiences.map((exp) => {
            const isExpanded = !!expandedCards[exp._id]
            const tags = exp.primaryTags?.length ? exp.primaryTags : (exp.tags || [])
            const statusStyle = statusOptions.find((s) => s.value === exp.status)?.color || 'bg-slate-100 text-slate-700'

            return (
              <motion.div
                key={exp._id}
                layout
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs hover:shadow-md transition-all group"
              >
                {/* Header row */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-start gap-4">
                    {/* Logo / Thumbnail */}
                    <div className="w-13 h-13 shrink-0 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 shadow-xs flex items-center justify-center p-2">
                      {exp.logo ? (
                        <img
                          src={exp.logo}
                          alt={exp.company}
                          className="w-full h-full object-contain select-none"
                          onError={(e) => {
                            e.target.style.display = 'none'
                            e.target.parentNode.innerHTML = '<span class="text-indigo-600 font-bold text-lg">💼</span>'
                          }}
                        />
                      ) : (
                        <Building2 size={24} className="text-indigo-600 dark:text-indigo-400" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/80">
                          {exp.badge}
                        </span>
                        <h3 className="font-extrabold text-base sm:text-lg text-slate-900 dark:text-white">
                          {exp.role}
                        </h3>
                      </div>

                      <div className="flex items-center gap-2 mt-1 text-xs text-slate-600 dark:text-slate-400 flex-wrap">
                        <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                          {exp.company}
                          {exp.companyUrl && (
                            <a
                              href={exp.companyUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center"
                              title="Visit company website"
                            >
                              <ExternalLink size={11} className="ml-0.5" />
                            </a>
                          )}
                        </span>
                        {exp.period && (
                          <span className="flex items-center gap-1 text-slate-500">
                            · <Calendar size={12} /> {exp.period}
                          </span>
                        )}
                        {exp.location && (
                          <span className="flex items-center gap-1 text-slate-500">
                            · <MapPin size={12} /> {exp.location}
                          </span>
                        )}
                        {exp.displayOrder !== undefined && (
                          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                            Order: #{exp.displayOrder}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Actions & Status Quick Toggles */}
                  <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                    {/* Featured Star Toggle */}
                    <button
                      type="button"
                      onClick={() => toggleFeatured(exp)}
                      className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                        exp.featured
                          ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-500'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 text-slate-400 hover:text-amber-500'
                      }`}
                      title={exp.featured ? 'Featured (click to unfeature)' : 'Mark as featured'}
                    >
                      <Star size={15} className={exp.featured ? 'fill-amber-400 text-amber-500' : ''} />
                    </button>

                    {/* Status Badge (Click to Cycle) */}
                    <button
                      type="button"
                      onClick={() => cycleStatus(exp)}
                      className={`px-3 py-1 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${statusStyle}`}
                      title="Click to cycle status: Draft → Published → Archived"
                    >
                      {exp.status}
                    </button>

                    {/* Edit Button */}
                    <button
                      type="button"
                      onClick={() => openEdit(exp)}
                      className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors cursor-pointer"
                      title="Edit experience"
                    >
                      <Edit2 size={15} />
                    </button>

                    {/* Delete Button */}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(exp)}
                      className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                      title="Delete experience"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {/* Summary snippet */}
                {exp.summary && (
                  <div className="mt-3 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    <FormattedText text={exp.summary} as="p" className="line-clamp-2" />
                  </div>
                )}

                {/* Brand Tech Pills */}
                {tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                    {tags.map((t) => (
                      <ProjectTechPill key={t} name={t} size="sm" />
                    ))}
                    {exp.extraTags?.map((t) => (
                      <ProjectTechPill key={t} name={t} size="sm" />
                    ))}
                  </div>
                )}

                {/* Contributions Accordion Toggle */}
                {exp.contributions && exp.contributions.length > 0 && (
                  <div className="mt-3 pt-2">
                    <button
                      type="button"
                      onClick={() => toggleExpand(exp._id)}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      <span>{exp.contributions.length} Key Achievements</span>
                      {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>

                    <AnimatePresence>
                      {isExpanded && (
                        <motion.ul
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="mt-2.5 space-y-1.5 pl-2 overflow-hidden"
                        >
                          {exp.contributions.map((c, i) => (
                            <li key={i} className="text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2">
                              <CheckCircle2 size={13} className="text-emerald-500 shrink-0 mt-0.5" />
                              <span>{c}</span>
                            </li>
                          ))}
                        </motion.ul>
                      )}
                    </AnimatePresence>
                  </div>
                )}
              </motion.div>
            )
          })}
        </div>
      )}

      {/* ── Create / Edit Experience In-Page Modal ── */}
      <AnimatePresence>
        {showForm && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/60 backdrop-blur-md"
            onClick={() => setShowForm(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-3xl max-h-[90vh] flex flex-col rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                    <Briefcase size={20} />
                  </div>
                  <div>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white">
                      {editId ? 'Edit Experience' : 'Create New Experience'}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Fill in the company, timeline, description, and technologies
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-white transition-colors cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Modal Scrollable Form Body */}
              <form onSubmit={handleSave} className="overflow-y-auto px-6 py-5 space-y-6 custom-scrollbar flex-1">
                <AdminAIFillBar
                  compact
                  featureType="experience"
                  titleValue={form.role ? `${form.role}${form.company ? ` at ${form.company}` : ''}` : form.company}
                  imageUrl={form.logo}
                  currentValues={{ role: form.role, company: form.company, period: form.period }}
                  uploadFolder="experience"
                  placeholder="Enter role & company (e.g. Flutter Developer at Askuala Link) or upload logo..."
                  onImageUploaded={(url) => setForm((p) => ({ ...p, logo: url }))}
                  onApplyFields={(fields) => {
                    setForm((prev) => applyExperienceFields(prev, fields))
                    setToast({ type: 'success', message: 'AI scanned file & filled Experience form! Review and save.' })
                  }}
                />

                {/* 1. Basic Information */}
                <div className="space-y-4">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                    <Building2 size={14} className="text-indigo-600 dark:text-indigo-400" />
                    <span>Role & Organization</span>
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Role Title <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Senior Software Engineer"
                        value={form.role}
                        onChange={(e) => setForm({ ...form, role: e.target.value })}
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Company / Organization <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Askuala Link"
                        value={form.company}
                        onChange={(e) => setForm({ ...form, company: e.target.value })}
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Badge / Category Label
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Full-Time, Internship, Education"
                        value={form.badge}
                        onChange={(e) => setForm({ ...form, badge: e.target.value })}
                        className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 mb-2"
                      />
                      {/* Badge Presets */}
                      <div className="flex flex-wrap gap-1">
                        {BADGE_PRESETS.map((bp) => (
                          <button
                            key={bp}
                            type="button"
                            onClick={() => setForm({ ...form, badge: bp })}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-colors cursor-pointer ${
                              form.badge === bp
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {bp}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Company Website URL
                      </label>
                      <input
                        type="url"
                        placeholder="https://example.com"
                        value={form.companyUrl}
                        onChange={(e) => setForm({ ...form, companyUrl: e.target.value })}
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />
                    </div>
                  </div>
                </div>

                {/* 2. Timeline & Location */}
                <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                    <Calendar size={14} className="text-indigo-600 dark:text-indigo-400" />
                    <span>Timeline & Location</span>
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Period Display <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Jan 2023 – Present"
                        value={form.period}
                        onChange={(e) => setForm({ ...form, period: e.target.value })}
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Start Year
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. 2023"
                        value={form.dateYear}
                        onChange={(e) => setForm({ ...form, dateYear: e.target.value })}
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        End Date / Sub
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Present or Dec 2023"
                        value={form.dateSub}
                        onChange={(e) => setForm({ ...form, dateSub: e.target.value })}
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Location
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Addis Ababa, Ethiopia or Remote"
                        value={form.location}
                        onChange={(e) => setForm({ ...form, location: e.target.value })}
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Publish Status
                      </label>
                      <select
                        value={form.status}
                        onChange={(e) => setForm({ ...form, status: e.target.value })}
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      >
                        {statusOptions.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Display Priority Order
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={form.displayOrder}
                        onChange={(e) => setForm({ ...form, displayOrder: Number(e.target.value) })}
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-6 pt-1">
                    <label className="inline-flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.featured}
                        onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                        className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 dark:border-slate-700"
                      />
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                        <Star size={13} className="text-amber-500" /> Mark as Featured Milestone
                      </span>
                    </label>
                  </div>
                </div>

                {/* 3. Company Logo Upload */}
                <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                    <Building2 size={14} className="text-indigo-600 dark:text-indigo-400" />
                    <span>Company Logo</span>
                  </h3>

                  <ImageUpload
                    label="Company Logo Image"
                    folder="experience"
                    value={form.logo}
                    onChange={(url) => setForm({ ...form, logo: url })}
                  />

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Or direct logo asset / URL path:
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. /assets/logos/askuala-logo.png or https://..."
                      value={form.logo}
                      onChange={(e) => setForm({ ...form, logo: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                </div>

                {/* 4. Description with Word-style RichTextarea */}
                <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Role Summary & Narrative
                  </h3>
                  <RichTextarea
                    id="experience-summary"
                    label="Experience Summary"
                    placeholder="Describe your role, engineering impact, architectural decisions, and key accomplishments..."
                    value={form.summary}
                    onChange={(val) => setForm({ ...form, summary: val })}
                    rows={4}
                    maxLength={1000}
                  />
                </div>

                {/* 5. Core Technologies & Skills with Real Brand Icons */}
                <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                    <Sparkles size={14} className="text-indigo-600 dark:text-indigo-400" />
                    <span>Core Technologies (Auto Brand Icons)</span>
                  </h3>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Add tech (e.g. React, Docker, Python, Flutter, Node.js) and press Enter"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          addTag('primary')
                        }
                      }}
                      className="flex-1 px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                    />
                    <button
                      type="button"
                      onClick={() => addTag('primary')}
                      className="px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs cursor-pointer"
                    >
                      Add
                    </button>
                  </div>

                  {/* Brand Tech Pills Preview */}
                  {form.primaryTags.length > 0 && (
                    <div className="flex flex-wrap gap-2 p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
                      {form.primaryTags.map((tech, idx) => (
                        <div key={tech} className="relative group inline-flex items-center">
                          <ProjectTechPill name={tech} size="base" />
                          <button
                            type="button"
                            onClick={() => removeTag('primary', idx)}
                            className="ml-1 p-0.5 rounded-full hover:bg-rose-100 dark:hover:bg-rose-900/40 text-slate-400 hover:text-rose-600 transition-colors"
                            title={`Remove ${tech}`}
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 6. Key Achievements & Contributions */}
                <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                    <CheckCircle2 size={14} className="text-indigo-600 dark:text-indigo-400" />
                    <span>Key Achievements & Responsibilities</span>
                  </h3>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Add key achievement (e.g. Reduced query response time by 40%) and press Enter"
                      value={contributionInput}
                      onChange={(e) => setContributionInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          addContribution()
                        }
                      }}
                      className="flex-1 px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                    />
                    <button
                      type="button"
                      onClick={addContribution}
                      className="px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs cursor-pointer"
                    >
                      Add
                    </button>
                  </div>

                  {form.contributions.length > 0 && (
                    <ul className="space-y-2 p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
                      {form.contributions.map((c, idx) => (
                        <li key={idx} className="flex items-start justify-between gap-3 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                          <div className="flex items-start gap-2 flex-1">
                            <CheckCircle2 size={15} className="text-emerald-500 shrink-0 mt-0.5" />
                            <span className="leading-snug">{c}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeContribution(idx)}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer shrink-0"
                            title="Remove achievement"
                          >
                            <Trash2 size={13} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </form>

              {/* Modal Footer */}
              <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition-colors shadow-md cursor-pointer"
                >
                  {saving ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Check size={15} />
                      <span>{editId ? 'Update Experience' : 'Save Experience'}</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Confirm Delete Modal ── */}
      {deleteTarget && (
        <ConfirmModal
          isOpen={true}
          title="Delete Experience"
          message={`Are you sure you want to permanently delete "${deleteTarget.role}" at ${deleteTarget.company}?`}
          confirmLabel={deleting ? 'Deleting...' : 'Delete'}
          isDanger={true}
          onConfirm={handleDelete}
          onClose={() => setDeleteTarget(null)}
        />
      )}

      {/* ── Toast Notifications ── */}
      {toast && (
        <Toast
          type={toast.type}
          message={toast.message}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  )
}
