import axios from 'axios'

const localHosts = ['localhost', '127.0.0.1', '[::1]']

function getBaseUrl() {
  if (import.meta.env.VITE_API_URL) {
    return import.meta.env.VITE_API_URL
  }
  if (typeof window !== 'undefined' && window.location.hostname && !localHosts.includes(window.location.hostname)) {
    return `${window.location.origin}/api`
  }
  if (typeof window !== 'undefined' && window.location.hostname) {
    return `${window.location.protocol}//${window.location.hostname}:5000/api`
  }
  return 'http://localhost:5000/api'
}

const api = axios.create({
  baseURL: getBaseUrl(),
  withCredentials: true,
  timeout: 30000,
})

axios.defaults.withCredentials = true

let csrfToken = null
let csrfPromise = null
const REFRESH_TOKEN_KEY = 'refreshToken'
const ACCESS_TOKEN_KEY = 'accessToken'
const REMEMBERED_EMAIL_KEY = 'rememberedAdminEmail'
const REMEMBER_ME_PREF_KEY = 'rememberMePref'

export function getRememberedEmail() {
  return localStorage.getItem(REMEMBERED_EMAIL_KEY) || ''
}

export function getRememberMePreference() {
  const saved = localStorage.getItem(REMEMBER_ME_PREF_KEY)
  return saved === null ? true : saved === 'true'
}

export function saveRememberMePreference(email, rememberMe) {
  localStorage.setItem(REMEMBER_ME_PREF_KEY, String(Boolean(rememberMe)))
  if (rememberMe && typeof email === 'string' && email.trim()) {
    localStorage.setItem(REMEMBERED_EMAIL_KEY, email.trim())
  } else if (!rememberMe) {
    localStorage.removeItem(REMEMBERED_EMAIL_KEY)
  }
}

export function getStoredAccessToken() {
  return localStorage.getItem(ACCESS_TOKEN_KEY) || sessionStorage.getItem(ACCESS_TOKEN_KEY)
}

export function storeAccessToken(token, rememberMe = true) {
  clearStoredAccessToken()
  if (!token) return
  const storage = rememberMe ? localStorage : sessionStorage
  storage.setItem(ACCESS_TOKEN_KEY, token)
}

export function clearStoredAccessToken() {
  localStorage.removeItem(ACCESS_TOKEN_KEY)
  sessionStorage.removeItem(ACCESS_TOKEN_KEY)
}

export function getStoredRefreshToken() {
  return localStorage.getItem(REFRESH_TOKEN_KEY) || sessionStorage.getItem(REFRESH_TOKEN_KEY)
}

export function storeRefreshToken(token, rememberMe = true) {
  clearStoredRefreshToken()
  if (!token) return
  const storage = rememberMe ? localStorage : sessionStorage
  storage.setItem(REFRESH_TOKEN_KEY, token)
}

export function clearStoredRefreshToken() {
  localStorage.removeItem(REFRESH_TOKEN_KEY)
  sessionStorage.removeItem(REFRESH_TOKEN_KEY)
}

const refreshClient = axios.create({
  baseURL: api.defaults.baseURL,
  withCredentials: true,
  timeout: 30000,
})
let refreshPromise = null

async function refreshSession() {
  if (!refreshPromise) {
    const storedRefreshToken = getStoredRefreshToken()
    const hasAuthFlag = !!(localStorage.getItem('isAuthenticated') || sessionStorage.getItem('isAuthenticated') || localStorage.getItem('opencode_auth') || sessionStorage.getItem('opencode_auth'))
    refreshPromise = refreshClient.post('/auth/refresh', storedRefreshToken ? { refreshToken: storedRefreshToken } : {})
      .then(({ data }) => {
        if (!data.success) throw new Error('Session refresh failed.')
        if (storedRefreshToken || hasAuthFlag) {
          const remember = data.rememberMe !== false
          if (data.token) storeAccessToken(data.token, remember)
          if (data.refreshToken) storeRefreshToken(data.refreshToken, remember)
        }
        return data
      })
      .finally(() => { refreshPromise = null })
  }
  return refreshPromise
}

