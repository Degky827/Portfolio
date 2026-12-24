import { useState, useEffect, useCallback, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Award, Plus, Search, Edit2, Trash2, ExternalLink,
  Upload, X, Check, Eye, EyeOff, Star, ShieldCheck,
  Code2, GraduationCap, Trophy, Sparkles, RefreshCw,
  FileCheck, Link as LinkIcon, Image as ImageIcon,
  Layers, PlusCircle, FileText, Download, ChevronDown,
  ChevronUp, FolderPlus,
} from 'lucide-react'
import PageHeader from '../shared/PageHeader'
import ConfirmModal from '../shared/ConfirmModal'
import Toast from '../shared/Toast'
import MediaPicker from '../shared/MediaPicker'
import RichTextarea from '../shared/RichTextarea'
import AdminAIFillBar from '../shared/AdminAIFillBar'
import { useAdminAIForm } from '../context/AdminContext'
import { applyCertificateFields } from '../shared/aiFieldMappers'
import {
  getCertificates,
  createCertificate,
  updateCertificate,
  deleteCertificate,
  getCertificateSettings,
  updateCertificateSettings,
} from '../../shared/services/certificateService'
import { uploadMedia } from '../../shared/services/mediaService'
import { getMediaUrl, getDocumentUrl, getCertificateFileUrl } from '../../shared/services/api'

const COLOR_PRESETS = [
  { label: 'Cyan / Sky', value: '#0284c7' },
  { label: 'Teal / Mint', value: '#0d9488' },
  { label: 'Blue / Indigo', value: '#2563eb' },
  { label: 'Amber / Gold', value: '#d97706' },
  { label: 'Purple / Violet', value: '#0284c7' },
  { label: 'Emerald / Green', value: '#10b981' },
  { label: 'Rose / Pink', value: '#f43f5e' },
]

const ICON_PRESETS = [
  { id: 'award', label: 'Award', icon: Award },
  { id: 'coders', label: 'Code', icon: Code2 },
  { id: 'eshe', label: 'Education', icon: GraduationCap },
  { id: 'network', label: 'Security', icon: ShieldCheck },
  { id: 'trophy', label: 'Trophy', icon: Trophy },
]

const DEFAULT_CATEGORIES = [
  {
    key: 'coders',
    title: 'Ethio Coders',
    type: 'Certificate of Completion',
    detail: 'Advanced Web Development',
    issuer: 'Ministry of Innovation and Technology & Udacity',
    issueDate: '2024',
    iconType: 'coders',
    badgeColor: '#0284c7',
    displayOrder: 1,
  },
  {
    key: 'eshe',
    title: 'e-SHE',
    type: 'e-SHE Online Learning',
    detail: 'Digital Skills for Professionals',
    issuer: 'Ministry of Education & Arizona State University',
    issueDate: '2023',
    iconType: 'eshe',
    badgeColor: '#0d9488',
    displayOrder: 2,
  },
  {
    key: 'network',
    title: 'Networking Designing',
    type: 'Certificate of Achievement',
    detail: 'Network Infrastructure & Security',
    issuer: 'Cisco Networking Academy',
    issueDate: '2023',
    iconType: 'network',
    badgeColor: '#2563eb',
    displayOrder: 3,
  },
  {
    key: 'trophy',
    title: 'Hackathon Computation in 24h',
    type: 'Certificate of Participation',
    detail: 'Innovation & Problem Solving',
    issuer: 'Bahir Dar University Innovation Hub',
    issueDate: '2024',
    iconType: 'trophy',
    badgeColor: '#d97706',
    displayOrder: 4,
  },
]

const initialFormState = {
  title: '',
  type: 'Certificate of Completion',
  detail: '',
  issuer: '',
  issueDate: '',
  credentialId: '',
  verificationUrl: '',
  description: '',
  skills: '',
  imageUrl: '',
  fileUrl: '',
  fileName: '',
  fileType: '',
  cardGroup: 'coders',
  badgeColor: '#0284c7',
  iconType: 'coders',
  displayOrder: 0,
  featured: true,
  status: 'active',
}

const initialCategoryState = {
  key: '',
  title: '',
  type: 'Certificate of Achievement',
  detail: '',
  issuer: '',
  issueDate: '',
  iconType: 'award',
  badgeColor: '#0284c7',
  displayOrder: 5,
}

