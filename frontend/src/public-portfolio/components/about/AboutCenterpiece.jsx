import { memo, useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import FormattedText from '../../../shared/components/FormattedText'
import { getMediaUrl } from '../../../shared/services/api'

const FALLBACK_PHOTO = '/desalegn-editor.jpg'

function AboutCenterpiece({
  photoUrl,
  photoFit = 'cover',
  photoPosition = 'center',
  name,
  badge,
  showBottomBadge = true,
  isInView = true,
}) {
  const resolvedPhoto = getMediaUrl(photoUrl) || FALLBACK_PHOTO
  const [imgSrc, setImgSrc] = useState(resolvedPhoto)

  useEffect(() => {
    setImgSrc(resolvedPhoto)
  }, [resolvedPhoto])

  return (
    <div
      className="relative flex flex-col items-center justify-center"
    >
      {/* ── Floor Ripple Glow (Solid, No Gradients) ── */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] pointer-events-none z-0">
        <motion.div
          animate={
            isInView
              ? {
                  scale: [0.1, 2.0, 5.0],
                  opacity: [0.4, 0.15, 0],
                }
              : {}
          }
          transition={{
            duration: 2.6,
            delay: 0.35,
            ease: 'easeOut',
          }}
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[300px] h-[300px] rounded-full bg-slate-700/20 blur-3xl"
        />

        {/* Continuous gentle ambient ripple pulse */}
        <motion.div
          animate={{
            scale: [1, 1.4, 1.8],
            opacity: [0.35, 0.15, 0],
          }}
          transition={{
            duration: 3.5,
            repeat: Infinity,
            ease: 'easeOut',
            delay: 2.8,
          }}
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[300px] h-[300px] rounded-full border border-slate-500/40"
        />
      </div>

      {/* ── 3D FLOOR PEDESTAL (Solid, No Gradients) ── */}
      <div
        className="absolute -bottom-8 w-full flex items-center justify-center pointer-events-none z-0"
        style={{ transformStyle: 'preserve-3d' }}
      >
        {/* Tier 1: Ground Base Shadow Disc */}
        <div
          className="w-[90%] max-w-[360px] h-14 rounded-[100%] bg-slate-900/40 dark:bg-black/60 blur-md"
          style={{ transform: 'rotateX(72deg) translateZ(-25px)' }}
        />

        {/* Tier 2: Outer 3D Ring (Solid Color) */}
        <div
          className="absolute w-[86%] max-w-[340px] h-12 rounded-[100%] border-2 border-slate-400 dark:border-slate-600 bg-slate-300 dark:bg-slate-800 shadow-lg"
          style={{ transform: 'rotateX(72deg) translateZ(-10px)' }}
        />

        {/* Tier 3: Inner Podium Surface (Solid Color) */}
        <div
          className="absolute w-[76%] max-w-[300px] h-10 rounded-[100%] border border-slate-300 dark:border-slate-500 bg-slate-200 dark:bg-slate-700 shadow-md"
          style={{ transform: 'rotateX(72deg) translateZ(0px)' }}
        />
      </div>

      {/* ── 3D CENTRAL HERO PORTRAIT CARD ── */}
      <motion.div
        initial={{ opacity: 0, scale: 0.85, y: 28 }}
        animate={
          isInView
            ? {
                opacity: 1,
                scale: 1,
                y: 0,
              }
            : { opacity: 0, scale: 0.85, y: 28 }
        }
        transition={{
          duration: 0.75,
          delay: 0.1,
          ease: [0.16, 1, 0.3, 1],
        }}
        whileHover={{
          scale: 1.03,
          y: -8,
          transition: { duration: 0.3 },
        }}
        className="relative z-10 flex flex-col items-center justify-center group cursor-pointer"
      >
        {/* Portrait Frame Container (Full Length Card) */}
        <div
          className="relative w-[300px] sm:w-[340px] md:w-[370px] h-[450px] sm:h-[510px] md:h-[550px] rounded-[32px] overflow-hidden
            bg-slate-950
            border-2 border-slate-300 dark:border-slate-700
            shadow-2xl
            transition-all duration-300"
        >
          {/* Portrait Image */}
          <div className="w-full h-full">
            <img
              src={imgSrc}
              alt={name || 'Desalegn Kasaye - Fullstack and Flutter Developer, Bahirdar'}
              onError={() => {
                if (imgSrc !== FALLBACK_PHOTO) {
                  setImgSrc(FALLBACK_PHOTO)
                }
              }}
              className={`w-full h-full ${
                photoFit === 'contain' ? 'object-contain' : 'object-cover'
              } ${
                photoPosition === 'center' ? 'object-center' : 'object-top'
              } select-none transition-transform duration-500 group-hover:scale-[1.03]`}
            />
          </div>

          {/* Floating Identity Badge (Solid High-Contrast Background & Clear Text) */}
          {showBottomBadge && (
            <div
              className="absolute bottom-3 left-3 right-3 sm:bottom-4 sm:left-4 sm:right-4 py-2 px-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 shadow-xl flex flex-col items-center justify-center text-center transition-all duration-300 group-hover:translate-y-[-2px] z-30"
            >
              <div className="flex items-center gap-1.5 mb-0.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white tracking-tight">
                  <FormattedText text={name || 'Desalegn Kasaye'} />
                </h4>
              </div>
              {(badge || 'Fullstack and Flutter Developer, Bahirdar') && (
                <p className="text-[10px] sm:text-[11px] font-bold text-slate-700 dark:text-slate-200 tracking-tight leading-snug">
                  <FormattedText text={badge || 'Fullstack and Flutter Developer, Bahirdar'} />
                </p>
              )}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  )
}

export default memo(AboutCenterpiece)
