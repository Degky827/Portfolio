import { useEffect, memo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useLocation } from 'react-router-dom'
import { useIntro } from './IntroContext'
import { useSiteSettings } from '../../shared/context/SiteSettingsContext'

function isPrivateRoute(pathname) {
  return ['/login', '/admin', '/workspace'].some((route) => (
    pathname === route || pathname.startsWith(`${route}/`)
  ))
}

function IntroSystem() {
  const { introComplete, isPlaying, playIntro, skipIntro, markComplete } = useIntro()
  const { settings } = useSiteSettings()
  const { pathname } = useLocation()
  const isHome = pathname === '/' || pathname === '' || pathname === '/home'
  const isPrivate = isPrivateRoute(pathname)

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
  const brandName = settings?.brandName || 'Desalegn Kasaye'
  const subtitle = settings?.professionalBadge || 'Full-Stack Developer & Network Designer'
  const initial = brandName.trim().charAt(0).toUpperCase() || 'D'

  return (
    <AnimatePresence>
      {showSplash && (
        <motion.div
          key="portfolio-splash"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.02, pointerEvents: 'none' }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[9999] flex flex-col items-center justify-center px-6 select-none overflow-hidden"
          style={{
            background: 'radial-gradient(circle at 50% 42%, #172542 0%, #0f172a 55%, #090e1a 100%)',
          }}
          aria-label="Welcome splash screen"
        >
          {/* Ambient sky-blue glow */}
          <motion.div
            initial={{ opacity: 0.2, scale: 0.85 }}
            animate={{ opacity: 0.45, scale: 1.08 }}
            transition={{ duration: 1.4, ease: 'easeOut' }}
            className="pointer-events-none absolute w-72 h-72 sm:w-96 sm:h-96 rounded-full blur-[110px]"
            style={{ background: 'rgba(14, 165, 233, 0.28)' }}
          />

          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 flex flex-col items-center text-center"
          >
            {/* Brand Emblem (matches pre-React boot emblem seamlessly) */}
            <div
              className="w-16 h-16 sm:w-18 sm:h-18 rounded-[18px] flex items-center justify-center text-white text-2xl sm:text-3xl font-extrabold mb-5"
              style={{
                background: 'linear-gradient(135deg, #0284c7 0%, #0ea5e9 100%)',
                boxShadow: '0 14px 36px rgba(2, 132, 199, 0.38)',
              }}
            >
              {initial}
            </div>

            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              {brandName}
            </h1>
            <p className="text-xs sm:text-sm text-sky-300/85 font-medium tracking-wide mt-1.5">
              {subtitle}
            </p>

            {/* Smooth progress bar */}
            <div className="mt-6 w-44 sm:w-52 h-1 rounded-full bg-slate-800/90 overflow-hidden">
              <motion.div
                initial={{ width: '0%' }}
                animate={{ width: '100%' }}
                transition={{ duration: 1.35, ease: [0.22, 1, 0.36, 1] }}
                className="h-full rounded-full"
                style={{ background: 'linear-gradient(90deg, #0284c7, #38bdf8)' }}
              />
            </div>
          </motion.div>

          <button
            type="button"
            onClick={skipIntro}
            className="fixed bottom-6 right-6 px-3.5 py-1.5 rounded-full text-xs font-semibold text-slate-300 hover:text-white border border-slate-700/80 hover:border-sky-500/60 bg-slate-900/60 backdrop-blur-md transition-colors cursor-pointer"
          >
            Skip →
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export default memo(IntroSystem)