async function loadCsrfToken(force = false) {
  if (csrfToken && !force) return csrfToken
  if (!csrfPromise) {
    csrfPromise = api.get('/auth/csrf')
      .then((response) => {
        csrfToken = response.headers['x-csrf-token']
        if (!csrfToken) throw new Error('CSRF token was not returned by the server.')
        return csrfToken
      })
      .finally(() => { csrfPromise = null })
  }
  return csrfPromise
}

const PUBLIC_CSRF_SKIP_PATHS = [
  '/contact-messages',
  '/chat',
  '/analytics/log-visit',
  '/analytics/log-engagement',
  '/auth/login',
  '/auth/verify-2fa',
  '/auth/google',
  '/auth/telegram/callback',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
]

const AUTH_CREDENTIAL_PATHS = [
  '/auth/login',
  '/auth/google',
  '/auth/telegram/callback',
  '/auth/refresh',
  '/auth/forgot-password',
  '/auth/reset-password',
]

api.interceptors.request.use(async (config) => {
  const unsafeMethods = ['post', 'put', 'patch', 'delete']
  const url = config.url || ''
  const isCredentialEndpoint = AUTH_CREDENTIAL_PATHS.some((path) => url === path || url.endsWith(path))
  if (!isCredentialEndpoint && !config.headers.Authorization && !config.headers.authorization) {
    const accessToken = getStoredAccessToken()
    if (accessToken) {
      config.headers.Authorization = `Bearer ${accessToken}`
    }
  }
  const isSkipped = PUBLIC_CSRF_SKIP_PATHS.some((path) => url === path || url.endsWith(path))
  if (unsafeMethods.includes(config.method?.toLowerCase()) && !isSkipped) {
    if (!csrfToken) await loadCsrfToken()
    if (csrfToken) config.headers['x-csrf-token'] = csrfToken
  }
  return config
})

api.interceptors.response.use(
  (response) => {
    const newToken = response.headers['x-csrf-token']
    if (newToken) csrfToken = newToken
    return response
  },
  async (error) => {
    const { status, config, data } = error.response || {}
    const newToken = error.response?.headers?.['x-csrf-token']
    if (newToken) csrfToken = newToken

    const isCsrfFailure = status === 403 && /^CSRF token\b/i.test(data?.message || '')
    if (isCsrfFailure && config && !config._csrfRetried) {
      try {
        await loadCsrfToken(true)
        return api.request({
          ...config,
          headers: { ...config.headers, 'x-csrf-token': csrfToken },
          _csrfRetried: true,
        })
      } catch {
        return Promise.reject(error)
      }
    }

    const canRefreshOn401 = status === 401 && (
      data?.code === 'TOKEN_EXPIRED' ||
      (!data?.code && !getStoredAccessToken() && !AUTH_CREDENTIAL_PATHS.some((p) => (config?.url || '').endsWith(p)))
    )
    const isRefreshEndpoint = (config?.url || '').endsWith('/auth/refresh')
    const canAttemptCookieRefresh = Boolean(getStoredRefreshToken() || data?.code === 'TOKEN_EXPIRED')
    if (canRefreshOn401 && config && !config._authRetried && !isRefreshEndpoint && canAttemptCookieRefresh) {
      try {
        const refreshed = await refreshSession()
        const nextHeaders = { ...config.headers }
        if (refreshed?.token) {
          nextHeaders.Authorization = `Bearer ${refreshed.token}`
        } else {
          delete nextHeaders.Authorization
          delete nextHeaders.authorization
        }
        return api.request({ ...config, headers: nextHeaders, _authRetried: true })
      } catch (refreshError) {
        const refreshData = refreshError.response?.data
        if (refreshError.response?.status === 403 && ['PASSWORD_EXPIRED', '2FA_SETUP_REQUIRED'].includes(refreshData?.code)) {
          window.dispatchEvent(new CustomEvent('auth:requirement', { detail: { code: refreshData.code } }))
        } else {
          window.dispatchEvent(new Event('auth:expired'))
        }
        return Promise.reject(refreshError)
      }
    }

    if (status === 401 && ['TOKEN_EXPIRED', 'SESSION_EXPIRED', 'SESSION_REVOKED', 'INVALID_TOKEN', 'ACCOUNT_LOCKED'].includes(data?.code)) {
      window.dispatchEvent(new Event('auth:expired'))
    }
    if (status === 403 && ['PASSWORD_EXPIRED', '2FA_SETUP_REQUIRED'].includes(data?.code)) {
      window.dispatchEvent(new CustomEvent('auth:requirement', { detail: { code: data.code } }))
    }

    if (status === 0 || status >= 500) {
      console.error(`[api] Server error (${status}): ${config?.url}`, data?.message || '')
    } else if (error.code === 'ERR_NETWORK') {
      console.error('[api] Network error: Cannot reach server at', api.defaults.baseURL)
    }
    return Promise.reject(error)
  },
)

