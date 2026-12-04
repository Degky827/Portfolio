import api from './api'

let requestId = 0

export async function login(email, password, rememberMe = true) {
  const { data } = await api.post('/auth/login', { email, password, rememberMe })
  return data
}

export async function verify2FA(tempToken, totpCode, rememberMe) {
  const { data } = await api.post('/auth/verify-2fa', { totpCode, rememberMe }, {
    headers: { Authorization: `Bearer ${tempToken}` },
  })
  return data
}

export async function logout(refreshToken) {
  const { data } = await api.post('/auth/logout', { refreshToken })
  return data
}

export async function refreshToken(refreshToken) {
  const { data } = await api.post('/auth/refresh', { refreshToken })
  return data
}

export async function getMe() {
  const { data } = await api.get('/auth/me')
  return data
}

export async function setup2FA() {
  const { data } = await api.post('/auth/setup-2fa')
  return data
}

export async function verify2FASetup(totpCode) {
  const { data } = await api.post('/auth/verify-2fa-setup', { totpCode })
  return data
}

export async function disable2FA({ currentPassword, totpCode }) {
  const { data } = await api.post('/auth/disable-2fa', { currentPassword, totpCode })
  return data
}

export async function forgotPassword(email) {
  const { data } = await api.post('/auth/forgot-password', { email })
  return data
}

export async function resetPassword(token, password) {
  const { data } = await api.post('/auth/reset-password', { token, password })
  return data
}

export async function googleAuth(idToken, rememberMe = true) {
  const rid = ++requestId
  console.log(`[authService:${rid}] Sending Google auth request (token length: ${idToken.length})`)
  try {
    const { data } = await api.post('/auth/google', { idToken, rememberMe })
    console.log(`[authService:${rid}] Response:`, JSON.stringify({ success: data?.success, message: data?.message }))
    return data
  } catch (error) {
    console.error(`[authService:${rid}] Request failed:`, {
      status: error.response?.status,
      message: error.response?.data?.message || error.message,
    })
    throw error
  }
}
