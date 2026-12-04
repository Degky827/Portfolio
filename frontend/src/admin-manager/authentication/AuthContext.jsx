import { createContext, useContext, useState, useCallback, useMemo, useEffect } from 'react'
import api, {
  getStoredAccessToken,
  storeAccessToken,
  clearStoredAccessToken,
  getStoredRefreshToken,
  storeRefreshToken,
  clearStoredRefreshToken,
} from '../../shared/services/api'

const AUTH_FLAG = 'opencode_auth'

const AuthContext = createContext(null)

function readStoredAuthItem(key) {
  return localStorage.getItem(key) ?? sessionStorage.getItem(key)
}

function getActiveAuthStorage() {
  if (sessionStorage.getItem(AUTH_FLAG) === 'true') return sessionStorage
  return localStorage
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = readStoredAuthItem('user')
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })

  const [token, setToken] = useState(() => readStoredAuthItem('token'))
  const [cookieAuth, setCookieAuth] = useState(() => readStoredAuthItem(AUTH_FLAG) === 'true')
  const [loading, setLoading] = useState(true)

  const clearAuth = useCallback(() => {
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    localStorage.removeItem(AUTH_FLAG)
    sessionStorage.removeItem('token')
    sessionStorage.removeItem('user')
    sessionStorage.removeItem(AUTH_FLAG)
    clearStoredAccessToken()
    clearStoredRefreshToken()
    setToken(null)
    setUser(null)
    setCookieAuth(false)
  }, [])

  useEffect(() => {
    const handleExpired = () => clearAuth()
    const handleRequirement = (event) => {
      setUser((previous) => {
        if (!previous) return previous
        const field = event.detail?.code === 'PASSWORD_EXPIRED'
          ? 'passwordChangeRequired'
          : 'twoFactorSetupRequired'
        const updated = { ...previous, [field]: true }
        if (readStoredAuthItem(AUTH_FLAG) === 'true') {
          getActiveAuthStorage().setItem('user', JSON.stringify(updated))
        }
        return updated
      })
    }
    window.addEventListener('auth:expired', handleExpired)
    window.addEventListener('auth:requirement', handleRequirement)
    return () => {
      window.removeEventListener('auth:expired', handleExpired)
      window.removeEventListener('auth:requirement', handleRequirement)
    }
  }, [clearAuth])

  useEffect(() => {
    let cancelled = false

    async function checkAuthUser() {
      const hash = typeof window !== 'undefined' ? window.location.hash : ''
      const search = typeof window !== 'undefined' ? window.location.search : ''
      const isAuthOrAdminRoute = hash.startsWith('#/admin') || hash.startsWith('#/login')
      const hasStoredSession = !!(token || cookieAuth || getStoredAccessToken() || getStoredRefreshToken())
      if (!hasStoredSession && !(isAuthOrAdminRoute && !search.includes('telegram_error') && !search.includes('telegram=success'))) {
        if (!cancelled) setLoading(false)
        return
      }

      try {
        const res = await api.get('/auth/me', { timeout: 15000 })
        if (cancelled) return
        if (res.data.success && res.data.user) {
          if (readStoredAuthItem(AUTH_FLAG) === 'true') {
            getActiveAuthStorage().setItem('user', JSON.stringify(res.data.user))
          }
          setToken('cookie')
          setUser(res.data.user)
          setCookieAuth(true)
        } else {
          clearAuth()
        }
      } catch (error) {
        if (cancelled) return
        const code = error.response?.data?.code
        if (error.response?.status === 403 && ['PASSWORD_EXPIRED', '2FA_SETUP_REQUIRED'].includes(code)) {
          setLoading(false)
          return
        }
        clearAuth()
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    checkAuthUser()
    return () => { cancelled = true }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const setAuth = useCallback(({ user: newUser, accessToken, refreshToken, rememberMe = true }) => {
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    localStorage.removeItem(AUTH_FLAG)
    sessionStorage.removeItem('token')
    sessionStorage.removeItem('user')
    sessionStorage.removeItem(AUTH_FLAG)
    const storage = rememberMe ? localStorage : sessionStorage
    storage.setItem('token', 'cookie')
    storage.setItem('user', JSON.stringify(newUser))
    storage.setItem(AUTH_FLAG, 'true')
    storeAccessToken(accessToken, rememberMe)
    storeRefreshToken(refreshToken, rememberMe)
    setToken('cookie')
    setUser(newUser)
    setCookieAuth(true)
  }, [])

  const setUserData = useCallback((newUser) => {
    if (readStoredAuthItem(AUTH_FLAG) === 'true') {
      getActiveAuthStorage().setItem('user', JSON.stringify(newUser))
    }
    setUser(newUser)
  }, [])

  const completeCookieAuth = useCallback(async () => {
    const res = await api.get('/auth/me', { timeout: 15000 })
    if (res.data?.success && res.data?.user) {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      localStorage.removeItem(AUTH_FLAG)
      sessionStorage.removeItem('token')
      sessionStorage.removeItem('user')
      sessionStorage.removeItem(AUTH_FLAG)
      clearStoredAccessToken()
      clearStoredRefreshToken()
      setToken('cookie')
      setUser(res.data.user)
      setCookieAuth(true)
      return res.data.user
    }
    throw new Error('Unable to verify authenticated session.')
  }, [])

  const logout = useCallback(async () => {
    const refreshToken = getStoredRefreshToken()
    try {
      await api.post('/auth/logout', refreshToken ? { refreshToken } : {}, { timeout: 5000 })
    } catch {
      // Local sign-out still completes if the server is unavailable.
    } finally {
      clearStoredAccessToken()
      clearStoredRefreshToken()
      clearAuth()
    }
  }, [clearAuth])

  const isAuthenticated = useMemo(() => !!(token || cookieAuth || getStoredAccessToken()), [token, cookieAuth])

  const value = useMemo(
    () => ({
      user,
      token,
      isAuthenticated,
      loading,
      setAuth,
      completeCookieAuth,
      setUserData,
      logout,
      cookieAuth,
    }),
    [user, token, isAuthenticated, loading, setAuth, completeCookieAuth, setUserData, logout, cookieAuth],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
