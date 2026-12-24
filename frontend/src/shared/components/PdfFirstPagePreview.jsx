import { useEffect, useState } from 'react'
import { FileText } from 'lucide-react'
import * as pdfjsLib from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl
}

const pdfPreviewCache = new Map()

export default function PdfFirstPagePreview({ src, title = 'Certificate PDF', className = '' }) {
  const [imgSrc, setImgSrc] = useState(() => (src ? pdfPreviewCache.get(src) || '' : ''))
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!src) return
    const cached = pdfPreviewCache.get(src)
    if (cached) {
      setImgSrc(cached)
      setFailed(false)
      return
    }

    let cancelled = false
    setFailed(false)

    async function renderFirstPage() {
      try {
        const res = await fetch(src)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const buffer = await res.arrayBuffer()
        const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) })
        const pdf = await loadingTask.promise
        const page = await pdf.getPage(1)

        const baseViewport = page.getViewport({ scale: 1 })
        const targetWidth = 640
        const scale = Math.max(1, targetWidth / (baseViewport.width || targetWidth))
        const viewport = page.getViewport({ scale })

        const canvas = document.createElement('canvas')
        canvas.width = Math.round(viewport.width)
        canvas.height = Math.round(viewport.height)
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Canvas 2D context unavailable')

        await page.render({ canvasContext: ctx, viewport }).promise
        const dataUrl = canvas.toDataURL('image/jpeg', 0.88)
        pdfPreviewCache.set(src, dataUrl)
        if (!cancelled) {
          setImgSrc(dataUrl)
        }
        await pdf.destroy()
      } catch {
        if (!cancelled) {
          setFailed(true)
        }
      }
    }

    renderFirstPage()
    return () => {
      cancelled = true
    }
  }, [src])

  if (imgSrc) {
    return (
      <img
        src={imgSrc}
        alt={title}
        loading="lazy"
        className={`w-full h-full object-cover object-top ${className}`}
      />
    )
  }

  return (
    <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-slate-100 dark:bg-slate-800/90 text-slate-500 dark:text-slate-300 select-none">
      <FileText size={24} className="text-red-500/80" />
      <span className="text-[10px] font-bold uppercase tracking-wider">
        {failed ? 'PDF Document' : 'Loading PDF...'}
      </span>
    </div>
  )
}
