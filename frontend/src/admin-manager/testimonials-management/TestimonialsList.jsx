import { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Plus, Search, X, Edit2, Trash2, Star, StarOff,
  BadgeCheck, RefreshCw, MessageSquare, Users, TrendingUp,
  Eye, EyeOff, Quote, Building2, ExternalLink, ChevronDown,
} from 'lucide-react'
import PageHeader from '../shared/PageHeader'
import ConfirmModal from '../shared/ConfirmModal'
import Toast from '../shared/Toast'
import ImageUpload from '../shared/ImageUpload'
import AdminAIFillBar from '../shared/AdminAIFillBar'
import { useAdminAIForm } from '../context/AdminContext'
import { applyTestimonialFields } from '../shared/aiFieldMappers'
import {
  getTestimonials, createTestimonial, updateTestimonial, deleteTestimonial,
} from '../../shared/services/testimonialService'
import { useSocket } from '../../shared/context/SocketContext'

const RELATIONSHIP_OPTIONS = ['Supervisor', 'Team Lead', 'Client', 'Colleague', 'Mentor', 'Other']
const STATUS_OPTIONS = [
  { value: 'DRAFT', label: 'Draft', color: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400' },
  { value: 'PUBLISHED', label: 'Published', color: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' },
  { value: 'ARCHIVED', label: 'Archived', color: 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400' },
]

const EMPTY_FORM = {
  name: '', role: '', organization: '', organizationUrl: '', linkedinUrl: '',
  relationship: 'Colleague', avatar: '', content: '', highlights: [],
  project: '', projectUrl: '', verified: false, featured: false,
  status: 'DRAFT', displayOrder: 0, rating: 5,
}

function StarRating({ value, onChange, size = 20 }) {
  const [hovered, setHovered] = useState(0)
  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          onMouseEnter={() => setHovered(star)}
          onMouseLeave={() => setHovered(0)}
          onClick={() => onChange(star)}
          className="transition-transform hover:scale-110"
        >
          <Star
            size={size}
            className={`transition-colors ${(hovered || value) >= star
              ? 'fill-amber-400 text-amber-400'
              : 'text-slate-300 dark:text-slate-600'}`}
          />
        </button>
      ))}
    </div>
  )
}

