import { useState, useEffect, useCallback, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Save, RefreshCw, Undo2, ExternalLink, Send as SendIcon,
  Eye, Type, Layers, Image as ImageIcon, Upload,
  GraduationCap, Briefcase, Gem, Target, BookOpen,
  Award, Cpu, Code2, Globe, Zap, Terminal, Sparkles,
  Check, X, Plus, Trash2, CheckCircle2,
} from 'lucide-react'
import Toast from '../shared/Toast'
import MediaPicker from '../shared/MediaPicker'
import RichTextarea from '../shared/RichTextarea'
import AdminAIFillBar from '../shared/AdminAIFillBar'
import { useAdminAIForm } from '../context/AdminContext'
import {
  getAboutContentDraft,
  updateAboutContent,
  publishAboutContent,
} from '../../shared/services/aboutService'
import { uploadMedia } from '../../shared/services/mediaService'
import { getMediaUrl } from '../../shared/services/api'
import About from '../../public-portfolio/pages/sections/About'

const TABS = [
  { id: 'preview', label: 'Live Preview', icon: Eye, description: 'Interactive draft preview of the About section' },
  { id: 'header', label: 'Title & Description', icon: Type, description: 'Section title, subtitle, and location' },
  { id: 'pillars', label: 'Four Cards Editor', icon: Layers, description: 'Education, Focus, Expertise, and Mission cards' },
  { id: 'photo', label: 'Photo & Bottom Bar', icon: ImageIcon, description: 'Full-length photo, top space fix & editable bottom identity bar' },
]

const ICON_OPTIONS = [
  { id: 'GraduationCap', label: 'Education', icon: GraduationCap },
  { id: 'Briefcase', label: 'Briefcase', icon: Briefcase },
  { id: 'Gem', label: 'Gem', icon: Gem },
  { id: 'Target', label: 'Target', icon: Target },
  { id: 'BookOpen', label: 'Book', icon: BookOpen },
  { id: 'Award', label: 'Award', icon: Award },
  { id: 'Cpu', label: 'System', icon: Cpu },
  { id: 'Code2', label: 'Code', icon: Code2 },
  { id: 'Globe', label: 'Globe', icon: Globe },
  { id: 'Zap', label: 'Zap', icon: Zap },
  { id: 'Terminal', label: 'Terminal', icon: Terminal },
  { id: 'Sparkles', label: 'Sparkles', icon: Sparkles },
]

const defaultPillars = [
  {
    id: 'education',
    number: '01.',
    title: 'Education & Background',
    icon: 'GraduationCap',
    description: "I hold a Bachelor's degree in Computer Science, providing a deep foundation in both software systems and digital protection.",
    details: [
      'Bachelor of Science in Computer Science from Bahir Dar University (BDU)',
      'Strong theoretical foundation in algorithms, data structures & operating systems',
      'Specialized training in software architecture & enterprise cyber-defense',
    ],
    targetUrl: '/skills',
    targetLabel: 'View Academic & Tech Stack',
    position: 'top-left',
  },
  {
    id: 'focus',
    number: '02.',
    title: 'Professional Focus',
    icon: 'Briefcase',
    description: 'I specialize in full-stack development and secure network architecture, bridging the gap between elegant user experiences and robust back-end security.',
    details: [
      'End-to-End Web Applications: React, Vite, Node.js, Express, MongoDB & Tailwind',
      'Network Infrastructure: Secure routing, VLAN configurations, VPNs & firewall policies',
      'Clean Code Architecture: RESTful & WebSocket real-time systems, modular codebases',
    ],
    targetUrl: '/experience',
    targetLabel: 'Explore Experience Timeline',
    position: 'bottom-left',
  },
  {
    id: 'expertise',
    number: '03.',
    title: 'Expertise Areas',
    icon: 'Gem',
    description: 'From designing scalable cloud infrastructures to crafting interactive front-end applications, I focus on delivering performance-driven technology solutions.',
    details: [
      'Interactive 3D & Modern UI: Three.js, React Three Fiber, Framer Motion animations',
      'Scalable Backend Services: Distributed APIs, JWT auth, MongoDB indexing & Docker',
      'Performance & SEO: Sub-second initial render, responsive mobile-first layouts',
    ],
    targetUrl: '/projects',
    targetLabel: 'View Featured Projects',
    position: 'top-right',
  },
  {
    id: 'mission',
    number: '04.',
    title: 'Mission & Approach',
    icon: 'Target',
    description: 'My approach combines clean code practices with a security-first mindset, ensuring that every digital product I build is safe, reliable, and user-focused.',
    details: [
      'Security-First Engineering: Proactive threat prevention, data sanitization & zero-trust',
      'Human-Centered Design: Intuitive navigation, aesthetic precision & accessible UI',
      'Continuous Innovation: Constantly exploring bleeding-edge web & networking tech',
    ],
    targetUrl: '/contact',
    targetLabel: 'Get In Touch',
    position: 'bottom-right',
  },
]

