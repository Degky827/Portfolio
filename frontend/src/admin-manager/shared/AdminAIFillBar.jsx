import { useState, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Sparkles,
  FileUp,
  Wand2,
  Loader2,
  CheckCircle2,
  AlertCircle,
  X,
  FileText,
} from 'lucide-react'
import { autofillAdminForm } from '../../shared/services/adminAiService'
import { uploadMedia } from '../../shared/services/mediaService'

const ACCEPTED_FILE_TYPES =
  'image/png,image/jpeg,image/webp,image/gif,.pdf,application/pdf,.docx,.doc,.txt,.md,.markdown,.json,.csv,.html,.htm,.xml,.yml,.yaml'

/**
 * Reusable AI File-Scanning & Smart Auto-Fill Bar for Admin Creation & Editing Forms.
 * Admin can drop/upload any file (PDF, DOCX, TXT, MD, JSON, CSV, or image) or type a title/hint ->
 * AI scans & reads the file, predicts all fields, and fills the form automatically.
 */
export default function AdminAIFillBar({
  featureType,
  titleValue = '',
  imageUrl = '',
  currentValues = {},
  onApplyFields,
  onImageUploaded,
  onDocumentUploaded,
  uploadFolder = 'general',
  placeholder = 'Upload/drop a file (PDF, DOCX, TXT, MD, JSON, Image) or enter notes to auto-fill...',
  compact = false,
}) {
  const [promptInput, setPromptInput] = useState('')
  const [localFile, setLocalFile] = useState(null)
  const [localPreview, setLocalPreview] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [predicting, setPredicting] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [scanMeta, setScanMeta] = useState('')
  const [guidanceTip, setGuidanceTip] = useState('')
  const [error, setError] = useState('')
  const fileRef = useRef(null)

  const runPrediction = async (overrideFile = null, overrideUrl = null, overrideTitle = null) => {
    const effectiveTitle = (overrideTitle ?? (promptInput.trim() || titleValue)).trim()
    const effectiveNotes = promptInput.trim()
    const effectiveUrl = overrideUrl ?? imageUrl
    const effectiveFile = overrideFile ?? localFile

    if (!effectiveTitle && !effectiveNotes && !effectiveUrl && !effectiveFile) {
      setError('Upload a file (PDF, DOCX, TXT, JSON, or Image) or enter a title/notes first.')
      return
    }

    setPredicting(true)
    setError('')
    setStatusMessage('')
    setGuidanceTip('')

    try {
      const res = await autofillAdminForm({
        featureType,
        title: effectiveTitle,
        notes: effectiveNotes,
        imageUrl: effectiveUrl,
        file: effectiveFile,
        currentValues,
      })

      if (res?.success && res.fields) {
        onApplyFields?.(res.fields)
        if (res.fields.guidance) {
          setGuidanceTip(res.fields.guidance)
        }
        const scan = res.scanSummary
        if (scan?.fileName) {
          const charsInfo = scan.extractedChars > 0 ? ` • Read ${scan.extractedChars.toLocaleString()} chars` : ''
          setScanMeta(`Scanned ${scan.fileName}${charsInfo}`)
        }
        setStatusMessage(
          res.source === 'gemini'
            ? 'AI scanned & filled the form automatically! Review or edit any field, then save.'
            : 'Scanned & auto-filled the form! Review or edit any field, then save.',
        )
      } else {
        setError(res?.message || 'AI could not extract fields from that input.')
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'AI file scan failed.')
    } finally {
      setPredicting(false)
    }
  }

  const processSelectedFile = async (file) => {
    if (!file) return

    setLocalFile(file)
    if (localPreview) URL.revokeObjectURL(localPreview)

    const isImg = file.type?.startsWith('image/')
    setLocalPreview(isImg ? URL.createObjectURL(file) : '')
    setScanMeta(`Scanning ${file.name}...`)

    let uploadedUrl = ''
    if ((isImg && onImageUploaded) || (!isImg && onDocumentUploaded)) {
      try {
        const fd = new FormData()
        fd.append('file', file)
        fd.append('folder', uploadFolder)
        const uploaded = await uploadMedia(fd)
        if (uploaded?.media?.url) {
          uploadedUrl = uploaded.media.url
          if (isImg) {
            onImageUploaded?.(uploadedUrl, file)
          } else {
            onDocumentUploaded?.(uploadedUrl, file)
          }
        }
      } catch {
        // Still proceed with AI scanning directly from localFile
      }
    }

    await runPrediction(file, uploadedUrl || imageUrl, promptInput.trim() || titleValue)
  }

  const handleFilePicked = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    await processSelectedFile(file)
    if (fileRef.current) fileRef.current.value = ''
  }

  const handleDrop = async (e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
    const file = e.dataTransfer?.files?.[0]
    if (file) await processSelectedFile(file)
  }

  const clearLocalFile = () => {
    setLocalFile(null)
    setScanMeta('')
    if (localPreview) URL.revokeObjectURL(localPreview)
    setLocalPreview('')
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setIsDragging(true)
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`rounded-2xl border-2 transition-colors ${
        isDragging
          ? 'border-[#6C2BFF] bg-indigo-100/80 dark:bg-indigo-950/60'
          : 'border-indigo-200/80 dark:border-indigo-500/30 bg-gradient-to-br from-indigo-50/80 via-white to-violet-50/70 dark:from-indigo-950/30 dark:via-slate-900 dark:to-violet-950/20'
      } ${compact ? 'p-3.5' : 'p-4 sm:p-5'} shadow-xs space-y-3`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-[#6C2BFF] to-indigo-500 text-white flex items-center justify-center shadow-sm shadow-[#6C2BFF]/30 shrink-0">
            <Sparkles size={16} />
          </div>
          <div>
            <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white tracking-tight">
              AI File Scanner &amp; Auto-Fill
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Drop or upload a file (PDF, DOCX, TXT, MD, JSON, Photo) — AI reads it &amp; fills all fields automatically.
            </p>
          </div>
        </div>

        {(localFile || imageUrl || scanMeta) && (
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 max-w-[220px] truncate">
              <FileText size={11} className="shrink-0" />
              <span className="truncate">{scanMeta || localFile?.name || 'File ready for AI'}</span>
            </span>
            {localFile && (
              <button
                type="button"
                onClick={clearLocalFile}
                className="p-1 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                title="Clear attached AI file"
              >
                <X size={13} />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={promptInput}
          onChange={(e) => setPromptInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              runPrediction()
            }
          }}
          placeholder={titleValue ? `Using "${titleValue}" — or drop a file / add extra notes...` : placeholder}
          className="flex-1 px-3.5 py-2.5 rounded-xl border border-indigo-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#6C2BFF]/35"
        />

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <input
            ref={fileRef}
            type="file"
            accept={ACCEPTED_FILE_TYPES}
            onChange={handleFilePicked}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={predicting}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-indigo-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#6C2BFF] hover:text-[#6C2BFF] transition-colors cursor-pointer disabled:opacity-50"
            title="Upload PDF, DOCX, TXT, MD, JSON, or Image to scan and auto-fill"
          >
            <FileUp size={15} />
            <span>Upload &amp; Scan File</span>
          </button>

          <button
            type="button"
            onClick={() => runPrediction()}
            disabled={predicting}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#6C2BFF] to-indigo-600 hover:opacity-95 text-white text-xs font-extrabold shadow-md shadow-[#6C2BFF]/25 transition-all cursor-pointer disabled:opacity-50"
          >
            {predicting ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />}
            <span>{predicting ? 'Scanning...' : 'Scan & Auto-Fill'}</span>
          </button>
        </div>
      </div>

      <AnimatePresence>
        {statusMessage && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex items-start gap-2 p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-800 dark:text-emerald-300"
          >
            <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
            <div className="space-y-0.5">
              <p className="font-bold">{statusMessage}</p>
              {guidanceTip && <p className="text-[11px] opacity-90">{guidanceTip}</p>}
            </div>
          </motion.div>
        )}

        {error && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300"
          >
            <AlertCircle size={15} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
