import { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react'

const WATER_PHASE_MS = 6500
const BRAND_PHASE_MS = 3500
const TOTAL_SPLASH_MS = WATER_PHASE_MS + BRAND_PHASE_MS

const IntroContext = createContext(null)

export function IntroProvider({ children }) {
  const [introComplete, setIntroComplete] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [startedAtMs, setStartedAtMs] = useState(0)
  const timerRef = useRef(null)

  const clearTimers = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const markComplete = useCallback(() => {
    clearTimers()
    setIntroComplete(true)
    setIsPlaying(false)
  }, [clearTimers])

  const skipIntro = useCallback(() => {
    markComplete()
  }, [markComplete])

  const playIntro = useCallback(() => {
    clearTimers()
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    const duration = prefersReducedMotion ? 350 : TOTAL_SPLASH_MS

    setIntroComplete(false)
    setIsPlaying(true)
    setStartedAtMs(performance.now())

    timerRef.current = setTimeout(() => {
      markComplete()
    }, duration)
  }, [clearTimers, markComplete])

  useEffect(() => () => clearTimers(), [clearTimers])

  const value = {
    introComplete,
    isPlaying,
    startedAtMs,
    playIntro,
    skipIntro,
    markComplete,
  }

  return <IntroContext.Provider value={value}>{children}</IntroContext.Provider>
}

export function useIntro() {
  const ctx = useContext(IntroContext)
  if (!ctx) throw new Error('useIntro must be used within IntroProvider')
  return ctx
}

export function useOptionalIntro() {
  return useContext(IntroContext)
}

export { WATER_PHASE_MS, BRAND_PHASE_MS, TOTAL_SPLASH_MS }