export default function CertificatesManagement() {
  const [certificates, setCertificates] = useState([])
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [featuredFilter, setFeaturedFilter] = useState('')

  // Section Header Settings (Title & Description)
  const [sectionTitle, setSectionTitle] = useState('Certifications & Recognitions')
  const [sectionSubtitle, setSectionSubtitle] = useState('A testament to my skills, dedication, and commitment to continuous learning.')
  const [savingSettings, setSavingSettings] = useState(false)
  const [showSettingsEditor, setShowSettingsEditor] = useState(false)

  // Certificate Modal State
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingCert, setEditingCert] = useState(null)
  const [formData, setFormData] = useState(initialFormState)
  const [submitting, setSubmitting] = useState(false)

  // Category Modal State (Add Cards Category)
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false)
  const [editingCategory, setEditingCategory] = useState(null)
  const [categoryFormData, setCategoryFormData] = useState(initialCategoryState)
  const [submittingCategory, setSubmittingCategory] = useState(false)

  // Upload State
  const [uploading, setUploading] = useState(false)
  const [uploadingCover, setUploadingCover] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false)
  const [mediaPickerMode, setMediaPickerMode] = useState('file')
  const fileInputRef = useRef(null)
  const coverInputRef = useRef(null)

  // Delete State
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState(null)

  // Toast
  const [toast, setToast] = useState(null)
  const showToast = (message, type = 'success') => setToast({ message, type })

  useAdminAIForm({
    featureType: 'certificate',
    label: 'Certificate Form',
    getCurrentValues: () => (isModalOpen ? { title: formData.title, issuer: formData.issuer } : {}),
    onFileUploaded: (url, file, info) => {
      if (!url) return
      const fullUrl = getMediaUrl(url)
      const isPdf = file?.type === 'application/pdf' || file?.name?.toLowerCase().endsWith('.pdf')
      setFormData((prev) => ({
        ...prev,
        imageUrl: info?.isImage ? fullUrl : prev.imageUrl,
        fileUrl: !info?.isImage ? fullUrl : prev.fileUrl,
        fileName: file?.name || prev.fileName,
        fileType: info?.isImage ? 'image' : (isPdf ? 'pdf' : 'document'),
      }))
    },
    onApplyFields: (fields) => {
      setFormData((prev) => applyCertificateFields(isModalOpen ? prev : { ...initialFormState, displayOrder: certificates.length + 1 }, fields))
      if (!isModalOpen) {
        setEditingCert(null)
        setIsModalOpen(true)
      }
      showToast('AI scanned file & extracted certificate fields! Review and save.')
    },
  })

  // ── Load Data ──
  const fetchData = useCallback(async () => {
    try {
      setLoading(true)
      const [certRes, settingsRes] = await Promise.all([
        getCertificates({ search, status: statusFilter, featured: featuredFilter }),
        getCertificateSettings(),
      ])

      if (certRes?.certificates) {
        setCertificates(certRes.certificates)
      }
      if (settingsRes?.settings) {
        setSectionTitle(settingsRes.settings.sectionTitle || 'Certifications & Recognitions')
        setSectionSubtitle(settingsRes.settings.sectionSubtitle || '')
        if (Array.isArray(settingsRes.settings.categories) && settingsRes.settings.categories.length > 0) {
          setCategories(settingsRes.settings.categories)
        }
      }
    } catch (err) {
      console.error('Failed to load certificates:', err)
      showToast('Failed to load certificates', 'error')
    } finally {
      setLoading(false)
    }
  }, [search, statusFilter, featuredFilter])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  // ── Save Section Title & Subtitle Settings ──
  const handleSaveSettings = async (e) => {
    e.preventDefault()
    try {
      setSavingSettings(true)
      const res = await updateCertificateSettings({
        sectionTitle,
        sectionSubtitle,
        categories,
      })
      if (res?.success) {
        showToast('Section title & description updated successfully!')
        setShowSettingsEditor(false)
      }
    } catch (err) {
      console.error('Failed to update settings:', err)
      showToast('Failed to update section header', 'error')
    } finally {
      setSavingSettings(false)
    }
  }

  // ── Open Category Modal (Add Cards Category) ──
  const handleOpenAddCategory = () => {
    setEditingCategory(null)
    const nextOrder = categories.length + 1
    const nextKey = `category_${Date.now()}`
    setCategoryFormData({
      ...initialCategoryState,
      key: nextKey,
      title: `Card ${String(nextOrder).padStart(2, '0')}`,
      displayOrder: nextOrder,
    })
    setIsCategoryModalOpen(true)
  }

  const handleOpenEditCategory = (cat) => {
    setEditingCategory(cat)
    setCategoryFormData({
      key: cat.key,
      title: cat.title || '',
      type: cat.type || 'Certificate of Achievement',
      detail: cat.detail || '',
      issuer: cat.issuer || '',
      issueDate: cat.issueDate || '',
      iconType: cat.iconType || 'award',
      badgeColor: cat.badgeColor || '#0284c7',
      displayOrder: cat.displayOrder ?? 5,
    })
    setIsCategoryModalOpen(true)
  }

  // ── Save Category (Create or Edit) ──
  const handleSubmitCategory = async (e) => {
    e.preventDefault()
    if (!categoryFormData.title.trim()) {
      showToast('Category title is required', 'error')
      return
    }

    try {
      setSubmittingCategory(true)
      let updatedList = []
      if (editingCategory) {
        updatedList = categories.map((c) =>
          c.key === editingCategory.key ? { ...c, ...categoryFormData } : c
        )
      } else {
        const cleanKey = categoryFormData.key.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_') || `cat_${Date.now()}`
        const newCat = {
          ...categoryFormData,
          key: cleanKey,
        }
        updatedList = [...categories, newCat]
      }

      const res = await updateCertificateSettings({
        sectionTitle,
        sectionSubtitle,
        categories: updatedList,
      })

      if (res?.success) {
        setCategories(updatedList)
        showToast(
          editingCategory
            ? 'Card category updated successfully!'
            : 'New Card Category created! It now auto-displays on public and preview page.'
        )
        setIsCategoryModalOpen(false)
      }
    } catch (err) {
      console.error('Failed to save category:', err)
      showToast('Failed to save card category', 'error')
    } finally {
      setSubmittingCategory(false)
    }
  }

  // ── Delete Category ──
  const handleDeleteCategory = async (catToDelete) => {
    if (!catToDelete) return
    try {
      setDeleting(true)
      const updatedList = categories.filter((c) => c.key !== catToDelete.key)
      const res = await updateCertificateSettings({
        sectionTitle,
        sectionSubtitle,
        categories: updatedList,
      })
      if (res?.success) {
        // Also clean up any certificates assigned to this deleted category
        const certsToDelete = certificates.filter(
          (c) => c.cardGroup === catToDelete.key || c.category === catToDelete.key
        )
        for (const cert of certsToDelete) {
          try {
            await deleteCertificate(cert._id)
          } catch (e) {
            console.warn('Failed deleting cert inside deleted category', e)
          }
        }
        setCategories(updatedList)
        showToast(`Category "${catToDelete.title}" and its certificates deleted`, 'success')
        setDeleteCategoryTarget(null)
        fetchData()
      } else {
        showToast(res?.message || 'Failed to delete category', 'error')
      }
    } catch (err) {
      console.error('Failed to delete category:', err)
      showToast('Failed to delete category', 'error')
    } finally {
      setDeleting(false)
    }
  }

  // ── Open Modal for Create Certificate under specific category ──
  const handleOpenCreateInCard = (categoryKey) => {
    setEditingCert(null)
    const matchingCat = categories.find((c) => c.key === categoryKey)
    setFormData({
      ...initialFormState,
      cardGroup: categoryKey,
      badgeColor: matchingCat?.badgeColor || '#0284c7',
      iconType: matchingCat?.iconType || 'coders',
      type: matchingCat?.type || 'Certificate of Completion',
      detail: matchingCat?.detail || '',
      issuer: matchingCat?.issuer || '',
      issueDate: matchingCat?.issueDate || '',
      displayOrder: certificates.length + 1,
    })
    setIsModalOpen(true)
  }

  const handleOpenEditCert = (cert) => {
    setEditingCert(cert)
    setFormData({
      title: cert.title || '',
      type: cert.type || 'Certificate of Completion',
      detail: cert.detail || '',
      issuer: cert.issuer || '',
      issueDate: cert.issueDate || '',
      credentialId: cert.credentialId || '',
      verificationUrl: cert.verificationUrl || '',
      description: cert.description || '',
      skills: Array.isArray(cert.skills) ? cert.skills.join(', ') : '',
      imageUrl: cert.imageUrl || '',
      fileUrl: cert.fileUrl || '',
      fileName: cert.fileName || '',
      fileType: cert.fileType || '',
      cardGroup: cert.cardGroup || cert.iconType || 'coders',
      badgeColor: cert.badgeColor || '#0284c7',
      iconType: cert.iconType || 'coders',
      displayOrder: cert.displayOrder ?? 0,
      featured: cert.featured ?? true,
      status: cert.status || 'active',
    })
    setIsModalOpen(true)
  }

  // ── Upload Certificate Image or PDF File ──
  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      setUploading(true)
      setUploadProgress(0)
      const fd = new FormData()
      fd.append('file', file)
      fd.append('folder', 'certificates')

      const res = await uploadMedia(fd, (progressEvent) => {
        if (progressEvent.total) {
          const pct = Math.round((progressEvent.loaded * 100) / progressEvent.total)
          setUploadProgress(pct)
        }
      })

      if (res?.media?.url) {
        const fullUrl = getMediaUrl(res.media.url)
        const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
        const isImage = file.type.startsWith('image/')
        setFormData((prev) => ({
          ...prev,
          fileUrl: isPdf ? fullUrl : prev.fileUrl,
          imageUrl: isImage ? fullUrl : prev.imageUrl,
          fileName: file.name,
          fileType: isPdf ? 'pdf' : (isImage ? 'image' : 'document'),
        }))
        showToast(`${isPdf ? 'Certificate PDF document' : 'Certificate image'} uploaded successfully!`)
      }
    } catch (err) {
      console.error('Upload failed:', err)
      showToast(err.response?.data?.message || 'Failed to upload certificate file', 'error')
    } finally {
      setUploading(false)
    }
  }

  // ── Upload Optional Display / Cover Image for PDF Certificates ──
  const handleCoverImageUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      setUploadingCover(true)
      const fd = new FormData()
      fd.append('file', file)
      fd.append('folder', 'certificates')

      const res = await uploadMedia(fd)
      if (res?.media?.url) {
        const fullUrl = getMediaUrl(res.media.url)
        setFormData((prev) => ({
          ...prev,
          imageUrl: fullUrl,
        }))
        showToast('Card display image uploaded successfully!')
      }
    } catch (err) {
      console.error('Cover image upload failed:', err)
      showToast(err.response?.data?.message || 'Failed to upload display image', 'error')
    } finally {
      setUploadingCover(false)
      e.target.value = ''
    }
  }

  // ── Submit Certificate ──
  const handleSubmitCertificate = async (e) => {
    e.preventDefault()
    if (!formData.title.trim() || !formData.issuer.trim()) {
      showToast('Title and Issuer are required', 'error')
      return
    }

    try {
      setSubmitting(true)
      const payload = {
        ...formData,
        skills: formData.skills
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      }

      if (editingCert) {
        await updateCertificate(editingCert._id, payload)
        showToast('Certificate updated successfully!')
      } else {
        await createCertificate(payload)
        showToast('Certificate added successfully!')
      }

      setIsModalOpen(false)
      fetchData()
    } catch (err) {
      console.error('Save failed:', err)
      showToast(err.response?.data?.message || 'Failed to save certificate', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  // ── Delete Certificate ──
  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return
    try {
      setDeleting(true)
      await deleteCertificate(deleteTarget._id)
      showToast(`"${deleteTarget.title}" deleted`)
      setDeleteTarget(null)
      fetchData()
    } catch (err) {
      console.error('Delete failed:', err)
      showToast('Failed to delete certificate', 'error')
    } finally {
      setDeleting(false)
    }
  }

  // ── Inline Toggles ──
  const handleToggleStatus = async (cert) => {
    try {
      const newStatus = cert.status === 'active' ? 'inactive' : 'active'
      await updateCertificate(cert._id, { status: newStatus })
      setCertificates((prev) =>
        prev.map((c) => (c._id === cert._id ? { ...c, status: newStatus } : c))
      )
      showToast(`Certificate set to ${newStatus}`)
    } catch (err) {
      console.error('Toggle status error:', err)
      showToast('Failed to update status', 'error')
    }
  }

  const handleToggleFeatured = async (cert) => {
    try {
      const newFeatured = !cert.featured
      await updateCertificate(cert._id, { featured: newFeatured })
      setCertificates((prev) =>
        prev.map((c) => (c._id === cert._id ? { ...c, featured: newFeatured } : c))
      )
      showToast(newFeatured ? 'Marked as featured' : 'Unmarked from featured')
    } catch (err) {
      console.error('Toggle featured error:', err)
      showToast('Failed to update featured', 'error')
    }
  }

  // Group certificates by cardGroup
  const certsByCategory = {}
  categories.forEach((cat) => {
    certsByCategory[cat.key] = certificates.filter(
      (c) => c.cardGroup === cat.key || (!c.cardGroup && c.iconType === cat.iconType)
    )
  })

  return (
    <div className="space-y-8">
      {/* ── Top Header & Global Actions ── */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <PageHeader
            title="Certificates Management"
            subtitle="Manage your 3D Plaques, Card Categories, and individual credentials."
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Header Settings Toggle */}
          <button
            type="button"
            onClick={() => setShowSettingsEditor(!showSettingsEditor)}
            className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-2 transition-colors cursor-pointer shadow-xs"
          >
            <span>Section Title & Subtitle</span>
            {showSettingsEditor ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>

          {/* ADD CARDS CATEGORY BUTTON */}
          <button
            type="button"
            onClick={handleOpenAddCategory}
            className="px-4 py-2.5 rounded-xl font-bold text-xs bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-2 active:scale-95 transition-all shadow-md cursor-pointer"
          >
            <FolderPlus size={15} />
            <span>+ Add Cards Category</span>
          </button>
        </div>
      </div>

      {/* ── Section Title & Subtitle Editor (Collapsible) ── */}
      <AnimatePresence>
        {showSettingsEditor && (
          <motion.form
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            onSubmit={handleSaveSettings}
            className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles size={16} className="text-blue-500" />
                <span>Public Section Headline & Description</span>
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Main Section Title
                </label>
                <input
                  type="text"
                  value={sectionTitle}
                  onChange={(e) => setSectionTitle(e.target.value)}
                  placeholder="e.g. Certifications & Recognitions"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Section Subtitle / Description
                </label>
                <input
                  type="text"
                  value={sectionSubtitle}
                  onChange={(e) => setSectionSubtitle(e.target.value)}
                  placeholder="e.g. A testament to my skills and dedication..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingSettings}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-2 transition-colors cursor-pointer shadow-sm"
              >
                {savingSettings ? <RefreshCw size={13} className="animate-spin" /> : <Check size={13} />}
                <span>Save Section Header</span>
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* ── Search & Filter Bar ── */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search certificates by title, issuer, skills..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>

          <select
            value={featuredFilter}
            onChange={(e) => setFeaturedFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 focus:outline-none"
          >
            <option value="">All Items</option>
            <option value="true">Featured Only</option>
            <option value="false">Standard Only</option>
          </select>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════
          CARDS EDITOR:
          Each Card Category is a distinct Editor Block
          - Card 01: Ethio Coders
          - Card 02: e-SHE
          - Card 03: Networking Designing
          - Card 04: Hackathons
          - Card 05: (Auto added when user clicks "+ Add Cards Category")!
          Inside EACH card editor is an "Add Certificate" button!
         ══════════════════════════════════════════════════════ */}
      <div className="space-y-8">
        {categories.map((cat, catIdx) => {
          const catCerts = certsByCategory[cat.key] || []
          const IconComp = ICON_PRESETS.find((i) => i.id === cat.iconType)?.icon || Award
          const isFifthOrCustom = catIdx >= 4

          return (
            <div
              key={cat.key}
              className="rounded-3xl p-6 bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-800 shadow-sm relative overflow-hidden"
              style={{
                borderLeftColor: cat.badgeColor || '#0284c7',
                borderLeftWidth: '6px',
              }}
            >
              {/* Category Top Banner */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-3.5">
                  <div
                    className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-md shrink-0"
                    style={{ backgroundColor: cat.badgeColor || '#0284c7' }}
                  >
                    <IconComp size={24} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                        Plaque Card 0{catIdx + 1}
                      </span>
                      {isFifthOrCustom && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
                          Custom Added Card
                        </span>
                      )}
                    </div>
                    <h3 className="text-lg font-black text-slate-900 dark:text-white leading-tight mt-1">
                      {cat.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                      {cat.type} {cat.detail ? `• ${cat.detail}` : ''}
                    </p>
                  </div>
                </div>

                {/* Card Actions: Edit Category, Delete, and ADD CERTIFICATE button */}
                <div className="flex items-center gap-2 self-start sm:self-center">
                  <button
                    type="button"
                    onClick={() => handleOpenEditCategory(cat)}
                    className="p-2 rounded-xl text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                    title="Edit Card Category Details"
                  >
                    <Edit2 size={14} />
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteCategoryTarget(cat)}
                    className="p-2 rounded-xl text-red-500 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors cursor-pointer"
                    title={`Delete "${cat.title}" Category`}
                  >
                    <Trash2 size={14} />
                  </button>

                  {/* PROMINENT "ADD CERTIFICATE" BUTTON FOR THIS CARD */}
                  <button
                    type="button"
                    onClick={() => handleOpenCreateInCard(cat.key)}
                    className="px-4 py-2 rounded-xl font-bold text-xs bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Add Certificate</span>
                  </button>
                </div>
              </div>

              {/* Certificates List Inside this Card */}
              <div className="pt-5">
                {catCerts.length === 0 ? (
                  <div className="text-center py-8 px-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-800">
                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      No certificates in &quot;{cat.title}&quot; yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleOpenCreateInCard(cat.key)}
                      className="mt-2 text-xs font-bold text-blue-600 dark:text-cyan-400 hover:underline cursor-pointer"
                    >
                      + Click here to add the first certificate
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {catCerts.map((cert) => (
                      <div
                        key={cert._id || cert.id}
                        className="rounded-2xl p-4 bg-slate-50/70 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 flex flex-col justify-between hover:border-blue-400 dark:hover:border-blue-500 transition-all shadow-xs"
                      >
                        <div>
                          {/* Image Preview / File indicator */}
                          {cert.imageUrl ? (
                            <div className="w-full h-24 rounded-xl overflow-hidden bg-slate-900 mb-3 border border-slate-200 dark:border-slate-700">
                              <img src={getMediaUrl(cert.imageUrl)} alt="" className="w-full h-full object-cover" />
                            </div>
                          ) : cert.fileUrl ? (
                            <div className="w-full h-16 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex items-center justify-between gap-2 px-3 mb-3">
                              <div className="flex items-center gap-2 min-w-0">
                                <FileText size={18} className="text-red-500 shrink-0" />
                                <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 truncate">
                                  {cert.fileName || 'PDF Document Attached'}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <a
                                  href={getCertificateFileUrl(cert, { download: false })}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-blue-200 dark:border-slate-700 text-[10px] font-bold text-blue-600 dark:text-cyan-400 hover:bg-blue-100/50"
                                >
                                  View
                                </a>
                                <a
                                  href={getCertificateFileUrl(cert, { download: true })}
                                  download={cert.fileName || `${cert.title || 'certificate'}.pdf`}
                                  className="px-2 py-1 rounded-lg bg-blue-600 text-white text-[10px] font-bold hover:bg-blue-700"
                                >
                                  Download
                                </a>
                              </div>
                            </div>
                          ) : null}

                          <div className="flex items-start justify-between gap-2 mb-1.5">
                            <h4 className="text-sm font-black text-slate-900 dark:text-white leading-tight">
                              {cert.title}
                            </h4>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleToggleFeatured(cert)}
                                className={`p-1 rounded cursor-pointer ${
                                  cert.featured ? 'text-amber-500' : 'text-slate-300 hover:text-amber-400'
                                }`}
                                title="Toggle Featured"
                              >
                                <Star size={13} className={cert.featured ? 'fill-amber-500' : ''} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(cert)}
                                className={`p-1 rounded cursor-pointer ${
                                  cert.status === 'active' ? 'text-emerald-500' : 'text-slate-400'
                                }`}
                                title="Toggle Status"
                              >
                                {cert.status === 'active' ? <Eye size={13} /> : <EyeOff size={13} />}
                              </button>
                            </div>
                          </div>

                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold mb-2">
                            {cert.issuer} {cert.issueDate ? `• ${cert.issueDate}` : ''}
                          </p>

                          {cert.description && (
                            <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed mb-3">
                              {cert.description}
                            </p>
                          )}
                        </div>

                        {/* Card Footer Actions */}
                        <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                            {cert.detail || cert.type}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenEditCert(cert)}
                              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                              title="Edit Certificate"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(cert)}
                              className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                              title="Delete Certificate"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* ══════════════════════════════════════════════════════
          CATEGORY CREATION / EDITING MODAL ("Add Cards Category")
         ══════════════════════════════════════════════════════ */}
      <AnimatePresence>
        {isCategoryModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto"
            onClick={() => setIsCategoryModalOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-3xl p-6 sm:p-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl relative text-left"
            >
              <button
                type="button"
                onClick={() => setIsCategoryModalOpen(false)}
                className="absolute top-5 right-5 w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
              >
                <X size={16} />
              </button>

              <div className="mb-5">
                <h3 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <FolderPlus size={18} className="text-blue-600" />
                  <span>{editingCategory ? 'Edit Card Category' : 'Add New Cards Category'}</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  This card category auto-displays as a floating plaque on the public page and in admin.
                </p>
              </div>

              <form onSubmit={handleSubmitCategory} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Card Category Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={categoryFormData.title}
                    onChange={(e) => setCategoryFormData({ ...categoryFormData, title: e.target.value })}
                    placeholder="e.g. AI & Machine Learning or Cloud Architecture"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Credential Type
                    </label>
                    <input
                      type="text"
                      value={categoryFormData.type}
                      onChange={(e) => setCategoryFormData({ ...categoryFormData, type: e.target.value })}
                      placeholder="e.g. Professional Certificate"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Field / Subtitle Detail
                    </label>
                    <input
                      type="text"
                      value={categoryFormData.detail}
                      onChange={(e) => setCategoryFormData({ ...categoryFormData, detail: e.target.value })}
                      placeholder="e.g. Deep Learning & Neural Networks"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Default Issuer
                    </label>
                    <input
                      type="text"
                      value={categoryFormData.issuer}
                      onChange={(e) => setCategoryFormData({ ...categoryFormData, issuer: e.target.value })}
                      placeholder="e.g. Google Cloud / DeepMind"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Icon Preset
                    </label>
                    <select
                      value={categoryFormData.iconType}
                      onChange={(e) => setCategoryFormData({ ...categoryFormData, iconType: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {ICON_PRESETS.map((ic) => (
                        <option key={ic.id} value={ic.id}>
                          {ic.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Plaque Color Preset
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {COLOR_PRESETS.map((col) => (
                      <button
                        key={col.value}
                        type="button"
                        onClick={() => setCategoryFormData({ ...categoryFormData, badgeColor: col.value })}
                        className={`w-7 h-7 rounded-full transition-transform cursor-pointer border-2 ${
                          categoryFormData.badgeColor === col.value
                            ? 'scale-125 border-white shadow-md'
                            : 'border-transparent opacity-80 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: col.value }}
                        title={col.label}
                      />
                    ))}
                  </div>
                </div>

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
                    className="px-5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer shadow-md"
                  >
                    {submittingCategory ? 'Saving...' : editingCategory ? 'Update Card Category' : 'Create Card Category'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ══════════════════════════════════════════════════════
          CERTIFICATE MODAL (Create / Edit Certificate)
         ══════════════════════════════════════════════════════ */}
      <AnimatePresence>
        {isModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto"
            onClick={() => setIsModalOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl p-6 sm:p-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl relative text-left"
            >
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="absolute top-5 right-5 w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
              >
                <X size={16} />
              </button>

              <div className="mb-5">
                <h3 className="text-xl font-black text-slate-900 dark:text-white">
                  {editingCert ? 'Edit Certificate' : 'Add New Certificate'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Upload official certificate images or document files, and assign to one of your cards.
                </p>
              </div>

              <form onSubmit={handleSubmitCertificate} className="space-y-4">
                <AdminAIFillBar
                  compact
                  featureType="certificate"
                  titleValue={formData.title}
                  imageUrl={formData.imageUrl}
                  currentValues={{ title: formData.title, issuer: formData.issuer }}
                  uploadFolder="certificates"
                  onImageUploaded={(url, file) => {
                    const fullUrl = getMediaUrl(url)
                    setFormData((prev) => ({
                      ...prev,
                      imageUrl: fullUrl,
                      fileName: file?.name || prev.fileName,
                      fileType: 'image',
                    }))
                  }}
                  onDocumentUploaded={(url, file) => {
                    const fullUrl = getMediaUrl(url)
                    const isPdf = file?.type === 'application/pdf' || file?.name?.toLowerCase().endsWith('.pdf')
                    setFormData((prev) => ({
                      ...prev,
                      fileUrl: fullUrl,
                      fileName: file?.name || prev.fileName,
                      fileType: isPdf ? 'pdf' : 'document',
                    }))
                  }}
                  onApplyFields={(fields) => {
                    setFormData((prev) => applyCertificateFields(prev, fields))
                    showToast('AI extracted & predicted certificate fields! Review and save.')
                  }}
                />

                {/* Target Plaque Card Category */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Assign to Plaque Card Category *
                  </label>
                  <select
                    value={formData.cardGroup}
                    onChange={(e) => {
                      const selectedCat = categories.find((c) => c.key === e.target.value)
                      setFormData({
                        ...formData,
                        cardGroup: e.target.value,
                        badgeColor: selectedCat?.badgeColor || formData.badgeColor,
                        iconType: selectedCat?.iconType || formData.iconType,
                      })
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {categories.map((cat, i) => (
                      <option key={cat.key} value={cat.key}>
                        Card 0{i + 1}: {cat.title} ({cat.detail || cat.type})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Title & Issuer */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Certificate Title *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      placeholder="e.g. Advanced React & Node.js"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Issuer Organization *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.issuer}
                      onChange={(e) => setFormData({ ...formData, issuer: e.target.value })}
                      placeholder="e.g. Udacity / MIT"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                {/* Type & Detail */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Credential Type
                    </label>
                    <input
                      type="text"
                      value={formData.type}
                      onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                      placeholder="e.g. Certificate of Completion"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Field / Subtitle Detail
                    </label>
                    <input
                      type="text"
                      value={formData.detail}
                      onChange={(e) => setFormData({ ...formData, detail: e.target.value })}
                      placeholder="e.g. Full-Stack JavaScript"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                {/* Issue Date & Credential ID */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Issue Date / Year
                    </label>
                    <input
                      type="text"
                      value={formData.issueDate}
                      onChange={(e) => setFormData({ ...formData, issueDate: e.target.value })}
                      placeholder="e.g. 2024"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Credential ID (Optional)
                    </label>
                    <input
                      type="text"
                      value={formData.credentialId}
                      onChange={(e) => setFormData({ ...formData, credentialId: e.target.value })}
                      placeholder="e.g. ETH-WD-84920"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                {/* Verification URL */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Verification URL / Link
                  </label>
                  <input
                    type="url"
                    value={formData.verificationUrl}
                    onChange={(e) => setFormData({ ...formData, verificationUrl: e.target.value })}
                    placeholder="https://..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Description */}
                <RichTextarea
                  label="Certificate Description"
                  rows={3}
                  value={formData.description || ''}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Describe what was accomplished and key topics covered..."
                  helperText="Word formatting: Bold (Ctrl+B), Underline (Ctrl+U), Italic, Lists, and Live Preview."
                />

                {/* Skills */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Skills Covered (Comma-separated)
                  </label>
                  <input
                    type="text"
                    value={formData.skills}
                    onChange={(e) => setFormData({ ...formData, skills: e.target.value })}
                    placeholder="Frontend Architecture, Node.js, Web Performance"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* ── File / Image Upload ── */}
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                        Certificate File Upload (Image or PDF)
                      </label>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Upload official certificate image (PNG, JPG, WebP) or document file (PDF).
                      </p>
                    </div>
                    {(formData.imageUrl || formData.fileUrl) && (
                      <button
                        type="button"
                        onClick={() =>
                          setFormData({ ...formData, imageUrl: '', fileUrl: '', fileName: '', fileType: '' })
                        }
                        className="text-[11px] text-red-500 hover:underline font-bold cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>

                  {formData.imageUrl && (
                    <div className="w-full max-h-48 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950 flex items-center justify-center">
                      <img src={getMediaUrl(formData.imageUrl)} alt="Uploaded" className="max-h-48 w-auto object-contain" />
                    </div>
                  )}

                  {formData.fileUrl && (
                    <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText size={20} className="text-red-500 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {formData.fileName || 'Attached PDF Document'}
                          </p>
                          <p className="text-[10px] text-slate-500">PDF Document</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={editingCert?._id ? getCertificateFileUrl({ ...editingCert, ...formData }, { download: false }) : getDocumentUrl(formData.fileUrl, { download: false, filename: formData.fileName })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-blue-200 dark:border-slate-700 text-[11px] font-bold text-blue-600 dark:text-cyan-400"
                        >
                          View
                        </a>
                        <a
                          href={editingCert?._id ? getCertificateFileUrl({ ...editingCert, ...formData }, { download: true }) : getDocumentUrl(formData.fileUrl, { download: true, filename: formData.fileName })}
                          download={formData.fileName || 'certificate.pdf'}
                          className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-bold"
                        >
                          Download
                        </a>
                      </div>
                    </div>
                  )}

                  {formData.fileUrl && (
                    <div className="p-3 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                            Card Display Image (Optional for PDF)
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Upload a preview image to display on the certificate card instead of the PDF first-page preview.
                          </p>
                        </div>
                        {formData.imageUrl && (
                          <button
                            type="button"
                            onClick={() => setFormData((prev) => ({ ...prev, imageUrl: '' }))}
                            className="text-[11px] text-red-500 hover:underline font-bold cursor-pointer shrink-0"
                          >
                            Remove Image
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          ref={coverInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleCoverImageUpload}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={uploadingCover}
                          onClick={() => coverInputRef.current?.click()}
                          className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center gap-1.5 cursor-pointer"
                        >
                          <Upload size={12} />
                          <span>{uploadingCover ? 'Uploading...' : 'Upload Display Image'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={uploadingCover}
                          onClick={() => {
                            setMediaPickerMode('cover')
                            setMediaPickerOpen(true)
                          }}
                          className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center gap-1.5 cursor-pointer"
                        >
                          <ImageIcon size={12} />
                          <span>Pick Display Image</span>
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,application/pdf,.pdf,.doc,.docx"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => fileInputRef.current?.click()}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-600 flex items-center gap-2 cursor-pointer transition-colors shadow-xs"
                    >
                      {uploading ? (
                        <>
                          <RefreshCw size={13} className="animate-spin text-blue-500" />
                          <span>Uploading... {uploadProgress}%</span>
                        </>
                      ) : (
                        <>
                          <Upload size={13} />
                          <span>Choose Certificate File (Image / PDF)</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => {
                        setMediaPickerMode('file')
                        setMediaPickerOpen(true)
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-600 flex items-center gap-2 cursor-pointer transition-colors shadow-xs"
                    >
                      <ImageIcon size={13} />
                      <span>Choose From Media Library</span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
                  {editingCert ? (
                    <button
                      type="button"
                      onClick={() => {
                        const target = editingCert
                        setIsModalOpen(false)
                        setDeleteTarget(target)
                      }}
                      className="px-3.5 py-2 rounded-xl text-xs font-bold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/40 flex items-center gap-1.5 cursor-pointer transition-colors"
                      title="Delete this certificate"
                    >
                      <Trash2 size={13} />
                      <span>Delete Certificate</span>
                    </button>
                  ) : <div />}
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setIsModalOpen(false)}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white cursor-pointer shadow-md"
                    >
                      {submitting ? 'Saving...' : editingCert ? 'Update Certificate' : 'Save Certificate'}
                    </button>
                  </div>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Confirm Delete Certificate Modal ── */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        isOpen={Boolean(deleteTarget)}
        title="Delete Certificate"
        message={`Are you sure you want to delete "${deleteTarget?.title}"? This action cannot be undone.`}
        confirmText="Delete Certificate"
        variant="danger"
        confirmVariant="danger"
        loading={deleting}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* ── Confirm Delete Category Modal ── */}
      <ConfirmModal
        open={Boolean(deleteCategoryTarget)}
        isOpen={Boolean(deleteCategoryTarget)}
        title="Delete Card Category"
        message={`Are you sure you want to delete the category "${deleteCategoryTarget?.title}"? Any certificates assigned to this card will also be removed.`}
        confirmText="Delete Category"
        variant="danger"
        confirmVariant="danger"
        loading={deleting}
        onConfirm={() => handleDeleteCategory(deleteCategoryTarget)}
        onCancel={() => setDeleteCategoryTarget(null)}
      />

      {/* Media Library Picker */}
      <MediaPicker
        open={mediaPickerOpen}
        fileType={mediaPickerMode === 'cover' ? 'image' : ''}
        folder="certificates"
        title={mediaPickerMode === 'cover' ? 'Select Card Display Image' : 'Select Certificate File'}
        onClose={() => setMediaPickerOpen(false)}
        onSelect={(url, item) => {
          const fullUrl = getMediaUrl(url)
          if (mediaPickerMode === 'cover') {
            setFormData((prev) => ({
              ...prev,
              imageUrl: fullUrl,
            }))
            setMediaPickerOpen(false)
            showToast('Card display image selected from Media Library!')
            return
          }
          const fileName = item?.originalName || url.split('/').pop() || 'Certificate File'
          const isPdf = item?.mimeType === 'application/pdf' || /\.pdf($|\?)/i.test(fileName) || /\.pdf($|\?)/i.test(url)
          const isImage = item?.fileType === 'image' || /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i.test(fileName)
          setFormData((prev) => ({
            ...prev,
            fileUrl: !isImage ? fullUrl : prev.fileUrl,
            imageUrl: isImage ? fullUrl : prev.imageUrl,
            fileName,
            fileType: isPdf ? 'pdf' : (isImage ? 'image' : 'document'),
          }))
          setMediaPickerOpen(false)
          showToast(`${isImage ? 'Certificate image' : 'Certificate document'} selected from Media Library!`)
        }}
      />

      {/* Toast */}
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
