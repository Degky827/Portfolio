import { useState, useEffect, useCallback } from 'react'
import { usePublicSocket } from '../context/PublicSocketContext'
import { triggerThemeWave } from '../utils/themeWave'

export function useDarkMode() {
  const { on } = usePublicSocket()

  const [darkMode, setDarkMode] = useState(() => {
    // If user has not explicitly clicked toggle, default to true (dark theme) or match system
    const userChoice = localStorage.getItem('darkModeUserChoice')
    if (userChoice !== null) return JSON.parse(userChoice)
    return true
  })

  const [loaded, setLoaded] = useState(false)

  // Fetch admin configured default theme mode (checks both navbar-settings and settings/appearance)
  useEffect(() => {
    import('../services/api').then(({ default: api }) => {
      // Check navbar-settings first (Theme Studio in admin)
      api.get('/navbar-settings')
        .then(({ data }) => {
          const themeMode = data?.settings?.themeMode
          if (themeMode) {
            const isDark = themeMode === 'dark' || (themeMode === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches)
            setDarkMode(isDark)
            document.documentElement.classList.toggle('dark', isDark)
            setLoaded(true)
            return
          }
          throw new Error('Fallback to appearance')
        })
        .catch(() => {
          api.get('/settings/appearance')
            .then(({ data }) => {
              if (data?.appearance?.mode) {
                const mode = data.appearance.mode
                const isDark = mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
                setDarkMode(isDark)
                document.documentElement.classList.toggle('dark', isDark)
              }
              setLoaded(true)
            })
            .catch(() => setLoaded(true))
        })
    })
  }, [])

  // Listen for real-time changes to theme mode from admin
  useEffect(() => {
    const cleanup1 = on('settings:updated', (data) => {
      if (data.type === 'appearance' && data.mode) {
        const isDark = data.mode === 'dark' || (data.mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
        setDarkMode(isDark)
        document.documentElement.classList.toggle('dark', isDark)
      }
    })

    const cleanup2 = on('content:updated', (data) => {
      if (data.type === 'navbar') {
        import('../services/api').then(({ default: api }) => {
          api.get('/navbar-settings').then(({ data: res }) => {
            const mode = res?.settings?.themeMode
            if (mode) {
              const isDark = mode === 'dark' || (mode === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches)
              setDarkMode(isDark)
              document.documentElement.classList.toggle('dark', isDark)
            }
          }).catch(() => {})
        })
      }
    })

    return () => {
      cleanup1()
      cleanup2()
    }
  }, [on])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode)
  }, [darkMode])

  const toggleDarkMode = useCallback((event) => {
    const next = !darkMode
    triggerThemeWave({
      event,
      nextDarkMode: next,
      onApply: (val) => {
        setDarkMode(val)
        localStorage.setItem('darkModeUserChoice', JSON.stringify(val))
        document.documentElement.classList.toggle('dark', val)
      },
    })
  }, [darkMode])

  const resetDarkMode = useCallback(() => {
    localStorage.removeItem('darkModeUserChoice')
    import('../services/api').then(({ default: api }) => {
      api.get('/settings/appearance')
        .then(({ data }) => {
          if (data?.appearance?.mode) {
            const mode = data.appearance.mode
            const isDark = mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
            setDarkMode(isDark)
          }
        })
        .catch(() => {})
    })
  }, [])

  return [darkMode, toggleDarkMode, resetDarkMode]
}
