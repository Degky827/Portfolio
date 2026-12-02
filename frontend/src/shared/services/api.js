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
    const refreshToken = getStoredRefreshToken()
    if (!refreshToken) throw new Error('No refresh token is available.')
    refreshPromise = refreshClient.post('/auth/refresh', { refreshToken })
      .then(({ data }) => {
        if (!data.success || !data.refreshToken) throw new Error('Session refresh failed.')
        storeRefreshToken(data.refreshToken, data.rememberMe !== false)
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
  '/auth/refresh',
  '/auth/logout',
]

api.interceptors.request.use(async (config) => {
  const unsafeMethods = ['post', 'put', 'patch', 'delete']
  const url = config.url || ''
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

    if (status === 401 && data?.code === 'TOKEN_EXPIRED' && config && !config._authRetried && getStoredRefreshToken()) {
      try {
        await refreshSession()
        return api.request({ ...config, _authRetried: true })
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
  if (!url) return ''
  if (url.startsWith('http')) return url
  const base = api.defaults.baseURL.replace(/\/api$/, '')
  return `${base}${url}`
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