function StatusBadge({ status }) {
  const opt = STATUS_OPTIONS.find(o => o.value === status) || STATUS_OPTIONS[0]
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${opt.color}`}>
      {opt.label}
    </span>
  )
}

function getInitials(name) {
  return (name || '?').split(' ').map(s => s[0]).join('').slice(0, 2).toUpperCase()
}

export default function TestimonialsList() {
  const [testimonials, setTestimonials] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [toast, setToast] = useState(null)
  const [highlightInput, setHighlightInput] = useState('')
  const { on } = useSocket()

  useAdminAIForm({
    featureType: 'testimonial',
    label: 'Testimonial Form',
    getCurrentValues: () => (showForm ? { name: form.name, role: form.role, organization: form.organization, project: form.project } : {}),
    onFileUploaded: (url, _file, info) => {
      if (info?.isImage && url) setForm((prev) => ({ ...prev, avatar: url }))
    },
    onApplyFields: (fields) => {
      setForm((prev) => applyTestimonialFields(showForm ? prev : EMPTY_FORM, fields, RELATIONSHIP_OPTIONS))
      if (!showForm) {
        setEditId(null)
        setHighlightInput('')
        setShowForm(true)
      }
      setToast({ type: 'success', message: 'AI scanned file & filled testimonial fields! Review and save.' })
    },
  })

  const fetchTestimonials = useCallback(async () => {
    setLoading(true)
    try {
      const params = {}
      if (statusFilter) params.status = statusFilter
      const data = await getTestimonials(params)
      let list = data.testimonials || []
      if (search.trim()) {
        const q = search.toLowerCase()
        list = list.filter(t =>
          t.name?.toLowerCase().includes(q) ||
          t.role?.toLowerCase().includes(q) ||
          t.organization?.toLowerCase().includes(q) ||
          t.content?.toLowerCase().includes(q)
        )
      }
      setTestimonials(list)
    } catch {
      setToast({ type: 'error', message: 'Failed to load testimonials' })
    } finally {
      setLoading(false)
    }
  }, [statusFilter, search])

  useEffect(() => { fetchTestimonials() }, [fetchTestimonials])
  useEffect(() => {
    const cleanup = on('testimonials:updated', fetchTestimonials)
    return cleanup
  }, [on, fetchTestimonials])

  const openCreate = () => { setForm(EMPTY_FORM); setEditId(null); setHighlightInput(''); setShowForm(true) }
  const openEdit = (t) => {
    setForm({
      name: t.name || '', role: t.role || '', organization: t.organization || '',
      organizationUrl: t.organizationUrl || '', linkedinUrl: t.linkedinUrl || '',
      relationship: t.relationship || 'Colleague', avatar: t.avatar || '',
      content: t.content || '', highlights: t.highlights || [],
      project: t.project || '', projectUrl: t.projectUrl || '',
      verified: t.verified || false, featured: t.featured || false,
      status: t.status || 'DRAFT', displayOrder: t.displayOrder || 0,
      rating: t.rating || 5,
    })
    setEditId(t._id)
    setHighlightInput('')
    setShowForm(true)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!form.name.trim() || !form.content.trim()) {
      setToast({ type: 'error', message: 'Name and testimonial content are required' })
      return
    }
    setSaving(true)
    try {
      if (editId) {
        await updateTestimonial(editId, form)
        setToast({ type: 'success', message: 'Testimonial updated!' })
      } else {
        await createTestimonial(form)
        setToast({ type: 'success', message: 'Testimonial created!' })
      }
      setShowForm(false)
      fetchTestimonials()
    } catch (err) {
      setToast({ type: 'error', message: err.response?.data?.message || 'Failed to save' })
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteTestimonial(deleteTarget._id)
      setToast({ type: 'success', message: 'Testimonial deleted' })
      setDeleteTarget(null)
      fetchTestimonials()
    } catch {
      setToast({ type: 'error', message: 'Failed to delete' })
    } finally {
      setDeleting(false)
    }
  }

  const toggleField = async (id, field, value) => {
    try {
      await updateTestimonial(id, { [field]: value })
      setTestimonials(prev => prev.map(t => t._id === id ? { ...t, [field]: value } : t))
    } catch {
      setToast({ type: 'error', message: 'Failed to update' })
    }
  }

  const cycleStatus = async (t) => {
    const order = ['DRAFT', 'PUBLISHED', 'ARCHIVED']
    const nextStatus = order[(order.indexOf(t.status) + 1) % order.length]
    await toggleField(t._id, 'status', nextStatus)
  }

  const addHighlight = () => {
    if (highlightInput.trim()) {
      setForm(prev => ({ ...prev, highlights: [...prev.highlights, highlightInput.trim()] }))
      setHighlightInput('')
    }
  }
  const removeHighlight = (i) => setForm(prev => ({ ...prev, highlights: prev.highlights.filter((_, idx) => idx !== i) }))

  const total = testimonials.length
  const published = testimonials.filter(t => t.status === 'PUBLISHED').length
  const featuredCount = testimonials.filter(t => t.featured).length
  const avgRating = total > 0 ? (testimonials.reduce((s, t) => s + (t.rating || 5), 0) / total).toFixed(1) : '—'

  return (
    <div className="space-y-6">
      <PageHeader
        title="Testimonials"
        subtitle="Manage what others say about your work"
        action={
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition-colors shadow-sm"
          >
            <Plus size={16} />
            Add Testimonial
          </button>
        }
      />

      {/* Stats Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: 'Total', value: total, icon: MessageSquare, color: 'text-indigo-600 dark:text-indigo-400', bg: 'bg-indigo-50 dark:bg-indigo-500/10' },
          { label: 'Published', value: published, icon: Eye, color: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-50 dark:bg-emerald-500/10' },
          { label: 'Featured', value: featuredCount, icon: Star, color: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-50 dark:bg-amber-500/10' },
          { label: 'Avg Rating', value: avgRating, icon: TrendingUp, color: 'text-purple-600 dark:text-purple-400', bg: 'bg-purple-50 dark:bg-purple-500/10' },
        ].map(({ label, value, icon: Icon, color, bg }) => (
          <div key={label} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
            <div className="flex items-center gap-3">
              <div className={`w-9 h-9 rounded-xl ${bg} flex items-center justify-center`}>
                <Icon size={18} className={color} />
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
                <p className="text-xl font-bold text-slate-900 dark:text-white">{value}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by name, role, company, or content..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
              <X size={14} />
            </button>
          )}
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
        >
          <option value="">All Status</option>
          {STATUS_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <button
          onClick={fetchTestimonials}
          className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 hover:border-indigo-300 transition-colors"
          title="Refresh"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 animate-pulse">
              <div className="flex gap-3 mb-3">
                <div className="w-11 h-11 rounded-full bg-slate-200 dark:bg-slate-700" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-3/4" />
                  <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded w-1/2" />
                </div>
              </div>
              <div className="space-y-2">
                <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded" />
                <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded w-5/6" />
              </div>
            </div>
          ))}
        </div>
      ) : testimonials.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-16 text-center">
          <Quote size={40} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
          <p className="text-slate-500 dark:text-slate-400 font-medium">No testimonials found</p>
          <p className="text-sm text-slate-400 dark:text-slate-500 mt-1 mb-4">
            {search || statusFilter ? 'Try adjusting your filters' : 'Add your first testimonial to get started'}
          </p>
          {!search && !statusFilter && (
            <button onClick={openCreate} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700">
              <Plus size={15} /> Add Testimonial
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <AnimatePresence>
            {testimonials.map((t) => (
              <TestimonialCard
                key={t._id}
                testimonial={t}
                onEdit={() => openEdit(t)}
                onDelete={() => setDeleteTarget(t)}
                onToggleFeatured={() => toggleField(t._id, 'featured', !t.featured)}
                onCycleStatus={() => cycleStatus(t)}
              />
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Create / Edit Modal */}
      <AnimatePresence>
        {showForm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
            onClick={(e) => e.target === e.currentTarget && setShowForm(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
            >
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-700">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                    {editId ? 'Edit Testimonial' : 'New Testimonial'}
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {editId ? 'Update the testimonial details' : 'Add a new testimonial to your portfolio'}
                  </p>
                </div>
                <button onClick={() => setShowForm(false)} className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSave} className="flex-1 overflow-y-auto">
                <div className="p-6 space-y-5">
                  <AdminAIFillBar
                    compact
                    featureType="testimonial"
                    titleValue={form.name ? `${form.name} (${form.role || form.organization || ''})` : ''}
                    imageUrl={form.avatar}
                    currentValues={{ name: form.name, role: form.role, organization: form.organization, project: form.project }}
                    placeholder="Enter person/project or attach avatar to draft a polished testimonial..."
                    onImageUploaded={(url) => setForm((prev) => ({ ...prev, avatar: url }))}
                    onApplyFields={(fields) => {
                      setForm((prev) => applyTestimonialFields(prev, fields, RELATIONSHIP_OPTIONS))
                    }}
                  />

                  <div className="flex gap-4">
                    <div className="shrink-0">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">Photo</label>
                      <ImageUpload value={form.avatar} onChange={(url) => setForm(prev => ({ ...prev, avatar: url }))} />
                    </div>
                    <div className="flex-1 space-y-3">
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Full Name *</label>
                        <input value={form.name} onChange={(e) => setForm(prev => ({ ...prev, name: e.target.value }))} placeholder="John Smith" required className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400" />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Role / Title</label>
                        <input value={form.role} onChange={(e) => setForm(prev => ({ ...prev, role: e.target.value }))} placeholder="Senior Engineer" className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400" />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Company / Organization</label>
                      <input value={form.organization} onChange={(e) => setForm(prev => ({ ...prev, organization: e.target.value }))} placeholder="Acme Corp" className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Relationship</label>
                      <select value={form.relationship} onChange={(e) => setForm(prev => ({ ...prev, relationship: e.target.value }))} className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/30">
                        {RELATIONSHIP_OPTIONS.map(r => <option key={r}>{r}</option>)}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">LinkedIn URL</label>
                    <input type="url" value={form.linkedinUrl} onChange={(e) => setForm(prev => ({ ...prev, linkedinUrl: e.target.value }))} placeholder="https://linkedin.com/in/..." className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400" />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">Rating</label>
                    <StarRating value={form.rating} onChange={(v) => setForm(prev => ({ ...prev, rating: v }))} size={22} />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Testimonial Content *</label>
                    <textarea value={form.content} onChange={(e) => setForm(prev => ({ ...prev, content: e.target.value }))} placeholder="What they said about working with you..." rows={4} required className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 resize-none" />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Highlights</label>
                    <div className="flex gap-2">
                      <input value={highlightInput} onChange={(e) => setHighlightInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addHighlight())} placeholder="Add highlight and press Enter" className="flex-1 px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30" />
                      <button type="button" onClick={addHighlight} className="px-3 py-2 text-sm rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 transition-colors">Add</button>
                    </div>
                    {form.highlights.length > 0 && (
                      <div className="flex flex-wrap gap-2 mt-2">
                        {form.highlights.map((h, i) => (
                          <span key={i} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-full bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 font-medium">
                            {h}
                            <button type="button" onClick={() => removeHighlight(i)} className="hover:text-red-500 ml-0.5"><X size={11} /></button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Status</label>
                      <select value={form.status} onChange={(e) => setForm(prev => ({ ...prev, status: e.target.value }))} className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/30">
                        {STATUS_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Display Order</label>
                      <input type="number" value={form.displayOrder} onChange={(e) => setForm(prev => ({ ...prev, displayOrder: +e.target.value }))} className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30" />
                    </div>
                  </div>

                  <div className="flex items-center gap-6 pt-1">
                    {[{ field: 'verified', label: 'Verified', icon: BadgeCheck }, { field: 'featured', label: 'Featured', icon: Star }].map(({ field, label, icon: Icon }) => (
                      <label key={field} className="flex items-center gap-2 cursor-pointer select-none">
                        <button
                          type="button"
                          onClick={() => setForm(prev => ({ ...prev, [field]: !prev[field] }))}
                          className={`relative w-9 h-5 rounded-full transition-colors ${form[field] ? 'bg-indigo-600' : 'bg-slate-200 dark:bg-slate-700'}`}
                        >
                          <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${form[field] ? 'translate-x-4' : ''}`} />
                        </button>
                        <span className="text-sm text-slate-700 dark:text-slate-300 flex items-center gap-1">
                          <Icon size={14} className={form[field] ? 'text-indigo-600' : 'text-slate-400'} />
                          {label}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50">
                  <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors">
                    Cancel
                  </button>
                  <button type="submit" disabled={saving} className="inline-flex items-center gap-2 px-5 py-2 text-sm rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium">
                    {saving ? (
                      <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving...</>
                    ) : editId ? 'Update Testimonial' : 'Create Testimonial'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmModal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Testimonial"
        message={`Delete testimonial from "${deleteTarget?.name}"? This cannot be undone.`}
        confirmText="Delete"
        loading={deleting}
        danger
      />

      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </div>
  )
}

