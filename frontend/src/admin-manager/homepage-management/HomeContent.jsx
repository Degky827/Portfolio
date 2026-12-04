import { useState, useEffect, useCallback, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Save, RefreshCw, Undo2, ExternalLink, Send as SendIcon,
  Eye, Type, MousePointerClick, Monitor,
  Briefcase, Send, Code, Layers, Sparkles,
  MessageSquare, Star, Globe, Image as ImageIcon,
  Video, Clock, FileCode2, Terminal, Upload,
  CheckCircle2, AlertCircle, X, Check,
} from 'lucide-react'
import Toast from '../shared/Toast'
import MediaPicker from '../shared/MediaPicker'
import RichTextarea from '../shared/RichTextarea'
import AdminAIFillBar from '../shared/AdminAIFillBar'
import { useAdminAIForm } from '../context/AdminContext'
import {
  getHomeContentDraft,
  updateHomeContent,
  publishHomeContent,
} from '../../shared/services/homeContentService'
import { uploadMedia } from '../../shared/services/mediaService'
import { getMediaUrl } from '../../shared/services/api'
import Hero from '../../public-portfolio/pages/sections/Hero'

const TABS = [
  { id: 'preview', label: 'Live Preview', icon: Eye, description: 'Interactive 3D workstation & hero draft preview' },
  { id: 'text', label: 'Hero Text', icon: Type, description: 'Headline, role badge, greeting, and bio' },
  { id: 'buttons', label: 'Two 3D Buttons', icon: MousePointerClick, description: 'Work and Contact workstation buttons' },
  { id: 'monitor', label: '3D Monitor Screen', icon: Monitor, description: 'Code, Text, Image, Video, or Coming Soon' },
]

const MONITOR_MODES = [
  { id: 'code', label: 'Code', icon: FileCode2, description: 'VS Code editor with custom code & syntax' },
  { id: 'text', label: 'Text', icon: Terminal, description: 'Cyberpunk terminal feed & bio message' },
  { id: 'image', label: 'Image', icon: ImageIcon, description: 'Custom wallpaper or showcase image' },
  { id: 'video', label: 'Video', icon: Video, description: 'Dynamic looping MP4 video on 3D monitor' },
  { id: 'soon', label: 'Coming Soon', icon: Clock, description: 'Cyber radar & futuristic development status' },
]

const ICON_OPTIONS = [
  { id: 'Briefcase', label: 'Briefcase', icon: Briefcase },
  { id: 'Send', label: 'Send', icon: Send },
  { id: 'Code', label: 'Code', icon: Code },
  { id: 'Layers', label: 'Layers', icon: Layers },
  { id: 'Sparkles', label: 'Sparkles', icon: Sparkles },
  { id: 'MessageSquare', label: 'Message', icon: MessageSquare },
  { id: 'Star', label: 'Star', icon: Star },
  { id: 'Globe', label: 'Globe', icon: Globe },
]

const defaultHeroState = {
  fullName: 'Desalegn Kasaye',
  professionalBadge: 'Fullstack & Flutter Developer',
  eyebrow: 'WELCOME TO MY DIGITAL SPACE',
  greeting: "Hi, I'm",
  shortIntroduction: 'Passionate developer crafting modern full-stack web architectures, immersive 3D graphics, and enterprise cross-platform mobile apps.',
  leftButton: {
    text: 'View Work',
    subtitle: 'Portfolio',
    link: '#projects',
    icon: 'Briefcase',
    visible: true,
  },
  rightButton: {
    text: 'Contact Me',
    subtitle: 'Get In Touch',
    link: '#contact',
    icon: 'Send',
    visible: true,
  },
  monitorScreen: {
    mode: 'code',
    code: '',
    codeLanguage: 'javascript',
    textTitle: 'DESALEGN_DEV_TERMINAL // v2.4',
    textContent: 'Welcome to my digital interactive workspace.\nCrafting ultra-modern web architectures and enterprise Flutter applications.\n\nStatus: Available for software engineering roles.',
    imageUrl: '',
    videoUrl: '',
    soonTitle: 'FEATURE IN DEVELOPMENT',
    soonMessage: 'Exciting new project showcase & interactive modules launching soon.',
  },
}

