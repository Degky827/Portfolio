import { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react'

const SCENES = [
  { id: 0, name: 'SPLASH', duration: 1500 },
]

const SESSION_KEY = 'desalegn-cinematic-intro-v3'

const IntroContext = createContext(null)

export function IntroProvider({ children }) {
  const [introComplete, setIntroComplete] = useState(false)
  const [currentScene, setCurrentScene] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [isMuted, setIsMuted] = useState(true)
  const [sceneProgress, setSceneProgress] = useState(0)
  const timerRef = useRef(null)
  const rafRef = useRef(null)
  const startTimeRef = useRef(0)

  const clearTimers = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }, [])

  const markComplete = useCallback(() => {
    clearTimers()
    setSceneProgress(1)
    setIntroComplete(true)
    setIsPlaying(false)
    try { sessionStorage.setItem(SESSION_KEY, 'true') } catch {}
  }, [clearTimers])

  const skipIntro = useCallback(() => {
    markComplete()
  }, [markComplete])

  const playIntro = useCallback(() => {
    clearTimers()
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    const duration = prefersReducedMotion ? 350 : SCENES[0].duration

    setIntroComplete(false)
    setCurrentScene(0)
    setSceneProgress(0)
    setIsPlaying(true)
    startTimeRef.current = performance.now()

    const tick = (now) => {
      const elapsed = now - startTimeRef.current
      const progress = Math.min(Math.max(elapsed / duration, 0), 1)
      setSceneProgress(progress)
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(tick)
      }
    }
    rafRef.current = requestAnimationFrame(tick)

    timerRef.current = setTimeout(() => {
      markComplete()
    }, duration)
  }, [clearTimers, markComplete])

  const replayIntro = useCallback(() => {
    try { sessionStorage.removeItem(SESSION_KEY) } catch {}
    playIntro()
  }, [playIntro])

  const nextScene = useCallback(() => {
    markComplete()
  }, [markComplete])

  const toggleMute = useCallback(() => setIsMuted((prev) => !prev), [])

  useEffect(() => () => clearTimers(), [clearTimers])

  const value = {
    introComplete,
    currentScene,
    currentSceneName: SCENES[currentScene]?.name || 'SPLASH',
    isPlaying,
    isMuted,
    sceneProgress,
    scenes: SCENES,
    playIntro,
    nextScene,
    skipIntro,
    replayIntro,
    toggleMute,
    markComplete,
  }

  return <IntroContext.Provider value={value}>{children}</IntroContext.Provider>
}

export function useIntro() {
  const ctx = useContext(IntroContext)
  if (!ctx) throw new Error('useIntro must be used within IntroProvider')
  return ctx
}

export { SCENES, SESSION_KEY }
