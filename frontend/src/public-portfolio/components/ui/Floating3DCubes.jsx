import { memo, useId, useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'

const CUBE_SLOTS = [
  { size: 34, x: '-43vw', y: '-34vh', opacity: 0.72, delay: 0.04, desktopOnly: false },
  { size: 44, x: '43vw', y: '-32vh', opacity: 0.82, delay: 0.08, desktopOnly: false },
  { size: 32, x: '-45vw', y: '-4vh', opacity: 0.7, delay: 0.12, desktopOnly: true },
  { size: 38, x: '45vw', y: '8vh', opacity: 0.76, delay: 0.16, desktopOnly: true },
  { size: 28, x: '-44vw', y: '20vh', opacity: 0.65, delay: 0.2, desktopOnly: true },
  { size: 36, x: '-42vw', y: '34vh', opacity: 0.75, delay: 0.14, desktopOnly: false },
  { size: 40, x: '42vw', y: '32vh', opacity: 0.8, delay: 0.18, desktopOnly: false },
]

export const Floating3DCube = memo(function Floating3DCube({
  className = '',
  size = 38,
  delay = 0,
  isExtracted = true,
  targetX = 0,
  targetY = 0,
  targetOpacity = 0.8,
}) {
  const uid = useId().replace(/:/g, '')

  return (
    <motion.div
      initial={{ x: 0, y: 0, scale: 0.35, opacity: 0, rotate: 0 }}
      animate={
        isExtracted
          ? {
              x: targetX,
              y: targetY,
              scale: 1,
              opacity: targetOpacity,
              rotate: [0, 4, -4, 0],
            }
          : {
              x: 0,
              y: 0,
              scale: 0.45,
              opacity: 0.35,
              rotate: 0,
            }
      }
      transition={{
        x: { type: 'spring', stiffness: 85, damping: 16, delay: isExtracted ? delay : 0 },
        y: { type: 'spring', stiffness: 85, damping: 16, delay: isExtracted ? delay : 0 },
        scale: { type: 'spring', stiffness: 100, damping: 16, delay: isExtracted ? delay : 0 },
        opacity: { duration: 0.35, delay: isExtracted ? delay : 0 },
        rotate: isExtracted
          ? { duration: 6, repeat: Infinity, ease: 'easeInOut', delay: delay + 0.3 }
          : { duration: 0.25 },
      }}
      className={`pointer-events-none select-none will-change-transform ${className}`}
      aria-hidden="true"
    >
      <motion.div
        animate={isExtracted ? { y: [-5, 5, -5] } : { y: 0 }}
        transition={
          isExtracted
            ? { duration: 5.5, repeat: Infinity, ease: 'easeInOut', delay: delay + 0.3 }
            : { duration: 0.2 }
        }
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
    </motion.div>
  )
})

export default memo(function FloatingCubesBackdrop({ className = '' }) {
  const [isExtracted, setIsExtracted] = useState(false)
  const settleTimerRef = useRef(null)
  const lastScrollYRef = useRef(typeof window !== 'undefined' ? window.scrollY : 0)

  useEffect(() => {
    const mountTimer = setTimeout(() => setIsExtracted(true), 80)

    const handleScroll = () => {
      const currentY = window.scrollY
      const delta = Math.abs(currentY - lastScrollYRef.current)
      lastScrollYRef.current = currentY

      if (delta > 4) {
        setIsExtracted(false)
      }

      if (settleTimerRef.current) {
        clearTimeout(settleTimerRef.current)
      }
      settleTimerRef.current = setTimeout(() => {
        setIsExtracted(true)
      }, 220)
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => {
      clearTimeout(mountTimer)
      if (settleTimerRef.current) clearTimeout(settleTimerRef.current)
      window.removeEventListener('scroll', handleScroll)
    }
  }, [])

  return (
    <div
      className={`fixed inset-0 pointer-events-none overflow-hidden z-[1] ${className}`}
      aria-hidden="true"
    >
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        {CUBE_SLOTS.map((slot, idx) => (
          <div
            key={idx}
            className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${
              slot.desktopOnly ? 'hidden lg:block' : ''
            }`}
          >
            <Floating3DCube
              size={slot.size}
              delay={slot.delay}
              isExtracted={isExtracted}
              targetX={slot.x}
              targetY={slot.y}
              targetOpacity={slot.opacity}
            />
          </div>
        ))}
      </div>
    </div>
  )
})
