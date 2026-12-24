import { memo, useId } from 'react'
import { motion } from 'framer-motion'

export const Floating3DCube = memo(function Floating3DCube({ className = '', size = 38, delay = 0 }) {
  const uid = useId().replace(/:/g, '')

  return (
    <motion.div
      initial={{ y: 0, rotate: 0 }}
      animate={{ y: [-6, 6, -6], rotate: [0, 4, -4, 0] }}
      transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut', delay }}
      className={`absolute pointer-events-none select-none z-[1] ${className}`}
      aria-hidden="true"
    >
      <svg width={size} height={size * 1.15} viewBox="0 0 100 115" fill="none">
        <defs>
          <linearGradient id={`cubeTop-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#CBD5E1" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#94A3B8" stopOpacity="0.65" />
          </linearGradient>
          <linearGradient id={`cubeLeft-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#475569" stopOpacity="0.75" />
            <stop offset="100%" stopColor="#1E252B" stopOpacity="0.85" />
          </linearGradient>
          <linearGradient id={`cubeRight-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#64748B" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#334155" stopOpacity="0.75" />
          </linearGradient>
        </defs>
        <polygon points="50,5 95,30 50,55 5,30" fill={`url(#cubeTop-${uid})`} stroke="#4A5568" strokeWidth="1.5" />
        <polygon points="5,30 50,55 50,110 5,85" fill={`url(#cubeLeft-${uid})`} stroke="#36454F" strokeWidth="1.5" />
        <polygon points="50,55 95,30 95,85 50,110" fill={`url(#cubeRight-${uid})`} stroke="#1E252B" strokeWidth="1.5" />
      </svg>
    </motion.div>
  )
})

export default memo(function FloatingCubesBackdrop({ className = '' }) {
  return (
    <div className={`absolute inset-0 pointer-events-none overflow-hidden z-[1] ${className}`} aria-hidden="true">
      {/* Top free corner spaces (flanking centered headers) */}
      <Floating3DCube size={34} className="top-8 left-3 sm:left-8 xl:left-14 opacity-70" delay={0.4} />
      <Floating3DCube size={44} className="top-12 right-4 sm:right-10 xl:right-16 opacity-80" delay={0} />

      {/* Mid outer margin gutters (desktop free space outside cards) */}
      <Floating3DCube size={32} className="hidden lg:block top-[34%] left-3 xl:left-8 opacity-70" delay={1.1} />
      <Floating3DCube size={38} className="hidden lg:block top-[58%] right-3 xl:right-8 opacity-75" delay={2.2} />
      <Floating3DCube size={28} className="hidden xl:block top-[72%] left-6 opacity-65" delay={2.8} />

      {/* Bottom free corner spaces */}
      <Floating3DCube size={36} className="bottom-10 left-4 sm:left-10 xl:left-16 opacity-75" delay={1.7} />
      <Floating3DCube size={40} className="bottom-12 right-5 sm:right-12 xl:right-16 opacity-80" delay={3.1} />
    </div>
  )
})
