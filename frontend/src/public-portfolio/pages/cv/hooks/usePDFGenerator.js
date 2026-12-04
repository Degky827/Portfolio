import { useState, useCallback, useRef } from 'react'

function toRgbColor(colorValue, fallback = '') {
  if (!colorValue || typeof colorValue !== 'string') return fallback
  const trimmed = colorValue.trim()
  if (!trimmed || trimmed === 'transparent' || trimmed === 'rgba(0, 0, 0, 0)') return trimmed
  if (/^(rgba?|#)[0-9a-f(),.\s%]+$/i.test(trimmed) && !/(oklch|oklab|lab|lch|color-mix|color\()/i.test(trimmed)) {
    return trimmed
  }
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    const ctx = canvas.getContext('2d')
    if (!ctx) return fallback || trimmed
    ctx.fillStyle = '#000000'
    ctx.fillStyle = trimmed
    const resolved = ctx.fillStyle
    if (resolved && !/(oklch|oklab|lab|lch|color-mix)/i.test(resolved)) {
      return resolved
    }
    // Paint pixel and read RGBA to convert modern color spaces reliably
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
    return a < 255 ? `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})` : `rgb(${r}, ${g}, ${b})`
  } catch {
    return fallback || 'rgb(17, 24, 39)'
  }
}

const PRINT_SAFE_CV_CSS = `
  .cv-export-root { width: 900px; background: #ffffff; color: #111827; font-family: "Plus Jakarta Sans", Arial, sans-serif; }
  .cv-export-root .cv-container { max-width: 900px; margin: 0 auto; display: grid; grid-template-columns: 270px 1fr; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden; background: #ffffff; }
  .cv-export-root .cv-sidebar { background: #161d31; color: #ffffff; padding: 28px 20px; }
  .cv-export-root .cv-main { background: #ffffff; color: #111827; padding: 28px 30px; }
  .cv-export-root .cv-sidebar-heading { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #cbd5e1; margin-bottom: 10px; padding-bottom: 6px; border-bottom: 1px solid rgba(255,255,255,0.16); }
  .cv-export-root .cv-section-title { font-size: 15px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #111827; margin-bottom: 12px; padding-bottom: 6px; border-bottom: 2px solid #0284c7; display: inline-block; }
  .cv-export-root .cv-actions, .cv-export-root .no-print { display: none !important; }
`

function sanitizeClonedNodeColors(sourceRoot, cloneRoot) {
  const srcNodes = [sourceRoot, ...sourceRoot.querySelectorAll('*')]
  const cloneNodes = [cloneRoot, ...cloneRoot.querySelectorAll('*')]

  for (let i = 0; i < srcNodes.length && i < cloneNodes.length; i += 1) {
    const srcEl = srcNodes[i]
    const dstEl = cloneNodes[i]
    if (!dstEl?.style) continue
    try {
      const cs = window.getComputedStyle(srcEl)
      dstEl.style.color = toRgbColor(cs.color, '#111827')
      dstEl.style.backgroundColor = toRgbColor(cs.backgroundColor, 'transparent')
      dstEl.style.borderTopColor = toRgbColor(cs.borderTopColor, 'transparent')
      dstEl.style.borderRightColor = toRgbColor(cs.borderRightColor, 'transparent')
      dstEl.style.borderBottomColor = toRgbColor(cs.borderBottomColor, 'transparent')
      dstEl.style.borderLeftColor = toRgbColor(cs.borderLeftColor, 'transparent')
      if (cs.backgroundImage && /(oklch|oklab|color-mix)/i.test(cs.backgroundImage)) {
        dstEl.style.backgroundImage = 'none'
      }
      if (cs.boxShadow && /(oklch|oklab|color-mix)/i.test(cs.boxShadow)) {
        dstEl.style.boxShadow = 'none'
      }
    } catch {
      // keep existing inline styles
    }
  }
}

function generateTextFallbackPDF(jsPDF, element, filename) {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' })
  const marginX = 42
  const pageWidth = pdf.internal.pageSize.getWidth()
  const pageHeight = pdf.internal.pageSize.getHeight()
  const maxWidth = pageWidth - marginX * 2
  let y = 48

  const rawText = String(element.innerText || element.textContent || 'Curriculum Vitae')
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(16)
  const heading = lines[0] || filename.replace(/_/g, ' ')
  pdf.text(heading, marginX, y)
  y += 24

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(10.5)

  for (const line of lines.slice(1)) {
    const wrapped = pdf.splitTextToSize(line, maxWidth)
    for (const chunk of wrapped) {
      if (y > pageHeight - 42) {
        pdf.addPage()
        y = 48
      }
      pdf.text(chunk, marginX, y)
      y += 14
    }
    y += 2
  }

  pdf.save(`${filename}.pdf`)
}

