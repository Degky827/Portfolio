import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Plus, Search, X, Edit2, Trash2, RefreshCw,
  Star, Check, CheckCircle2, Code2, Layers, Layout,
  Server, Smartphone, Network, Database, Cpu, Globe,
  Terminal, Zap, Sparkles, FolderPlus, Eye, EyeOff,
  ExternalLink, Upload, AlertCircle, ArrowUpRight,
  TrendingUp, Award, Box, Scale, Image as ImageIcon,
} from 'lucide-react'
import PageHeader from '../shared/PageHeader'
import ConfirmModal from '../shared/ConfirmModal'
import Toast from '../shared/Toast'
import MediaPicker from '../shared/MediaPicker'
import RichTextarea from '../shared/RichTextarea'
import AdminAIFillBar from '../shared/AdminAIFillBar'
import { useAdminAIForm } from '../context/AdminContext'
import { applySkillFields } from '../shared/aiFieldMappers'
import FormattedText from '../../shared/components/FormattedText'
import {
  getSkills,
  createSkill,
  updateSkill,
  deleteSkill,
} from '../../shared/services/skillService'
import {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
} from '../../shared/services/categoryService'
import { uploadMedia } from '../../shared/services/mediaService'
import { getMediaUrl } from '../../shared/services/api'
import { useSocketRefresh } from '../../shared/hooks/useSocketRefresh'
import { getSiteSettings, updateSiteSettings } from '../../shared/services/siteSettingsService'

// ── Default 4 Core Categories ──
const DEFAULT_FOUR_CATEGORIES = [
  {
    key: 'frontend',
    title: 'Frontend Development',
    color: '#0284c7',
    iconType: 'frontend',
    description: 'Modern user interfaces, reactive state, and client-side web frameworks',
  },
  {
    key: 'backend',
    title: 'Backend Development',
    color: '#10b981',
    iconType: 'backend',
    description: 'Scalable server runtimes, REST/GraphQL APIs, microservices, and databases',
  },
  {
    key: 'mobile',
    title: 'Mobile Development',
    color: '#3b82f6',
    iconType: 'mobile',
    description: 'Cross-platform mobile applications, Flutter widgets, and device hardware APIs',
  },
  {
    key: 'networking',
    title: 'Networking & Security',
    color: '#0ea5e9',
    iconType: 'networking',
    description: 'Enterprise routing protocols, VLANs, Cisco topologies, and zero-trust architectures',
  },
]

// ── Icon Presets for Categories ──
const CATEGORY_ICON_PRESETS = [
  { id: 'frontend', label: 'Frontend / UI', icon: Layout },
  { id: 'backend', label: 'Backend / Server', icon: Server },
  { id: 'mobile', label: 'Mobile / Flutter', icon: Smartphone },
  { id: 'networking', label: 'Networking / Cisco', icon: Network },
  { id: 'database', label: 'Database & Cloud', icon: Database },
  { id: 'devops', label: 'DevOps & Architecture', icon: Layers },
  { id: 'ai', label: 'AI & Data Science', icon: Cpu },
  { id: 'code', label: 'General Programming', icon: Code2 },
  { id: 'terminal', label: 'CLI & Scripting', icon: Terminal },
]

// ── Color Presets for Categories ──
const COLOR_PRESETS = [
  { label: 'Indigo / Violet', value: '#0284c7' },
  { label: 'Emerald / Green', value: '#10b981' },
  { label: 'Blue / Sky', value: '#3b82f6' },
  { label: 'Purple / Grape', value: '#0ea5e9' },
  { label: 'Amber / Gold', value: '#f59e0b' },
  { label: 'Cyan / Teal', value: '#06b6d4' },
  { label: 'Rose / Pink', value: '#f43f5e' },
  { label: 'Red / Ruby', value: '#ef4444' },
]

const initialSkillForm = {
  name: '',
  category: 'Frontend Development',
  proficiency: 85,
  icon: '',
  description: '',
  featured: false,
  status: 'active',
  displayOrder: 0,
}

const initialCategoryForm = {
  title: '',
  color: '#0284c7',
  iconType: 'code',
  description: '',
}

