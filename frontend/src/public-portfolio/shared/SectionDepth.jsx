import { useRef } from 'react'
import { motion, useScroll, useTransform, useSpring, useReducedMotion } from 'framer-motion'

/**
 * SectionDepth
 * Rotates each section around a 3D sphere center (460px behind the plane)
 * as it enters and exits the viewport, creating an unmistakable spherical scroll.
 */
export default function SectionDepth({ children, sectionId, className = '', style = {} }) {
  const containerRef = useRef(null)
  const shouldReduceMotion = useReducedMotion()
  const isHero = sectionId === 'hero'
  const isFooter = sectionId === 'footer'
  const isTallSection = sectionId === 'projects'

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: isHero ? ['start start', 'end start'] : isFooter ? ['start end', 'end end'] : ['start end', 'end start'],
  })

  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 150,
    damping: 22,
    mass: 0.35,
  })

  const rotateX = useTransform(
    smoothProgress,
    isHero ? [0, 0.4, 1] : isFooter ? [0, 0.75, 1] : [0, 0.2, 0.8, 1],
    isHero ? [0, -10, -38] : isFooter ? [34, 0, 0] : [38, 0, 0, -38],
  )

  const scale = useTransform(
    smoothProgress,
    isHero ? [0, 0.45, 1] : isFooter ? [0, 0.75, 1] : [0, 0.2, 0.8, 1],
    isHero ? [1, 0.96, 0.82] : isFooter ? [0.84, 1, 1] : [0.82, 1, 1, 0.82],
  )

  const opacity = useTransform(
    smoothProgress,
    isHero ? [0, 0.55, 1] : isFooter ? [0, 0.65, 1] : [0, 0.16, 0.84, 1],
    isHero ? [1, 0.92, 0.35] : isFooter ? [0.35, 1, 1] : [0.35, 1, 1, 0.35],
  )

  if (shouldReduceMotion || isTallSection) {
    return (
      <div id={sectionId} className={`relative w-full ${className}`} style={style}>
        {children}
      </div>
    )
  }

  return (
    <div
      id={sectionId}
      ref={containerRef}
      className={`relative w-full ${className}`}
      style={{ perspective: '1100px', perspectiveOrigin: '50% 50%', ...style }}
    >
      <motion.div
        style={{
          rotateX,
          scale,
          opacity,
          transformStyle: 'preserve-3d',
          transformOrigin: '50% 50% -460px',
        }}
        className="w-full will-change-transform"
      >
        {children}
      </motion.div>
    </div>
  )
}