const defaultAboutState = {
  title: 'WHO AM I ?',
  subtitle: 'A passionate developer and network designer dedicated to building secure and scalable digital experiences.',
  location: 'Bahir Dar, Ethiopia',
  yearsOfExperience: 5,
  profileImage: '/desalegn-editor.jpg',
  badgeName: 'Desalegn Kasaye',
  badgeTitle: 'Fullstack and Flutter Developer, Bahirdar',
  showBottomBadge: true,
  photoFit: 'cover',
  photoPosition: 'top',
  storyPillars: defaultPillars,
}

export default function AboutContent() {
  const [activeTab, setActiveTab] = useState('preview')
  const [activePillarIdx, setActivePillarIdx] = useState(0)
  const [form, setForm] = useState(defaultAboutState)
  const [initialForm, setInitialForm] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [lastPublished, setLastPublished] = useState(null)
  const [toast, setToast] = useState(null)

  // Photo upload states
  const [photoUploading, setPhotoUploading] = useState(false)
  const [photoProgress, setPhotoProgress] = useState(0)
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false)
  const photoInputRef = useRef(null)

  const showToast = (message, type = 'success') => {
    setToast({ message, type })
  }

  useAdminAIForm({
    featureType: 'about',
    label: 'About Content Form',
    getCurrentValues: () => ({ title: form.title, badgeTitle: form.badgeTitle }),
    onFileUploaded: (url, _file, info) => {
      if (info?.isImage && url) {
        setForm((prev) => ({ ...prev, profileImage: url }))
      }
    },
    onApplyFields: (fields) => {
      setForm((prev) => ({
        ...prev,
        title: fields.title || prev.title,
        subtitle: fields.subtitle || prev.subtitle,
        badgeTitle: fields.badgeTitle || prev.badgeTitle,
      }))
      setActiveTab('header')
      showToast('AI scanned file & filled About Content! Review and save.', 'success')
    },
  })

  const loadData = useCallback(async () => {
    try {
      setLoading(true)
      const res = await getAboutContentDraft()
      if (res?.success && res.content) {
        const raw = res.content
        const existingPillars = Array.isArray(raw.storyPillars) && raw.storyPillars.length >= 4
          ? raw.storyPillars.slice(0, 4).map((p, i) => ({
              ...defaultPillars[i],
              ...p,
              details: Array.isArray(p.details) && p.details.length > 0 ? p.details : defaultPillars[i].details,
            }))
          : defaultPillars

        const merged = {
          ...defaultAboutState,
          ...raw,
          storyPillars: existingPillars,
          profileImage: raw.profileImage || defaultAboutState.profileImage,
          badgeName: raw.badgeName !== undefined ? raw.badgeName : defaultAboutState.badgeName,
          badgeTitle: raw.badgeTitle !== undefined ? raw.badgeTitle : defaultAboutState.badgeTitle,
          showBottomBadge: raw.showBottomBadge !== undefined ? Boolean(raw.showBottomBadge) : true,
          photoFit: raw.photoFit || 'cover',
          photoPosition: raw.photoPosition || 'top',
        }

        setForm(merged)
        setInitialForm(JSON.parse(JSON.stringify(merged)))
        if (raw.lastPublishedAt) {
          setLastPublished(new Date(raw.lastPublishedAt))
        }
      }
    } catch (err) {
      console.error('Failed to load about draft:', err)
      showToast('Failed to load About page draft', 'error')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const updatePillar = (idx, field, value) => {
    setForm((prev) => {
      const copy = [...(prev.storyPillars || defaultPillars)]
      copy[idx] = { ...copy[idx], [field]: value }
      return { ...prev, storyPillars: copy }
    })
  }

  const updatePillarDetail = (pillarIdx, detailIdx, value) => {
    setForm((prev) => {
      const copy = [...(prev.storyPillars || defaultPillars)]
      const details = [...(copy[pillarIdx].details || [])]
      details[detailIdx] = value
      copy[pillarIdx] = { ...copy[pillarIdx], details }
      return { ...prev, storyPillars: copy }
    })
  }

  const addPillarDetail = (pillarIdx) => {
    setForm((prev) => {
      const copy = [...(prev.storyPillars || defaultPillars)]
      const details = [...(copy[pillarIdx].details || []), '']
      copy[pillarIdx] = { ...copy[pillarIdx], details }
      return { ...prev, storyPillars: copy }
    })
  }

  const removePillarDetail = (pillarIdx, detailIdx) => {
    setForm((prev) => {
      const copy = [...(prev.storyPillars || defaultPillars)]
      const details = copy[pillarIdx].details.filter((_, i) => i !== detailIdx)
      copy[pillarIdx] = { ...copy[pillarIdx], details }
      return { ...prev, storyPillars: copy }
    })
  }

  // 1. Save Draft (Updates DB draft & preview ONLY, leaves public site untouched)
  const handleSaveDraft = async () => {
    try {
      setSaving(true)
      const res = await updateAboutContent(form)
      if (res?.success) {
        setInitialForm(JSON.parse(JSON.stringify(form)))
        showToast('Draft saved! Preview updated (Public site unchanged until you Publish)', 'success')
      } else {
        showToast(res?.message || 'Failed to save draft', 'error')
      }
    } catch (err) {
      console.error('Save error:', err)
      const msg = err.response?.data?.message || err.message || 'Error saving draft'
      showToast(msg, 'error')
    } finally {
      setSaving(false)
    }
  }

  // 2. Publish to Live Site (Copies draft to public content & updates public visitors)
  const handlePublish = async () => {
    try {
      setPublishing(true)
      // Save any pending changes to draft first
      await updateAboutContent(form)
      // Call publish endpoint
      const res = await publishAboutContent()
      if (res?.success) {
        setLastPublished(new Date())
        setInitialForm(JSON.parse(JSON.stringify(form)))
        showToast('🚀 About section published live! All public visitors updated.', 'success')
      } else {
        showToast(res?.message || 'Failed to publish to live site', 'error')
      }
    } catch (err) {
      console.error('Publish error:', err)
      const msg = err.response?.data?.message || err.message || 'Error publishing to live site'
      showToast(msg, 'error')
    } finally {
      setPublishing(false)
    }
  }

  const handleReset = () => {
    if (initialForm) {
      setForm(JSON.parse(JSON.stringify(initialForm)))
      showToast('Changes discarded', 'info')
    }
  }

  // Photo file upload
  const handlePhotoFileUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      setPhotoUploading(true)
      setPhotoProgress(0)
      const fd = new FormData()
      fd.append('file', file)
      fd.append('folder', 'about_portraits')

      const res = await uploadMedia(fd, (progressEvent) => {
        if (progressEvent.total) {
          const pct = Math.round((progressEvent.loaded * 100) / progressEvent.total)
          setPhotoProgress(pct)
        }
      })

      if (res?.media?.url) {
        updateField('profileImage', res.media.url)
        showToast('Centerpiece portrait uploaded successfully!', 'success')
      }
    } catch (err) {
      console.error('Photo upload failed:', err)
      showToast(err.response?.data?.message || 'Failed to upload photo', 'error')
    } finally {
      setPhotoUploading(false)
      setPhotoProgress(0)
      if (photoInputRef.current) photoInputRef.current.value = ''
    }
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 border-3 border-sky-500/30 border-t-sky-500 rounded-full animate-spin" />
        <span className="text-sm font-medium text-slate-500 dark:text-slate-400">Loading About Management...</span>
      </div>
    )
  }

  const pillars = form.storyPillars || defaultPillars
  const currentPillar = pillars[activePillarIdx] || pillars[0]

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* ── Top Header with Actions ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
              <Layers className="text-sky-500" size={26} />
              About Page Management
            </h1>

            {lastPublished && (
              <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                <Check size={11} /> Published {lastPublished.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Configure section title, the 4 pillar cards, 3D centerpiece photo, and test in live preview before publishing.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => window.open('/about', '_blank')}
            className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors flex items-center gap-1.5 cursor-pointer"
            title="Open live About page in new tab"
          >
            <ExternalLink size={14} />
            Live Site
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Undo2 size={14} />
            Reset
          </button>

          {/* Save Draft (Updates Preview, keeps public untouched) */}
          <button
            type="button"
            onClick={handleSaveDraft}
            disabled={saving || publishing}
            className="px-4 py-2 text-xs font-bold rounded-xl bg-slate-800 dark:bg-slate-700 hover:bg-slate-700 text-white shadow-sm active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Save draft (updates Live Preview only, public site remains untouched)"
          >
            {saving ? (
              <RefreshCw size={14} className="animate-spin" />
            ) : (
              <Save size={14} />
            )}
            Save Draft
          </button>

          {/* Publish to Public Site */}
          <button
            type="button"
            onClick={handlePublish}
            disabled={publishing || saving}
            className="px-5 py-2 text-xs font-extrabold rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white shadow-md shadow-emerald-600/30 active:scale-95 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            title="Publish current draft live to all public site visitors"
          >
            {publishing ? (
              <RefreshCw size={14} className="animate-spin" />
            ) : (
              <SendIcon size={14} />
            )}
            Publish to Public
          </button>
        </div>
      </div>

      {/* ── 4 Streamlined Navigation Tabs ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {TABS.map((tab) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`p-3.5 sm:p-4 rounded-2xl border text-left transition-all duration-200 cursor-pointer select-none ${
                isActive
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-slate-900 dark:border-white shadow-lg'
                  : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center gap-2.5 mb-1.5">
                <div className={`p-2 rounded-xl ${isActive ? 'bg-white/20 dark:bg-black/20 text-current' : 'bg-slate-100 dark:bg-slate-800 text-sky-500'}`}>
                  <Icon size={18} />
                </div>
                <span className="font-extrabold text-sm tracking-tight">{tab.label}</span>
              </div>
              <p className={`text-[11px] leading-tight line-clamp-1 ${isActive ? 'opacity-80' : 'text-slate-500 dark:text-slate-400'}`}>
                {tab.description}
              </p>
            </button>
          )
        })}
      </div>

      {/* ── Tab Content Panels ── */}
      <AnimatePresence mode="wait">
        {/* ── TAB 1: LIVE PREVIEW ── */}
        {activeTab === 'preview' && (
          <motion.div
            key="preview"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6 shadow-sm overflow-hidden">
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-500 animate-pulse" />
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                    Interactive About Sandbox (Draft View)
                  </h3>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  All 4 Cards & Centerpiece Photo live render
                </div>
              </div>

              {/* Viewport Frame */}
              <div className="w-full min-h-[650px] max-h-[800px] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1a1a2e] relative shadow-inner">
                <About
                  aboutContent={form}
                  content={form}
                  hero={{ fullName: form.badgeName, professionalBadge: form.badgeTitle }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between text-xs text-slate-500 dark:text-slate-400 mt-4 px-1 gap-2">
                <span>Any text, card, or photo edits appear here immediately. Click <strong>Publish to Public</strong> above to make live for visitors.</span>
                <button
                  type="button"
                  onClick={() => setActiveTab('pillars')}
                  className="text-sky-500 hover:underline font-semibold cursor-pointer"
                >
                  Edit 4 Pillar Cards →
                </button>
              </div>
            </div>
          </motion.div>
        )}

        {/* ── TAB 2: TITLE & DESCRIPTION ── */}
        {activeTab === 'header' && (
          <motion.div
            key="header"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-6"
          >
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                About Section Title & Description
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                The main header texts for the About section on both single-page and standalone routes.
              </p>
            </div>

            <AdminAIFillBar
              compact
              featureType="about"
              titleValue={form.title}
              currentValues={{ title: form.title, badgeTitle: form.badgeTitle }}
              placeholder="Enter your specialization or background notes — AI will craft a crisp About subtitle..."
              onApplyFields={(fields) => {
                setForm((prev) => ({
                  ...prev,
                  title: fields.title || prev.title,
                  subtitle: fields.subtitle || prev.subtitle,
                  badgeTitle: fields.badgeTitle || prev.badgeTitle,
                }))
                showToast('AI updated About header text! Review and Save Draft or Publish.', 'success')
              }}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                  Section Title (3D Extruded)
                </label>
                <input
                  type="text"
                  value={form.title || ''}
                  onChange={(e) => updateField('title', e.target.value)}
                  placeholder="e.g. WHO AM I ?"
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <span className="text-[11px] text-slate-400 mt-1 block">Renders with 3D extruded lettering effect and diamond line.</span>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                  Location Tag
                </label>
                <input
                  type="text"
                  value={form.location || ''}
                  onChange={(e) => updateField('location', e.target.value)}
                  placeholder="e.g. Bahir Dar, Ethiopia"
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            <RichTextarea
              label="Subtitle / Description Text"
              rows={3}
              value={form.subtitle || ''}
              onChange={(e) => updateField('subtitle', e.target.value)}
              placeholder="A passionate developer and network designer dedicated to building secure and scalable digital experiences."
              helperText="Word formatting: Bold (Ctrl+B), Underline (Ctrl+U), Italic, Lists, and Live Preview."
            />
          </motion.div>
        )}

        {/* ── TAB 3: FOUR CARDS TEXT EDITOR (FULL REQUIREMENT) ── */}
        {activeTab === 'pillars' && (
          <motion.div
            key="pillars"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="space-y-6"
          >
            {/* 4 Card Selector Tabs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {pillars.map((pillar, idx) => {
                const isSelected = activePillarIdx === idx
                return (
                  <button
                    key={pillar.id || idx}
                    type="button"
                    onClick={() => setActivePillarIdx(idx)}
                    className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer select-none ${
                      isSelected
                        ? 'bg-sky-600 text-white border-sky-600 shadow-md shadow-sky-600/25'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[10px] font-mono uppercase tracking-wider opacity-80">
                        Card {pillar.number || `0${idx + 1}.`}
                      </span>
                      <span className="text-[10px] opacity-70">
                        {pillar.position || (idx < 2 ? 'Left Column' : 'Right Column')}
                      </span>
                    </div>
                    <div className="font-extrabold text-xs tracking-tight truncate">
                      {pillar.title || `Pillar ${idx + 1}`}
                    </div>
                  </button>
                )
              })}
            </div>

            {/* Selected Card Comprehensive Editor */}
            <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-6">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    Editing Card {currentPillar.number}: {currentPillar.title}
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Slashed paper card styled with dog-ear corner fold & 3D hover depth
                  </span>
                </div>

                <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-mono text-slate-600 dark:text-slate-400">
                  Position: {currentPillar.position}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                    Card Title
                  </label>
                  <input
                    type="text"
                    value={currentPillar.title || ''}
                    onChange={(e) => updatePillar(activePillarIdx, 'title', e.target.value)}
                    placeholder="e.g. Education & Background"
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                    Card Number Badge
                  </label>
                  <input
                    type="text"
                    value={currentPillar.number || ''}
                    onChange={(e) => updatePillar(activePillarIdx, 'number', e.target.value)}
                    placeholder="e.g. 01."
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>

              {/* Main Summary Description */}
              <RichTextarea
                label="Main Summary Description"
                rows={3}
                value={currentPillar.description || currentPillar.content || ''}
                onChange={(e) => {
                  updatePillar(activePillarIdx, 'description', e.target.value)
                  updatePillar(activePillarIdx, 'content', e.target.value)
                }}
                placeholder="Overview of this pillar shown on the front of the card..."
                helperText="Word formatting: Bold, Underline, Italic, Code, Lists, and Live Preview."
              />

              {/* Bullet Point Highlights (Deep-Dive Modal Details) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    Detailed Highlight Points (3 Key Details)
                  </label>
                  <button
                    type="button"
                    onClick={() => addPillarDetail(activePillarIdx)}
                    className="text-xs text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-1 font-semibold cursor-pointer"
                  >
                    <Plus size={14} /> Add Detail
                  </button>
                </div>

                <div className="space-y-2">
                  {(currentPillar.details || []).map((detail, dIdx) => (
                    <div key={dIdx} className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 text-[10px] font-bold flex items-center justify-center shrink-0">
                        {dIdx + 1}
                      </span>
                      <input
                        type="text"
                        value={detail}
                        onChange={(e) => updatePillarDetail(activePillarIdx, dIdx, e.target.value)}
                        placeholder={`Detail point #${dIdx + 1}`}
                        className="flex-1 px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                      <button
                        type="button"
                        onClick={() => removePillarDetail(activePillarIdx, dIdx)}
                        className="p-2 text-slate-400 hover:text-red-500 transition-colors cursor-pointer"
                        title="Remove detail"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Link & Button Label */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                    Button Label
                  </label>
                  <input
                    type="text"
                    value={currentPillar.targetLabel || ''}
                    onChange={(e) => updatePillar(activePillarIdx, 'targetLabel', e.target.value)}
                    placeholder="e.g. View Academic & Tech Stack"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                    Target URL / Route
                  </label>
                  <input
                    type="text"
                    value={currentPillar.targetUrl || ''}
                    onChange={(e) => updatePillar(activePillarIdx, 'targetUrl', e.target.value)}
                    placeholder="e.g. /skills or /experience"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>

              {/* Icon Selector */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                  Card Icon
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {ICON_OPTIONS.map((item) => {
                    const Icon = item.icon
                    const isSelected = (currentPillar.icon || 'GraduationCap') === item.id
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => updatePillar(activePillarIdx, 'icon', item.id)}
                        className={`p-2 rounded-xl border flex flex-col items-center gap-1 transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Icon size={16} />
                        <span className="text-[10px] font-medium">{item.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {/* ── TAB 4: CENTERPIECE PHOTO & BOTTOM BAR MANAGEMENT ── */}
        {activeTab === 'photo' && (
          <motion.div
            key="photo"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-6"
          >
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                3D Central Podium Hero Portrait & Bottom Bar Badge
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Manage the centerpiece 3D photo, edge-to-edge full length framing, top alignment (eliminates free top space), and customizable bottom identity bar.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Photo & Bottom Bar Controls (7 cols) */}
              <div className="lg:col-span-7 space-y-6">
                {/* 1. Photo File & URL */}
                <div className="p-5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/80 space-y-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    1. Portrait Image Source
                  </h4>

                  {/* File Upload Box */}
                  <div className="p-5 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 hover:border-sky-500 dark:hover:border-sky-400 bg-white dark:bg-slate-900 flex flex-col items-center justify-center text-center transition-all">
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml,image/*"
                      onChange={handlePhotoFileUpload}
                      className="hidden"
                      id="about-photo-upload"
                    />
                    <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-500 flex items-center justify-center mb-2.5 shadow-sm">
                      <Upload size={22} />
                    </div>
                    <label
                      htmlFor="about-photo-upload"
                      className="text-sm font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      {photoUploading ? `Uploading photo (${photoProgress}%)...` : 'Upload portrait image from device'}
                    </label>
                    <span className="text-[11px] text-slate-400 mt-1">PNG, JPG, WebP (High-resolution recommended)</span>

                    {photoUploading && (
                      <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full mt-3 overflow-hidden">
                        <div
                          className="bg-sky-600 h-full transition-all duration-200"
                          style={{ width: `${photoProgress}%` }}
                        />
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setMediaPickerOpen(true)}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <ImageIcon size={15} />
                    Choose From Media Library
                  </button>

                  {/* Direct Image URL input */}
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                      Or Paste Image URL
                    </label>
                    <input
                      type="text"
                      value={form.profileImage || ''}
                      onChange={(e) => updateField('profileImage', e.target.value)}
                      placeholder="https://example.com/portrait.jpg or /desalegn-editor.jpg"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  {/* Photo Sizing & Top Space Fix Controls */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Card Fit Mode
                      </label>
                      <select
                        value={form.photoFit || 'cover'}
                        onChange={(e) => updateField('photoFit', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                      >
                        <option value="cover">Full Length Cover (No Empty Gaps - Recommended)</option>
                        <option value="contain">Contain (Fit Entire Image)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        Vertical Alignment
                      </label>
                      <select
                        value={form.photoPosition || 'top'}
                        onChange={(e) => updateField('photoPosition', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                      >
                        <option value="top">Top (Eliminates Free Space at Top - Recommended)</option>
                        <option value="center">Center</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* 2. Bottom Bar Identity Badge Editor */}
                <div className="p-5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/80 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                        2. Bottom Bar Identity Badge
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Customize or toggle the floating badge at the bottom of the card.
                      </p>
                    </div>
                    {/* Toggle Switch */}
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                        {form.showBottomBadge ? 'Enabled' : 'Hidden'}
                      </span>
                      <input
                        type="checkbox"
                        checked={Boolean(form.showBottomBadge)}
                        onChange={(e) => updateField('showBottomBadge', e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-slate-600 peer-checked:bg-sky-600 relative"></div>
                    </label>
                  </div>

                  {Boolean(form.showBottomBadge) ? (
                    <div className="space-y-3 pt-1">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Badge Name / Headline
                        </label>
                        <input
                          type="text"
                          value={form.badgeName || ''}
                          onChange={(e) => updateField('badgeName', e.target.value)}
                          placeholder="e.g. Suf or Desalegn Kasaye"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Badge Subtitle / Role
                        </label>
                        <input
                          type="text"
                          value={form.badgeTitle || ''}
                          onChange={(e) => updateField('badgeTitle', e.target.value)}
                          placeholder="e.g. Software Developer or Fullstack & Flutter Developer"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 text-xs text-amber-700 dark:text-amber-300">
                      💡 <strong>Bottom bar is hidden</strong>: The entire photo displays unobstructed with no bar covering the bottom of your image.
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Live Card Preview (5 cols) */}
              <div className="lg:col-span-5 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 flex flex-col items-center justify-center text-center relative overflow-hidden">
                <span className="text-[10px] font-mono text-slate-400 mb-3 uppercase tracking-widest">
                  Live Card Appearance
                </span>

                {/* 3D Card Simulation */}
                <div className="relative w-[240px] h-[350px] rounded-[28px] overflow-hidden border-2 border-slate-700/80 shadow-2xl bg-slate-950 flex flex-col items-center justify-center group">
                  {/* Glass Sheen */}
                  <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-white/20 to-transparent pointer-events-none z-10" />

                  {/* Image with exact fit and alignment */}
                  <img
                    src={getMediaUrl(form.profileImage) || '/desalegn-editor.jpg'}
                    alt="Centerpiece Portrait"
                    className={`w-full h-full ${
                      form.photoFit === 'contain' ? 'object-contain' : 'object-cover'
                    } ${
                      form.photoPosition === 'center' ? 'object-center' : 'object-top'
                    } transition-transform duration-300 group-hover:scale-105`}
                    onError={(e) => {
                      e.currentTarget.src = '/desalegn-editor.jpg'
                    }}
                  />

                  {/* Editable Bottom Badge Overlay */}
                  {Boolean(form.showBottomBadge) && (
                    <div className="absolute bottom-3 inset-x-3 py-2 px-2.5 rounded-xl bg-white/95 dark:bg-slate-900/90 backdrop-blur-md text-slate-900 dark:text-white border border-slate-200/80 dark:border-slate-700/80 shadow-lg text-center z-20">
                      <div className="flex items-center justify-center gap-1.5 mb-0.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_#10B981] animate-pulse" />
                        <h5 className="text-[11px] font-black tracking-tight truncate">
                          {form.badgeName || 'Desalegn Kasaye'}
                        </h5>
                      </div>
                      <p className="text-[9px] font-bold text-slate-600 dark:text-slate-300 truncate leading-tight">
                        {form.badgeTitle || 'Fullstack and Flutter Developer, Bahirdar'}
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-3 mt-4">
                  <button
                    type="button"
                    onClick={() => {
                      updateField('profileImage', '/desalegn-editor.jpg')
                      updateField('badgeName', 'Desalegn Kasaye')
                      updateField('badgeTitle', 'Fullstack and Flutter Developer, Bahirdar')
                      updateField('showBottomBadge', true)
                      updateField('photoFit', 'cover')
                      updateField('photoPosition', 'top')
                    }}
                    className="text-[11px] text-slate-400 hover:text-white hover:underline cursor-pointer"
                  >
                    Restore Default Photo & Badge
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Media Library Picker */}
      <MediaPicker
        open={mediaPickerOpen}
        fileType="image"
        folder="about"
        title="Select Portrait Image"
        onClose={() => setMediaPickerOpen(false)}
        onSelect={(url) => updateField('profileImage', url)}
      />

      {/* Toast Notification */}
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
