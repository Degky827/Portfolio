import { useState, useEffect, useCallback } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Save, ArrowLeft, Plus, Trash2, Image as ImageIcon, Video, Code2, Type, LayoutGrid, ExternalLink, Menu,
  Globe, Eye, FileText, GripVertical, ChevronUp, ChevronDown,
} from 'lucide-react'
import ReactQuill from 'react-quill'
import 'react-quill/dist/quill.snow.css'
import PageHeader from '../shared/PageHeader'
import Toast from '../shared/Toast'
import ImageUpload from '../shared/ImageUpload'
import ConfirmModal from '../shared/ConfirmModal'
import AdminAIFillBar from '../shared/AdminAIFillBar'
import { useAdminAIForm } from '../context/AdminContext'
import { getCustomPage, createCustomPage, updateCustomPage } from '../../shared/services/customPageService'

const SECTION_TYPES = [
  { type: 'text', label: 'Text Block', icon: Type },
  { type: 'image', label: 'Image', icon: ImageIcon },
  { type: 'gallery', label: 'Gallery', icon: LayoutGrid },
  { type: 'video', label: 'Video', icon: Video },
  { type: 'button', label: 'Button', icon: ExternalLink },
  { type: 'html', label: 'Custom HTML', icon: Code2 },
]

function createEmptySection(type, order) {
  const base = { sectionType: type, displayOrder: order, sectionData: {} }
  switch (type) {
    case 'text':
      base.sectionData = { heading: '', subheading: '', body: '', alignment: 'left' }
      break
    case 'image':
      base.sectionData = { src: '', alt: '', caption: '', layout: 'full' }
      break
    case 'gallery':
      base.sectionData = { images: [], columns: 3, spacing: 16 }
      break
    case 'video':
      base.sectionData = { videoUrl: '', thumbnail: '', autoplay: false, controls: true }
      break
    case 'button':
      base.sectionData = { label: '', url: '', variant: 'primary', openInNewTab: true }
      break
    case 'html':
      base.sectionData = { htmlContent: '' }
      break
    default:
      break
  }
  return base
}

