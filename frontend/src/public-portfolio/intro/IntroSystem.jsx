import { useEffect, useState, memo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useLocation } from 'react-router-dom'
import { useIntro, WATER_PHASE_MS, BRAND_PHASE_MS } from './IntroContext'
import { useSiteSettings } from '../../shared/context/SiteSettingsContext'
import { getAboutContent } from '../../shared/services/aboutService'
import { getMediaUrl } from '../../shared/services/api'
import WaterRiver3DStage from './WaterRiver3DStage'

const DEFAULT_SPLASH_ROLE = 'Fullstack and Flutter Developer'
const FALLBACK_AVATAR = '/desalegn-editor.jpg'

function isPrivateRoute(pathname) {
  return ['/login', '/admin', '/workspace'].some((route) => (
    pathname === route || pathname.startsWith(`${route}/`)
  ))
}

function getSplashSubtitle(rawBadge) {
  if (!rawBadge || typeof rawBadge !== 'string') return DEFAULT_SPLASH_ROLE
  const trimmed = rawBadge.trim()
  if (!trimmed || /network\s*designer/i.test(trimmed)) {
    return DEFAULT_SPLASH_ROLE
  }
  return trimmed
}

function IntroSystem() {
  const { introComplete, isPlaying, startedAtMs, playIntro, skipIntro, markComplete } = useIntro()
  const { settings } = useSiteSettings()
  const { pathname } = useLocation()
  const isHome = pathname === '/' || pathname === '' || pathname === '/home'
  const isPrivate = isPrivateRoute(pathname)

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches

  const [brandVisible, setBrandVisible] = useState(() => Boolean(prefersReducedMotion))
  const [aboutImage, setAboutImage] = useState('')
  const [avatarFailed, setAvatarFailed] = useState(false)

  useEffect(() => {
    if (introComplete) return
    if (isPrivate || !isHome) {
      markComplete()
      return
    }
    if (!isPlaying) {
      playIntro()
    }
  }, [pathname, introComplete, isPlaying, isHome, isPrivate, playIntro, markComplete])

  const showSplash = isHome && !isPrivate && !introComplete

  useEffect(() => {
    if (!showSplash) return undefined
    let cancelled = false
    getAboutContent()
      .then((res) => {
        if (!cancelled && res?.content?.profileImage) {
          setAboutImage(res.content.profileImage)
          setAvatarFailed(false)
        }
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [showSplash])

  useEffect(() => {
    if (!showSplash) return undefined
    if (prefersReducedMotion) {
      setBrandVisible(true)
      return undefined
    }
    setBrandVisible(false)
    const timer = setTimeout(() => {
      setBrandVisible(true)
    }, WATER_PHASE_MS)
    return () => clearTimeout(timer)
  }, [showSplash, prefersReducedMotion])

  const brandName = settings?.brandName || 'Desalegn Kasaye'
  const nameParts = brandName.trim().split(/\s+/)
  const firstName = nameParts.length > 1 ? nameParts.slice(0, -1).join(' ') : brandName
  const lastName = nameParts.length > 1 ? nameParts[nameParts.length - 1] : ''
  const subtitle = getSplashSubtitle(settings?.professionalBadge)
  const totalSplashMs = WATER_PHASE_MS + BRAND_PHASE_MS
  const resolvedAvatar = avatarFailed
    ? FALLBACK_AVATAR
    : (getMediaUrl(aboutImage) || getMediaUrl(settings?.logoImage) || FALLBACK_AVATAR)

  return (
    <AnimatePresence>
      {showSplash && (
        <motion.div
          key="portfolio-splash"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.02, pointerEvents: 'none' }}
          transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[9999] flex flex-col items-center justify-center px-6 select-none overflow-hidden"
          style={{
            background: 'radial-gradient(circle at 50% 42%, #0d1d3a 0%, #071024 58%, #030712 100%)',
          }}
          aria-label="Welcome splash screen"
        >
          {/* Ambient sky-blue glow */}
          <motion.div
            initial={{ opacity: 0.2, scale: 0.85 }}
            animate={{ opacity: 0.48, scale: 1.08 }}
            transition={{ duration: 2.2, ease: 'easeOut' }}
            className="pointer-events-none absolute w-72 h-72 sm:w-96 sm:h-96 rounded-full blur-[110px]"
            style={{ background: 'rgba(14, 165, 233, 0.28)' }}
          />

          {/* Step 1-4 (3D): Sky drop -> radial crown dispersion -> combining rivers -> framing wave crest */}
          {!prefersReducedMotion && !introComplete && (
            <WaterRiver3DStage durationMs={totalSplashMs} startedAtMs={startedAtMs} />
          )}

          {/* Stage 4: Profile Splash emerging inside the glowing water crest with slow progress */}
          {brandVisible && (
            <motion.div
              key="brand-splash-card"
              initial={{ opacity: 0, y: 18, scale: 0.88 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 flex flex-col items-center text-center"
            >
              {/* About Portrait Profile Avatar inside glowing water ring */}
              <div
                className="w-24 h-24 sm:w-28 sm:h-28 rounded-full p-[3px] mb-5 overflow-hidden ring-4 ring-sky-400/25"
                style={{
                  background: 'linear-gradient(135deg, #38bdf8 0%, #bae6fd 50%, #0284c7 100%)',
                  boxShadow: '0 0 38px rgba(56, 189, 248, 0.65)',
                }}
              >
                <img
                  src={resolvedAvatar}
                  alt={brandName}
                  onError={() => setAvatarFailed(true)}
                  className="w-full h-full rounded-full object-cover object-top bg-slate-900"
                />
              </div>

              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white drop-shadow-[0_2px_12px_rgba(2,132,199,0.5)]">
                {firstName}
                {lastName ? (
                  <>
                    {' '}
                    <span className="text-sky-400">{lastName}</span>
                  </>
                ) : null}
              </h1>
              <p className="text-xs sm:text-sm text-sky-200/90 font-medium tracking-wide mt-1.5">
                {subtitle}
              </p>

              {/* Slow smooth profile progress bar */}
              <div className="mt-6 w-48 sm:w-56 h-1.5 rounded-full bg-slate-900/90 border border-sky-500/25 overflow-hidden">
                <motion.div
                  initial={{ width: '0%' }}
                  animate={{ width: '100%' }}
                  transition={{ duration: (BRAND_PHASE_MS - 250) / 1000, ease: 'linear' }}
                  className="h-full rounded-full"
                  style={{ background: 'linear-gradient(90deg, #0284c7, #38bdf8, #bae6fd)' }}
                />
              </div>
            </motion.div>
          )}

          <button
            type="button"
            onClick={skipIntro}
            className="fixed bottom-6 right-6 z-20 px-3.5 py-1.5 rounded-full text-xs font-semibold text-slate-300 hover:text-white border border-slate-700/80 hover:border-sky-500/60 bg-slate-900/60 backdrop-blur-md transition-colors cursor-pointer"
          >
            Skip →
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export default memo(IntroSystem)
