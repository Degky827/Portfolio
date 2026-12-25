import { useState, useRef, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Sparkles,
  X,
  Send,
  Loader2,
  FileUp,
  FileText,
  Wand2,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
} from 'lucide-react'
import { autofillAdminForm, askAdminGuide } from '../../shared/services/adminAiService'
import { uploadMedia } from '../../shared/services/mediaService'
import { useAdmin } from '../context/AdminContext'

const ACCEPTED_FILE_TYPES =
  'image/png,image/jpeg,image/webp,image/gif,.pdf,application/pdf,.docx,.doc,.txt,.md,.markdown,.json,.csv,.html,.htm,.xml,.yml,.yaml'

const FEATURE_OPTIONS = [
  { value: 'auto', label: 'Auto-Detect from Current Page / File', route: null },
  { value: 'project', label: 'Project Form', route: '/admin/projects' },
  { value: 'skill', label: 'Skill / Tech Stack Form', route: '/admin/skills' },
  { value: 'certificate', label: 'Certificate Form', route: '/admin/certificates' },
  { value: 'experience', label: 'Experience Form', route: '/admin/experience' },
  { value: 'testimonial', label: 'Testimonial Form', route: '/admin/testimonials' },
  { value: 'home', label: 'Home Content Form', route: '/admin/home' },
  { value: 'about', label: 'About Content Form', route: '/admin/about' },
  { value: 'custom-page', label: 'Custom Page Form', route: '/admin/custom-pages/new' },
]

const ROUTE_DEFAULT_FEATURE = [
  { match: '/admin/projects', featureType: 'project', label: 'Projects Management' },
  { match: '/admin/skills', featureType: 'skill', label: 'Skills Management' },
  { match: '/admin/certificates', featureType: 'certificate', label: 'Certificates Management' },
  { match: '/admin/experience', featureType: 'experience', label: 'Experience Management' },
  { match: '/admin/testimonials', featureType: 'testimonial', label: 'Testimonials Management' },
  { match: '/admin/home', featureType: 'home', label: 'Home Content' },
  { match: '/admin/about', featureType: 'about', label: 'About Content' },
  { match: '/admin/custom-pages', featureType: 'custom-page', label: 'Custom Page Builder' },
]

