import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Archive, Plus, Search, X, Edit2, Trash2, RefreshCw,
  ExternalLink, Globe, Smartphone, Info, Upload, Sparkles,
  Laptop, Image as ImageIcon, Lock, ArrowUpRight,
} from 'lucide-react'
import ConfirmModal from '../shared/ConfirmModal'
import Toast from '../shared/Toast'
import MediaPicker from '../shared/MediaPicker'
import RichTextarea from '../shared/RichTextarea'
import AdminAIFillBar from '../shared/AdminAIFillBar'
import { applyProjectModalFields } from '../shared/aiFieldMappers'
import WindowsOSScreen from '../../components/projects3d/WindowsOSScreen'
import SmartphoneDevice from '../../components/projects3d/SmartphoneDevice'
import ProjectDetailsModal from '../../components/projects3d/ProjectDetailsModal'
import ProjectTechPill from '../../components/projects3d/ProjectTechPill'
import HolographicTabs from '../../components/projects3d/HolographicTabs'
import HolographicSearch from '../../components/projects3d/HolographicSearch'
import GuillocheWaves from '../../public-portfolio/components/ui/GuillocheWaves'
import {
  getStorageProjects,
  createProject,
  updateProject,
  deleteProject,
  toggleStorage,
} from '../../shared/services/projectService'
import { uploadMedia } from '../../shared/services/mediaService'
import { getMediaUrl } from '../../shared/services/api'

const GithubIcon = ({ size = 16, className = '' }) => (
  <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
    />
  </svg>
)

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

const initialFormState = {
  title: '',
  category: 'Web App',
  platform: 'Web',
  shortDescription: '',
  fullDescription: '',
  technologies: '',
  githubUrl: '',
  liveDemoUrl: '',
  appUrl: '',
  thumbnail: '',
  rating: 4.8,
  status: 'completed',
}

