import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Save, RefreshCw, Layout, Plus, Trash2, Eye, EyeOff, Image,
  Settings, ChevronDown, ChevronUp, Info, X,
  Sun, Moon, Globe, Download, ExternalLink,
  Copy, ToggleLeft, ToggleRight, Edit2, Sliders,
  Check, FileText, Smartphone, Monitor, Palette,
  ArrowUpRight, Link2, Sparkles, AlertCircle
} from 'lucide-react'
import PageHeader from '../shared/PageHeader'
import Toast from '../shared/Toast'
import ConfirmModal from '../shared/ConfirmModal'
import MediaPicker from '../shared/MediaPicker'
import {
  getNavigation, createNavigation, updateNavigation, deleteNavigation, reorderNavigation,
  getNavbarSettings, updateNavbarSettings,
} from '../../shared/services/navigationService'
import { updateSiteSettings } from '../../shared/services/siteSettingsService'
import api, { getMediaUrl } from '../../shared/services/api'
import { useAuth } from '../authentication/AuthContext'
import { useSiteSettings } from '../../shared/context/SiteSettingsContext'

// Standard preset routes for 1-click addition
const PRESET_SECTIONS = [
  { title: 'Home', url: '/', sectionId: 'home' },
  { title: 'About', url: '/about', sectionId: 'about' },
  { title: 'Skills', url: '/skills', sectionId: 'skills' },
  { title: 'Experience', url: '/experience', sectionId: 'experience' },
  { title: 'Projects', url: '/projects', sectionId: 'projects' },
  { title: 'Contact', url: '/contact', sectionId: 'contact' },
  { title: 'Resume / CV', url: '/cv', sectionId: 'cv' },
]

function FormField({ label, children, hint, required }) {
  return (
    <div>
      <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1.5">
        {label} {required && <span className="text-rose-500">*</span>}
      </label>
      {children}
      {hint && (
        <p className="text-[11px] text-gray-400 mt-1 italic flex items-center gap-1">
          <Info size={11} className="shrink-0 text-gray-400" />
          {hint}
        </p>
      )}
    </div>
  )
}

function FormInput({ value, onChange, placeholder, type = 'text', className = '', required }) {
  return (
    <input
      type={type}
      value={value ?? ''}
      onChange={onChange}
      placeholder={placeholder}
      required={required}
      className={`w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#6C2BFF]/30 transition-all ${className}`}
    />
  )
}

function FormSelect({ value, onChange, options, className = '' }) {
  return (
    <select
      value={value ?? ''}
      onChange={onChange}
      className={`w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#6C2BFF]/30 transition-all ${className}`}
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>{opt.label}</option>
      ))}
    </select>
  )
}

function FormToggle({ value, onChange, label, description }) {
  return (
    <label className="flex items-start justify-between gap-3 p-3 rounded-2xl bg-gray-50/70 dark:bg-slate-800/40 border border-gray-100 dark:border-slate-800 cursor-pointer hover:bg-gray-50 dark:hover:bg-slate-800/70 transition-colors">
      <div>
        <p className="text-xs font-bold text-gray-900 dark:text-white">{label}</p>
        {description && <p className="text-[11px] text-gray-400 mt-0.5">{description}</p>}
      </div>
      <div
        role="checkbox"
        tabIndex={0}
        aria-checked={value}
        onClick={() => onChange(!value)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onChange(!value) } }}
        className={`relative w-10 h-5.5 rounded-full transition-colors shrink-0 ${value ? 'bg-[#6C2BFF]' : 'bg-gray-300 dark:bg-slate-700'}`}
      >
        <motion.div
          animate={{ x: value ? 20 : 2 }}
          transition={{ type: 'spring', stiffness: 500, damping: 30 }}
          className="absolute top-0.5 w-4.5 h-4.5 bg-white rounded-full shadow-xs"
        />
      </div>
    </label>
  )
}

function ColorPickerRow({ label, value, onChange, fallback = '#6C2BFF' }) {
  return (
    <div className="flex items-center justify-between p-2.5 rounded-xl bg-gray-50/70 dark:bg-slate-800/40 border border-gray-100 dark:border-slate-800">
      <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">{label}</span>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value || fallback}
          onChange={(e) => onChange(e.target.value)}
          className="w-8 h-8 rounded-lg border-0 cursor-pointer bg-transparent"
        />
        <span className="font-mono text-[11px] text-gray-500 uppercase">{value || fallback}</span>
      </div>
    </div>
  )
}

