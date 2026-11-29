import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Plus, Search, X, Edit2, Trash2, Eye, EyeOff, Globe,
  FileText, RefreshCw, LayoutGrid, TrendingUp, ExternalLink,
} from 'lucide-react'
import PageHeader from '../shared/PageHeader'
import ConfirmModal from '../shared/ConfirmModal'
import Toast from '../shared/Toast'
import { getCustomPages, deleteCustomPage, toggleCustomPageStatus } from '../../shared/services/customPageService'
import { useSocket } from '../../shared/context/SocketContext'

const STATUS_CONFIG = {
  published: { label: 'Published', color: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' },
  draft: { label: 'Draft', color: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400' },
  archived: { label: 'Archived', color: 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400' },
}

function StatusBadge({ status }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.draft
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${cfg.color}`}>
      {cfg.label}
    </span>
  )
}

function formatDate(d) {
  if (!d) return ''
  return new Date(d).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
}

export default function CustomPagesList() {
  const navigate = useNavigate()
  const [pages, setPages] = useState([])
  const [totalCount, setTotalCount] = useState(0)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [isLoading, setIsLoading] = useState(true)
  const [toast, setToast] = useState(null)
  const [pageToDelete, setPageToDelete] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const { on } = useSocket()
  const limit = 20

  const fetchPages = useCallback(async () => {
    try {
      setIsLoading(true)
      const data = await getCustomPages({ page: currentPage, limit, search: searchQuery, status: statusFilter })
      setPages(data.pages || [])
      setTotalCount(data.totalCount || 0)
    } catch (err) {
      setToast({ message: err.response?.data?.message || 'Failed to load pages', type: 'error' })
    } finally {
      setIsLoading(false)
    }
  }, [currentPage, searchQuery, statusFilter])

  useEffect(() => { fetchPages() }, [fetchPages])
  useEffect(() => {
    const cleanup = on('customPage:updated', fetchPages)
    return cleanup
  }, [on, fetchPages])

  const handleDelete = async () => {
    if (!pageToDelete) return
    setIsDeleting(true)
    try {
      await deleteCustomPage(pageToDelete._id)
      setToast({ message: 'Page deleted successfully', type: 'success' })
      setPageToDelete(null)
      fetchPages()
    } catch (err) {
      setToast({ message: err.response?.data?.message || 'Failed to delete page', type: 'error' })
    } finally {
      setIsDeleting(false)
    }
  }

  const handleToggleStatus = async (page) => {
    try {
      await toggleCustomPageStatus(page._id)
      setToast({ message: page.status === 'published' ? 'Page unpublished' : 'Page published', type: 'success' })
      fetchPages()
    } catch (err) {
      setToast({ message: err.response?.data?.message || 'Failed to update status', type: 'error' })
    }
  }

  const totalPages = Math.ceil(totalCount / limit)
  const published = pages.filter(p => p.status === 'published').length
  const draft = pages.filter(p => p.status === 'draft').length

  return (
    <div className="space-y-6">
      <PageHeader
        title="Custom Pages"
        subtitle="Create and manage custom portfolio pages"
        action={
          <button
            onClick={() => navigate('/admin/custom-pages/new')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition-colors shadow-sm"
          >
            <Plus size={16} />
            New Page
          </button>
        }
      />

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        {[
          { label: 'Total Pages', value: totalCount, icon: FileText, color: 'text-indigo-600 dark:text-indigo-400', bg: 'bg-indigo-50 dark:bg-indigo-500/10' },
          { label: 'Published', value: published, icon: Globe, color: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-50 dark:bg-emerald-500/10' },
          { label: 'Drafts', value: draft, icon: Edit2, color: 'text-slate-600 dark:text-slate-400', bg: 'bg-slate-100 dark:bg-slate-800' },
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
            placeholder="Search pages by title or slug..."
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1) }}
            className="w-full pl-9 pr-4 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
          />
          {searchQuery && (
            <button onClick={() => setSearchQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
              <X size={14} />
            </button>
          )}
        </div>
        <select
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1) }}
          className="px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
        >
          <option value="">All Status</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
          <option value="archived">Archived</option>
        </select>
        <button
          onClick={fetchPages}
          className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 hover:border-indigo-300 transition-colors"
          title="Refresh"
        >
          <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        {isLoading ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="px-6 py-4 flex items-center gap-4 animate-pulse">
                <div className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-700" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-1/3" />
                  <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded w-1/4" />
                </div>
                <div className="h-5 bg-slate-200 dark:bg-slate-700 rounded-full w-16" />
              </div>
            ))}
          </div>
        ) : pages.length === 0 ? (
          <div className="py-16 text-center">
            <LayoutGrid size={40} className="mx-auto text-slate-300 dark:text-slate-600 mb-3" />
            <p className="text-slate-500 dark:text-slate-400 font-medium">No pages found</p>
            <p className="text-sm text-slate-400 dark:text-slate-500 mt-1 mb-4">
              {searchQuery || statusFilter ? 'Try adjusting your filters' : 'Create your first custom page'}
            </p>
            {!searchQuery && !statusFilter && (
              <button onClick={() => navigate('/admin/custom-pages/new')} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700">
                <Plus size={15} /> New Page
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Table Header */}
            <div className="px-6 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <div className="grid grid-cols-12 gap-4 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <div className="col-span-5">Page</div>
                <div className="col-span-3 hidden md:block">Slug</div>
                <div className="col-span-2">Status</div>
                <div className="col-span-2 text-right">Actions</div>
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              <AnimatePresence>
                {pages.map((page) => (
                  <motion.div
                    key={page._id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="group px-6 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <div className="grid grid-cols-12 gap-4 items-center">
                      {/* Title */}
                      <div className="col-span-5 flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center shrink-0">
                          <FileText size={15} className="text-indigo-600 dark:text-indigo-400" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-sm text-slate-900 dark:text-white truncate">{page.title}</p>
                          <p className="text-xs text-slate-400 dark:text-slate-500 truncate md:hidden">/{page.slug}</p>
                          {page.updatedAt && (
                            <p className="text-xs text-slate-400 dark:text-slate-500">{formatDate(page.updatedAt)}</p>
                          )}
                        </div>
                      </div>

                      {/* Slug */}
                      <div className="col-span-3 hidden md:block">
                        <code className="text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-lg truncate block">
                          /{page.slug}
                        </code>
                      </div>

                      {/* Status */}
                      <div className="col-span-2">
                        <button onClick={() => handleToggleStatus(page)} title="Click to toggle status">
                          <StatusBadge status={page.status} />
                        </button>
                      </div>

                      {/* Actions */}
                      <div className="col-span-2 flex items-center justify-end gap-1">
                        <a
                          href={`/pages/${page.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition-colors"
                          title="Preview"
                        >
                          <ExternalLink size={15} />
                        </a>
                        <button
                          onClick={() => navigate(`/admin/custom-pages/${page._id}/edit`)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition-colors"
                          title="Edit"
                        >
                          <Edit2 size={15} />
                        </button>
                        <button
                          onClick={() => setPageToDelete(page)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
                          title="Delete"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Page {currentPage} of {totalPages} · {totalCount} total
                </p>
                <div className="flex gap-2">
                  <button
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage(p => p - 1)}
                    className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    Previous
                  </button>
                  <button
                    disabled={currentPage === totalPages}
                    onClick={() => setCurrentPage(p => p + 1)}
                    className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <ConfirmModal
        isOpen={!!pageToDelete}
        onClose={() => setPageToDelete(null)}
        onConfirm={handleDelete}
        title="Delete Custom Page"
        message={`Delete "${pageToDelete?.title}"? This cannot be undone.`}
        confirmText="Delete"
        loading={isDeleting}
        danger
      />

      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </div>
  )
}
