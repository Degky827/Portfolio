import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { getMediaUrl } from '../services/api'

export default function Logo({ settings, showText = true, linkTo = '/', onNavClick, className = '', textColor }) {
  const [imgError, setImgError] = useState(false)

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

  const handleClick = (e) => {
    if (onNavClick) {
      onNavClick(e)
    }
  }

  if (!logoEnabled) return null

  const iconStyle = {
    width: logoWidth + 'px',
    height: logoHeight + 'px',
    borderRadius: logoBorderRadius + 'px',
    backgroundColor: logoBgColor,
  }

  // Initial monogram badge
  const initialLetters = (brandName || 'DK')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || 'DK'

  const content = (
    <div className={`flex items-center gap-2.5 sm:gap-3 ${className}`} style={{ justifyContent: logoPosition }}>
      <div
        className="overflow-hidden flex items-center justify-center transition-all duration-200 shrink-0"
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
          <div className="w-full h-full flex items-center justify-center rounded-xl bg-slate-900 border border-slate-700/80 text-[#0ea5e9] font-mono font-black text-xs sm:text-sm tracking-tight shadow-md select-none hover:scale-105 transition-transform">
            &lt;/&gt;
          </div>
        )}
      </div>

      {showText && (
        <span
          className={`font-extrabold text-base sm:text-lg tracking-tight flex items-center gap-1 select-none ${textColor ? '' : 'text-slate-900 dark:text-white'}`}
          style={textColor ? { color: textColor } : undefined}
        >
          {brandName === 'DESALEGN' || brandName === 'DK' ? 'Desalegn Kasaye' : (brandName || logoText)}
        </span>
      )}
    </div>
  )

  if (linkTo) {
    return (
      <motion.a
        href={linkTo}
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.98 }}
        onClick={handleClick}
        className="cursor-pointer"
      >
        {content}
      </motion.a>
    )
  }

  return content
}