export default function NavigationManagement() {
  const { setUserData, user: authUser } = useAuth()
  const { refreshSettings } = useSiteSettings()

  const [navItems, setNavItems] = useState([])
  const [settings, setSettings] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState(null)
  const [activeTab, setActiveTab] = useState('menu-items')
  const [previewMode, setPreviewMode] = useState('desktop') // 'desktop' or 'mobile'

  // Modals & Pickers
  const [showItemModal, setShowItemModal] = useState(false)
  const [editingItem, setEditingItem] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [showLogoPicker, setShowLogoPicker] = useState(false)
  const [showResumePicker, setShowResumePicker] = useState(false)

  // Item Form State
  const [itemForm, setItemForm] = useState({
    title: '',
    url: '/',
    sectionId: '',
    icon: '',
    visible: true,
    active: true,
    isExternal: false,
    openNewTab: false,
  })

  const tabs = [
    { id: 'menu-items', label: 'Menu Links', icon: Layout },
    { id: 'brand-logo', label: 'Brand & Logo', icon: Image },
    { id: 'styling', label: 'Appearance & Layout', icon: Palette },
    { id: 'actions', label: 'CV Button & Theme', icon: Sliders },
  ]

  // Fetch initial data
  const loadNavigationData = useCallback(async () => {
    try {
      setLoading(true)
      const [navRes, settingsRes] = await Promise.all([
        getNavigation(),
        getNavbarSettings(),
      ])

      const items = (navRes.items || []).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      setNavItems(items)
      setSettings(settingsRes.settings || {})
    } catch (err) {
      console.error('[NavigationManagement] Load error:', err)
      setToast({ message: 'Failed to load navigation configuration', type: 'error' })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadNavigationData()
  }, [loadNavigationData])

  // Update a nested setting key
  const handleUpdateSetting = (key, value) => {
    setSettings((prev) => ({
      ...prev,
      [key]: value,
    }))
  }

  // Save Settings
  const handleSaveSettings = async () => {
    setSaving(true)
    try {
      await updateNavbarSettings(settings)
      try {
        await updateSiteSettings({
          brandName: settings.brandName,
          logoImage: settings.logo,
          logoAlt: settings.logoAlt,
        })
      } catch {}
      refreshSettings()
      setToast({ message: 'Navbar configuration saved successfully', type: 'success' })
    } catch (err) {
      console.error('[NavigationManagement] Save error:', err)
      setToast({ message: err.response?.data?.message || 'Failed to save settings', type: 'error' })
    } finally {
      setSaving(false)
    }
  }

  // Create / Update Menu Item
  const handleSaveItem = async (e) => {
    e.preventDefault()
    if (!itemForm.title?.trim()) {
      setToast({ message: 'Title is required', type: 'error' })
      return
    }

    try {
      if (editingItem) {
        await updateNavigation(editingItem._id, itemForm)
        setToast({ message: 'Menu link updated', type: 'success' })
      } else {
        await createNavigation({
          ...itemForm,
          order: navItems.length,
        })
        setToast({ message: 'New menu link added', type: 'success' })
      }
      setShowItemModal(false)
      setEditingItem(null)
      loadNavigationData()
    } catch (err) {
      setToast({ message: err.response?.data?.message || 'Failed to save link', type: 'error' })
    }
  }

  // Delete Menu Item
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteNavigation(deleteTarget)
      setToast({ message: 'Menu item deleted', type: 'success' })
      setDeleteTarget(null)
      loadNavigationData()
    } catch (err) {
      setToast({ message: err.response?.data?.message || 'Failed to delete item', type: 'error' })
    } finally {
      setDeleting(false)
    }
  }

  // Reorder Items Up / Down
  const handleMoveItem = async (index, direction) => {
    const target = index + direction
    if (target < 0 || target >= navItems.length) return

    const updated = [...navItems]
    const temp = updated[index]
    updated[index] = updated[target]
    updated[target] = temp

    // Optimistic UI update
    setNavItems(updated)

    try {
      const payload = updated.map((item, i) => ({ _id: item._id, order: i }))
      await reorderNavigation(payload)
    } catch (err) {
      console.error('[NavigationManagement] Reorder error:', err)
      loadNavigationData()
    }
  }

  // Toggle Visibility
  const handleToggleVisibility = async (id, currentVal) => {
    try {
      await updateNavigation(id, { visible: !currentVal })
      setNavItems((prev) =>
        prev.map((item) => (item._id === id ? { ...item, visible: !currentVal } : item))
      )
    } catch (err) {
      console.error('[NavigationManagement] Visibility toggle error:', err)
    }
  }

  // Open Edit Modal
  const openEditModal = (item) => {
    setEditingItem(item)
    setItemForm({
      title: item.title,
      url: item.url,
      sectionId: item.sectionId || '',
      icon: item.icon || '',
      visible: item.visible ?? true,
      active: item.active ?? true,
      isExternal: item.isExternal ?? false,
      openNewTab: item.openNewTab ?? false,
    })
    setShowItemModal(true)
  }

  // Open Add Modal
  const openAddModal = () => {
    setEditingItem(null)
    setItemForm({
      title: '',
      url: '/',
      sectionId: '',
      icon: '',
      visible: true,
      active: true,
      isExternal: false,
      openNewTab: false,
    })
    setShowItemModal(true)
  }

  // Apply Preset
  const handleApplyPreset = (preset) => {
    setItemForm((prev) => ({
      ...prev,
      title: preset.title,
      url: preset.url,
      sectionId: preset.sectionId,
      isExternal: false,
      openNewTab: false,
    }))
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <RefreshCw size={28} className="animate-spin text-[#6C2BFF] mb-3" />
        <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">Loading Navigation Studio...</p>
      </div>
    )
  }

  return (
    <div className="space-y-6 pb-16">
      {/* Toast Notification */}
      {toast && (
        <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} duration={3500} />
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        open={!!deleteTarget}
        title="Delete Menu Link"
        message="Are you sure you want to remove this navigation item? Visitors will no longer see this link in the public navbar."
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
        loading={deleting}
        confirmText="Remove Link"
        variant="danger"
      />

      {/* Media Pickers */}
      <MediaPicker
        open={showLogoPicker}
        onClose={() => setShowLogoPicker(false)}
        onSelect={(url) => {
          handleUpdateSetting('logo', url)
          setShowLogoPicker(false)
        }}
      />
      <MediaPicker
        open={showResumePicker}
        onClose={() => setShowResumePicker(false)}
        onSelect={(url) => {
          handleUpdateSetting('resumeFileUrl', url)
          setShowResumePicker(false)
        }}
      />

      {/* ──────────────── 1. HEADER ──────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#6C2BFF]/10 text-[#6C2BFF] flex items-center justify-center font-bold">
              <Layout size={18} />
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 dark:text-white tracking-tight">
              Navigation Studio
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-1">
            Configure the public header bar, logo badge, menu hierarchy, and call-to-action buttons
          </p>
        </div>

        <button
          onClick={handleSaveSettings}
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#6C2BFF] to-[#8B5CF6] hover:opacity-95 shadow-md shadow-[#6C2BFF]/25 transition-all disabled:opacity-50 self-start sm:self-auto"
        >
          {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
          <span>{saving ? 'Saving Changes...' : 'Save Configuration'}</span>
        </button>
      </div>

      {/* ──────────────── 2. LIVE INTERACTIVE NAVBAR PREVIEW ──────────────── */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800/80 p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-gray-400 uppercase tracking-wider">
            <Sparkles size={13} className="text-[#6C2BFF]" />
            <span>Interactive Live Header Preview</span>
          </div>

          <div className="flex items-center gap-1 bg-gray-100 dark:bg-slate-800 p-0.5 rounded-lg text-xs font-semibold">
            <button
              onClick={() => setPreviewMode('desktop')}
              className={`p-1.5 rounded-md transition-all ${
                previewMode === 'desktop' ? 'bg-white dark:bg-slate-900 text-[#6C2BFF] shadow-xs' : 'text-gray-400'
              }`}
              title="Desktop preview"
            >
              <Monitor size={14} />
            </button>
            <button
              onClick={() => setPreviewMode('mobile')}
              className={`p-1.5 rounded-md transition-all ${
                previewMode === 'mobile' ? 'bg-white dark:bg-slate-900 text-[#6C2BFF] shadow-xs' : 'text-gray-400'
              }`}
              title="Mobile preview"
            >
              <Smartphone size={14} />
            </button>
          </div>
        </div>

        {/* Live Mock Render */}
        <div className="p-3 bg-gray-100/70 dark:bg-slate-950 rounded-2xl border border-gray-200/60 dark:border-slate-800 overflow-x-auto">
          <div
            className={`mx-auto bg-white dark:bg-slate-900 rounded-xl px-5 py-3 border border-gray-200/80 dark:border-slate-800 shadow-xs flex items-center justify-between transition-all ${
              previewMode === 'mobile' ? 'max-w-sm' : 'w-full'
            }`}
          >
            {/* Logo Badge Preview */}
            <div className="flex items-center gap-2.5">
              {settings?.logo ? (
                <img
                  src={getMediaUrl(settings.logo)}
                  alt="Logo"
                  className="w-8 h-8 rounded-lg object-contain"
                />
              ) : (
                <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-[#6C2BFF] to-[#8B5CF6] text-white font-extrabold text-xs flex items-center justify-center">
                  {(settings?.brandName || 'D').charAt(0)}
                </div>
              )}
              <span className="text-xs font-extrabold text-gray-900 dark:text-white tracking-tight">
                {settings?.brandName || 'DESALEGN KASAYE'}
              </span>
            </div>

            {/* Menu Links Preview */}
            {previewMode === 'desktop' ? (
              <div className="flex items-center gap-5 text-xs font-semibold text-gray-600 dark:text-gray-300">
                {navItems.filter((i) => i.visible).map((item, idx) => (
                  <span
                    key={item._id || idx}
                    className="hover:text-[#6C2BFF] cursor-default flex items-center gap-1"
                  >
                    {item.title}
                    {item.isExternal && <ArrowUpRight size={10} className="text-gray-400" />}
                  </span>
                ))}
              </div>
            ) : null}

            {/* Resume Button Preview */}
            <div className="flex items-center gap-2">
              {settings?.resumeEnabled !== false && (
                <span className="px-3 py-1.5 rounded-full text-[11px] font-bold text-white bg-gradient-to-r from-[#6C2BFF] to-[#8B5CF6] shadow-xs flex items-center gap-1">
                  <Download size={11} />
                  <span>{settings?.resumeText || 'Download CV'}</span>
                </span>
              )}
              {previewMode === 'mobile' && (
                <div className="p-1.5 rounded-lg bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-300">
                  <div className="w-4 h-0.5 bg-current mb-1 rounded-full" />
                  <div className="w-4 h-0.5 bg-current mb-1 rounded-full" />
                  <div className="w-3 h-0.5 bg-current rounded-full" />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ──────────────── 3. TABS NAVIGATION ──────────────── */}
      <div className="flex items-center gap-2 border-b border-gray-200 dark:border-slate-800 pb-3 overflow-x-auto text-xs font-bold">
        {tabs.map((tab) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl transition-all whitespace-nowrap ${
                isActive
                  ? 'bg-[#6C2BFF] text-white shadow-sm shadow-[#6C2BFF]/25'
                  : 'bg-white dark:bg-slate-900 text-gray-600 dark:text-gray-400 border border-gray-200/80 dark:border-slate-800 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              <Icon size={14} />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      {/* ──────────────── 4. TAB CONTENTS ──────────────── */}

      {/* TAB 1: MENU ITEMS */}
      {activeTab === 'menu-items' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-gray-200/80 dark:border-slate-800/80 p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white">Active Menu Links</h3>
                <p className="text-xs text-gray-400 mt-0.5">
                  Order, customize, or toggle visibility of navigation items on the header
                </p>
              </div>

              <button
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-[#6C2BFF] hover:bg-[#6C2BFF]/90 transition-all shadow-xs"
              >
                <Plus size={14} />
                <span>Add Link</span>
              </button>
            </div>

            {/* Menu Items List */}
            <div className="space-y-2">
              {navItems.length > 0 ? (
                navItems.map((item, idx) => (
                  <motion.div
                    key={item._id || idx}
                    layout
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-gray-50/70 dark:bg-slate-800/50 border border-gray-200/60 dark:border-slate-800 hover:border-[#6C2BFF]/30 transition-all"
                  >
                    {/* Left: Reorder Arrows + Title + URL */}
                    <div className="flex items-center gap-3 min-w-0">
                      {/* Up/Down buttons */}
                      <div className="flex flex-col gap-0.5 shrink-0">
                        <button
                          onClick={() => handleMoveItem(idx, -1)}
                          disabled={idx === 0}
                          className="p-1 rounded text-gray-400 hover:text-[#6C2BFF] disabled:opacity-20 hover:bg-white dark:hover:bg-slate-700 transition-colors"
                          title="Move up"
                        >
                          <ChevronUp size={13} />
                        </button>
                        <button
                          onClick={() => handleMoveItem(idx, 1)}
                          disabled={idx === navItems.length - 1}
                          className="p-1 rounded text-gray-400 hover:text-[#6C2BFF] disabled:opacity-20 hover:bg-white dark:hover:bg-slate-700 transition-colors"
                          title="Move down"
                        >
                          <ChevronDown size={13} />
                        </button>
                      </div>

                      {/* Number order pill */}
                      <span className="w-6 h-6 rounded-lg bg-gray-200/70 dark:bg-slate-700 text-gray-600 dark:text-gray-300 text-[11px] font-bold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-bold text-gray-900 dark:text-white truncate">
                            {item.title}
                          </p>
                          {item.isExternal && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200/50">
                              External ↗
                            </span>
                          )}
                          {!item.visible && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200/50">
                              Hidden
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-xs text-gray-400 truncate mt-0.5">
                          {item.url} {item.sectionId ? `(${item.sectionId})` : ''}
                        </p>
                      </div>
                    </div>

                    {/* Right: Actions */}
                    <div className="flex items-center gap-1.5 sm:self-auto self-end">
                      <button
                        onClick={() => handleToggleVisibility(item._id, item.visible)}
                        className={`p-2 rounded-xl border text-xs font-semibold transition-all ${
                          item.visible
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                            : 'bg-gray-100 text-gray-500 border-gray-200 dark:bg-slate-800 dark:text-gray-400'
                        }`}
                        title={item.visible ? 'Hide from navbar' : 'Show on navbar'}
                      >
                        {item.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                      </button>

                      <button
                        onClick={() => openEditModal(item)}
                        className="p-2 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-600 dark:text-gray-300 hover:text-[#6C2BFF] transition-all"
                        title="Edit link"
                      >
                        <Edit2 size={14} />
                      </button>

                      <button
                        onClick={() => setDeleteTarget(item._id)}
                        className="p-2 rounded-xl border border-rose-200/60 dark:border-rose-900/40 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 hover:bg-rose-100 transition-all"
                        title="Remove link"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </motion.div>
                ))
              ) : (
                <div className="text-center py-12">
                  <Layout size={32} className="mx-auto text-gray-300 dark:text-slate-700 mb-2" />
                  <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">No navigation links added yet</p>
                  <button
                    onClick={openAddModal}
                    className="mt-2 text-xs font-bold text-[#6C2BFF] hover:underline"
                  >
                    + Add your first menu item
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: BRAND & LOGO */}
      {activeTab === 'brand-logo' && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-gray-200/80 dark:border-slate-800/80 p-6 shadow-sm space-y-6">
          <div className="pb-3 border-b border-gray-100 dark:border-slate-800">
            <h3 className="text-base font-bold text-gray-900 dark:text-white">Brand Name & Logo Settings</h3>
            <p className="text-xs text-gray-400 mt-0.5">Control your brand identity displayed on the header</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <FormField label="Brand / Display Name" required hint="Shown next to your logo in the navbar">
              <FormInput
                value={settings?.brandName}
                onChange={(e) => handleUpdateSetting('brandName', e.target.value)}
                placeholder="e.g. DESALEGN KASAYE"
              />
            </FormField>

            <FormField label="Logo Image URL" hint="Provide an image URL or choose from your media library">
              <div className="flex gap-2">
                <FormInput
                  value={settings?.logo}
                  onChange={(e) => handleUpdateSetting('logo', e.target.value)}
                  placeholder="https://... or /logo.png"
                />
                <button
                  type="button"
                  onClick={() => setShowLogoPicker(true)}
                  className="px-3 py-2 bg-gray-100 dark:bg-slate-800 rounded-xl text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-slate-700 shrink-0"
                >
                  Browse
                </button>
              </div>
            </FormField>

            <FormField label="Logo Alt Text">
              <FormInput
                value={settings?.logoAlt}
                onChange={(e) => handleUpdateSetting('logoAlt', e.target.value)}
                placeholder="Brand logo"
              />
            </FormField>

            <FormField label="Logo Position">
              <FormSelect
                value={settings?.logoPosition || 'left'}
                onChange={(e) => handleUpdateSetting('logoPosition', e.target.value)}
                options={[
                  { value: 'left', label: 'Left Aligned (Recommended)' },
                  { value: 'center', label: 'Centered' },
                  { value: 'right', label: 'Right Aligned' },
                ]}
              />
            </FormField>
          </div>
        </div>
      )}

      {/* TAB 3: STYLING & APPEARANCE */}
      {activeTab === 'styling' && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-gray-200/80 dark:border-slate-800/80 p-6 shadow-sm space-y-6">
          <div className="pb-3 border-b border-gray-100 dark:border-slate-800">
            <h3 className="text-base font-bold text-gray-900 dark:text-white">Navbar Behavior & Colors</h3>
            <p className="text-xs text-gray-400 mt-0.5">Positioning, blur effects, and accent highlights</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormToggle
              label="Sticky on Scroll"
              description="Navbar remains pinned to the top of the viewport when scrolling"
              value={settings?.sticky ?? true}
              onChange={(v) => handleUpdateSetting('sticky', v)}
            />
            <FormToggle
              label="Glassmorphic Backdrop Blur"
              description="Subtle frosted glass effect over page contents"
              value={settings?.backdropFilter ?? true}
              onChange={(v) => handleUpdateSetting('backdropFilter', v)}
            />
          </div>

          <div className="pt-2 border-t border-gray-100 dark:border-slate-800 space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-gray-400">Color Accents</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <ColorPickerRow
                label="Primary Brand Accent"
                value={settings?.hoverColor}
                onChange={(val) => handleUpdateSetting('hoverColor', val)}
                fallback="#6C2BFF"
              />
              <ColorPickerRow
                label="Active Link Indicator"
                value={settings?.activeLinkColor}
                onChange={(val) => handleUpdateSetting('activeLinkColor', val)}
                fallback="#6C2BFF"
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: ACTIONS & THEME */}
      {activeTab === 'actions' && (
        <div className="space-y-6">
          {/* Resume Action Button */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-gray-200/80 dark:border-slate-800/80 p-6 shadow-sm space-y-5">
            <div className="pb-3 border-b border-gray-100 dark:border-slate-800">
              <h3 className="text-base font-bold text-gray-900 dark:text-white">Call-To-Action (Resume Button)</h3>
              <p className="text-xs text-gray-400 mt-0.5">The primary action pill in your header</p>
            </div>

            <FormToggle
              label="Show Resume Button in Navbar"
              description="Displays a direct download CV / view resume action"
              value={settings?.resumeEnabled ?? true}
              onChange={(v) => handleUpdateSetting('resumeEnabled', v)}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <FormField label="Button Label">
                <FormInput
                  value={settings?.resumeText}
                  onChange={(e) => handleUpdateSetting('resumeText', e.target.value)}
                  placeholder="Download CV"
                />
              </FormField>

              <FormField label="Resume PDF Link / URL">
                <div className="flex gap-2">
                  <FormInput
                    value={settings?.resumeFileUrl}
                    onChange={(e) => handleUpdateSetting('resumeFileUrl', e.target.value)}
                    placeholder="/cv or Cloudinary PDF URL"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResumePicker(true)}
                    className="px-3 py-2 bg-gray-100 dark:bg-slate-800 rounded-xl text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-200 shrink-0"
                  >
                    Select File
                  </button>
                </div>
              </FormField>
            </div>
          </div>

          {/* Theme Settings */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-gray-200/80 dark:border-slate-800/80 p-6 shadow-sm space-y-4">
            <div className="pb-3 border-b border-gray-100 dark:border-slate-800">
              <h3 className="text-base font-bold text-gray-900 dark:text-white">Theme Switcher</h3>
              <p className="text-xs text-gray-400 mt-0.5">Control light & dark mode controls in navbar</p>
            </div>

            <FormToggle
              label="Enable Theme Toggle Button"
              description="Allows public visitors to switch between light and dark modes"
              value={settings?.themeEnabled ?? true}
              onChange={(v) => handleUpdateSetting('themeEnabled', v)}
            />

            <FormField label="Default Theme Mode">
              <FormSelect
                value={settings?.themeMode || 'auto'}
                onChange={(e) => handleUpdateSetting('themeMode', e.target.value)}
                options={[
                  { value: 'light', label: 'Light Mode (Default)' },
                  { value: 'dark', label: 'Dark Mode' },
                  { value: 'auto', label: 'Auto (Follow User System)' },
                ]}
              />
            </FormField>
          </div>
        </div>
      )}

      {/* ──────────────── 5. ADD / EDIT LINK MODAL ──────────────── */}
      <AnimatePresence>
        {showItemModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 16 }}
              className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            >
              <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-[#6C2BFF]/10 text-[#6C2BFF] flex items-center justify-center font-bold">
                    <Link2 size={15} />
                  </div>
                  <h3 className="text-base font-bold text-gray-900 dark:text-white">
                    {editingItem ? 'Edit Navigation Link' : 'Add Navigation Link'}
                  </h3>
                </div>
                <button
                  onClick={() => setShowItemModal(false)}
                  className="p-1 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSaveItem} className="p-6 space-y-4">
                {/* 1-Click Presets */}
                {!editingItem && (
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                      Fast Presets:
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {PRESET_SECTIONS.map((preset) => (
                        <button
                          key={preset.sectionId}
                          type="button"
                          onClick={() => handleApplyPreset(preset)}
                          className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-slate-800 hover:bg-[#6C2BFF]/10 hover:text-[#6C2BFF] text-[11px] font-bold text-gray-600 dark:text-gray-300 transition-colors"
                        >
                          + {preset.title}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <FormField label="Menu Link Title" required>
                  <FormInput
                    value={itemForm.title}
                    onChange={(e) => setItemForm({ ...itemForm, title: e.target.value })}
                    placeholder="e.g. Projects"
                    required
                  />
                </FormField>

                <FormField label="Target Route / URL" required hint="Can be an internal route (/about) or external URL (https://...)">
                  <FormInput
                    value={itemForm.url}
                    onChange={(e) => setItemForm({ ...itemForm, url: e.target.value })}
                    placeholder="e.g. /projects or https://..."
                    required
                  />
                </FormField>

                <FormField label="Scroll Anchor Section ID (Optional)" hint="For smooth in-page scrolling, e.g. 'projects' for #projects">
                  <FormInput
                    value={itemForm.sectionId}
                    onChange={(e) => setItemForm({ ...itemForm, sectionId: e.target.value })}
                    placeholder="e.g. projects"
                  />
                </FormField>

                <div className="grid grid-cols-2 gap-3 pt-2">
                  <FormToggle
                    label="Visible on Navbar"
                    value={itemForm.visible}
                    onChange={(v) => setItemForm({ ...itemForm, visible: v })}
                  />
                  <FormToggle
                    label="Open Standalone Page"
                    description={itemForm.openNewTab ? "Navigates directly to its dedicated page (e.g. /about) in the same tab" : "Smooth-scrolls to the section across the home page"}
                    value={itemForm.openNewTab}
                    onChange={(v) => setItemForm({ ...itemForm, openNewTab: v })}
                  />
                </div>

                <div className="flex justify-end gap-2.5 pt-4 border-t border-gray-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowItemModal(false)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-[#6C2BFF] hover:bg-[#6C2BFF]/90 transition-all shadow-xs"
                  >
                    {editingItem ? 'Save Changes' : 'Add Link'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}