export default function usePDFGenerator() {
  const [generating, setGenerating] = useState(false)
  const busyRef = useRef(false)

  const generatePDF = useCallback(async (element, filename = 'cv') => {
    if (!element || busyRef.current) return

    busyRef.current = true
    setGenerating(true)

    let wrapper = null
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf'),
      ])

      try {
        wrapper = document.createElement('div')
        wrapper.className = 'cv-export-root'
        wrapper.style.position = 'fixed'
        wrapper.style.left = '-100000px'
        wrapper.style.top = '0'
        wrapper.style.width = '900px'
        wrapper.style.background = '#ffffff'
        wrapper.style.zIndex = '-1'

        const styleEl = document.createElement('style')
        styleEl.textContent = PRINT_SAFE_CV_CSS
        wrapper.appendChild(styleEl)

        const clone = element.cloneNode(true)
        sanitizeClonedNodeColors(element, clone)
        wrapper.appendChild(clone)
        document.body.appendChild(wrapper)

        const imgs = Array.from(clone.querySelectorAll('img'))
        await Promise.all(imgs.map((img) => {
          if (img.complete) return Promise.resolve()
          return new Promise((resolve) => {
            img.onload = resolve
            img.onerror = resolve
          })
        }))

        const canvas = await html2canvas(clone, {
          scale: 2,
          useCORS: true,
          allowTaint: false,
          backgroundColor: '#ffffff',
          logging: false,
          onclone: (clonedDoc) => {
            // Remove stylesheets using Tailwind v4 oklch/oklab/color-mix so html2canvas never throws
            for (const sheet of Array.from(clonedDoc.querySelectorAll('style, link[rel="stylesheet"]'))) {
              const text = sheet.textContent || ''
              if (sheet.tagName === 'LINK' || /(oklch|oklab|color-mix|@layer)/i.test(text)) {
                sheet.remove()
              }
            }
            const safeStyle = clonedDoc.createElement('style')
            safeStyle.textContent = PRINT_SAFE_CV_CSS
            clonedDoc.head.appendChild(safeStyle)
          },
        })

        const imgData = canvas.toDataURL('image/png')
        const imgWidth = canvas.width
        const imgHeight = canvas.height

        const pdfWidth = 595.28
        const pdfHeight = 841.89
        const scale = pdfWidth / imgWidth
        const scaledHeight = imgHeight * scale

        const pdf = new jsPDF({
          orientation: 'portrait',
          unit: 'pt',
          format: 'a4',
        })

        if (scaledHeight <= pdfHeight) {
          pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, scaledHeight)
        } else {
          const pageContentHeight = pdfHeight / scale
          let yOffset = 0
          let pageIndex = 0

          while (yOffset < imgHeight) {
            if (pageIndex > 0) pdf.addPage()

            const pageCanvas = document.createElement('canvas')
            pageCanvas.width = imgWidth
            pageCanvas.height = Math.min(pageContentHeight, imgHeight - yOffset)
            const ctx = pageCanvas.getContext('2d')
            ctx.drawImage(canvas, 0, yOffset, imgWidth, pageCanvas.height, 0, 0, imgWidth, pageCanvas.height)

            const pageImgData = pageCanvas.toDataURL('image/png')
            const pageImgHeight = pageCanvas.height * scale
            pdf.addImage(pageImgData, 'PNG', 0, 0, pdfWidth, pageImgHeight)

            yOffset += pageContentHeight
            pageIndex += 1
          }
        }

        pdf.save(`${filename}.pdf`)
      } catch (canvasErr) {
        console.warn('[PDF] Canvas render fallback to vector PDF:', canvasErr?.message || canvasErr)
        generateTextFallbackPDF(jsPDF, element, filename)
      }
    } catch (err) {
      console.error('[PDF] Generation failed:', err)
      alert('PDF generation failed. Please try again or use the Print button.')
    } finally {
      if (wrapper && wrapper.parentNode) {
        wrapper.parentNode.removeChild(wrapper)
      }
      busyRef.current = false
      setGenerating(false)
    }
  }, [])

  return { generating, generatePDF }
}
