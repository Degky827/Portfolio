import { motion } from 'framer-motion'
import { useScrollProgress } from '../../shared/hooks/useScrollProgress'

export default function ScrollProgressBar() {
  const scrollProgress = useScrollProgress()

  return (
    <motion.div
      className="fixed top-0 left-0 w-full h-1 bg-primary z-[9999] origin-left will-change-transform pointer-events-none"
      style={{ transform: `scaleX(${Math.max(0, Math.min(1, scrollProgress / 100))})` }}
      role="progressbar"
      aria-valuenow={Math.round(scrollProgress)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Page scroll progress"
    />
  )
}