function TestimonialCard({ testimonial: t, onEdit, onDelete, onToggleFeatured, onCycleStatus }) {
  const initials = getInitials(t.name)

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs hover:shadow-md transition-shadow flex flex-col overflow-hidden"
    >
      <div className="p-4 flex items-start gap-3">
        <div className="shrink-0">
          {t.avatar ? (
            <img src={t.avatar} alt={t.name} className="w-11 h-11 rounded-full object-cover ring-2 ring-slate-200 dark:ring-slate-700" />
          ) : (
            <div className="w-11 h-11 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white text-sm font-bold">
              {initials}
            </div>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="font-semibold text-slate-900 dark:text-white text-sm truncate">{t.name}</p>
            {t.verified && <BadgeCheck size={14} className="text-indigo-500 shrink-0" />}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{t.role}</p>
          {t.organization && (
            <p className="text-xs text-slate-400 dark:text-slate-500 truncate flex items-center gap-1 mt-0.5">
              <Building2 size={11} />
              {t.organization}
            </p>
          )}
        </div>
        <button
          onClick={onToggleFeatured}
          className={`p-1.5 rounded-lg transition-colors ${t.featured ? 'text-amber-500' : 'text-slate-300 dark:text-slate-600 hover:text-amber-400'}`}
          title={t.featured ? 'Remove featured' : 'Mark as featured'}
        >
          <Star size={16} className={t.featured ? 'fill-amber-400' : ''} />
        </button>
      </div>

      <div className="px-4 pb-2 flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map(s => (
          <Star key={s} size={12} className={`${s <= (t.rating || 5) ? 'fill-amber-400 text-amber-400' : 'text-slate-200 dark:text-slate-700'}`} />
        ))}
        <span className="text-xs text-slate-400 ml-1">{t.rating || 5}.0</span>
      </div>

      <div className="px-4 pb-3 flex-1">
        <div className="relative pl-4">
          <Quote size={18} className="text-indigo-200 dark:text-indigo-800 absolute -top-1 -left-0.5" />
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3 italic">
            {t.content}
          </p>
        </div>
      </div>

      {t.highlights?.length > 0 && (
        <div className="px-4 pb-3 flex flex-wrap gap-1.5">
          {t.highlights.slice(0, 3).map((h, i) => (
            <span key={i} className="text-xs px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 font-medium">
              {h}
            </span>
          ))}
          {t.highlights.length > 3 && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500">
              +{t.highlights.length - 3}
            </span>
          )}
        </div>
      )}

      <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
        <button onClick={onCycleStatus} title="Click to cycle status">
          <StatusBadge status={t.status} />
        </button>
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button onClick={onEdit} className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition-colors" title="Edit">
            <Edit2 size={15} />
          </button>
          <button onClick={onDelete} className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors" title="Delete">
            <Trash2 size={15} />
          </button>
        </div>
      </div>
    </motion.div>
  )
}