export default function SkillsList() {
  const [skills, setSkills] = useState([])
  const [categories, setCategories] = useState(DEFAULT_FOUR_CATEGORIES)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [featuredFilter, setFeaturedFilter] = useState('')
  const [toast, setToast] = useState(null)

  // Skill Form Modal
  const [isSkillModalOpen, setIsSkillModalOpen] = useState(false)
  const [editingSkill, setEditingSkill] = useState(null)
  const [skillFormData, setSkillFormData] = useState(initialSkillForm)
  const [submittingSkill, setSubmittingSkill] = useState(false)

  // Category Form Modal
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false)
  const [editingCategory, setEditingCategory] = useState(null)
  const [categoryFormData, setCategoryFormData] = useState(initialCategoryForm)
  const [submittingCategory, setSubmittingCategory] = useState(false)

  // Delete Confirmations
  const [deleteSkillTarget, setDeleteSkillTarget] = useState(null)
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  // Uploading Icon
  const fileInputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false)

  const showToast = (message, type = 'success') => {
    setToast({ message, type })
  }

  const [publicSkillsMode, setPublicSkillsMode] = useState('3d')
  const [savingViewMode, setSavingViewMode] = useState(false)

  useEffect(() => {
    getSiteSettings()
      .then((res) => {
        const mode = res?.settings?.skillsViewMode
        if (mode === '3d' || mode === 'balanced') {
          setPublicSkillsMode(mode)
        }
      })
      .catch(() => {})
  }, [])

  const handleSavePublicViewMode = async (mode) => {
    if (savingViewMode || mode === publicSkillsMode) return
    setSavingViewMode(true)
    const prev = publicSkillsMode
    setPublicSkillsMode(mode)
    try {
      await updateSiteSettings({ skillsViewMode: mode })
      showToast(
        mode === 'balanced'
          ? 'Public Skills page set to Balanced 3D Orbit Cards!'
          : 'Public Skills page set to 3D Ecosystem!',
      )
    } catch {
      setPublicSkillsMode(prev)
      showToast('Failed to update public skills view mode', 'error')
    } finally {
      setSavingViewMode(false)
    }
  }

  useAdminAIForm({
    featureType: 'skill',
    label: 'Skills Form',
    getCurrentValues: () => (isSkillModalOpen ? skillFormData : {}),
    onFileUploaded: (url, _file, info) => {
      if (info?.isImage && url) {
        setSkillFormData((prev) => ({ ...prev, icon: url }))
      }
    },
    onApplyFields: (fields) => {
      setSkillFormData((prev) => {
        const base = isSkillModalOpen ? prev : initialSkillForm
        return applySkillFields(base, fields, categories)
      })
      if (!isSkillModalOpen) {
        setEditingSkill(null)
        setIsSkillModalOpen(true)
      }
      showToast('AI scanned file & filled Skill form! Review and save.')
    },
  })

  // ── Fetch All Categories & Skills ──
  const fetchData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true)
    try {
      // 1. Fetch Categories
      try {
        const catRes = await getCategories()
        const fetchedCats = catRes?.categories || (Array.isArray(catRes) ? catRes : [])
        if (fetchedCats.length > 0) {
          // Merge with defaults to ensure keys and descriptions exist
          const merged = fetchedCats.map((fc, idx) => {
            const def = DEFAULT_FOUR_CATEGORIES.find(
              (d) => d.title.toLowerCase() === (fc.title || fc.name || '').toLowerCase()
            )
            return {
              _id: fc._id,
              key: fc.key || def?.key || `cat-${idx + 1}`,
              title: fc.title || fc.name || 'Untitled Category',
              color: fc.color || def?.color || '#0284c7',
              iconType: fc.icon || fc.iconType || def?.iconType || 'code',
              description: fc.description || def?.description || '',
            }
          })
          setCategories(merged)
        } else {
          setCategories(DEFAULT_FOUR_CATEGORIES)
        }
      } catch (catErr) {
        console.warn('[skills-cms] Categories fallback to defaults:', catErr)
        setCategories(DEFAULT_FOUR_CATEGORIES)
      }

      // 2. Fetch Skills (limit 200 to get full list for category cards)
      const skillsRes = await getSkills({ limit: 200 })
      const rawSkills = skillsRes?.skills || []
      setSkills(rawSkills)
    } catch (err) {
      console.error('[skills-cms] Error fetching data:', err)
      showToast('Failed to load skills data', 'error')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  // ── Real-Time Socket Synchronization ──
  useSocketRefresh('content:updated', () => fetchData(true), { type: 'skills' })
  useSocketRefresh('content:updated', () => fetchData(true), { type: 'categories' })

  // ── Filtered Skills ──
  const filteredSkills = useMemo(() => {
    return skills.filter((skill) => {
      if (search) {
        const q = search.toLowerCase()
        const matchesName = skill.name?.toLowerCase().includes(q)
        const matchesDesc = skill.description?.toLowerCase().includes(q)
        const matchesCat = skill.category?.toLowerCase().includes(q)
        if (!matchesName && !matchesDesc && !matchesCat) return false
      }
      if (statusFilter && skill.status !== statusFilter) return false
      if (featuredFilter === 'true' && !skill.featured) return false
      if (featuredFilter === 'false' && skill.featured) return false
      return true
    })
  }, [skills, search, statusFilter, featuredFilter])

  // ── Group Skills by Category ──
  const skillsByCategory = useMemo(() => {
    const map = {}
    categories.forEach((cat) => {
      map[cat.title] = []
    })

    const unassigned = []

    filteredSkills.forEach((skill) => {
      const matchingCat = categories.find(
        (c) =>
          c.title.toLowerCase().trim() === (skill.category || '').toLowerCase().trim() ||
          (c.key && c.key.toLowerCase() === (skill.category || '').toLowerCase().trim())
      )

      if (matchingCat) {
        map[matchingCat.title].push(skill)
      } else {
        unassigned.push(skill)
      }
    })

    return { map, unassigned }
  }, [categories, filteredSkills])

  // ── Open Skill Modal to Add Language for a specific Category ──
  const handleOpenAddLanguageForCategory = (categoryTitle) => {
    setEditingSkill(null)
    setSkillFormData({
      ...initialSkillForm,
      category: categoryTitle,
      displayOrder: skills.length + 1,
    })
    setIsSkillModalOpen(true)
  }

  // ── Open Skill Modal to Edit ──
  const handleOpenEditSkill = (skill) => {
    setEditingSkill(skill)
    setSkillFormData({
      name: skill.name || '',
      category: skill.category || categories[0]?.title || 'Frontend Development',
      proficiency: skill.proficiency ?? 85,
      icon: skill.icon || '',
      description: skill.description || '',
      featured: Boolean(skill.featured),
      status: skill.status || 'active',
      displayOrder: skill.displayOrder || 0,
    })
    setIsSkillModalOpen(true)
  }

  // ── Save / Update Skill ──
  const handleSubmitSkill = async (e) => {
    e.preventDefault()
    if (!skillFormData.name.trim()) {
      showToast('Skill name is required', 'error')
      return
    }

    setSubmittingSkill(true)
    try {
      const payload = {
        name: skillFormData.name.trim(),
        category: skillFormData.category,
        proficiency: Number(skillFormData.proficiency) || 85,
        icon: skillFormData.icon,
        description: skillFormData.description,
        featured: skillFormData.featured,
        status: skillFormData.status,
        displayOrder: Number(skillFormData.displayOrder) || 0,
      }

      if (editingSkill) {
        await updateSkill(editingSkill._id, payload)
        showToast(`"${payload.name}" updated successfully`)
      } else {
        await createSkill(payload)
        showToast(`"${payload.name}" added to ${payload.category}`)
      }
      setIsSkillModalOpen(false)
      fetchData(true)
    } catch (err) {
      console.error('Failed to save skill:', err)
      showToast(err.response?.data?.message || 'Failed to save skill', 'error')
    } finally {
      setSubmittingSkill(false)
    }
  }

  // ── Delete Skill ──
  const handleDeleteSkillConfirm = async () => {
    if (!deleteSkillTarget) return
    setDeleting(true)
    try {
      await deleteSkill(deleteSkillTarget._id)
      showToast(`"${deleteSkillTarget.name}" deleted successfully`)
      setDeleteSkillTarget(null)
      fetchData(true)
    } catch (err) {
      console.error('Delete failed:', err)
      showToast('Failed to delete skill', 'error')
    } finally {
      setDeleting(false)
    }
  }

  // ── Toggle Skill Status (Active / Inactive) ──
  const handleToggleStatus = async (skill) => {
    try {
      const nextStatus = skill.status === 'active' ? 'inactive' : 'active'
      await updateSkill(skill._id, { status: nextStatus })
      setSkills((prev) =>
        prev.map((s) => (s._id === skill._id ? { ...s, status: nextStatus } : s))
      )
      showToast(`Skill status changed to ${nextStatus}`)
    } catch (err) {
      console.error('Failed to toggle status:', err)
      showToast('Failed to update status', 'error')
    }
  }

  // ── Toggle Featured ──
  const handleToggleFeatured = async (skill) => {
    try {
      const nextFeatured = !skill.featured
      await updateSkill(skill._id, { featured: nextFeatured })
      setSkills((prev) =>
        prev.map((s) => (s._id === skill._id ? { ...s, featured: nextFeatured } : s))
      )
      showToast(nextFeatured ? 'Marked as featured' : 'Removed from featured')
    } catch (err) {
      console.error('Failed to toggle featured:', err)
      showToast('Failed to update featured flag', 'error')
    }
  }

  // ── Category Create / Edit Modal ──
  const handleOpenCreateCategory = () => {
    setEditingCategory(null)
    setCategoryFormData({
      title: '',
      color: '#0284c7',
      iconType: 'code',
      description: '',
    })
    setIsCategoryModalOpen(true)
  }

  const handleOpenEditCategory = (cat) => {
    setEditingCategory(cat)
    setCategoryFormData({
      title: cat.title,
      color: cat.color || '#0284c7',
      iconType: cat.iconType || 'code',
      description: cat.description || '',
    })
    setIsCategoryModalOpen(true)
  }

  const handleSubmitCategory = async (e) => {
    e.preventDefault()
    if (!categoryFormData.title.trim()) {
      showToast('Category title is required', 'error')
      return
    }

    setSubmittingCategory(true)
    try {
      if (editingCategory) {
        // If updating an existing category with DB _id
        if (editingCategory._id) {
          await updateCategory(editingCategory._id, {
            title: categoryFormData.title.trim(),
            color: categoryFormData.color,
            icon: categoryFormData.iconType,
          })
        }
        // Update local list
        setCategories((prev) =>
          prev.map((c) =>
            c.title === editingCategory.title
              ? {
                  ...c,
                  title: categoryFormData.title.trim(),
                  color: categoryFormData.color,
                  iconType: categoryFormData.iconType,
                  description: categoryFormData.description,
                }
              : c
          )
        )
        showToast(`Category "${categoryFormData.title}" updated`)
      } else {
        // Create new category
        let newDbCat = null
        try {
          const res = await createCategory({
            title: categoryFormData.title.trim(),
            color: categoryFormData.color,
            icon: categoryFormData.iconType,
            order: categories.length,
            type: 'skills',
          })
          newDbCat = res?.category
        } catch (dbErr) {
          console.warn('[skills-cms] createCategory DB warning:', dbErr)
        }

        const newCatObj = {
          _id: newDbCat?._id || `cat-${Date.now()}`,
          key: `cat-${Date.now()}`,
          title: categoryFormData.title.trim(),
          color: categoryFormData.color,
          iconType: categoryFormData.iconType,
          description: categoryFormData.description,
        }
        setCategories((prev) => [...prev, newCatObj])
        showToast(`Card Category "${newCatObj.title}" created!`)
      }
      setIsCategoryModalOpen(false)
      fetchData(true)
    } catch (err) {
      console.error('Failed to save category:', err)
      showToast(err.response?.data?.message || 'Failed to save category', 'error')
    } finally {
      setSubmittingCategory(false)
    }
  }

  // ── Delete Category ──
  const handleDeleteCategoryConfirm = async () => {
    if (!deleteCategoryTarget) return
    setDeleting(true)
    try {
      if (deleteCategoryTarget._id) {
        try {
          await deleteCategory(deleteCategoryTarget._id)
        } catch (dbDelErr) {
          console.warn('deleteCategory DB call error:', dbDelErr)
        }
      }

      // Also delete skills belonging to this category
      const targetTitle = deleteCategoryTarget.title
      const skillsInCat = skills.filter((s) => s.category === targetTitle)
      for (const s of skillsInCat) {
        try {
          await deleteSkill(s._id)
        } catch (e) {
          console.warn('Failed deleting skill inside category:', e)
        }
      }

      setCategories((prev) => prev.filter((c) => c.title !== targetTitle))
      showToast(`Category "${targetTitle}" and its languages deleted`)
      setDeleteCategoryTarget(null)
      fetchData(true)
    } catch (err) {
      console.error('Failed to delete category:', err)
      showToast('Failed to delete category', 'error')
    } finally {
      setDeleting(false)
    }
  }

  // ── Handle Upload Icon File ──
  const handleIconUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const res = await uploadMedia(file, { folder: 'skills-icons' })
      const uploadedUrl = res?.media?.url || res?.url
      if (uploadedUrl) {
        setSkillFormData((prev) => ({ ...prev, icon: uploadedUrl }))
        showToast('Icon uploaded successfully!')
      }
    } catch (err) {
      console.error('Failed to upload icon:', err)
      showToast('Failed to upload icon image', 'error')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="space-y-6 pb-20">
      {/* ── Top Header ── */}
      <PageHeader
        title="Skills & Languages Management"
        subtitle={`${skills.length} Languages/Skills registered across ${categories.length} Card Categories`}
        actions={
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setRefreshing(true)
                fetchData()
              }}
              className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer shadow-xs"
              title="Refresh"
            >
              <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
            </button>

            {/* "+ Add Cards Category" button (like Certificates) */}
            <button
              type="button"
              onClick={handleOpenCreateCategory}
              className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-bold flex items-center gap-2 transition-all cursor-pointer shadow-xs"
            >
              <FolderPlus size={16} className="text-blue-500" />
              <span>+ Add Cards Category</span>
            </button>
          </div>
        }
      />

      {/* ── Public Skills Display Form Selector (3D Ecosystem vs Balanced Orbit Cards) ── */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Public Skills Display Format
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Choose which of the two forms visitors see on the public Skills page (no toggle buttons shown publicly).
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 shrink-0">
          <button
            type="button"
            disabled={savingViewMode}
            onClick={() => handleSavePublicViewMode('3d')}
            className={`px-4 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-all cursor-pointer ${
              publicSkillsMode === '3d'
                ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 ring-2 ring-blue-500/20'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:border-slate-400'
            }`}
          >
            <Box size={17} className="shrink-0" />
            <div>
              <p className="text-xs font-extrabold leading-tight">3D Ecosystem View</p>
              <p className="text-[10px] opacity-80">Full interactive 3D studio scene</p>
            </div>
          </button>

          <button
            type="button"
            disabled={savingViewMode}
            onClick={() => handleSavePublicViewMode('balanced')}
            className={`px-4 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-all cursor-pointer ${
              publicSkillsMode === 'balanced'
                ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 ring-2 ring-blue-500/20'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 hover:border-slate-400'
            }`}
          >
            <Scale size={17} className="shrink-0" />
            <div>
              <p className="text-xs font-extrabold leading-tight">Balanced 3D Orbit Cards</p>
              <p className="text-[10px] opacity-80">Frontend, Database, Backend &amp; Tools</p>
            </div>
          </button>
        </div>
      </div>

      {/* ── Search & Filter Bar ── */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search language or skill by name or description..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 focus:outline-none cursor-pointer"
          >
            <option value="">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>

          <select
            value={featuredFilter}
            onChange={(e) => setFeaturedFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 focus:outline-none cursor-pointer"
          >
            <option value="">All Items</option>
            <option value="true">Featured Only</option>
            <option value="false">Standard Only</option>
          </select>

          {(search || statusFilter || featuredFilter) && (
            <button
              type="button"
              onClick={() => {
                setSearch('')
                setStatusFilter('')
                setFeaturedFilter('')
              }}
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline px-2 font-medium cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════
          CARDS EDITOR:
          Each Category is a distinct Editor Block (Card 01, Card 02...)
          Inside EACH category block is an "Add Language" button!
         ══════════════════════════════════════════════════════ */}
      {loading ? (
        <div className="space-y-6">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="rounded-3xl p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse space-y-4"
            >
              <div className="h-10 bg-slate-100 dark:bg-slate-800 rounded-xl w-1/3" />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[1, 2, 3].map((j) => (
                  <div key={j} className="h-28 bg-slate-50 dark:bg-slate-800/60 rounded-2xl" />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-8">
          {categories.map((cat, catIdx) => {
            const catSkills = skillsByCategory.map[cat.title] || []
            const IconPreset =
              CATEGORY_ICON_PRESETS.find((i) => i.id === cat.iconType) || CATEGORY_ICON_PRESETS[0]
            const IconComp = IconPreset.icon || Code2

            return (
              <div
                key={cat._id || cat.key || cat.title}
                className="rounded-3xl p-6 bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-800 shadow-sm relative overflow-hidden transition-all"
                style={{
                  borderLeftColor: cat.color || '#0284c7',
                  borderLeftWidth: '6px',
                }}
              >
                {/* ── Category Top Banner ── */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-3.5">
                    <div
                      className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-md shrink-0"
                      style={{ backgroundColor: cat.color || '#0284c7' }}
                    >
                      <IconComp size={24} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                          Plaque Card 0{catIdx + 1}
                        </span>
                        {catIdx >= 4 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
                            Custom Card
                          </span>
                        )}
                        <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                          {catSkills.length} {catSkills.length === 1 ? 'skill/language' : 'skills/languages'}
                        </span>
                      </div>
                      <h3 className="text-lg font-black text-slate-900 dark:text-white leading-tight mt-1">
                        {cat.title}
                      </h3>
                      {cat.description && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-normal mt-0.5 max-w-xl">
                          {cat.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Card Actions: Edit Category, Delete Category, and ADD LANGUAGE Button */}
                  <div className="flex items-center gap-2 self-start sm:self-center">
                    <button
                      type="button"
                      onClick={() => handleOpenEditCategory(cat)}
                      className="p-2 rounded-xl text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer shadow-xs"
                      title="Edit Category Details"
                    >
                      <Edit2 size={14} />
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteCategoryTarget(cat)}
                      className="p-2 rounded-xl text-red-500 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors cursor-pointer shadow-xs"
                      title={`Delete "${cat.title}" Category`}
                    >
                      <Trash2 size={14} />
                    </button>

                    {/* PROMINENT "ADD LANGUAGE" BUTTON SPECIFIC TO THIS CARD */}
                    <button
                      type="button"
                      onClick={() => handleOpenAddLanguageForCategory(cat.title)}
                      className="px-4 py-2 rounded-xl font-bold text-xs bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
                    >
                      <Plus size={14} />
                      <span>Add Language</span>
                    </button>
                  </div>
                </div>

                {/* ── Languages / Skills List Inside this Category Card ── */}
                <div className="pt-5">
                  {catSkills.length === 0 ? (
                    <div className="text-center py-8 px-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-800">
                      <Code2 size={28} className="mx-auto text-slate-400 mb-2" />
                      <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        No languages or skills added to {cat.title} yet.
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5 mb-3">
                        Click below to register a language or framework under this card.
                      </p>
                      <button
                        type="button"
                        onClick={() => handleOpenAddLanguageForCategory(cat.title)}
                        className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-blue-600 dark:text-blue-400 hover:bg-slate-50 transition-colors cursor-pointer inline-flex items-center gap-1.5 shadow-xs"
                      >
                        <Plus size={13} />
                        <span>Add Language to {cat.title}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                      {catSkills.map((skill) => {
                        const prof = Number(skill.proficiency) || 80
                        const isFeatured = Boolean(skill.featured)
                        const isActive = skill.status === 'active'

                        return (
                          <div
                            key={skill._id}
                            className="p-4 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200/90 dark:border-slate-700/80 hover:shadow-md transition-all flex flex-col justify-between group"
                          >
                            <div>
                              {/* Header: Icon, Name & Proficiency */}
                              <div className="flex items-start justify-between gap-2 mb-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div
                                    className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 overflow-hidden shadow-xs"
                                    style={{ backgroundColor: `${cat.color || '#0284c7'}` }}
                                  >
                                    {skill.icon && skill.icon.startsWith('http') ? (
                                      <img
                                        src={getMediaUrl(skill.icon)}
                                        alt={skill.name}
                                        className="w-full h-full object-contain p-1"
                                      />
                                    ) : (
                                      <Code2 size={18} />
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                        {skill.name}
                                      </h4>
                                      {isFeatured && (
                                        <Star size={12} className="text-amber-400 fill-amber-400 shrink-0" />
                                      )}
                                    </div>
                                    <span className="text-[10px] text-slate-500 font-medium">
                                      {cat.title}
                                    </span>
                                  </div>
                                </div>

                                <span
                                  className="text-xs font-black px-2 py-0.5 rounded-lg border shadow-2xs shrink-0"
                                  style={{
                                    borderColor: `${cat.color || '#0284c7'}40`,
                                    color: cat.color || '#0284c7',
                                    backgroundColor: `${cat.color || '#0284c7'}15`,
                                  }}
                                >
                                  {prof}%
                                </span>
                              </div>

                              {/* Proficiency Progress Bar */}
                              <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden my-2">
                                <motion.div
                                  initial={{ width: 0 }}
                                  animate={{ width: `${prof}%` }}
                                  transition={{ duration: 0.8, ease: 'easeOut' }}
                                  className="h-full rounded-full"
                                  style={{ backgroundColor: cat.color || '#0284c7' }}
                                />
                              </div>

                              {/* Description with FormattedText */}
                              {skill.description && (
                                <FormattedText
                                  text={skill.description}
                                  as="p"
                                  className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed mb-3"
                                />
                              )}
                            </div>

                            {/* Card Footer Actions */}
                            <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                {/* Status Toggle Badge */}
                                <button
                                  type="button"
                                  onClick={() => handleToggleStatus(skill)}
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-colors ${
                                    isActive
                                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800'
                                      : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400 border border-slate-300 dark:border-slate-600'
                                  }`}
                                  title="Click to toggle active status"
                                >
                                  {skill.status}
                                </button>

                                {/* Featured Toggle */}
                                <button
                                  type="button"
                                  onClick={() => handleToggleFeatured(skill)}
                                  className={`p-1 rounded-md cursor-pointer transition-colors ${
                                    isFeatured
                                      ? 'text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                                      : 'text-slate-400 hover:text-amber-400'
                                  }`}
                                  title={isFeatured ? 'Featured on portfolio' : 'Click to mark featured'}
                                >
                                  <Star size={13} className={isFeatured ? 'fill-amber-400' : ''} />
                                </button>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditSkill(skill)}
                                  className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                                  title="Edit Language / Skill"
                                >
                                  <Edit2 size={13} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteSkillTarget(skill)}
                                  className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                                  title="Delete Language / Skill"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            )
          })}

          {/* Unassigned Skills (if any exist) */}
          {skillsByCategory.unassigned.length > 0 && (
            <div className="rounded-3xl p-6 bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-800 shadow-sm border-l-gray-400 border-l-[6px]">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    Additional / Uncategorized Skills
                  </h3>
                  <p className="text-xs text-slate-500">
                    These skills are currently not assigned to the 4 main categories. You can edit them to set their category.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 pt-4">
                {skillsByCategory.unassigned.map((skill) => (
                  <div
                    key={skill._id}
                    className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between"
                  >
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                        {skill.name}
                      </h4>
                      <p className="text-xs text-slate-500">{skill.category || 'No Category'}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenEditSkill(skill)}
                        className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteSkillTarget(skill)}
                        className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════
          SKILL / LANGUAGE CREATION & EDIT MODAL
         ══════════════════════════════════════════════════════ */}
      <AnimatePresence>
        {isSkillModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-3xl p-6 shadow-2xl border border-slate-200 dark:border-slate-800 my-8 max-h-[90vh] overflow-y-auto custom-scrollbar"
            >
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shadow-xs">
                    <Code2 size={20} />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white">
                      {editingSkill ? 'Edit Language / Skill' : 'Add New Language / Skill'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Configure language proficiency, target category card & rich details.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsSkillModalOpen(false)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSubmitSkill} className="space-y-4 pt-4">
                <AdminAIFillBar
                  compact
                  featureType="skill"
                  titleValue={skillFormData.name}
                  imageUrl={skillFormData.icon}
                  currentValues={{ name: skillFormData.name, category: skillFormData.category }}
                  uploadFolder="skills"
                  onImageUploaded={(url) => setSkillFormData((p) => ({ ...p, icon: url }))}
                  onApplyFields={(fields) => {
                    setSkillFormData((prev) => applySkillFields(prev, fields, categories))
                    showToast('AI scanned file & filled skill fields! Review and save.')
                  }}
                />

                {/* Language / Skill Name */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Language / Skill Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={skillFormData.name}
                    onChange={(e) => setSkillFormData({ ...skillFormData, name: e.target.value })}
                    placeholder="e.g. React, TypeScript, Python, Node.js, Flutter, Cisco BGP..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Target Card Category */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Assigned Card Category <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={skillFormData.category}
                    onChange={(e) => setSkillFormData({ ...skillFormData, category: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                  >
                    {categories.map((c) => (
                      <option key={c.title} value={c.title}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Proficiency Level with Slider & Presets */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Proficiency Level: <span className="text-blue-600 dark:text-blue-400 font-black">{skillFormData.proficiency}%</span>
                    </label>
                    <div className="flex gap-1.5">
                      {[25, 50, 75, 90, 100].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setSkillFormData({ ...skillFormData, proficiency: preset })}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                            skillFormData.proficiency === preset
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
                          }`}
                        >
                          {preset}%
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="100"
                    value={skillFormData.proficiency}
                    onChange={(e) => setSkillFormData({ ...skillFormData, proficiency: Number(e.target.value) })}
                    className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                </div>

                {/* Tech Icon / Image URL with Upload Button */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Tech Icon Identifier or Image URL
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={skillFormData.icon}
                      onChange={(e) => setSkillFormData({ ...skillFormData, icon: e.target.value })}
                      placeholder="e.g. react, python, nodejs, flutter or upload image..."
                      className="flex-1 px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleIconUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      {uploading ? (
                        <RefreshCw size={12} className="animate-spin text-blue-500" />
                      ) : (
                        <Upload size={12} />
                      )}
                      <span>Upload</span>
                    </button>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => setMediaPickerOpen(true)}
                      className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <ImageIcon size={12} />
                      <span>Media Library</span>
                    </button>
                  </div>
                </div>

                {/* Description with Word-Style RichTextarea */}
                <RichTextarea
                  label="Description / Experience Details"
                  rows={3}
                  value={skillFormData.description || ''}
                  onChange={(e) => setSkillFormData({ ...skillFormData, description: e.target.value })}
                  placeholder="Key frameworks, libraries, architectures, or production use cases..."
                  helperText="Word formatting: Bold (Ctrl+B), Underline (Ctrl+U), Italic, Lists, and Live Preview."
                />

                {/* Status & Featured Toggles */}
                <div className="grid grid-cols-2 gap-4 pt-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Publication Status
                    </label>
                    <select
                      value={skillFormData.status}
                      onChange={(e) => setSkillFormData({ ...skillFormData, status: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none cursor-pointer"
                    >
                      <option value="active">Active (Visible)</option>
                      <option value="inactive">Inactive (Draft)</option>
                    </select>
                  </div>

                  <div className="flex items-center pt-5">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={skillFormData.featured}
                        onChange={(e) => setSkillFormData({ ...skillFormData, featured: e.target.checked })}
                        className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                      <span>Mark as Featured Skill</span>
                    </label>
                  </div>
                </div>

                {/* Modal Footer */}
                <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
                  {editingSkill ? (
                    <button
                      type="button"
                      onClick={() => {
                        const target = editingSkill
                        setIsSkillModalOpen(false)
                        setDeleteSkillTarget(target)
                      }}
                      className="px-3.5 py-2 rounded-xl text-xs font-bold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/40 flex items-center gap-1.5 cursor-pointer transition-colors"
                      title="Delete this skill"
                    >
                      <Trash2 size={13} />
                      <span>Delete</span>
                    </button>
                  ) : <div />}

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setIsSkillModalOpen(false)}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submittingSkill}
                      className="px-5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white cursor-pointer shadow-md"
                    >
                      {submittingSkill ? 'Saving...' : editingSkill ? 'Update Language / Skill' : 'Save Language / Skill'}
                    </button>
                  </div>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ══════════════════════════════════════════════════════
          CATEGORY CREATION & EDIT MODAL ("+ Add Cards Category")
         ══════════════════════════════════════════════════════ */}
      <AnimatePresence>
        {isCategoryModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl p-6 shadow-2xl border border-slate-200 dark:border-slate-800 my-8"
            >
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shadow-xs">
                    <FolderPlus size={20} />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white">
                      {editingCategory ? 'Edit Card Category' : 'Add New Card Category'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Creates a dedicated card category block with its own language editor.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCategoryModalOpen(false)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSubmitCategory} className="space-y-4 pt-4">
                {/* Category Title */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Card Category Title <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={categoryFormData.title}
                    onChange={(e) => setCategoryFormData({ ...categoryFormData, title: e.target.value })}
                    placeholder="e.g. Cloud Architecture, DevOps & CI/CD, Cyber Security..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Subtitle / Short Description */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Description / Subtitle
                  </label>
                  <input
                    type="text"
                    value={categoryFormData.description}
                    onChange={(e) => setCategoryFormData({ ...categoryFormData, description: e.target.value })}
                    placeholder="e.g. Cloud infrastructure, Docker containerization & AWS deployment"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Category Accent Color */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Accent Plaque Color
                  </label>
                  <div className="flex flex-wrap gap-2 mb-2">
                    {COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => setCategoryFormData({ ...categoryFormData, color: preset.value })}
                        className={`w-7 h-7 rounded-xl flex items-center justify-center transition-transform cursor-pointer ${
                          categoryFormData.color === preset.value
                            ? 'scale-115 ring-2 ring-blue-500 shadow-sm'
                            : 'hover:scale-105'
                        }`}
                        style={{ backgroundColor: preset.value }}
                        title={preset.label}
                      >
                        {categoryFormData.color === preset.value && (
                          <Check size={14} className="text-white drop-shadow-xs" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Category Icon Preset */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Category Icon
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {CATEGORY_ICON_PRESETS.map((item) => {
                      const IconItem = item.icon
                      const isSelected = categoryFormData.iconType === item.id
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setCategoryFormData({ ...categoryFormData, iconType: item.id })}
                          className={`p-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                            isSelected
                              ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 shadow-xs'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          <IconItem size={16} />
                          <span className="truncate">{item.label}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Modal Footer */}
                <div className="flex justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setIsCategoryModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingCategory}
                    className="px-5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white cursor-pointer shadow-md"
                  >
                    {submittingCategory ? 'Saving...' : editingCategory ? 'Update Category' : 'Create Category Card'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Confirm Delete Skill Modal ── */}
      <ConfirmModal
        open={Boolean(deleteSkillTarget)}
        isOpen={Boolean(deleteSkillTarget)}
        title="Delete Language / Skill"
        message={`Are you sure you want to delete "${deleteSkillTarget?.name}"? This action cannot be undone.`}
        confirmText="Delete Skill"
        variant="danger"
        confirmVariant="danger"
        loading={deleting}
        onConfirm={handleDeleteSkillConfirm}
        onCancel={() => setDeleteSkillTarget(null)}
      />

      {/* ── Confirm Delete Category Modal ── */}
      <ConfirmModal
        open={Boolean(deleteCategoryTarget)}
        isOpen={Boolean(deleteCategoryTarget)}
        title="Delete Card Category"
        message={`Are you sure you want to delete the category "${deleteCategoryTarget?.title}"? All languages/skills assigned to this category will also be deleted.`}
        confirmText="Delete Category"
        variant="danger"
        confirmVariant="danger"
        loading={deleting}
        onConfirm={handleDeleteCategoryConfirm}
        onCancel={() => setDeleteCategoryTarget(null)}
      />

      {/* Media Library Picker */}
      <MediaPicker
        open={mediaPickerOpen}
        fileType="image"
        folder="skills-icons"
        title="Select Skill Icon Image"
        onClose={() => setMediaPickerOpen(false)}
        onSelect={(url) => {
          setSkillFormData((prev) => ({ ...prev, icon: url }))
          setMediaPickerOpen(false)
        }}
      />

      {/* ── Toast Notifications ── */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  )
}