export default api

export function getMediaUrl(url) {
  if (!url || typeof url !== 'string') return ''
  const trimmed = url.trim()
  if (!trimmed) return ''
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return trimmed
  const base = api.defaults.baseURL.replace(/\/api$/, '')
  const isLocalBrowser = typeof window !== 'undefined' && localHosts.includes(window.location.hostname)
  if (!isLocalBrowser) {
    const localBackendMatch = trimmed.match(/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(\/(?:uploads|minio)\/.*)$/i)
    if (localBackendMatch) {
      return `${base}${localBackendMatch[1]}`
    }
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  if (/^\/?(uploads|minio)\//i.test(trimmed)) {
    const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
    return `${base}${normalizedPath}`
  }
  return trimmed
}

export function getOptimizedVideoUrl(url) {
  const resolved = getMediaUrl(url)
  if (!resolved) return ''
  if (/res\.cloudinary\.com\/[^/]+\/video\/upload\/v\d+\//i.test(resolved)) {
    return resolved.replace('/video/upload/', '/video/upload/f_auto,q_auto,vc_auto/')
  }
  return resolved
}

export function getDocumentUrl(url, { download = false, filename = '' } = {}) {
  if (!url || typeof url !== 'string') return ''
  const trimmed = url.trim()
  if (!trimmed) return ''
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return trimmed

  const apiBase = api.defaults.baseURL.replace(/\/+$/, '')
  let normalizedUrl = trimmed
  const localBackendMatch = trimmed.match(/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(\/(?:uploads|minio)\/.*)$/i)
  if (localBackendMatch) {
    normalizedUrl = localBackendMatch[1]
  } else if (/^\/?(uploads|minio)\//i.test(trimmed)) {
    normalizedUrl = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  }

  const isOwnedCloud = normalizedUrl.includes('cloudinary.com')
  const isLocalOrMinio = normalizedUrl.startsWith('/uploads/') || normalizedUrl.startsWith('/minio/')

  if (isOwnedCloud || isLocalOrMinio) {
    const params = new URLSearchParams({ url: normalizedUrl })
    if (download) params.set('download', '1')
    if (filename) params.set('filename', filename)
    return `${apiBase}/media/proxy?${params.toString()}`
  }

  return getMediaUrl(trimmed)
}

export function getCertificateFileUrl(cert, { download = false } = {}) {
  if (!cert) return ''
  const target = cert.fileUrl || cert.imageUrl || ''
  if (!target) return ''
  if (cert._id) {
    const apiBase = api.defaults.baseURL.replace(/\/+$/, '')
    return `${apiBase}/certificates/${cert._id}/file${download ? '?download=1' : ''}`
  }
  return getDocumentUrl(target, { download, filename: cert.fileName || '' })
}

export async function logPortfolioVisit({ viewerName = 'Anonymous', page = '/', referrer = '', visitorId = '', src } = {}) {
  try {
    await api.post('/analytics/log-visit', 
      { viewerName, page, referrer, visitorId, src },
      { withCredentials: true } 
    )
  } catch (error) {
    console.warn('[tracking] Failed to log visit:', error.message)
  }
}

export async function logPortfolioEngagement({ action, page, visitorId, referrer, src } = {}) {
  try {
    await api.post('/analytics/log-engagement', 
      { action, page, visitorId, referrer, src },
      { withCredentials: true }
    )
  } catch (error) {
    console.warn('[tracking] Failed to log engagement:', error.message)
  }
}

export async function clearAnalyticsData() {
  try {
    const response = await api.delete('/analytics/clear', { withCredentials: true })
    return response.data
  } catch (error) {
    console.warn('[analytics] Failed to clear analytics:', error.message)
    throw error
  }
}