export default function CustomPageForm() {
  const { id } = useParams()
  const navigate = useNavigate()
  const isEditing = !!id

  const [title, setTitle] = useState('')
  const [slug, setSlug] = useState('')
  const [description, setDescription] = useState('')
  const [metaTitle, setMetaTitle] = useState('')
  const [metaDescription, setMetaDescription] = useState('')
  const [featuredImage, setFeaturedImage] = useState('')
  const [sections, setSections] = useState([])
  const [status, setStatus] = useState('draft')
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [toast, setToast] = useState(null)
  const [showPreview, setShowPreview] = useState(false)
  const [showPublishModal, setShowPublishModal] = useState(false)

  useAdminAIForm({
    featureType: 'custom-page',
    label: 'Custom Page Form',
    getCurrentValues: () => ({ title, description }),
    onFileUploaded: (url, _file, info) => {
      if (info?.isImage && url) setFeaturedImage(url)
    },
    onApplyFields: (fields) => {
      if (fields.title) setTitle(fields.title)
      if (!isEditing && (fields.slug || fields.title)) setSlug(fields.slug || generateSlug(fields.title))
      if (fields.description) setDescription(fields.description)
      if (fields.metaTitle) setMetaTitle(fields.metaTitle)
      if (fields.metaDescription) setMetaDescription(fields.metaDescription)
      if (Array.isArray(fields.sections) && fields.sections.length > 0 && sections.length === 0) {
        setSections(fields.sections)
      }
      setToast({ message: 'AI scanned file & drafted custom page! Edit and save.', type: 'success' })
    },
  })

  const fetchPage = useCallback(async () => {
    if (!id) return
    try {
      setIsLoading(true)
      const data = await getCustomPage(id)
      const p = data.page
      setTitle(p.title || '')
      setSlug(p.slug || '')
      setDescription(p.description || '')
      setMetaTitle(p.metaTitle || '')
      setMetaDescription(p.metaDescription || '')
      setFeaturedImage(p.featuredImage || '')
      setSections(p.sections || [])
      setStatus(p.status || 'draft')
    } catch (err) {
      setToast({ message: 'Failed to load page', type: 'error' })
    } finally {
      setIsLoading(false)
    }
  }, [id])

  useEffect(() => { fetchPage() }, [fetchPage])

  const generateSlug = (text) => {
    return text
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^\w-]+/g, '')
      .replace(/--+/g, '-')
      .replace(/^-+|-+$/g, '')
  }

  const handleTitleChange = (val) => {
    setTitle(val)
    if (!isEditing) {
      setSlug(generateSlug(val))
    }
  }

  const addSection = (type) => {
    setSections((prev) => [...prev, createEmptySection(type, prev.length)])
  }

  const removeSection = (index) => {
    setSections((prev) => prev.filter((_, i) => i !== index))
  }

  const updateSection = (index, field, value) => {
    setSections((prev) => {
      const updated = [...prev]
      updated[index] = { ...updated[index] }
      if (field === 'sectionData') {
        updated[index].sectionData = { ...updated[index].sectionData, ...value }
      } else {
        updated[index][field] = value
      }
      return updated
    })
  }

  const moveSection = (from, to) => {
    if (to < 0 || to >= sections.length) return
    setSections((prev) => {
      const updated = [...prev]
      const [moved] = updated.splice(from, 1)
      updated.splice(to, 0, moved)
      return updated.map((s, i) => ({ ...s, displayOrder: i }))
    })
  }

  const handleSave = async (publishAfter = false) => {
    if (!title.trim()) {
      setToast({ message: 'Page title is required', type: 'error' })
      return
    }
    try {
      setIsSaving(true)
      const body = {
        title: title.trim(),
        description,
        metaTitle,
        metaDescription,
        featuredImage,
        sections,
        status: publishAfter ? 'published' : status,
      }
      if (isEditing) {
        await updateCustomPage(id, body)
      } else {
        await createCustomPage(body)
      }
      setToast({
        message: publishAfter ? 'Page published successfully' : 'Page saved successfully',
        type: 'success',
      })
      setTimeout(() => navigate('/admin/custom-pages'), 800)
    } catch (err) {
      setToast({ message: err.response?.data?.message || 'Failed to save page', type: 'error' })
    } finally {
      setIsSaving(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-10 h-10 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <PageHeader
        title={isEditing ? 'Edit Custom Page' : 'New Custom Page'}
        subtitle={isEditing ? `Editing "${title}"` : 'Create a new custom page for your portfolio'}
        action={
          <div className="flex gap-2">
            <button
              onClick={() => navigate('/admin/custom-pages')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors"
            >
              <ArrowLeft size={16} />
              Back
            </button>
          </div>
        }
      />

      <AdminAIFillBar
        featureType="custom-page"
        titleValue={title}
        imageUrl={featuredImage}
        currentValues={{ title, description }}
        placeholder="Enter a page topic/title or attach an image — AI drafts the page, SEO, and starter sections..."
        onImageUploaded={(url) => setFeaturedImage(url)}
        onApplyFields={(fields) => {
          if (fields.title) setTitle(fields.title)
          if (!isEditing && (fields.slug || fields.title)) setSlug(fields.slug || generateSlug(fields.title))
          if (fields.description) setDescription(fields.description)
          if (fields.metaTitle) setMetaTitle(fields.metaTitle)
          if (fields.metaDescription) setMetaDescription(fields.metaDescription)
          if (Array.isArray(fields.sections) && fields.sections.length > 0 && sections.length === 0) {
            setSections(fields.sections)
          }
          setToast({ message: 'AI drafted page details! Edit and customize as needed.', type: 'success' })
        }}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">Content</h3>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Page Title *</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => handleTitleChange(e.target.value)}
                  className="w-full px-4 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
                  placeholder="e.g. My Custom Page"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Slug (auto-generated)</label>
                <div className="flex items-center px-4 py-2.5 text-sm bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-500 dark:text-slate-400">
                  <span className="text-slate-400 mr-1">/</span>
                  <span>{slug || 'my-page-slug'}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Description</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={2}
                  className="w-full px-4 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 resize-none"
                  placeholder="Brief description of this page"
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">Page Sections</h3>
              <div className="flex flex-wrap gap-2">
                {SECTION_TYPES.map(({ type, label, icon: Icon }) => (
                  <button
                    key={type}
                    onClick={() => addSection(type)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                  >
                    <Icon size={12} />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {sections.length === 0 ? (
              <div className="text-center py-12 text-slate-400 dark:text-slate-500 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                <p className="font-medium">No sections yet</p>
                <p className="text-sm mt-1">Add one from the buttons above.</p>
              </div>
            ) : (
              <div className="space-y-3">
                <AnimatePresence>
                  {sections.map((section, index) => (
                    <motion.div
                      key={index}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-800/50"
                    >
                      <div className="flex items-center justify-between px-4 py-2.5 bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                        <div className="flex items-center gap-2">
                          <GripVertical size={14} className="text-slate-400 cursor-grab" />
                          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            {SECTION_TYPES.find((s) => s.type === section.sectionType)?.label || section.sectionType}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => moveSection(index, index - 1)}
                            disabled={index === 0}
                            className="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 disabled:opacity-30"
                          >
                            <ChevronUp size={14} />
                          </button>
                          <button
                            onClick={() => moveSection(index, index + 1)}
                            disabled={index === sections.length - 1}
                            className="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 disabled:opacity-30"
                          >
                            <ChevronDown size={14} />
                          </button>
                          <button
                            onClick={() => removeSection(index)}
                            className="p-1 rounded text-red-400 hover:text-red-600 ml-1"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>

                      <div className="p-4">
                        <SectionEditor section={section} onChange={(data) => updateSection(index, 'sectionData', data)} />
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">Publishing</h3>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                >
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Featured Image</label>
                <ImageUpload value={featuredImage} onChange={setFeaturedImage} />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  onClick={() => handleSave(false)}
                  disabled={isSaving}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 transition-colors disabled:opacity-50 font-medium"
                >
                  <Save size={15} />
                  {isSaving ? 'Saving...' : 'Save Draft'}
                </button>
                <button
                  onClick={() => setShowPublishModal(true)}
                  disabled={isSaving}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white transition-colors disabled:opacity-50 font-medium"
                >
                  <Globe size={15} />
                  {isSaving ? 'Publishing...' : 'Publish Now'}
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">SEO Settings</h3>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Meta Title</label>
                <input
                  type="text"
                  value={metaTitle}
                  onChange={(e) => setMetaTitle(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
                  placeholder="SEO title"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">Meta Description</label>
                <textarea
                  value={metaDescription}
                  onChange={(e) => setMetaDescription(e.target.value)}
                  rows={3}
                  className="w-full px-3 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 resize-none"
                  placeholder="SEO description"
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-3">Page Info</h3>
            <div className="space-y-1.5 text-sm text-slate-500 dark:text-slate-400">
              <p>Sections: <span className="font-medium text-slate-700 dark:text-slate-300">{sections.length}</span></p>
              {isEditing && (
                <p>Slug: <code className="text-xs bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-slate-600 dark:text-slate-300">/{slug}</code></p>
              )}
            </div>
          </div>
        </div>
      </div>

      <ConfirmModal
        isOpen={showPublishModal}
        onClose={() => setShowPublishModal(false)}
        onConfirm={() => { setShowPublishModal(false); handleSave(true) }}
        title="Publish Page"
        message={`Publish "${title}" now? It will be visible to visitors.`}
        confirmText="Publish"
        loading={isSaving}
      />

      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </div>
  )
}

function SectionEditor({ section, onChange }) {
  const { sectionType, sectionData } = section

  const inputCls = "w-full px-3 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
  const selectCls = "px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"

  switch (sectionType) {
    case 'text':
      return (
        <div className="space-y-3">
          <input type="text" value={sectionData.heading || ''} onChange={(e) => onChange({ heading: e.target.value })} placeholder="Heading" className={inputCls} />
          <input type="text" value={sectionData.subheading || ''} onChange={(e) => onChange({ subheading: e.target.value })} placeholder="Subheading (optional)" className={inputCls} />
          <ReactQuill
            value={sectionData.body || ''}
            onChange={(val) => onChange({ body: val })}
            theme="snow"
            modules={{ toolbar: [[{ header: [1, 2, 3, false] }], ['bold', 'italic', 'underline', 'strike'], [{ list: 'ordered' }, { list: 'bullet' }], ['link'], ['clean']] }}
          />
          <select value={sectionData.alignment || 'left'} onChange={(e) => onChange({ alignment: e.target.value })} className={selectCls}>
            <option value="left">Align Left</option>
            <option value="center">Align Center</option>
            <option value="right">Align Right</option>
          </select>
        </div>
      )

    case 'image':
      return (
        <div className="space-y-3">
          <ImageUpload value={sectionData.src || ''} onChange={(val) => onChange({ src: val })} />
          <input type="text" value={sectionData.alt || ''} onChange={(e) => onChange({ alt: e.target.value })} placeholder="Alt text" className={inputCls} />
          <input type="text" value={sectionData.caption || ''} onChange={(e) => onChange({ caption: e.target.value })} placeholder="Caption (optional)" className={inputCls} />
          <select value={sectionData.layout || 'full'} onChange={(e) => onChange({ layout: e.target.value })} className={selectCls}>
            <option value="full">Full Width</option>
            <option value="half">Half Width</option>
            <option value="thumbnail">Thumbnail</option>
          </select>
        </div>
      )

    case 'gallery':
      return (
        <div className="space-y-3">
          <div className="space-y-2">
            {(sectionData.images || []).map((img, i) => (
              <div key={i} className="flex items-center gap-2">
                <ImageUpload
                  value={typeof img === 'string' ? img : img.src || ''}
                  onChange={(val) => {
                    const updated = [...(sectionData.images || [])]
                    updated[i] = val
                    onChange({ images: updated })
                  }}
                />
                <button
                  onClick={() => { const updated = (sectionData.images || []).filter((_, idx) => idx !== i); onChange({ images: updated }) }}
                  className="p-1.5 text-red-400 hover:text-red-600"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
          <button
            onClick={() => onChange({ images: [...(sectionData.images || []), ''] })}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400"
          >
            <Plus size={12} />
            Add Image
          </button>
          <select value={sectionData.columns || 3} onChange={(e) => onChange({ columns: parseInt(e.target.value) })} className={selectCls}>
            <option value={2}>2 Columns</option>
            <option value={3}>3 Columns</option>
            <option value={4}>4 Columns</option>
          </select>
        </div>
      )

    case 'video':
      return (
        <div className="space-y-3">
          <input type="text" value={sectionData.videoUrl || ''} onChange={(e) => onChange({ videoUrl: e.target.value })} placeholder="Video URL (YouTube, Vimeo, etc.)" className={inputCls} />
          <ImageUpload value={sectionData.thumbnail || ''} onChange={(val) => onChange({ thumbnail: val })} />
          <div className="flex gap-4">
            <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
              <input type="checkbox" checked={sectionData.autoplay || false} onChange={(e) => onChange({ autoplay: e.target.checked })} className="rounded" />
              Autoplay
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
              <input type="checkbox" checked={sectionData.controls !== false} onChange={(e) => onChange({ controls: e.target.checked })} className="rounded" />
              Controls
            </label>
          </div>
        </div>
      )

    case 'button':
      return (
        <div className="space-y-3">
          <input type="text" value={sectionData.label || ''} onChange={(e) => onChange({ label: e.target.value })} placeholder="Button label" className={inputCls} />
          <input type="text" value={sectionData.url || ''} onChange={(e) => onChange({ url: e.target.value })} placeholder="URL" className={inputCls} />
          <div className="flex gap-2">
            <select value={sectionData.variant || 'primary'} onChange={(e) => onChange({ variant: e.target.value })} className={selectCls}>
              <option value="primary">Primary</option>
              <option value="secondary">Secondary</option>
              <option value="outline">Outline</option>
            </select>
            <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
              <input type="checkbox" checked={sectionData.openInNewTab !== false} onChange={(e) => onChange({ openInNewTab: e.target.checked })} className="rounded" />
              New Tab
            </label>
          </div>
        </div>
      )

    case 'html':
      return (
        <textarea
          value={sectionData.htmlContent || ''}
          onChange={(e) => onChange({ htmlContent: e.target.value })}
          rows={8}
          placeholder="Paste your HTML/CSS here..."
          className="w-full px-3 py-2.5 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
        />
      )

    default:
      return <div className="text-sm text-slate-400 dark:text-slate-500">Unknown section type</div>
  }
}
