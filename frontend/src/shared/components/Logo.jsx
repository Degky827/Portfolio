import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { X } from 'lucide-react'
import { getMediaUrl } from '../services/api'

export default function Logo({ settings, showText = true, linkTo = '/', onNavClick, className = '', textColor }) {
  const [imgError, setImgError] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)

  const brandName = settings?.brandName || 'Desalegn Kasaye'
  const logoText = settings?.logoText || settings?.logoAlt || 'DK'
  const logoImage = settings?.logoImage || settings?.logo || ''
  const logoSvg = settings?.logoSvg || ''
  const logoEnabled = settings?.logoEnabled !== false
  const logoWidth = settings?.logoWidth || 38
  const logoHeight = settings?.logoHeight || 38
  const logoBorderRadius = settings?.logoBorderRadius ?? 10
  const logoBgColor = settings?.logoBgColor || 'transparent'
  const logoPosition = settings?.logoPosition || 'left'

  useEffect(() => {
    setImgError(false)
  }, [logoImage, logoSvg])

  useEffect(() => {
    if (!previewOpen) return undefined
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setPreviewOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [previewOpen])

  const handleTextClick = (e) => {
    if (onNavClick) {
      onNavClick(e)
    }
  }

  const handleLogoIconClick = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setPreviewOpen(true)
  }

  if (!logoEnabled) return null

  const iconStyle = {
    width: logoWidth + 'px',
    height: logoHeight + 'px',
    borderRadius: logoBorderRadius + 'px',
    backgroundColor: logoBgColor,
  }

  const displayBrandName =
    brandName === 'DESALEGN' || brandName === 'DK' ? 'Desalegn Kasaye' : (brandName || logoText)

  const logoVisual = (
    <button
      type="button"
      onClick={handleLogoIconClick}
      aria-label={`View ${displayBrandName} logo`}
      title="View full photo / logo"
      className="overflow-hidden flex items-center justify-center transition-all duration-200 shrink-0 cursor-pointer hover:scale-105 focus:outline-none focus:ring-2 focus:ring-sky-500/60"
      style={iconStyle}
    >
      {logoImage && !imgError ? (
        <img
          src={getMediaUrl(logoImage)}
          alt={logoText || brandName}
          className="w-full h-full object-contain"
          onError={() => setImgError(true)}
        />
      ) : logoSvg ? (
        <div
          className="w-full h-full flex items-center justify-center"
          dangerouslySetInnerHTML={{ __html: logoSvg }}
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center rounded-xl bg-slate-900 border border-slate-700/80 text-[#0ea5e9] font-mono font-black text-xs sm:text-sm tracking-tight shadow-md select-none">
          &lt;/&gt;
        </div>
      )}
    </button>
  )

  const brandTextNode = showText ? (
    linkTo ? (
      <motion.a
        href={linkTo}
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.98 }}
        onClick={handleTextClick}
        className={`cursor-pointer font-extrabold text-base sm:text-lg tracking-tight flex items-center gap-1 select-none ${textColor ? '' : 'text-slate-900 dark:text-white'}`}
        style={textColor ? { color: textColor } : undefined}
      >
        {displayBrandName}
      </motion.a>
    ) : (
      <span
        className={`font-extrabold text-base sm:text-lg tracking-tight flex items-center gap-1 select-none ${textColor ? '' : 'text-slate-900 dark:text-white'}`}
        style={textColor ? { color: textColor } : undefined}
      >
        {displayBrandName}
      </span>
    )
  ) : null

  const modalPortal =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {previewOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setPreviewOpen(false)}
                role="dialog"
                aria-modal="true"
                aria-label={`${displayBrandName} logo preview`}
                className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4"
              >
                <motion.div
                  initial={{ scale: 0.92, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.92, opacity: 0 }}
                  transition={{ type: 'spring', damping: 24, stiffness: 280 }}
                  onClick={(e) => e.stopPropagation()}
                  className="relative max-w-2xl w-full flex flex-col items-center justify-center bg-slate-900/95 border border-slate-700/80 rounded-3xl p-5 sm:p-6 shadow-2xl"
                >
                  <button
                    type="button"
                    onClick={() => setPreviewOpen(false)}
                    aria-label="Close logo preview"
                    className="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <X size={18} />
                  </button>

                  {logoImage && !imgError ? (
                    <img
                      src={getMediaUrl(logoImage)}
                      alt={displayBrandName}
                      className="max-w-full max-h-[75vh] w-auto h-auto object-contain rounded-2xl shadow-xl"
                    />
                  ) : logoSvg ? (
                    <div
                      className="w-40 h-40 sm:w-52 sm:h-52 flex items-center justify-center"
                      dangerouslySetInnerHTML={{ __html: logoSvg }}
                    />
                  ) : (
                    <div className="w-36 h-36 sm:w-44 sm:h-44 flex items-center justify-center rounded-3xl bg-slate-950 border border-slate-700 text-[#0ea5e9] font-mono font-black text-4xl sm:text-5xl shadow-xl">
                      &lt;/&gt;
                    </div>
                  )}

                  <p className="mt-4 text-sm sm:text-base font-bold text-white tracking-tight text-center">
                    {displayBrandName}
                  </p>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )
      : null

  return (
    <>
      <div className={`flex items-center gap-2.5 sm:gap-3 ${className}`} style={{ justifyContent: logoPosition }}>
        {logoVisual}
        {brandTextNode}
      </div>
      {modalPortal}
    </>
  )
}