export default function HomeContent() {
  const [activeTab, setActiveTab] = useState('preview')
  const [form, setForm] = useState({ hero: defaultHeroState })
  const [initialForm, setInitialForm] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [lastPublished, setLastPublished] = useState(null)
  const [isPublished, setIsPublished] = useState(false)
  const [toast, setToast] = useState(null)

  // Upload States
  const [imageUploading, setImageUploading] = useState(false)
  const [imageProgress, setImageProgress] = useState(0)
  const [videoUploading, setVideoUploading] = useState(false)
  const [videoProgress, setVideoProgress] = useState(0)
  const [mediaPickerMode, setMediaPickerMode] = useState(null)

  const imageInputRef = useRef(null)
  const videoInputRef = useRef(null)

  const showToast = (message, type = 'success') => {
    setToast({ message, type })
  }

  useAdminAIForm({
    featureType: 'home',
    label: 'Home Content Form',
    getCurrentValues: () => ({
      fullName: form.hero?.fullName || '',
      professionalBadge: form.hero?.professionalBadge || '',
    }),
    onApplyFields: (fields) => {
      setForm((prev) => ({
        ...prev,
        hero: {
          ...prev.hero,
          fullName: fields.fullName || prev.hero.fullName,
          professionalBadge: fields.professionalBadge || prev.hero.professionalBadge,
          eyebrow: fields.eyebrow || prev.hero.eyebrow,
          greeting: fields.greeting || prev.hero.greeting,
          shortIntroduction: fields.shortIntroduction || prev.hero.shortIntroduction,
        },
      }))
      setActiveTab('text')
      showToast('AI scanned file & filled Home Hero fields! Review and save.', 'success')
    },
  })

  const loadData = useCallback(async () => {
    try {
      setLoading(true)
      const res = await getHomeContentDraft()
      if (res?.success && res.content) {
        const rawHero = res.content.hero || {}
        const mergedHero = {
          ...defaultHeroState,
          ...rawHero,
          leftButton: {
            ...defaultHeroState.leftButton,
            ...(rawHero.leftButton || {}),
          },
          rightButton: {
            ...defaultHeroState.rightButton,
            ...(rawHero.rightButton || {}),
          },
          monitorScreen: {
            ...defaultHeroState.monitorScreen,
            ...(rawHero.monitorScreen || {}),
          },
        }
        const updatedForm = { ...res.content, hero: mergedHero }
        setForm(updatedForm)
        setInitialForm(JSON.parse(JSON.stringify(updatedForm)))
        if (res.content.lastPublishedAt) {
          setLastPublished(new Date(res.content.lastPublishedAt))
        }
        setIsPublished(Boolean(res.content.published))
      }
    } catch (err) {
      console.error('Failed to load home content draft:', err)
      showToast('Failed to load homepage draft', 'error')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  const updateHeroField = (field, value) => {
    setForm((prev) => ({
      ...prev,
      hero: {
        ...prev.hero,
        [field]: value,
      },
    }))
  }

  const updateLeftButton = (field, value) => {
    setForm((prev) => ({
      ...prev,
      hero: {
        ...prev.hero,
        leftButton: {
          ...prev.hero.leftButton,
          [field]: value,
        },
      },
    }))
  }

  const updateRightButton = (field, value) => {
    setForm((prev) => ({
      ...prev,
      hero: {
        ...prev.hero,
        rightButton: {
          ...prev.hero.rightButton,
          [field]: value,
        },
      },
    }))
  }

  const updateMonitorField = (field, value) => {
    setForm((prev) => ({
      ...prev,
      hero: {
        ...prev.hero,
        monitorScreen: {
          ...prev.hero.monitorScreen,
          [field]: value,
        },
      },
    }))
  }

  // 1. Save Draft (Updates DB draft & preview ONLY, does NOT publish to public)
  const handleSaveDraft = async () => {
    try {
      setSaving(true)
      const res = await updateHomeContent(form)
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
      await updateHomeContent(form)
      // Call publish endpoint
      const res = await publishHomeContent()
      if (res?.success) {
        setIsPublished(true)
        setLastPublished(new Date())
        setInitialForm(JSON.parse(JSON.stringify(form)))
        showToast('🚀 Published to public site successfully! Public visitors updated.', 'success')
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

  // File Upload Handlers
  const handleImageFileUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      setImageUploading(true)
      setImageProgress(0)
      const fd = new FormData()
      fd.append('file', file)
      fd.append('folder', 'monitor_images')

      const res = await uploadMedia(fd, (progressEvent) => {
        if (progressEvent.total) {
          const pct = Math.round((progressEvent.loaded * 100) / progressEvent.total)
          setImageProgress(pct)
        }
      })

      if (res?.media?.url) {
        updateMonitorField('imageUrl', res.media.url)
        showToast('Image uploaded successfully!', 'success')
      }
    } catch (err) {
      console.error('Image upload failed:', err)
      showToast(err.response?.data?.message || 'Failed to upload image file', 'error')
    } finally {
      setImageUploading(false)
      setImageProgress(0)
      if (imageInputRef.current) imageInputRef.current.value = ''
    }
  }

  const handleVideoFileUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      setVideoUploading(true)
      setVideoProgress(0)
      const fd = new FormData()
      fd.append('file', file)
      fd.append('folder', 'monitor_videos')

      const res = await uploadMedia(fd, (progressEvent) => {
        if (progressEvent.total) {
          const pct = Math.round((progressEvent.loaded * 100) / progressEvent.total)
          setVideoProgress(pct)
        }
      })

      if (res?.media?.url) {
        updateMonitorField('videoUrl', res.media.url)
        showToast('Video uploaded successfully!', 'success')
      }
    } catch (err) {
      console.error('Video upload failed:', err)
      showToast(err.response?.data?.message || 'Failed to upload video file', 'error')
    } finally {
      setVideoUploading(false)
      setVideoProgress(0)
      if (videoInputRef.current) videoInputRef.current.value = ''
    }
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 border-3 border-sky-500/30 border-t-sky-500 rounded-full animate-spin" />
        <span className="text-sm font-medium text-slate-500 dark:text-slate-400">Loading Home Management...</span>
      </div>
    )
  }

  const hero = form.hero || defaultHeroState

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* ── Page Header with Top Actions ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
              <Monitor className="text-sky-500" size={26} />
              Home Management
            </h1>

            {lastPublished && (
              <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                <Check size={11} /> Published {lastPublished.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Edit text, buttons, and 3D monitor content in preview first, then publish to public site.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => window.open('/', '_blank')}
            className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors flex items-center gap-1.5 cursor-pointer"
            title="Open live public website in new tab"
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

          {/* Save Draft (Updates Preview, keeps public unchanged) */}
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

      {/* ── 4 Streamlined Core Navigation Tabs ── */}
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
                    Interactive Draft Preview (Admin Sandbox)
                  </h3>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  Monitor Mode: <strong className="text-sky-500 uppercase">{hero.monitorScreen?.mode || 'code'}</strong>
                </div>
              </div>

              {/* Viewport Frame */}
              <div className="w-full h-[580px] sm:h-[650px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 relative shadow-inner">
                <Hero content={form} />
              </div>

              <div className="flex flex-wrap items-center justify-between text-xs text-slate-500 dark:text-slate-400 mt-4 px-1 gap-2">
                <span>Everything you change updates in this preview immediately. Click <strong>Publish to Public</strong> above when ready to push live.</span>
                <button
                  type="button"
                  onClick={() => setActiveTab('monitor')}
                  className="text-sky-500 hover:underline font-semibold cursor-pointer"
                >
                  Configure 3D Monitor Content →
                </button>
              </div>
            </div>
          </motion.div>
        )}

        {/* ── TAB 2: HERO TEXT MANAGEMENT ── */}
        {activeTab === 'text' && (
          <motion.div
            key="text"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-6"
          >
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">Hero Text & Brand Identity</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                These titles appear in true 3D extruded physical lettering and within the hero header banner.
              </p>
            </div>

            <AdminAIFillBar
              compact
              featureType="home"
              titleValue={hero.fullName}
              currentValues={{ fullName: hero.fullName, professionalBadge: hero.professionalBadge }}
              placeholder="Describe your focus or role (e.g. Fullstack & Flutter Engineer building 3D web apps)..."
              onApplyFields={(fields) => {
                setForm((prev) => ({
                  ...prev,
                  hero: {
                    ...prev.hero,
                    fullName: fields.fullName || prev.hero.fullName,
                    professionalBadge: fields.professionalBadge || prev.hero.professionalBadge,
                    eyebrow: fields.eyebrow || prev.hero.eyebrow,
                    greeting: fields.greeting || prev.hero.greeting,
                    shortIntroduction: fields.shortIntroduction || prev.hero.shortIntroduction,
                  },
                }))
                showToast('AI polished your Hero copy! Review and Save Draft or Publish.', 'success')
              }}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                  Full Name (3D Extruded Title)
                </label>
                <input
                  type="text"
                  value={hero.fullName || ''}
                  onChange={(e) => updateHeroField('fullName', e.target.value)}
                  placeholder="e.g. Desalegn Kasaye"
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <span className="text-[11px] text-slate-400 mt-1 block">Extruded in 3D physical letters in Three.js space.</span>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                  Professional Role / Badge (3D Subtitle)
                </label>
                <input
                  type="text"
                  value={hero.professionalBadge || ''}
                  onChange={(e) => updateHeroField('professionalBadge', e.target.value)}
                  placeholder="e.g. Fullstack & Flutter Developer"
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <span className="text-[11px] text-slate-400 mt-1 block">Floating subtitle badge right below your extruded name.</span>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                  Eyebrow Tag
                </label>
                <input
                  type="text"
                  value={hero.eyebrow || ''}
                  onChange={(e) => updateHeroField('eyebrow', e.target.value)}
                  placeholder="e.g. WELCOME TO MY DIGITAL SPACE"
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                  Greeting
                </label>
                <input
                  type="text"
                  value={hero.greeting || ''}
                  onChange={(e) => updateHeroField('greeting', e.target.value)}
                  placeholder="e.g. Hi, I'm"
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            <RichTextarea
              label="Short Introduction / Bio"
              rows={3}
              value={hero.shortIntroduction || ''}
              onChange={(e) => updateHeroField('shortIntroduction', e.target.value)}
              placeholder="Brief summary of your expertise (supports bold, underline, italic, lists...)"
              helperText="Word formatting: Bold (Ctrl+B), Underline (Ctrl+U), Italic, Lists, and Live Preview."
            />
          </motion.div>
        )}

        {/* ── TAB 3: TWO 3D BUTTONS MANAGEMENT ── */}
        {activeTab === 'buttons' && (
          <motion.div
            key="buttons"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="space-y-6"
          >
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Left Button Card: Work / Projects */}
              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#0284c7] to-[#0ea5e9] text-white flex items-center justify-center">
                      <Briefcase size={18} />
                    </div>
                    <div>
                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">Left 3D Button (Work)</h4>
                      <span className="text-[11px] text-slate-400">Positioned on left side of workstation</span>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                      {hero.leftButton?.visible !== false ? 'Visible' : 'Hidden'}
                    </span>
                    <input
                      type="checkbox"
                      checked={hero.leftButton?.visible !== false}
                      onChange={(e) => updateLeftButton('visible', e.target.checked)}
                      className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500"
                    />
                  </label>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                      Button Main Label
                    </label>
                    <input
                      type="text"
                      value={hero.leftButton?.text || ''}
                      onChange={(e) => updateLeftButton('text', e.target.value)}
                      placeholder="e.g. View Work"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                      Subtitle / Eyebrow Text
                    </label>
                    <input
                      type="text"
                      value={hero.leftButton?.subtitle || ''}
                      onChange={(e) => updateLeftButton('subtitle', e.target.value)}
                      placeholder="e.g. Portfolio"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                      Target Link / Anchor
                    </label>
                    <input
                      type="text"
                      value={hero.leftButton?.link || ''}
                      onChange={(e) => updateLeftButton('link', e.target.value)}
                      placeholder="e.g. #projects or /projects"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                      Button Icon
                    </label>
                    <div className="grid grid-cols-4 gap-2">
                      {ICON_OPTIONS.map((item) => {
                        const Icon = item.icon
                        const isSelected = (hero.leftButton?.icon || 'Briefcase') === item.id
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => updateLeftButton('icon', item.id)}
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
              </div>

              {/* Right Button Card: Contact */}
              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 text-white flex items-center justify-center">
                      <Send size={18} />
                    </div>
                    <div>
                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">Right 3D Button (Contact)</h4>
                      <span className="text-[11px] text-slate-400">Positioned on right side of workstation</span>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                      {hero.rightButton?.visible !== false ? 'Visible' : 'Hidden'}
                    </span>
                    <input
                      type="checkbox"
                      checked={hero.rightButton?.visible !== false}
                      onChange={(e) => updateRightButton('visible', e.target.checked)}
                      className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                    />
                  </label>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                      Button Main Label
                    </label>
                    <input
                      type="text"
                      value={hero.rightButton?.text || ''}
                      onChange={(e) => updateRightButton('text', e.target.value)}
                      placeholder="e.g. Contact Me"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                      Subtitle / Eyebrow Text
                    </label>
                    <input
                      type="text"
                      value={hero.rightButton?.subtitle || ''}
                      onChange={(e) => updateRightButton('subtitle', e.target.value)}
                      placeholder="e.g. Get In Touch"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                      Target Link / Anchor
                    </label>
                    <input
                      type="text"
                      value={hero.rightButton?.link || ''}
                      onChange={(e) => updateRightButton('link', e.target.value)}
                      placeholder="e.g. #contact or /contact"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                      Button Icon
                    </label>
                    <div className="grid grid-cols-4 gap-2">
                      {ICON_OPTIONS.map((item) => {
                        const Icon = item.icon
                        const isSelected = (hero.rightButton?.icon || 'Send') === item.id
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => updateRightButton('icon', item.id)}
                            className={`p-2 rounded-xl border flex flex-col items-center gap-1 transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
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
              </div>
            </div>
          </motion.div>
        )}

        {/* ── TAB 4: 3D MONITOR SCREEN CONTENT ── */}
        {activeTab === 'monitor' && (
          <motion.div
            key="monitor"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-6"
          >
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                3D Workstation Monitor Display
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Choose what content renders directly on the 16:9 monitor screen in the 3D scene.
              </p>
            </div>

            {/* Display Mode Selector Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {MONITOR_MODES.map((mode) => {
                const Icon = mode.icon
                const isSelected = (hero.monitorScreen?.mode || 'code') === mode.id
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => updateMonitorField('mode', mode.id)}
                    className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer select-none ${
                      isSelected
                        ? 'bg-sky-600 text-white border-sky-600 shadow-md shadow-sky-600/25'
                        : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                    }`}
                  >
                    <Icon size={20} className="mb-2" />
                    <div className="font-bold text-xs">{mode.label}</div>
                    <div className={`text-[10px] line-clamp-1 mt-0.5 ${isSelected ? 'text-sky-100' : 'text-slate-400'}`}>
                      {mode.description}
                    </div>
                  </button>
                )
              })}
            </div>

            {/* Conditional Form Inputs Based on Selected Monitor Mode */}
            {/* 1. CODE MODE */}
            {(hero.monitorScreen?.mode || 'code') === 'code' && (
              <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                      Code Editor Settings
                    </h4>
                    <span className="text-[11px] text-slate-500">Renders inside the VS Code editor frame on the 3D monitor.</span>
                  </div>

                  <select
                    value={hero.monitorScreen?.codeLanguage || 'javascript'}
                    onChange={(e) => updateMonitorField('codeLanguage', e.target.value)}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none"
                  >
                    <option value="javascript">React / JSX</option>
                    <option value="typescript">TypeScript</option>
                    <option value="dart">Dart / Flutter</option>
                    <option value="python">Python</option>
                    <option value="html">HTML5</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                    Custom Code Snippet (Leave blank for default VS Code React component)
                  </label>
                  <textarea
                    rows={8}
                    value={hero.monitorScreen?.code || ''}
                    onChange={(e) => updateMonitorField('code', e.target.value)}
                    placeholder={`import React from 'react';\n\nexport default function App() {\n  return (\n    <h1>Welcome to My 3D Portfolio</h1>\n  );\n}`}
                    className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-800 text-emerald-400 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-sky-500 leading-relaxed"
                  />
                </div>
              </div>
            )}

            {/* 2. TEXT MODE */}
            {hero.monitorScreen?.mode === 'text' && (
              <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                    Cyber Terminal Text Display
                  </h4>
                  <span className="text-[11px] text-slate-500">Displays a clean command-line feed with blinking block cursor.</span>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                    Terminal Window Title
                  </label>
                  <input
                    type="text"
                    value={hero.monitorScreen?.textTitle || ''}
                    onChange={(e) => updateMonitorField('textTitle', e.target.value)}
                    placeholder="e.g. DESALEGN_DEV_TERMINAL // v2.4"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <RichTextarea
                  label="Terminal Body Content"
                  rows={6}
                  value={hero.monitorScreen?.textContent || ''}
                  onChange={(e) => updateMonitorField('textContent', e.target.value)}
                  placeholder="Enter sentences or bio notes to render in the terminal..."
                  helperText="Word formatting: Bold, Underline, Italic, Code, Lists, and Live Preview."
                />
              </div>
            )}

            {/* 3. IMAGE MODE (Link + Direct File Upload) */}
            {hero.monitorScreen?.mode === 'image' && (
              <div className="space-y-5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                    Image Wallpaper Display
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    Displays custom artwork, banner, or screenshot. You can paste an image URL or upload directly from your device.
                  </span>
                </div>

                {/* Upload or Link Options */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* File Upload Box */}
                  <div className="p-4 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 hover:border-sky-500 dark:hover:border-sky-400 bg-slate-50 dark:bg-slate-800/50 flex flex-col items-center justify-center text-center transition-all">
                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml,image/*"
                      onChange={handleImageFileUpload}
                      className="hidden"
                      id="monitor-image-upload"
                    />
                    <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-500 flex items-center justify-center mb-2">
                      <Upload size={18} />
                    </div>
                    <label
                      htmlFor="monitor-image-upload"
                      className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      {imageUploading ? `Uploading image (${imageProgress}%)...` : 'Upload image file from device'}
                    </label>
                    <span className="text-[10px] text-slate-400 mt-1">PNG, JPG, WebP, SVG (Max 10MB)</span>

                    {imageUploading && (
                      <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full mt-3 overflow-hidden">
                        <div
                          className="bg-sky-600 h-full transition-all duration-200"
                          style={{ width: `${imageProgress}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {/* Direct Link Input */}
                  <div className="flex flex-col justify-center space-y-2 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                      Or Paste Image URL
                    </label>
                    <input
                      type="text"
                      value={hero.monitorScreen?.imageUrl || ''}
                      onChange={(e) => updateMonitorField('imageUrl', e.target.value)}
                      placeholder="https://example.com/wallpaper.jpg or /uploads/..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <span className="text-[10px] text-slate-400">Pasting an external URL or Cloudinary / local path.</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setMediaPickerMode('image')}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <ImageIcon size={15} />
                  Choose Image From Media Library
                </button>

                {hero.monitorScreen?.imageUrl && (
                  <div className="p-3 bg-slate-950 rounded-2xl border border-slate-800 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <img
                        src={getMediaUrl(hero.monitorScreen.imageUrl)}
                        alt="Monitor Preview"
                        className="w-24 h-14 object-cover rounded-xl border border-white/10"
                        onError={(e) => { e.currentTarget.style.display = 'none' }}
                      />
                      <div className="text-xs text-slate-300">
                        <div className="font-semibold text-white">Active Image Selected</div>
                        <div className="text-[11px] text-slate-400 truncate max-w-md">{hero.monitorScreen.imageUrl}</div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => updateMonitorField('imageUrl', '')}
                      className="p-1.5 rounded-lg bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors"
                      title="Clear image"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* 4. VIDEO MODE (Link + Direct File Upload) */}
            {hero.monitorScreen?.mode === 'video' && (
              <div className="space-y-5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                    Video Loop Display
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    Plays an MP4/WebM video texture in an infinite muted loop on the 3D monitor.
                  </span>
                </div>

                {/* Upload or Link Options */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Video Upload Box */}
                  <div className="p-4 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 hover:border-sky-500 dark:hover:border-sky-400 bg-slate-50 dark:bg-slate-800/50 flex flex-col items-center justify-center text-center transition-all">
                    <input
                      ref={videoInputRef}
                      type="file"
                      accept="video/mp4,video/webm,video/ogg,video/*"
                      onChange={handleVideoFileUpload}
                      className="hidden"
                      id="monitor-video-upload"
                    />
                    <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-500 flex items-center justify-center mb-2">
                      <Video size={18} />
                    </div>
                    <label
                      htmlFor="monitor-video-upload"
                      className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      {videoUploading ? `Uploading video (${videoProgress}%)...` : 'Upload video file from device'}
                    </label>
                    <span className="text-[10px] text-slate-400 mt-1">MP4, WebM (Max 50MB)</span>

                    {videoUploading && (
                      <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full mt-3 overflow-hidden">
                        <div
                          className="bg-sky-600 h-full transition-all duration-200"
                          style={{ width: `${videoProgress}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {/* Direct Link Input */}
                  <div className="flex flex-col justify-center space-y-2 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                      Or Paste Video URL
                    </label>
                    <input
                      type="text"
                      value={hero.monitorScreen?.videoUrl || ''}
                      onChange={(e) => updateMonitorField('videoUrl', e.target.value)}
                      placeholder="https://example.com/demo.mp4"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <span className="text-[10px] text-slate-400">Direct MP4 URL with CORS enabled.</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setMediaPickerMode('video')}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Video size={15} />
                  Choose Video From Media Library
                </button>

                {hero.monitorScreen?.videoUrl && (
                  <div className="p-3 bg-slate-950 rounded-2xl border border-slate-800 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <video
                        src={getMediaUrl(hero.monitorScreen.videoUrl)}
                        muted
                        autoPlay
                        loop
                        playsInline
                        className="w-24 h-14 object-cover rounded-xl border border-white/10"
                      />
                      <div className="text-xs text-slate-300">
                        <div className="font-semibold text-white">Active Video Selected</div>
                        <div className="text-[11px] text-slate-400 truncate max-w-md">{hero.monitorScreen.videoUrl}</div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => updateMonitorField('videoUrl', '')}
                      className="p-1.5 rounded-lg bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors"
                      title="Clear video"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* 5. COMING SOON MODE */}
            {hero.monitorScreen?.mode === 'soon' && (
              <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                    Coming Soon / Radar Interface
                  </h4>
                  <span className="text-[11px] text-slate-500">Renders animated rotating radar rings and neon progress bar.</span>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                    Feature / Status Title
                  </label>
                  <input
                    type="text"
                    value={hero.monitorScreen?.soonTitle || ''}
                    onChange={(e) => updateMonitorField('soonTitle', e.target.value)}
                    placeholder="e.g. FEATURE IN DEVELOPMENT"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                    Subtitle Description
                  </label>
                  <input
                    type="text"
                    value={hero.monitorScreen?.soonMessage || ''}
                    onChange={(e) => updateMonitorField('soonMessage', e.target.value)}
                    placeholder="e.g. Exciting new project showcase & interactive modules launching soon."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Media Library Picker */}
      <MediaPicker
        open={Boolean(mediaPickerMode)}
        fileType={mediaPickerMode || 'image'}
        folder="homepage"
        title={mediaPickerMode === 'video' ? 'Select Monitor Video' : 'Select Monitor Image'}
        onClose={() => setMediaPickerMode(null)}
        onSelect={(url) => {
          updateMonitorField(mediaPickerMode === 'video' ? 'videoUrl' : 'imageUrl', url)
          setMediaPickerMode(null)
        }}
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