export default function AdminAIGuideWidget() {
  const location = useLocation()
  const navigate = useNavigate()
  const {
    activeAIFormMeta,
    applyAIFormFill,
    getActiveAIFormValues,
    queuePendingAIFill,
  } = useAdmin()

  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState('scan') // 'scan' | 'guide'
  const [targetFeature, setTargetFeature] = useState('auto')
  const [selectedFile, setSelectedFile] = useState(null)
  const [notes, setNotes] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [scanResult, setScanResult] = useState(null)
  const [scanError, setScanError] = useState('')

  // Secondary Guide state
  const [guideInput, setGuideInput] = useState('')
  const [guideLoading, setGuideLoading] = useState(false)
  const [guideMessages, setGuideMessages] = useState([])

  const fileInputRef = useRef(null)
  const listRef = useRef(null)

  const routeInfo = ROUTE_DEFAULT_FEATURE.find((r) => location.pathname.startsWith(r.match)) || {
    featureType: 'auto',
    label: 'Admin Console',
  }

  // Sync default target when changing pages
  useEffect(() => {
    setTargetFeature(activeAIFormMeta?.featureType || routeInfo.featureType || 'auto')
  }, [activeAIFormMeta?.featureType, routeInfo.featureType, location.pathname])

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight
    }
  }, [guideMessages, guideLoading])

  const handleScanAndAutoFill = async (overrideFile = null) => {
    const fileToRead = overrideFile || selectedFile
    const trimmedNotes = notes.trim()
    if (!fileToRead && !trimmedNotes) {
      setScanError('Upload a file (PDF, DOCX, TXT, MD, JSON, or Image) or enter notes to auto-fill.')
      return
    }

    const effectiveFeature = targetFeature === 'auto'
      ? (activeAIFormMeta?.featureType || routeInfo.featureType || 'auto')
      : targetFeature

    setScanning(true)
    setScanError('')
    setScanResult(null)

    try {
      let uploadedUrl = ''
      const folder = effectiveFeature === 'certificate' ? 'certificates' : effectiveFeature === 'experience' ? 'experience' : 'projects'
      if (fileToRead) {
        try {
          const fd = new FormData()
          fd.append('file', fileToRead)
          fd.append('folder', folder)
          const uploaded = await uploadMedia(fd)
          if (uploaded?.media?.url) {
            uploadedUrl = uploaded.media.url
          }
        } catch {
          // Proceed with direct AI scan even if media upload fails
        }
      }

      const res = await autofillAdminForm({
        featureType: effectiveFeature,
        notes: trimmedNotes,
        imageUrl: uploadedUrl,
        file: fileToRead,
        currentValues: activeAIFormMeta?.featureType === effectiveFeature ? getActiveAIFormValues() : {},
      })

      if (!res?.success || !res.fields) {
        setScanError(res?.message || 'Could not extract structured fields from that file.')
        return
      }

      const resolvedType = res.featureType || (effectiveFeature === 'auto' ? 'project' : effectiveFeature)
      const attachmentInfo = fileToRead
        ? { url: uploadedUrl, file: fileToRead, isImage: Boolean(fileToRead.type?.startsWith('image/')) }
        : null

      const canApplyDirectly =
        Boolean(activeAIFormMeta) && activeAIFormMeta.featureType === resolvedType

      if (canApplyDirectly && applyAIFormFill(res.fields, attachmentInfo)) {
        setScanResult({
          resolvedType,
          source: res.source,
          scanSummary: res.scanSummary,
          fields: res.fields,
          navigated: false,
        })
      } else {
        const destOption = FEATURE_OPTIONS.find((f) => f.value === resolvedType)
        const targetRoute = destOption?.route || '/admin/projects'
        queuePendingAIFill({
          featureType: resolvedType,
          fields: res.fields,
          attachmentInfo,
        })
        setScanResult({
          resolvedType,
          source: res.source,
          scanSummary: res.scanSummary,
          fields: res.fields,
          navigated: true,
          targetRoute,
        })
        if (!location.pathname.startsWith(targetRoute)) {
          navigate(targetRoute)
        }
      }
    } catch (err) {
      setScanError(err.response?.data?.message || err.message || 'Failed to scan uploaded file.')
    } finally {
      setScanning(false)
    }
  }

  const handleFileInput = async (file) => {
    if (!file) return
    setSelectedFile(file)
    await handleScanAndAutoFill(file)
  }

  const sendGuideQuestion = async () => {
    const q = guideInput.trim()
    if (!q || guideLoading) return

    const userMsg = { id: Date.now(), role: 'user', content: q }
    const nextHistory = [...guideMessages, userMsg]
    setGuideMessages(nextHistory)
    setGuideInput('')
    setGuideLoading(true)

    try {
      const res = await askAdminGuide({
        currentRoute: location.pathname,
        pageLabel: routeInfo.label,
        question: q,
        history: nextHistory.map((m) => ({ role: m.role, content: m.content })),
      })
      setGuideMessages((prev) => [
        ...prev,
        {
          id: Date.now() + 1,
          role: 'assistant',
          content: res?.answer || 'Upload any file in the Scan File tab to auto-fill your active form.',
        },
      ])
    } catch {
      setGuideMessages((prev) => [
        ...prev,
        {
          id: Date.now() + 1,
          role: 'assistant',
          content: 'Unable to reach AI guide right now. Try the Scan File tab to auto-fill forms.',
        },
      ])
    } finally {
      setGuideLoading(false)
    }
  }

  const populatedFieldNames = scanResult?.fields
    ? Object.entries(scanResult.fields)
        .filter(([k, v]) => k !== 'guidance' && v !== '' && v !== null && (!Array.isArray(v) || v.length > 0))
        .map(([k]) => k)
    : []

  return (
    <>
      {/* Floating AI File Scanner Button */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="fixed bottom-20 lg:bottom-5 right-4 lg:right-5 z-40 inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-gradient-to-r from-[#0284c7] to-sky-600 text-white text-xs font-extrabold shadow-xl shadow-[#0284c7]/30 hover:scale-105 active:scale-95 transition-all cursor-pointer"
        aria-label="Open AI File Scanner Auto-Fill"
        title="Scan File & Auto-Fill Form"
      >
        <FileUp size={16} />
        <span className="hidden sm:inline">AI Auto-Fill</span>
      </button>

      {/* Scanner Drawer */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            className="fixed bottom-20 right-4 sm:right-5 z-50 w-[calc(100vw-2rem)] sm:w-[410px] max-h-[82vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-r from-[#0284c7]/10 to-sky-500/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#0284c7] text-white flex items-center justify-center shrink-0">
                  <Sparkles size={16} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                    AI File Scanner &amp; Auto-Fill
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    Active: {activeAIFormMeta?.label || routeInfo.label}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setMode((m) => (m === 'scan' ? 'guide' : 'scan'))}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                    mode === 'guide'
                      ? 'bg-[#0284c7] text-white'
                      : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                  title={mode === 'scan' ? 'Switch to Quick Help' : 'Back to File Scanner'}
                >
                  <HelpCircle size={12} />
                  <span>{mode === 'scan' ? 'Help' : 'Scanner'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Close AI Auto-Fill"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {mode === 'scan' ? (
              <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
                {/* Target Form Selector */}
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Target Form to Auto-Fill
                  </label>
                  <select
                    value={targetFeature}
                    onChange={(e) => setTargetFeature(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0284c7]/30"
                  >
                    {FEATURE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Drag & Drop File Upload Zone */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault()
                    setIsDragging(true)
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={async (e) => {
                    e.preventDefault()
                    setIsDragging(false)
                    const f = e.dataTransfer?.files?.[0]
                    if (f) await handleFileInput(f)
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`rounded-2xl border-2 border-dashed p-5 text-center cursor-pointer transition-all ${
                    isDragging
                      ? 'border-[#0284c7] bg-[#0284c7]/10'
                      : 'border-sky-300 dark:border-sky-500/40 bg-sky-50/60 dark:bg-sky-950/20 hover:border-[#0284c7]'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ACCEPTED_FILE_TYPES}
                    onChange={async (e) => {
                      const f = e.target.files?.[0]
                      if (f) await handleFileInput(f)
                      e.target.value = ''
                    }}
                    className="hidden"
                  />
                  <div className="w-10 h-10 mx-auto mb-2 rounded-xl bg-[#0284c7] text-white flex items-center justify-center shadow-md shadow-[#0284c7]/25">
                    {scanning ? <Loader2 size={18} className="animate-spin" /> : <FileUp size={18} />}
                  </div>
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                    {selectedFile ? selectedFile.name : 'Upload or Drop File to Auto-Fill'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Scans PDF, DOCX, TXT, MD, JSON, CSV, or Images &amp; fills form fields automatically
                  </p>
                </div>

                {/* Optional Additional Instructions */}
                <div className="space-y-2">
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional notes (e.g. emphasize Flutter & Node.js stack)..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0284c7]/30 resize-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleScanAndAutoFill()}
                    disabled={scanning || (!selectedFile && !notes.trim())}
                    className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#0284c7] to-sky-600 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-md shadow-[#0284c7]/25 hover:opacity-95 disabled:opacity-45 cursor-pointer"
                  >
                    {scanning ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />}
                    <span>{scanning ? 'Scanning File & Filling Form...' : 'Scan File & Auto-Fill Form'}</span>
                  </button>
                </div>

                {/* Scan Result Summary */}
                {scanResult && (
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-2">
                    <div className="flex items-start gap-2 text-xs text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                      <div>
                        <p className="font-extrabold">
                          Auto-filled {scanResult.resolvedType} form!
                        </p>
                        <p className="text-[11px] opacity-90">
                          {scanResult.navigated
                            ? `Opened ${scanResult.targetRoute} with scanned fields ready to review & save.`
                            : 'Review or edit the populated fields in the form, then save.'}
                        </p>
                      </div>
                    </div>

                    {scanResult.scanSummary?.previewText && (
                      <div className="p-2 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-emerald-200/70 dark:border-emerald-900/50 text-[10px] text-slate-600 dark:text-slate-300 font-mono line-clamp-3">
                        <FileText size={10} className="inline mr-1 text-emerald-600" />
                        {scanResult.scanSummary.previewText}
                      </div>
                    )}

                    {populatedFieldNames.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {populatedFieldNames.slice(0, 8).map((fieldName) => (
                          <span
                            key={fieldName}
                            className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                          >
                            ✓ {fieldName}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {scanError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300">
                    <AlertCircle size={15} className="shrink-0 mt-0.5" />
                    <span>{scanError}</span>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div ref={listRef} className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[240px]">
                  {guideMessages.length === 0 ? (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Ask quick questions about <strong>{routeInfo.label}</strong>, or switch back to the{' '}
                      <strong>Scanner</strong> tab to upload a file and auto-fill any form.
                    </div>
                  ) : (
                    guideMessages.map((m) => (
                      <div
                        key={m.id}
                        className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[85%] px-3.5 py-2.5 rounded-2xl text-xs whitespace-pre-wrap leading-relaxed ${
                            m.role === 'user'
                              ? 'bg-[#0284c7] text-white rounded-br-sm'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-bl-sm'
                          }`}
                        >
                          {m.content}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    sendGuideQuestion()
                  }}
                  className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={guideInput}
                    onChange={(e) => setGuideInput(e.target.value)}
                    placeholder="Ask AI a quick question..."
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0284c7]/30"
                  />
                  <button
                    type="submit"
                    disabled={!guideInput.trim() || guideLoading}
                    className="p-2.5 rounded-xl bg-[#0284c7] text-white hover:opacity-90 disabled:opacity-40 cursor-pointer"
                    aria-label="Send question"
                  >
                    {guideLoading ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  </button>
                </form>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
