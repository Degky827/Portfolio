import { useState, useEffect, useCallback, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Mail, Inbox, Trash2, RefreshCw,
  CheckCheck, X, Search, Clock, Phone,
  Reply, Eye, EyeOff, MessageSquare, Users, TrendingUp, Circle,
  ArrowLeft, ChevronLeft, ChevronRight, Send,
} from 'lucide-react'
import PageHeader from '../shared/PageHeader'
import ConfirmModal from '../shared/ConfirmModal'
import Toast from '../shared/Toast'
import {
  listMessages, markMessageRead, markMessageUnread, deleteMessage, replyToMessage,
} from '../../shared/services/contactService'
import { useSocket } from '../../shared/context/SocketContext'

const ITEMS_PER_PAGE = 20

function formatDate(dateString) {
  if (!dateString) return ''
  const date = new Date(dateString)
  const now = new Date()
  const diff = now - date
  const days = Math.floor(diff / 86400000)
  if (days === 0) return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days}d ago`
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

function formatFullDate(dateString) {
  if (!dateString) return ''
  return new Date(dateString).toLocaleString([], {
    year: 'numeric', month: 'long', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

function getInitials(name) {
  return (name || '?').split(' ').map(s => s[0]).join('').slice(0, 2).toUpperCase()
}

function getAvatarColor(name) {
  const colors = [
    'from-indigo-500 to-purple-600', 'from-blue-500 to-cyan-600',
    'from-emerald-500 to-teal-600', 'from-orange-500 to-red-600',
    'from-pink-500 to-rose-600', 'from-violet-500 to-purple-600',
  ]
  const idx = (name || '').charCodeAt(0) % colors.length
  return colors[idx]
}

export default function MessageCenter() {
  const [messages, setMessages] = useState([])
  const [totalCount, setTotalCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [readFilter, setReadFilter] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [selected, setSelected] = useState(null)
  const [toast, setToast] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [replyExpanded, setReplyExpanded] = useState(false)
  const [sending, setSending] = useState(false)
  const [showDetail, setShowDetail] = useState(false)
  const { on } = useSocket()
  const fetchRef = useRef(null)

  const fetchMessages = useCallback(async () => {
    setLoading(true)
    try {
      const params = { page, limit: ITEMS_PER_PAGE }
      if (readFilter) params.read = readFilter
      if (searchQuery.trim()) params.search = searchQuery.trim()
      const data = await listMessages(params)
      setMessages(data.messages || [])
      setTotalCount(data.totalCount || 0)
      setTotalPages(data.pagination?.totalPages || 1)
    } catch {
      setToast({ message: 'Failed to load messages', type: 'error' })
    } finally {
      setLoading(false)
    }
  }, [page, readFilter, searchQuery])

  useEffect(() => { fetchRef.current = fetchMessages })
  useEffect(() => { fetchMessages() }, [fetchMessages])
  useEffect(() => {
    const cleanup = on('new_contact_message', () => {
      if (page === 1 && !readFilter && !searchQuery) fetchRef.current?.()
    })
    return cleanup
  }, [on, page, readFilter, searchQuery])

  const handleSelect = useCallback((msg) => {
    setSelected(msg)
    setShowDetail(true)
    setReplyExpanded(false)
    setReplyText('')
    if (!msg.read) {
      markMessageRead(msg._id).catch(() => {})
      setMessages(prev => prev.map(m => m._id === msg._id ? { ...m, read: true } : m))
    }
  }, [])

  const handleMarkRead = async (id) => {
    try {
      await markMessageRead(id)
      setMessages(prev => prev.map(m => m._id === id ? { ...m, read: true } : m))
      if (selected?._id === id) setSelected(prev => ({ ...prev, read: true }))
    } catch { /* noop */ }
  }

  const handleMarkUnread = async (id) => {
    try {
      await markMessageUnread(id)
      setMessages(prev => prev.map(m => m._id === id ? { ...m, read: false } : m))
      if (selected?._id === id) setSelected(prev => ({ ...prev, read: false }))
    } catch { /* noop */ }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteMessage(deleteTarget._id)
      setMessages(prev => prev.filter(m => m._id !== deleteTarget._id))
      if (selected?._id === deleteTarget._id) {
        setSelected(null)
        setShowDetail(false)
      }
      setDeleteTarget(null)
      setToast({ message: 'Message deleted', type: 'success' })
      setTotalCount(prev => prev - 1)
    } catch {
      setToast({ message: 'Failed to delete message', type: 'error' })
    } finally {
      setDeleting(false)
    }
  }

  const handleSendReply = async () => {
    if (!replyText.trim() || !selected) return
    setSending(true)
    try {
      const result = await replyToMessage(selected._id, replyText)
      const replyDate = result.message?.replyDate || new Date().toISOString()
      setMessages(prev => prev.map(m => m._id === selected._id ? { ...m, read: true, replied: true, replyText, replyDate } : m))
      setSelected(prev => ({ ...prev, read: true, replied: true, replyText, replyDate }))
      setReplyText('')
      setReplyExpanded(false)
      setToast({ message: 'Reply emailed successfully!', type: 'success' })
    } catch (error) {
      setToast({ message: error.response?.data?.message || 'Failed to send reply', type: 'error' })
    } finally {
      setSending(false)
    }
  }

  // Stats
  const unreadCount = messages.filter(m => !m.read).length
  const repliedCount = messages.filter(m => m.replied).length

  return (
    <div className="space-y-6">
      <PageHeader
        title="Message Center"
        subtitle="Contact form submissions from your visitors"
        action={
          <button
            onClick={() => fetchRef.current?.()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        }
      />

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: 'Total', value: totalCount, icon: Inbox, color: 'text-indigo-600 dark:text-indigo-400', bg: 'bg-indigo-50 dark:bg-indigo-500/10' },
          { label: 'Unread', value: unreadCount, icon: Circle, color: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-50 dark:bg-amber-500/10' },
          { label: 'Replied', value: repliedCount, icon: Send, color: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-50 dark:bg-emerald-500/10' },
          { label: 'This Page', value: messages.length, icon: MessageSquare, color: 'text-purple-600 dark:text-purple-400', bg: 'bg-purple-50 dark:bg-purple-500/10' },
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

      {/* Main Panel: list + detail */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs flex h-[70vh] min-h-[500px]">
        {/* Left: Message List */}
        <div className={`flex flex-col border-r border-slate-200 dark:border-slate-800 ${showDetail ? 'hidden md:flex md:w-80 lg:w-96' : 'flex w-full'}`}>
          {/* Search + filter */}
          <div className="p-3 border-b border-slate-100 dark:border-slate-800 space-y-2">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search messages..."
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setPage(1) }}
                className="w-full pl-8 pr-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
              {searchQuery && (
                <button onClick={() => { setSearchQuery(''); setPage(1) }} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400">
                  <X size={13} />
                </button>
              )}
            </div>
            <div className="flex gap-1">
              {[{ v: '', l: 'All' }, { v: 'false', l: 'Unread' }, { v: 'true', l: 'Read' }].map(({ v, l }) => (
                <button
                  key={v}
                  onClick={() => { setReadFilter(v); setPage(1) }}
                  className={`flex-1 py-1.5 text-xs rounded-lg font-medium transition-colors ${readFilter === v ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          {/* List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {loading ? (
              [...Array(6)].map((_, i) => (
                <div key={i} className="p-4 flex gap-3 animate-pulse">
                  <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-700 shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 bg-slate-200 dark:bg-slate-700 rounded w-3/4" />
                    <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded w-full" />
                    <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded w-1/2" />
                  </div>
                </div>
              ))
            ) : messages.length === 0 ? (
              <div className="py-16 text-center">
                <Inbox size={36} className="mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                <p className="text-sm text-slate-400 dark:text-slate-500">No messages found</p>
              </div>
            ) : (
              messages.map((msg) => (
                <button
                  key={msg._id}
                  onClick={() => handleSelect(msg)}
                  className={`w-full text-left px-4 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors flex gap-3 items-start ${selected?._id === msg._id ? 'bg-indigo-50 dark:bg-indigo-500/5 border-l-2 border-indigo-500' : ''}`}
                >
                  {/* Avatar */}
                  <div className={`w-9 h-9 rounded-full bg-gradient-to-br ${getAvatarColor(msg.name)} flex items-center justify-center text-white text-xs font-bold shrink-0 mt-0.5`}>
                    {getInitials(msg.name)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-sm truncate ${!msg.read ? 'font-semibold text-slate-900 dark:text-white' : 'font-medium text-slate-700 dark:text-slate-300'}`}>
                        {msg.name || 'Anonymous'}
                      </span>
                      <span className="text-xs text-slate-400 dark:text-slate-500 shrink-0">{formatDate(msg.createdAt)}</span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{msg.email}</p>
                    <p className={`text-xs mt-1 line-clamp-2 leading-relaxed ${!msg.read ? 'text-slate-700 dark:text-slate-300' : 'text-slate-400 dark:text-slate-500'}`}>
                      {msg.message}
                    </p>
                    <div className="flex items-center gap-2 mt-1.5">
                      {!msg.read && <span className="inline-block w-2 h-2 rounded-full bg-indigo-500" />}
                      {msg.replied && (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                          <Send size={10} /> Replied
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="p-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400">Page {page} of {totalPages}</span>
              <div className="flex gap-1">
                <button
                  disabled={page === 1}
                  onClick={() => setPage(p => p - 1)}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 disabled:opacity-30 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  disabled={page === totalPages}
                  onClick={() => setPage(p => p + 1)}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 disabled:opacity-30 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right: Detail Panel */}
        <div className={`flex-1 flex flex-col ${showDetail ? 'flex' : 'hidden md:flex'}`}>
          {!selected ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
              <div className="w-16 h-16 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center mb-4">
                <Mail size={28} className="text-indigo-400 dark:text-indigo-500" />
              </div>
              <p className="font-medium text-slate-600 dark:text-slate-400">Select a message to read</p>
              <p className="text-sm text-slate-400 dark:text-slate-500 mt-1">Choose a message from the list to view its details</p>
            </div>
          ) : (
            <MessageDetail
              message={selected}
              onBack={() => { setShowDetail(false); setSelected(null) }}
              onMarkRead={() => handleMarkRead(selected._id)}
              onMarkUnread={() => handleMarkUnread(selected._id)}
              onDelete={() => setDeleteTarget(selected)}
              replyText={replyText}
              setReplyText={setReplyText}
              replyExpanded={replyExpanded}
              setReplyExpanded={setReplyExpanded}
              sending={sending}
              onSendReply={handleSendReply}
            />
          )}
        </div>
      </div>

      <ConfirmModal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Message"
        message={`Delete message from "${deleteTarget?.name}"? This cannot be undone.`}
        confirmText="Delete"
        loading={deleting}
        danger
      />

      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </div>
  )
}

function MessageDetail({ message, onBack, onMarkRead, onMarkUnread, onDelete, replyText, setReplyText, replyExpanded, setReplyExpanded, sending, onSendReply }) {
  const initials = getInitials(message.name)
  const avatarColor = getAvatarColor(message.name)

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onBack}
            className="md:hidden p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
          >
            <ArrowLeft size={16} />
          </button>
          <div className={`w-9 h-9 rounded-full bg-gradient-to-br ${avatarColor} flex items-center justify-center text-white text-xs font-bold shrink-0`}>
            {initials}
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">{message.name || 'Anonymous'}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{message.email}</p>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={message.read ? onMarkUnread : onMarkRead}
            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition-colors"
            title={message.read ? 'Mark unread' : 'Mark read'}
          >
            {message.read ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
          <button
            onClick={onDelete}
            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
            title="Delete"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      {/* Meta */}
      <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/30">
        <div className="flex flex-wrap gap-x-6 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
          <span className="flex items-center gap-1.5">
            <Mail size={12} />
            <a href={`mailto:${message.email}`} className="text-indigo-600 dark:text-indigo-400 hover:underline">{message.email}</a>
          </span>
          {message.phone && (
            <span className="flex items-center gap-1.5">
              <Phone size={12} />
              <a href={`tel:${message.phone}`} className="text-indigo-600 dark:text-indigo-400 hover:underline">{message.phone}</a>
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <Clock size={12} />
            {new Date(message.createdAt).toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
          </span>
          {!message.read && (
            <span className="text-amber-600 dark:text-amber-400 font-medium">● Unread</span>
          )}
          {message.replied && (
            <span className="text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
              <Send size={11} /> Replied
            </span>
          )}
        </div>
      </div>

      {/* Message Body */}
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
        <div className="rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-5">
          <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
            {message.message}
          </p>
        </div>

        {/* Previous reply */}
        {message.replied && message.replyText && (
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/5 border border-emerald-200 dark:border-emerald-500/20 p-4">
            <div className="flex items-center gap-2 mb-2">
              <Send size={13} className="text-emerald-600 dark:text-emerald-400" />
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                Your reply {message.replyDate ? `— ${new Date(message.replyDate).toLocaleDateString([], { month: 'short', day: 'numeric' })}` : ''}
              </span>
            </div>
            <p className="text-sm text-emerald-800 dark:text-emerald-300 whitespace-pre-wrap leading-relaxed">
              {message.replyText}
            </p>
          </div>
        )}
      </div>

      {/* Reply Area */}
      <div className="border-t border-slate-200 dark:border-slate-800 shrink-0">
        {!replyExpanded ? (
          <div className="px-5 py-3 flex items-center gap-2">
            <button
              onClick={() => setReplyExpanded(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition-colors"
            >
              <Reply size={15} />
              {message.replied ? 'Reply Again' : 'Reply'}
            </button>
          </div>
        ) : (
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Replying to {message.email}
              </span>
              <button
                onClick={() => { setReplyExpanded(false); setReplyText('') }}
                className="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
              >
                <X size={14} />
              </button>
            </div>
            <textarea
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Type your reply..."
              rows={4}
              autoFocus
              className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 resize-none"
            />
            <div className="flex items-center gap-2">
              <button
                onClick={onSendReply}
                disabled={!replyText.trim() || sending}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium transition-colors"
              >
                {sending ? (
                  <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Sending...</>
                ) : (
                  <><Send size={15} /> Send Reply</>
                )}
              </button>
              <button
                onClick={() => { setReplyExpanded(false); setReplyText('') }}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
