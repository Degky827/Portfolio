import { useCallback, useEffect, memo } from 'react'
import { useNavigate } from 'react-router-dom'
import { getOptimizedVideoUrl } from '../../../shared/services/api'
import { motion } from 'framer-motion'
import {
  Briefcase, Send, ArrowRight, ArrowLeft, Code, Eye,
  Layers, Sparkles, MessageSquare, ExternalLink, Globe, Star,
} from 'lucide-react'
import { useSiteSettings } from '../../../shared/context/SiteSettingsContext'
import WebGLErrorBoundary from '../../../shared/components/WebGLErrorBoundary'
import HeroDesktopScene from '../../components/3d/HeroDesktopScene'
import FloatingCubesBackdrop from '../../components/ui/Floating3DCubes'

const ICON_MAP = {
  Briefcase, Send, ArrowRight, ArrowLeft, Code, Eye,
  Layers, Sparkles, MessageSquare, ExternalLink, Globe, Star,
}

const fadeIn = (delay = 0) => ({
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  transition: { duration: 0.5, delay },
})

function Hero({ content }) {
  const { settings } = useSiteSettings()
  const navigate = useNavigate()

  const heroData = content?.hero || {}
  const profileData = {
    name: heroData.fullName || 'Desalegn Kasaye',
    badge: heroData.professionalBadge || 'Fullstack & Flutter Developer',
    socialLinks: settings?.socialLinks || {},
  }

  const leftBtn = heroData.leftButton || {
    text: 'View Work',
    subtitle: 'Portfolio',
    link: '#projects',
    icon: 'Briefcase',
    visible: true,
  }

  const rightBtn = heroData.rightButton || {
    text: 'Contact Me',
    subtitle: 'Get In Touch',
    link: '#contact',
    icon: 'Send',
    visible: true,
  }

  const LeftIcon = ICON_MAP[leftBtn.icon] || Briefcase
  const RightIcon = ICON_MAP[rightBtn.icon] || Send

  const handleButtonClick = useCallback((link, fallbackRoute) => {
    if (!link) {
      if (fallbackRoute) navigate(fallbackRoute)
      return
    }
    if (link.startsWith('http://') || link.startsWith('https://')) {
      window.open(link, '_blank', 'noopener,noreferrer')
      return
    }
    if (link.startsWith('#')) {
      const targetId = link.slice(1)
      const el = document.getElementById(targetId)
      if (el) {
        const top = el.getBoundingClientRect().top + window.scrollY - 75
        window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
      } else if (fallbackRoute) {
        navigate(fallbackRoute)
      }
      return
    }
    navigate(link)
  }, [navigate])

  const scrollToAbout = useCallback(() => {
    navigate('/about')
  }, [navigate])

  const scrollToWork = useCallback(() => {
    handleButtonClick(leftBtn.link || '#projects', '/projects')
  }, [handleButtonClick, leftBtn.link])

  const scrollToContact = useCallback(() => {
    handleButtonClick(rightBtn.link || '#contact', '/contact')
  }, [handleButtonClick, rightBtn.link])

  useEffect(() => {
    const mode = heroData.monitorScreen?.mode
    const rawUrl = heroData.monitorScreen?.videoUrl
    if (mode !== 'video' || !rawUrl) return
    const url = getOptimizedVideoUrl(rawUrl)
    if (!url) return

    const link = document.createElement('link')
    link.rel = 'preload'
    link.as = 'video'
    link.href = url
    link.crossOrigin = 'anonymous'
    document.head.appendChild(link)

    return () => {
      if (link.parentNode) link.parentNode.removeChild(link)
    }
  }, [heroData.monitorScreen?.mode, heroData.monitorScreen?.videoUrl])

  return (
    <section
      id="home"
      className="w-full min-h-[calc(100dvh-4rem)] lg:min-h-[calc(100vh-5rem)] lg:h-[calc(100vh-5rem)] bg-white dark:bg-[#1a1a2e] text-slate-900 dark:text-white transition-colors duration-300 relative select-none flex flex-col justify-between overflow-hidden"
      aria-label="Hero section"
    >
      <FloatingCubesBackdrop />
      {/* ── True 3D Home Scene: 3D Workstation, 3D Extruded Title & 3D Background Curves ── */}
      <div className="relative lg:absolute lg:inset-0 z-10 w-full h-[56dvh] min-h-[340px] sm:h-[62dvh] sm:min-h-[420px] lg:h-full">
        <WebGLErrorBoundary fallback={
          <div className="w-full h-full flex flex-col items-center justify-center text-center px-4">
            <h1 className="text-4xl sm:text-6xl font-black text-slate-900 dark:text-white mb-4 tracking-tight">
              {profileData.name}
            </h1>
            <p className="text-sm sm:text-lg text-slate-600 dark:text-slate-400 font-mono uppercase tracking-widest">
              {profileData.badge}
            </p>
          </div>
        }>
          <HeroDesktopScene
            className="w-full h-full"
            profileData={profileData}
            scene3D={content?.scene3D}
            monitorScreen={heroData.monitorScreen}
          />
        </WebGLErrorBoundary>
      </div>

      {/* ── Mobile & Tablet Clear Dual Action Buttons (Always visible with full labels below 3D monitor) ── */}
      {(leftBtn.visible !== false || rightBtn.visible !== false) && (
        <div className="lg:hidden relative z-20 w-full px-4 pb-6 pt-2 flex flex-wrap items-center justify-center gap-3 sm:gap-4 pointer-events-auto">
          {leftBtn.visible !== false && (
            <motion.button
              onClick={scrollToWork}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.2 }}
              whileTap={{ scale: 0.96 }}
              className="group flex-1 min-w-[148px] max-w-[230px] flex items-center justify-between gap-2.5 px-3.5 py-3 rounded-2xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl border border-slate-200 dark:border-white/15 text-slate-900 dark:text-white shadow-lg cursor-pointer"
              aria-label={leftBtn.text || 'View Work and Projects'}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 shrink-0 rounded-xl bg-gradient-to-tr from-[#0284c7] to-[#0ea5e9] text-white flex items-center justify-center shadow-md shadow-[#0284c7]/30">
                  <LeftIcon size={17} />
                </div>
                <div className="text-left min-w-0">
                  <span className="block text-[9px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                    {leftBtn.subtitle || 'Portfolio'}
                  </span>
                  <span className="block text-xs sm:text-sm font-extrabold tracking-tight truncate">
                    {leftBtn.text || 'View Work'}
                  </span>
                </div>
              </div>
              <div className="w-6 h-6 shrink-0 rounded-lg bg-slate-100 dark:bg-white/10 flex items-center justify-center text-slate-600 dark:text-slate-300">
                <ArrowRight size={13} />
              </div>
            </motion.button>
          )}

          {rightBtn.visible !== false && (
            <motion.button
              onClick={scrollToContact}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.3 }}
              whileTap={{ scale: 0.96 }}
              className="group flex-1 min-w-[148px] max-w-[230px] flex items-center justify-between gap-2.5 px-3.5 py-3 rounded-2xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl border border-slate-200 dark:border-white/15 text-slate-900 dark:text-white shadow-lg cursor-pointer"
              aria-label={rightBtn.text || 'Contact Desalegn'}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 shrink-0 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 text-white flex items-center justify-center shadow-md shadow-emerald-500/30">
                  <RightIcon size={17} />
                </div>
                <div className="text-left min-w-0">
                  <span className="block text-[9px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                    {rightBtn.subtitle || 'Get In Touch'}
                  </span>
                  <span className="block text-xs sm:text-sm font-extrabold tracking-tight truncate">
                    {rightBtn.text || 'Contact Me'}
                  </span>
                </div>
              </div>
              <div className="w-6 h-6 shrink-0 rounded-lg bg-slate-100 dark:bg-white/10 flex items-center justify-center text-slate-600 dark:text-slate-300">
                <ArrowRight size={13} />
              </div>
            </motion.button>
          )}
        </div>
      )}

      {/* ── Zone 2 (Desktop lg+): 3D Side Action Buttons Flanking Workstation ── */}
      {/* Left 3D Button: Work / Projects */}
      {leftBtn.visible !== false && (
        <div className="hidden lg:block absolute left-6 xl:left-14 top-[54%] -translate-y-1/2 z-20 pointer-events-auto">
          <motion.button
            onClick={scrollToWork}
            initial={{ opacity: 0, x: -40 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.7, delay: 0.4, type: 'spring', stiffness: 200, damping: 20 }}
            whileHover={{ scale: 1.06, x: 3, rotateY: 5 }}
            whileTap={{ scale: 0.95 }}
            className="group relative flex items-center gap-3 px-4 xl:px-5 py-3.5 rounded-2xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border border-slate-200/90 dark:border-white/10 text-slate-900 dark:text-white cursor-pointer select-none transition-all duration-300"
            style={{
              boxShadow: `
                0 14px 30px rgba(0, 0, 0, 0.15),
                0 4px 10px rgba(0, 0, 0, 0.05),
                inset 0 1px 1px rgba(255, 255, 255, 0.5)
              `,
            }}
            title={leftBtn.text || 'Explore Work & Projects'}
            aria-label={leftBtn.text || 'View Work and Projects'}
          >
            {/* 3D Icon Block */}
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#0284c7] to-[#0ea5e9] text-white flex items-center justify-center shadow-md shadow-[#0284c7]/30 group-hover:rotate-[-6deg] transition-transform">
              <LeftIcon size={18} />
            </div>

            <div className="text-left">
              <span className="block text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {leftBtn.subtitle || 'Portfolio'}
              </span>
              <span className="block text-sm font-extrabold tracking-tight group-hover:text-[#0284c7] dark:group-hover:text-[#38bdf8] transition-colors">
                {leftBtn.text || 'View Work'}
              </span>
            </div>

            <div className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-white/10 flex items-center justify-center text-slate-600 dark:text-slate-300 group-hover:translate-x-0.5 transition-transform">
              <ArrowRight size={13} />
            </div>
          </motion.button>
        </div>
      )}

      {/* Right 3D Button: Contact */}
      {rightBtn.visible !== false && (
        <div className="hidden lg:block absolute right-6 xl:right-14 top-[54%] -translate-y-1/2 z-20 pointer-events-auto">
          <motion.button
            onClick={scrollToContact}
            initial={{ opacity: 0, x: 40 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.7, delay: 0.4, type: 'spring', stiffness: 200, damping: 20 }}
            whileHover={{ scale: 1.06, x: -3, rotateY: -5 }}
            whileTap={{ scale: 0.95 }}
            className="group relative flex items-center gap-3 px-4 xl:px-5 py-3.5 rounded-2xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border border-slate-200/90 dark:border-white/10 text-slate-900 dark:text-white cursor-pointer select-none transition-all duration-300"
            style={{
              boxShadow: `
                0 14px 30px rgba(0, 0, 0, 0.15),
                0 4px 10px rgba(0, 0, 0, 0.05),
                inset 0 1px 1px rgba(255, 255, 255, 0.5)
              `,
            }}
            title={rightBtn.text || 'Get In Touch'}
            aria-label={rightBtn.text || 'Contact Desalegn'}
          >
            <div className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-white/10 flex items-center justify-center text-slate-600 dark:text-slate-300 group-hover:-translate-x-0.5 transition-transform">
              <ArrowLeft size={13} />
            </div>

            <div className="text-right">
              <span className="block text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {rightBtn.subtitle || 'Get In Touch'}
              </span>
              <span className="block text-sm font-extrabold tracking-tight group-hover:text-emerald-500 dark:group-hover:text-emerald-400 transition-colors">
                {rightBtn.text || 'Contact Me'}
              </span>
            </div>

            {/* 3D Icon Block */}
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 text-white flex items-center justify-center shadow-md shadow-emerald-500/30 group-hover:rotate-[6deg] transition-transform">
              <RightIcon size={18} />
            </div>
          </motion.button>
        </div>
      )}

      {/* ── Zone 3: Subtle Scroll Indicator at bottom ── */}
      <div className="absolute bottom-2 left-0 right-0 z-20 flex justify-center pointer-events-none">
        <motion.div
          {...fadeIn(1.2)}
          onClick={scrollToAbout}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') scrollToAbout() }}
          className="hidden md:flex justify-center py-2 cursor-pointer group pointer-events-auto text-slate-500 dark:text-[#7a8599]"
          role="button"
          tabIndex={0}
          aria-label="Scroll to explore"
        >
          <div className="flex flex-col items-center gap-1">
            <span className="text-[9px] font-semibold uppercase tracking-[0.18em] group-hover:text-[#0084FF] dark:group-hover:text-[#38BDF8] transition-colors duration-200">
              Scroll to explore
            </span>
            <motion.div
              animate={{ y: [0, 4, 0] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
              className="w-[16px] h-[24px] border-[1.5px] border-slate-300 dark:border-[#2a3454] rounded-full flex justify-center pt-1 group-hover:border-[#0084FF] dark:group-hover:border-[#38BDF8] transition-colors duration-200"
            >
              <motion.div
                animate={{ y: [0, 6, 0], opacity: [1, 0.3, 1] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                className="w-[2px] h-[5px] bg-[#0084FF] dark:bg-[#38BDF8] rounded-full"
              />
            </motion.div>
          </div>
        </motion.div>
      </div>
    </section>
  )
}

export default memo(Hero)