export default function ProjectStorage() {
  const [activeTab, setActiveTab] = useState('all')
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [storageProjects, setStorageProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [toast, setToast] = useState(null)

  const [isFormModalOpen, setIsFormModalOpen] = useState(false)
  const [editingProject, setEditingProject] = useState(null)
  const [formData, setFormData] = useState(initialFormState)
  const [submitting, setSubmitting] = useState(false)

  const [detailsModalProject, setDetailsModalProject] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const fileInputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false)

  const showToast = (message, type = 'success') => {
    setToast({ message, type })
  }

  const fetchStorageProjects = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true)
    try {
      const res = await getStorageProjects({ limit: 100 })
      setStorageProjects(res?.projects || [])
    } catch (err) {
      console.error('[admin-project-storage] Error fetching storage projects:', err)
      showToast('Failed to load stored projects', 'error')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    fetchStorageProjects()
  }, [fetchStorageProjects])

  const isMobileProject = useCallback((p) => {
    if (!p) return false
    if (typeof p.isMobile === 'boolean') return p.isMobile
    const plat = (p?.platform || '').toLowerCase().trim()
    const cat = (p?.category || '').toLowerCase().trim()
    if (
      plat === 'web' ||
      plat.includes('website') ||
      cat.includes('web') ||
      cat.includes('website') ||
      cat.includes('frontend') ||
      cat.includes('backend') ||
      cat.includes('fullstack') ||
      cat.includes('full-stack')
    ) {
      return false
    }
    return (
      plat.includes('mobile') ||
      plat.includes('android') ||
      plat.includes('ios') ||
      plat.includes('flutter') ||
      plat.includes('cross-platform') ||
      cat.includes('mobile') ||
      cat.includes('android') ||
      cat.includes('ios') ||
      cat.includes('flutter')
    )
  }, [])

  const webProjects = useMemo(
    () => storageProjects.filter((p) => !isMobileProject(p)),
    [storageProjects, isMobileProject],
  )

  const mobileProjects = useMemo(
    () =>
      storageProjects.filter(isMobileProject).map((p) => ({
        ...p,
        title: p.title || '',
        description: p.shortDescription || p.description || '',
        features: p.features?.length ? p.features : (p.technologies || []).slice(0, 4),
        platform: p.platform || 'Mobile App',
        color: '#0284c7',
        appUrl: p.appUrl || p.liveDemoUrl || '#',
        repoUrl: p.githubUrl || '',
        rating: p.rating || 4.8,
        thumbnail: p.thumbnail || (p.images && p.images[0]) || '',
        isMobile: true,
      })),
    [storageProjects, isMobileProject],
  )

  const filteredList = useMemo(() => {
    let list = []
    if (activeTab === 'all') {
      list = [...webProjects.map((p) => ({ ...p, isMobile: false })), ...mobileProjects]
    } else if (activeTab === 'web') {
      list = webProjects.map((p) => ({ ...p, isMobile: false }))
    } else {
      list = mobileProjects
    }

    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase()
      list = list.filter((item) => {
        const title = (item.title || '').toLowerCase()
        const desc = (item.shortDescription || item.description || '').toLowerCase()
        const techs = item.technologies || item.tags || item.features || []
        return (
          title.includes(q) ||
          desc.includes(q) ||
          techs.some((t) => String(t).toLowerCase().includes(q))
        )
      })
    }

    if (statusFilter) {
      list = list.filter((item) => item.status === statusFilter)
    }

    return list
  }, [activeTab, webProjects, mobileProjects, searchTerm, statusFilter])

  const handleOpenCreate = (defaultCategory = 'Web App') => {
    setEditingProject(null)
    setFormData({
      ...initialFormState,
      category: defaultCategory,
      platform: defaultCategory.includes('Mobile') ? 'Cross-platform' : 'Web',
    })
    setIsFormModalOpen(true)
  }

  const handleOpenEdit = (project) => {
    setEditingProject(project)
    const isMobile = isMobileProject(project)
    const techs = project.technologies || project.tags || project.features || []
    setFormData({
      title: project.title || '',
      category: project.category || (isMobile ? 'Mobile App' : 'Web App'),
      platform: project.platform || (isMobile ? 'Cross-platform' : 'Web'),
      shortDescription: project.shortDescription || project.description || '',
      fullDescription: project.fullDescription || '',
      technologies: Array.isArray(techs) ? techs.join(', ') : '',
      githubUrl: project.githubUrl || project.repoUrl || '',
      liveDemoUrl: project.liveDemoUrl || project.liveUrl || '',
      appUrl: project.appUrl || '',
      thumbnail: project.thumbnail || (project.images && project.images[0]) || '',
      rating: project.rating || 4.8,
      status: project.status || 'completed',
    })
    setIsFormModalOpen(true)
  }

  const handleSubmitProject = async (e) => {
    e.preventDefault()
    if (!formData.title.trim()) {
      showToast('Project title is required', 'error')
      return
    }

    setSubmitting(true)
    try {
      const isMobile =
        formData.category.includes('Mobile') ||
        formData.platform.includes('Android') ||
        formData.platform.includes('iOS')
      const techArray = formData.technologies
        ? formData.technologies.split(',').map((t) => t.trim()).filter(Boolean)
        : []

      const payload = {
        title: formData.title.trim(),
        slug: editingProject?.slug || slugify(formData.title),
        category: formData.category,
        platform: formData.platform,
        shortDescription:
          formData.shortDescription || 'Private stored project.',
        fullDescription: formData.fullDescription || '',
        technologies: techArray,
        features: techArray,
        githubUrl: formData.githubUrl.trim(),
        liveDemoUrl: formData.liveDemoUrl.trim(),
        appUrl: formData.appUrl.trim() || formData.liveDemoUrl.trim(),
        thumbnail: formData.thumbnail,
        images: formData.thumbnail ? [formData.thumbnail] : [],
        rating: Number(formData.rating) || 4.8,
        featured: false,
        status: formData.status,
        published: false,
        inStorage: true,
        isMobile,
      }

      if (editingProject?._id) {
        await updateProject(editingProject._id, payload)
        showToast(`"${payload.title}" updated in storage`)
      } else {
        await createProject(payload)
        showToast(`"${payload.title}" saved to private storage`)
      }

      setIsFormModalOpen(false)
      fetchStorageProjects(true)
    } catch (err) {
      console.error('[admin-project-storage] Save error:', err)
      showToast(err.response?.data?.message || 'Failed to save stored project', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handleMoveToProjects = async (project) => {
    if (!project?._id) return
    try {
      await toggleStorage(project._id)
      fetchStorageProjects(true)
      showToast(`"${project.title}" moved to Projects (as draft)`)
    } catch {
      showToast('Failed to move project out of storage', 'error')
    }
  }

  const handleDeleteConfirm = async () => {
    if (!deleteTarget?._id) return
    setDeleting(true)
    try {
      await deleteProject(deleteTarget._id)
      showToast(`"${deleteTarget.title}" deleted from storage`)
      setDeleteTarget(null)
      fetchStorageProjects(true)
    } catch {
      showToast('Failed to delete project', 'error')
    } finally {
      setDeleting(false)
    }
  }

  const handleThumbnailUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const res = await uploadMedia(file, { folder: 'projects' })
      const uploadedUrl = res?.media?.url || res?.url
      if (uploadedUrl) {
        setFormData((prev) => ({ ...prev, thumbnail: uploadedUrl }))
        showToast('Screenshot uploaded successfully!')
      }
    } catch {
      showToast('Failed to upload screenshot', 'error')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="relative min-h-screen space-y-8 pb-24 text-slate-900 dark:text-white transition-colors duration-300">
      <GuillocheWaves className="absolute inset-0 z-0 opacity-40 dark:opacity-25 pointer-events-none" />

      {/* Header */}
      <div className="relative z-10">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                <Lock size={11} />
                Admin-Only Storage
              </span>
              <span className="text-xs text-slate-500 font-medium">
                {webProjects.length} Web · {mobileProjects.length} Mobile
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white mt-1.5 tracking-tight">
              Project Storage
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              Private vault for projects. Items here are never sent to or shown on the public portfolio, CV, or AI search.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setRefreshing(true)
                fetchStorageProjects()
              }}
              className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer shadow-xs"
              title="Refresh Storage"
            >
              <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
            </button>

            <button
              type="button"
              onClick={() => handleOpenCreate('Web App')}
              className="px-4 py-2.5 rounded-xl font-bold text-xs bg-amber-600 hover:bg-amber-500 text-white flex items-center gap-2 shadow-sm transition-all cursor-pointer"
            >
              <Plus size={16} />
              <span>Add to Storage</span>
            </button>
          </div>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="relative z-10 flex justify-center">
        <HolographicTabs
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          allCount={webProjects.length + mobileProjects.length}
          webCount={webProjects.length}
          mobileCount={mobileProjects.length}
        />
      </div>

      {/* Search & Filter */}
      <div className="relative z-10 max-w-6xl mx-auto space-y-3">
        <HolographicSearch
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          onClear={() => setSearchTerm('')}
          placeholder="Search stored projects by title, stack, or description..."
          ariaLabel="Search stored projects"
        />

        <div className="flex flex-wrap items-center justify-between gap-3 px-2">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 focus:outline-none cursor-pointer shadow-xs"
            >
              <option value="">All Statuses</option>
              <option value="completed">Completed</option>
              <option value="in_progress">In Progress</option>
              <option value="planned">Planned</option>
            </select>

            {(searchTerm || statusFilter) && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('')
                  setStatusFilter('')
                }}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline px-2 cursor-pointer"
              >
                Reset Filters
              </button>
            )}
          </div>

          <span className="text-xs text-slate-500 font-medium">
            Showing <strong>{filteredList.length}</strong> stored {filteredList.length === 1 ? 'project' : 'projects'}
          </span>
        </div>
      </div>

      {/* Stored Projects Display */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8 max-w-7xl mx-auto pt-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-96 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse p-6" />
          ))}
        </div>
      ) : filteredList.length === 0 ? (
        <div className="relative z-10 max-w-xl mx-auto text-center py-16 px-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 flex items-center justify-center">
            <Archive size={28} />
          </div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-1">
            Project Storage is empty
          </h3>
          <p className="text-xs text-slate-500 mb-6">
            Add private projects here or move projects from the Projects page into Storage. Nothing here is ever shown publicly.
          </p>
          <button
            type="button"
            onClick={() => handleOpenCreate('Web App')}
            className="px-5 py-2.5 rounded-xl font-bold text-xs bg-amber-600 text-white hover:bg-amber-500 cursor-pointer shadow-sm inline-flex items-center gap-1.5"
          >
            <Plus size={14} />
            <span>Add Project to Storage</span>
          </button>
        </div>
      ) : (
        <div className="relative z-10 space-y-16">
          {(activeTab === 'all' || activeTab === 'web') && filteredList.some((p) => !p.isMobile) && (
            <div>
              {activeTab === 'all' && (
                <div className="flex items-center gap-3 my-8 max-w-5xl mx-auto">
                  <div className="h-[1.5px] flex-1 bg-slate-200 dark:bg-slate-800" />
                  <span className="text-xs font-black uppercase tracking-[0.2em] text-[#36454F] dark:text-slate-400 flex items-center gap-2">
                    <Laptop size={14} className="text-amber-500" />
                    // Stored Web Projects
                  </span>
                  <div className="h-[1.5px] flex-1 bg-slate-200 dark:bg-slate-800" />
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8 max-w-7xl mx-auto">
                {filteredList
                  .filter((p) => !p.isMobile)
                  .map((project, index) => {
                    const title = project?.title || 'Stored Project'
                    const techs = project?.technologies?.length
                      ? project.technologies
                      : project?.tags?.length
                      ? project.tags
                      : project?.features || []
                    const liveUrl = project?.liveDemoUrl || project?.liveUrl || project?.appUrl || ''
                    const repoUrl = project?.githubUrl || project?.repoUrl || ''

                    return (
                      <div
                        key={project._id || `storage-web-${index}`}
                        className="relative flex flex-col justify-between w-full h-full max-w-md mx-auto group"
                      >
                        {/* Admin Storage Control Bar */}
                        <div className="flex items-center justify-between px-3 py-1.5 mb-2 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-amber-200 dark:border-amber-900/60 shadow-xs z-30">
                          <div className="flex items-center gap-1.5">
                            <Lock size={12} className="text-amber-500" />
                            <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                              Private · {project.category || 'Web App'}
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleMoveToProjects(project)}
                              className="px-2 py-1 rounded-lg text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer flex items-center gap-1"
                              title="Move out of Storage to Projects (Draft)"
                            >
                              <ArrowUpRight size={12} />
                              <span>Restore</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(project)}
                              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                              title="Edit Stored Project"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(project)}
                              className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                              title="Delete Stored Project"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        <div className="w-full h-full rounded-[2rem] p-4 sm:p-5 pt-4 bg-[#f8fafc] dark:bg-[#1a202c] border border-slate-200/90 dark:border-slate-800 flex flex-col justify-between transition-all duration-300 shadow-md hover:shadow-xl">
                          <div className="relative w-full mb-4 flex flex-col items-center">
                            <div className="relative w-full rounded-t-2xl bg-slate-900 border-t border-x border-slate-700/80 shadow-2xl p-2 sm:p-2.5 pb-1">
                              <div className="flex items-center justify-center mb-1.5">
                                <div className="w-2 h-2 rounded-full bg-black ring-1 ring-slate-600/60 flex items-center justify-center">
                                  <div className="w-0.5 h-0.5 rounded-full bg-amber-400/80" />
                                </div>
                              </div>
                              <div className="relative w-full rounded-lg overflow-hidden border border-slate-950 bg-black">
                                <WindowsOSScreen
                                  project={project}
                                  index={index}
                                  getMediaUrl={getMediaUrl}
                                  autoPlay={true}
                                />
                              </div>
                            </div>
                            <div className="w-28 sm:w-36 h-2 bg-slate-900 dark:bg-black rounded-t-sm -mb-0.5 z-20 shadow-inner" />
                            <div className="relative w-[104%] h-3.5 sm:h-4 rounded-b-xl bg-slate-300 dark:bg-slate-800 border-b border-slate-400 dark:border-slate-950 shadow-md flex items-center justify-center z-10">
                              <div className="w-14 sm:w-16 h-1.5 rounded-b-md bg-slate-400 dark:bg-slate-950" />
                            </div>
                          </div>

                          <div className="px-1 text-left flex-1 flex flex-col justify-between pt-1">
                            <div>
                              <div className="flex items-start justify-between gap-2 mb-2">
                                <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight line-clamp-1 leading-snug flex-1">
                                  {title}
                                </h3>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/60 shrink-0">
                                  <span>{project?.status || 'stored'}</span>
                                </span>
                              </div>

                              {techs && techs.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
                                  {techs.slice(0, 5).map((tech, i) => (
                                    <ProjectTechPill key={i} name={tech} size="sm" />
                                  ))}
                                  {techs.length > 5 && (
                                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800">
                                      +{techs.length - 5}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>

                            <div className="mt-3">
                              <div className="h-[1px] w-full bg-slate-200 dark:bg-slate-700/80 mb-3" />
                              <div className="flex items-center gap-2">
                                {liveUrl && liveUrl !== '#' && (
                                  <a
                                    href={liveUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex-1 py-2 px-3 rounded-2xl bg-[#1e293b] hover:bg-[#0f172a] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm"
                                  >
                                    <ExternalLink size={13} />
                                    <span>Live Demo</span>
                                  </a>
                                )}
                                {repoUrl && (
                                  <a
                                    href={repoUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-9 h-9 rounded-full bg-white dark:bg-[#1e293b] text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center transition-all cursor-pointer shrink-0 border border-slate-200 dark:border-slate-700 shadow-xs"
                                    title="View GitHub Repository"
                                  >
                                    <GithubIcon size={15} />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setDetailsModalProject(project)}
                                  className="py-2 px-3 rounded-2xl bg-white dark:bg-[#1e293b] text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold flex items-center gap-1 transition-all cursor-pointer shrink-0 border border-slate-200 dark:border-slate-700 shadow-xs"
                                >
                                  <Info size={13} />
                                  <span>Details</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })}
              </div>
            </div>
          )}

          {(activeTab === 'all' || activeTab === 'mobile') && filteredList.some((p) => p.isMobile) && (
            <div>
              {activeTab === 'all' && (
                <div className="flex items-center gap-3 my-8 max-w-5xl mx-auto">
                  <div className="h-[1.5px] flex-1 bg-slate-200 dark:bg-slate-800" />
                  <span className="text-xs font-black uppercase tracking-[0.2em] text-[#36454F] dark:text-slate-400 flex items-center gap-2">
                    <Smartphone size={14} className="text-amber-500" />
                    // Stored Mobile Projects
                  </span>
                  <div className="h-[1.5px] flex-1 bg-slate-200 dark:bg-slate-800" />
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8 max-w-7xl mx-auto">
                {filteredList
                  .filter((p) => p.isMobile)
                  .map((app, index) => {
                    const title = app?.title || 'Stored Mobile App'
                    const techs = app?.technologies?.length
                      ? app.technologies
                      : app?.tags?.length
                      ? app.tags
                      : app?.features || []
                    const liveUrl = app?.appUrl || app?.liveDemoUrl || app?.liveUrl || ''
                    const repoUrl = app?.githubUrl || app?.repoUrl || ''

                    return (
                      <div
                        key={app._id || `storage-mobile-${index}`}
                        className="relative flex flex-col justify-between w-full h-full max-w-md mx-auto group"
                      >
                        <div className="flex items-center justify-between px-3 py-1.5 mb-2 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-amber-200 dark:border-amber-900/60 shadow-xs z-30">
                          <div className="flex items-center gap-1.5">
                            <Lock size={12} className="text-amber-500" />
                            <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                              Private · {app.platform || 'Mobile'}
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleMoveToProjects(app)}
                              className="px-2 py-1 rounded-lg text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer flex items-center gap-1"
                              title="Move out of Storage to Projects (Draft)"
                            >
                              <ArrowUpRight size={12} />
                              <span>Restore</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(app)}
                              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                              title="Edit Stored Mobile App"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(app)}
                              className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                              title="Delete Stored Mobile App"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        <div className="w-full h-full rounded-[2rem] p-4 sm:p-5 pt-4 bg-[#f8fafc] dark:bg-[#1a202c] border border-slate-200/90 dark:border-slate-800 flex flex-col justify-between transition-all duration-300 shadow-md hover:shadow-xl">
                          <div className="relative w-full mb-4 flex items-center justify-center">
                            <SmartphoneDevice
                              app={app}
                              index={index}
                              getMediaUrl={getMediaUrl}
                            />
                          </div>

                          <div className="px-1 text-left flex-1 flex flex-col justify-between pt-1">
                            <div>
                              <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight line-clamp-1 leading-snug mb-2">
                                {title}
                              </h3>
                              {techs && techs.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
                                  {techs.slice(0, 5).map((tech, i) => (
                                    <ProjectTechPill key={i} name={tech} size="sm" />
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="mt-3">
                              <div className="h-[1px] w-full bg-slate-200 dark:bg-slate-700/80 mb-3" />
                              <div className="flex items-center gap-2">
                                {liveUrl && liveUrl !== '#' && (
                                  <a
                                    href={liveUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex-1 py-2 px-3 rounded-2xl bg-[#0284c7] hover:bg-[#581c87] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm"
                                  >
                                    <ExternalLink size={13} />
                                    <span>Get App</span>
                                  </a>
                                )}
                                {repoUrl && (
                                  <a
                                    href={repoUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-9 h-9 rounded-full bg-white dark:bg-[#1e293b] text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center transition-all cursor-pointer shrink-0 border border-slate-200 dark:border-slate-700 shadow-xs"
                                    title="View Source Code"
                                  >
                                    <GithubIcon size={15} />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setDetailsModalProject(app)}
                                  className="py-2 px-3 rounded-2xl bg-white dark:bg-[#1e293b] text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold flex items-center gap-1 transition-all cursor-pointer shrink-0 border border-slate-200 dark:border-slate-700 shadow-xs"
                                >
                                  <Info size={13} />
                                  <span>Details</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Stored Project Modal */}
      <AnimatePresence>
        {isFormModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl p-6 shadow-2xl border border-slate-200 dark:border-slate-800 my-8 max-h-[92vh] overflow-y-auto custom-scrollbar"
            >
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shadow-xs">
                    <Archive size={20} />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white">
                      {editingProject ? 'Edit Stored Project' : 'Add Project to Private Storage'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Stored projects remain private in admin storage and are never shown publicly.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsFormModalOpen(false)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSubmitProject} className="space-y-4 pt-4">
                <AdminAIFillBar
                  compact
                  featureType="project"
                  titleValue={formData.title}
                  imageUrl={formData.thumbnail}
                  currentValues={{ title: formData.title, category: formData.category, technologies: formData.technologies }}
                  uploadFolder="projects"
                  onImageUploaded={(url) => setFormData((prev) => ({ ...prev, thumbnail: url }))}
                  onApplyFields={(fields) => {
                    setFormData((prev) => applyProjectModalFields(prev, fields))
                    showToast('AI scanned file & filled project fields! Review and save.')
                  }}
                />

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, category: 'Web App', platform: 'Web' })}
                    className={`p-3 rounded-2xl border text-left flex items-center gap-3 transition-all cursor-pointer ${
                      !formData.category.includes('Mobile')
                        ? 'border-blue-500 bg-blue-50/60 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 ring-2 ring-blue-500/20'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="w-8 h-8 rounded-xl bg-blue-500 text-white flex items-center justify-center shrink-0">
                      <Laptop size={16} />
                    </div>
                    <div>
                      <p className="text-xs font-bold leading-tight">Web Application</p>
                      <p className="text-[10px] text-slate-500">Laptop Hardware Bezel</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, category: 'Mobile App', platform: 'Cross-platform' })}
                    className={`p-3 rounded-2xl border text-left flex items-center gap-3 transition-all cursor-pointer ${
                      formData.category.includes('Mobile')
                        ? 'border-blue-500 bg-blue-50/60 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 ring-2 ring-blue-500/20'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                      <Smartphone size={16} />
                    </div>
                    <div>
                      <p className="text-xs font-bold leading-tight">Mobile Application</p>
                      <p className="text-[10px] text-slate-500">Smartphone Dynamic Stage</p>
                    </div>
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Project Title <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    placeholder="Private project title..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Platform / Framework
                    </label>
                    <input
                      type="text"
                      value={formData.platform}
                      onChange={(e) => setFormData({ ...formData, platform: e.target.value })}
                      placeholder="React, Flutter, Node.js..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Status
                    </label>
                    <select
                      value={formData.status}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none cursor-pointer"
                    >
                      <option value="completed">Completed</option>
                      <option value="in_progress">In Progress</option>
                      <option value="planned">Planned</option>
                    </select>
                  </div>
                </div>

                <RichTextarea
                  label="Short Description / Private Notes"
                  rows={3}
                  value={formData.shortDescription || ''}
                  onChange={(e) => setFormData({ ...formData, shortDescription: e.target.value })}
                  placeholder="Private project notes, architecture, or summary..."
                />

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Technologies (Comma-separated)
                  </label>
                  <input
                    type="text"
                    value={formData.technologies}
                    onChange={(e) => setFormData({ ...formData, technologies: e.target.value })}
                    placeholder="React, Node.js, MongoDB"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  {formData.technologies?.trim() && (
                    <div className="mt-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 flex flex-wrap gap-1.5">
                      {formData.technologies
                        .split(',')
                        .map((t) => t.trim())
                        .filter(Boolean)
                        .map((tech, idx) => (
                          <ProjectTechPill key={idx} name={tech} size="sm" />
                        ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Live / App URL
                    </label>
                    <input
                      type="url"
                      value={formData.liveDemoUrl}
                      onChange={(e) => setFormData({ ...formData, liveDemoUrl: e.target.value, appUrl: e.target.value })}
                      placeholder="https://..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      GitHub / Repo URL
                    </label>
                    <input
                      type="url"
                      value={formData.githubUrl}
                      onChange={(e) => setFormData({ ...formData, githubUrl: e.target.value })}
                      placeholder="https://github.com/..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Screenshot / Cover Image
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={formData.thumbnail}
                      onChange={(e) => setFormData({ ...formData, thumbnail: e.target.value })}
                      placeholder="https://... or upload image"
                      className="flex-1 px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleThumbnailUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      {uploading ? <RefreshCw size={12} className="animate-spin text-amber-500" /> : <Upload size={12} />}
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

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setIsFormModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white cursor-pointer shadow-md"
                  >
                    {submitting ? 'Saving...' : editingProject ? 'Update Stored Project' : 'Save to Storage'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <ProjectDetailsModal
        project={detailsModalProject}
        isOpen={Boolean(detailsModalProject)}
        onClose={() => setDetailsModalProject(null)}
        getMediaUrl={getMediaUrl}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        isOpen={Boolean(deleteTarget)}
        title="Delete Stored Project"
        message={`Are you sure you want to permanently delete "${deleteTarget?.title}" from Project Storage?`}
        confirmText="Delete Project"
        variant="danger"
        confirmVariant="danger"
        loading={deleting}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />

      <MediaPicker
        open={mediaPickerOpen}
        fileType="image"
        folder="projects"
        title="Select Project Thumbnail"
        onClose={() => setMediaPickerOpen(false)}
        onSelect={(url) => {
          setFormData((prev) => ({ ...prev, thumbnail: url }))
          setMediaPickerOpen(false)
        }}
      />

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
