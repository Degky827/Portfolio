import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Eye, EyeOff, LogIn, AlertCircle, CheckCircle2, Shield, ShieldCheck,
  ArrowLeft, Smartphone, Mail, Lock, KeyRound, Sun, Moon, BarChart3, ChevronDown,
} from 'lucide-react'
import { useAuth } from './AuthContext'
import {
  login as loginApi,
  verify2FA as verify2FAApi,
  googleAuth,
  forgotPassword as forgotPasswordApi,
  resetPassword as resetPasswordApi,
} from '../../shared/services/authService'
import api, {
  getRememberedEmail,
  getRememberMePreference,
  saveRememberMePreference,
} from '../../shared/services/api'

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID
const TOTP_LENGTH = 6

const TELEGRAM_ERROR_MESSAGES = {
  unauthorized: 'Unauthorized Telegram account. Only the portfolio owner Telegram account is permitted.',
  expired_token: 'Your Telegram login session expired. Please sign in with Telegram again.',
  invalid_state: 'Security state validation failed or expired. Please try signing in with Telegram again.',
  invalid_nonce: 'Security nonce validation failed. Please try signing in with Telegram again.',
  invalid_token: 'Telegram identity verification failed. Please try again.',
  invalid_audience: 'Telegram application configuration mismatch. Please contact the administrator.',
  cancelled: 'Telegram sign-in was cancelled.',
  disabled: 'This administrator account is currently disabled.',
  locked: 'This administrator account is temporarily locked. Please try again later.',
  not_configured: 'Telegram authentication is not configured on the backend server.',
  provider_error: 'Telegram could not complete authorization. Please try again.',
  auth_failed: 'Telegram authentication failed. Please try again.',
}

function getInitialDarkState() {
  try {
    const adminTheme = localStorage.getItem('admin-theme')
    if (adminTheme === 'light') return false
    if (adminTheme === 'dark') return true
    const userChoice = localStorage.getItem('darkModeUserChoice')
    if (userChoice !== null) return JSON.parse(userChoice)
  } catch { /* ignore storage errors */ }
  return true
}

function BrandLogoMark({ compact = false, isDark = true }) {
  return (
    <div className="flex flex-col items-center select-none">
      <div className="relative inline-flex flex-col items-center">
        <span
          className={`${compact ? 'text-4xl' : 'text-5xl'} font-black tracking-tight leading-none ${
            isDark ? 'text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.6)]' : 'text-slate-900'
          }`}
        >
          ደካ
        </span>
        <svg
          viewBox="0 0 180 26"
          className={`${compact ? 'w-28 h-4' : 'w-36 h-5'} -mt-1 drop-shadow-[0_0_12px_rgba(37,99,235,0.8)]`}
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M8 20 C 55 4, 122 3, 172 12"
            stroke="url(#dk-swoosh)"
            strokeWidth="5.5"
            strokeLinecap="round"
          />
          <defs>
            <linearGradient id="dk-swoosh" x1="8" y1="20" x2="172" y2="12" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1d4ed8" />
              <stop offset="55%" stopColor="#2563eb" />
              <stop offset="100%" stopColor="#38bdf8" />
            </linearGradient>
          </defs>
        </svg>
      </div>
    </div>
  )
}

function BrandCube3D({ isDark }) {
  const faceClass = `login-cube-face absolute inset-0 rounded-2xl p-6 flex flex-col items-center justify-center text-center border backdrop-blur-md ${
    isDark
      ? 'bg-[#060f1e]/85 border-sky-400/40 shadow-[inset_0_0_32px_rgba(14,165,233,0.16),0_0_28px_rgba(14,165,233,0.2)]'
      : 'bg-white/88 border-sky-300/80 shadow-[inset_0_0_24px_rgba(14,165,233,0.12),0_12px_32px_rgba(2,132,199,0.15)]'
  }`
  const depth = '150px'

  return (
    <div className="login-cube-scene w-[300px] h-[300px] flex items-center justify-center">
      <div className="login-cube relative w-[300px] h-[300px]" data-testid="brand-cube-3d">
        {/* Front Face: Complete Brand Identity */}
        <div className={faceClass} style={{ transform: `rotateY(0deg) translateZ(${depth})` }}>
          <BrandLogoMark compact isDark={isDark} />
          <h2 className={`mt-2.5 text-xl font-extrabold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
            Desalegn Kasaye
          </h2>
          <p className={`mt-0.5 text-[10px] font-semibold uppercase tracking-[0.24em] ${isDark ? 'text-slate-300/85' : 'text-slate-600'}`}>
            Full-Stack Developer
          </p>
          <p className={`mt-3.5 font-serif italic text-base ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
            Build. Innovate. Inspire.
          </p>
          <p className={`mt-1.5 font-serif italic text-xs leading-relaxed max-w-[230px] ${isDark ? 'text-slate-300/85' : 'text-slate-600'}`}>
            &ldquo;Turning ideas into impactful digital solutions.&rdquo;
          </p>
          <div className="mt-4">
            <TechStackIcons isDark={isDark} />
          </div>
        </div>

        {/* Right Face: Vision & Quote */}
        <div className={faceClass} style={{ transform: `rotateY(90deg) translateZ(${depth})` }}>
          <BrandLogoMark compact isDark={isDark} />
          <p className={`mt-5 font-serif italic text-lg ${isDark ? 'text-white' : 'text-slate-900'}`}>
            Build. Innovate. Inspire.
          </p>
          <p className={`mt-3 font-serif italic text-xs leading-relaxed max-w-[225px] ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
            &ldquo;Turning ideas into impactful digital solutions.&rdquo;
          </p>
        </div>

        {/* Back Face: Name & Stack */}
        <div className={faceClass} style={{ transform: `rotateY(180deg) translateZ(${depth})` }}>
          <BrandLogoMark compact isDark={isDark} />
          <h3 className={`mt-3 text-xl font-extrabold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
            Desalegn Kasaye
          </h3>
          <p className={`mt-1 text-[10px] font-semibold uppercase tracking-[0.24em] ${isDark ? 'text-sky-400' : 'text-sky-600'}`}>
            Full-Stack Developer
          </p>
          <div className="mt-5">
            <TechStackIcons isDark={isDark} />
          </div>
        </div>

        {/* Left Face: Stack & Engineering */}
        <div className={faceClass} style={{ transform: `rotateY(-90deg) translateZ(${depth})` }}>
          <p className={`text-[10px] font-semibold uppercase tracking-[0.26em] ${isDark ? 'text-sky-400' : 'text-sky-600'}`}>
            Full-Stack Developer
          </p>
          <p className={`mt-3 font-serif italic text-lg ${isDark ? 'text-white' : 'text-slate-900'}`}>
            Build. Innovate. Inspire.
          </p>
          <div className="mt-5">
            <TechStackIcons isDark={isDark} />
          </div>
        </div>

        {/* Top & Bottom Caps */}
        <div className={faceClass} style={{ transform: `rotateX(90deg) translateZ(${depth})` }}>
          <BrandLogoMark compact isDark={isDark} />
        </div>
        <div className={faceClass} style={{ transform: `rotateX(-90deg) translateZ(${depth})` }}>
          <TechStackIcons isDark={isDark} />
        </div>
      </div>
    </div>
  )
}

function TechStackIcons({ isDark }) {
  const iconClass = isDark ? 'text-slate-400/80 hover:text-sky-400' : 'text-slate-500 hover:text-sky-600'
  return (
    <div className="flex items-center justify-center gap-5 pt-1" aria-hidden="true">
      {/* React */}
      <svg className={`w-5 h-5 transition-colors ${iconClass}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4">
        <circle cx="12" cy="12" r="1.8" fill="currentColor" />
        <ellipse cx="12" cy="12" rx="10" ry="4.2" />
        <ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(60 12 12)" />
        <ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(120 12 12)" />
      </svg>
      {/* JavaScript / Node hex */}
      <svg className={`w-5 h-5 transition-colors ${iconClass}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M12 2.5L20 7v10l-8 4.5L4 17V7l8-4.5z" />
        <text x="12" y="15" textAnchor="middle" fontSize="8" fontWeight="700" fill="currentColor" stroke="none">JS</text>
      </svg>
      {/* MongoDB Leaf */}
      <svg className={`w-5 h-5 transition-colors ${iconClass}`} viewBox="0 0 24 24" fill="currentColor">
        <path d="M12.3 2.2c-.3-.4-.6 0-.6 0C8.6 6.2 7.5 9.8 7.5 13c0 3.7 2.2 6.5 4.1 7.6l.4 1.6.7-.1.2-1.5c1.9-1.1 3.9-3.9 3.9-7.6 0-3.3-1.4-6.9-4.5-10.8zm-.3 16.5V7.1c.1 0 .4.5.4 11.6h-.4z" />
      </svg>
      {/* GitHub */}
      <svg className={`w-5 h-5 transition-colors ${iconClass}`} viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.18-3.37-1.18-.46-1.15-1.11-1.46-1.11-1.46-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.9 1.53 2.35 1.09 2.92.83.09-.65.35-1.09.64-1.34-2.22-.25-4.55-1.11-4.55-4.95 0-1.09.39-1.99 1.03-2.69-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02A9.56 9.56 0 0 1 12 6.84c.85 0 1.71.11 2.51.34 1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.6 1.03 2.69 0 3.85-2.34 4.7-4.57 4.94.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2z" />
      </svg>
      {/* VS Code / Code */}
      <svg className={`w-5 h-5 transition-colors ${iconClass}`} viewBox="0 0 24 24" fill="currentColor">
        <path d="M17.5 2.5L9.9 9.7 5.3 6.2 3.5 7.1v9.8l1.8.9 4.6-3.5 7.6 7.2 3-1.4V3.9l-3-1.4zm0 4.3v10.4L12.1 12l5.4-5.2z" />
      </svg>
    </div>
  )
}

export default function Login() {
  const location = useLocation()
  const urlParams = new URLSearchParams(location.search)
  const urlResetToken = urlParams.get('token') || urlParams.get('resetToken') || ''
  const urlTelegramStatus = urlParams.get('telegram') || ''
  const urlTelegramError = urlParams.get('telegram_error') || ''

  const [isDark, setIsDark] = useState(getInitialDarkState)
  const [email, setEmail] = useState(() => getRememberedEmail())
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(() => getRememberMePreference())
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [statusSuccess, setStatusSuccess] = useState('')
  const [loading, setLoading] = useState(false)
  const [errors, setErrors] = useState({})

  const [step, setStep] = useState(() => (urlResetToken ? 'reset' : 'credentials'))
  const [verifiedEmail, setVerifiedEmail] = useState('')
  const [totpCode, setTotpCode] = useState(Array.from({ length: TOTP_LENGTH }, () => ''))
  const [forgotEmail, setForgotEmail] = useState(() => getRememberedEmail())
  const [resetToken, setResetToken] = useState(() => urlResetToken)
  const [resetNewPassword, setResetNewPassword] = useState('')
  const [resetConfirmPassword, setResetConfirmPassword] = useState('')
  const [showResetPassword, setShowResetPassword] = useState(false)
  const [showResetConfirmPassword, setShowResetConfirmPassword] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [telegramLoading, setTelegramLoading] = useState(false)
  const [gsiError, setGsiError] = useState('')
  const [showDiagnostics, setShowDiagnostics] = useState(false)
  const inputRefs = useRef([])
  const navigatingRef = useRef(false)
  const telegramHandledRef = useRef(false)
  const googleButtonRef = useRef(null)
  const googleRenderedElement = useRef(null)
  const rememberMeRef = useRef(rememberMe)

  const { setAuth, completeCookieAuth, isAuthenticated, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const from = location.state?.from || '/admin/dashboard'

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark)
  }, [isDark])

  const setThemeMode = useCallback((nextDark) => {
    setIsDark(nextDark)
    try {
      localStorage.setItem('darkModeUserChoice', JSON.stringify(nextDark))
      localStorage.setItem('admin-theme', nextDark ? 'dark' : 'light')
    } catch { /* ignore storage errors */ }
    document.documentElement.classList.toggle('dark', nextDark)
  }, [])

  useEffect(() => {
    if (urlResetToken) {
      setResetToken(urlResetToken)
      setStep('reset')
      setError('')
      setStatusSuccess('')
      setErrors({})
    }
  }, [urlResetToken])

  useEffect(() => {
    if (urlTelegramError) {
      setTelegramLoading(false)
      setStatusSuccess('')
      setError(TELEGRAM_ERROR_MESSAGES[urlTelegramError] || TELEGRAM_ERROR_MESSAGES.auth_failed)
      navigate('/login', { replace: true })
      return
    }
    if (urlTelegramStatus === 'success' && !telegramHandledRef.current) {
      telegramHandledRef.current = true
      setError('')
      setTelegramLoading(true)
      completeCookieAuth()
        .then((authenticatedUser) => {
          if (authenticatedUser?.email) {
            saveRememberMePreference(authenticatedUser.email, rememberMeRef.current)
          }
          navigatingRef.current = true
          navigate(from, { replace: true })
        })
        .catch(() => {
          setError('Telegram login succeeded, but your secure session could not be verified. Check cookie settings and try again.')
          navigate('/login', { replace: true })
        })
        .finally(() => {
          setTelegramLoading(false)
        })
    }
  }, [urlTelegramError, urlTelegramStatus, completeCookieAuth, navigate, from])

  useEffect(() => {
    if (authLoading || urlResetToken || urlTelegramStatus === 'success' || urlTelegramError) return
    if (isAuthenticated && !navigatingRef.current) {
      navigatingRef.current = true
      navigate(from, { replace: true })
    }
  }, [isAuthenticated, navigate, from, authLoading, urlResetToken, urlTelegramStatus, urlTelegramError])

  useEffect(() => {
    rememberMeRef.current = rememberMe
  }, [rememberMe])

  useEffect(() => {
    if (step === 'totp' && inputRefs.current[0]) {
      inputRefs.current[0].focus()
    }
  }, [step])

  const handleGoogleCredentialResponse = useCallback(async (response) => {
    if (!response?.credential) {
      setError('Google sign-in failed. No credential received. Check browser console for details.')
      console.error('[Google Auth] No credential in response:', response)
      return
    }

    setError('')
    setStatusSuccess('')
    setGsiError('')
    setGoogleLoading(true)
    try {
      const data = await googleAuth(response.credential, rememberMeRef.current)
      if (data?.require2FA) {
        setVerifiedEmail(data.tempToken)
        setStep('totp')
      } else if (data?.success) {
        saveRememberMePreference(data.user?.email || '', rememberMeRef.current)
        navigatingRef.current = true
        setAuth({
          user: data.user,
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          rememberMe: rememberMeRef.current,
        })
        await new Promise((resolve) => setTimeout(resolve, 150))
        navigate(from, { replace: true })
      } else {
        setError(data?.message || 'Google authentication failed.')
      }
    } catch (err) {
      const serverMsg = err.response?.data?.message
      const status = err.response?.status
      if (serverMsg) {
        setError(serverMsg)
      } else if (status === 429) {
        setError('Too many Google sign-in attempts. Try again in 15 minutes.')
      } else if (status === 0 || err.code === 'ERR_NETWORK' || err.code === 'ECONNABORTED') {
        setError('Cannot reach authentication server. Check your connection or the server may be down.')
      } else {
        setError('Google sign-in failed. Please try again.')
      }
      console.error('[Google Auth] API Error:', {
        status,
        message: serverMsg || err.message,
        config: err.config?.url,
      })
    } finally {
      setGoogleLoading(false)
    }
  }, [from, navigate, setAuth])

  useEffect(() => {
    if (step !== 'credentials') return
    if (!GOOGLE_CLIENT_ID) {
      setGsiError('Google sign-in not configured (VITE_GOOGLE_CLIENT_ID is missing).')
      return
    }

    let cancelled = false

    function initGSI() {
      const element = googleButtonRef.current
      if (cancelled || !element || !window.google?.accounts?.id || googleRenderedElement.current === element) return
      try {
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: handleGoogleCredentialResponse,
          use_fedcm_for_prompt: true,
        })
        const buttonWidth = Math.min(380, Math.max(165, Math.round(element.offsetWidth || 180)))
        window.google.accounts.id.renderButton(element, {
          theme: 'outline',
          size: 'large',
          width: buttonWidth,
          shape: 'rectangular',
          text: 'continue_with',
          logo_alignment: 'center',
        })
        googleRenderedElement.current = element
      } catch (initErr) {
        const isOriginError = initErr.message?.includes('origin') || initErr.message?.includes('a hr')
        setGsiError(
          isOriginError
            ? 'Google sign-in blocked for this domain. The production URL must be added to Authorized JavaScript Origins in Google Cloud Console.'
            : `Google sign-in initialization failed: ${initErr.message}`,
        )
      }
    }

    if (window.google?.accounts?.id) {
      initGSI()
      return
    }

    let script = document.querySelector('script[src="https://accounts.google.com/gsi/client"]')
    if (!script) {
      script = document.createElement('script')
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      script.defer = true
      script.onerror = () => {
        if (!cancelled) {
          setGsiError('Failed to load Google sign-in library. Check your network connection or disable ad-blocker for this site.')
        }
      }
      script.addEventListener('load', initGSI)
      document.head.appendChild(script)
    } else {
      script.addEventListener('load', initGSI)
    }

    return () => {
      cancelled = true
      script?.removeEventListener('load', initGSI)
    }
  }, [step, handleGoogleCredentialResponse])

  function validateCredentials() {
    const errs = {}
    if (!email.trim()) errs.email = 'Email is required'
    if (!password) errs.password = 'Password is required'
    else if (password.length < 8) errs.password = 'Password must be at least 8 characters'
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  function validateTOTP() {
    const code = totpCode.join('')
    const errs = {}
    if (code.length < TOTP_LENGTH) errs.totpCode = 'Enter a valid 6-digit code'
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const handleCredentialsSubmit = async (e) => {
    e.preventDefault()
    if (!validateCredentials()) return
    setError('')
    setStatusSuccess('')
    setLoading(true)

    try {
      const trimmedEmail = email.trim()
      const data = await loginApi(trimmedEmail, password, rememberMe)
      saveRememberMePreference(data.user?.email || trimmedEmail, rememberMe)
      if (data.require2FA) {
        setVerifiedEmail(data.tempToken)
        setStep('totp')
      } else {
        navigatingRef.current = true
        setAuth({
          user: data.user,
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          rememberMe,
        })
        await new Promise((r) => setTimeout(r, 150))
        navigate(from, { replace: true })
      }
    } catch (err) {
      const status = err.response?.status
      if (err.response?.data?.message) {
        setError(err.response.data.message)
      } else if (status === 423) {
        setError(err.response?.data?.message || 'Account is locked. Try again later.')
      } else if (status === 429) {
        setError('Too many login attempts. Try again in 15 minutes.')
      } else if (!err.response || status === 0 || err.code === 'ERR_NETWORK' || err.code === 'ECONNABORTED') {
        setError('Cannot reach authentication server. Check your connection or try again in a moment.')
      } else {
        setError('Login failed. Check your credentials and try again.')
      }
    } finally {
      setLoading(false)
    }
  }

  const resetRequirements = [
    { label: 'At least 8 characters', met: resetNewPassword.length >= 8 },
    { label: 'One lowercase letter', met: /[a-z]/.test(resetNewPassword) },
    { label: 'One uppercase letter', met: /[A-Z]/.test(resetNewPassword) },
    { label: 'One number', met: /\d/.test(resetNewPassword) },
    { label: 'One special character', met: /[^A-Za-z0-9\s]/.test(resetNewPassword) },
  ]

  const handleForgotSubmit = async (e) => {
    e.preventDefault()
    const trimmed = forgotEmail.trim()
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setErrors({ forgotEmail: 'Enter a valid email address' })
      setError('Please enter a valid email address.')
      setStatusSuccess('')
      return
    }
    setErrors({})
    setError('')
    setStatusSuccess('')
    setLoading(true)
    try {
      const data = await forgotPasswordApi(trimmed)
      setStatusSuccess(data?.message || 'If an administrator account exists for that email, a password reset link has been sent.')
    } catch (err) {
      const serverMsg = err.response?.data?.message
      if (err.response?.status === 429) {
        setError(serverMsg || 'Too many password reset requests. Try again in 15 minutes.')
      } else if (!err.response || err.response?.status === 0 || err.code === 'ERR_NETWORK') {
        setError('Cannot reach authentication server. Check your connection and try again.')
      } else {
        setError(serverMsg || 'Unable to process password reset request.')
      }
    } finally {
      setLoading(false)
    }
  }

  const handleResetSubmit = async (e) => {
    e.preventDefault()
    const nextErrors = {}
    if (!resetToken.trim()) nextErrors.resetToken = 'Reset token is required'
    const unmet = resetRequirements.find((reqItem) => !reqItem.met)
    if (!resetNewPassword) nextErrors.resetNewPassword = 'New password is required'
    else if (unmet) nextErrors.resetNewPassword = unmet.label
    if (!resetConfirmPassword) nextErrors.resetConfirmPassword = 'Confirm your new password'
    else if (resetNewPassword !== resetConfirmPassword) nextErrors.resetConfirmPassword = 'Passwords do not match'

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      setError(Object.values(nextErrors)[0])
      setStatusSuccess('')
      return
    }

    setError('')
    setStatusSuccess('')
    setLoading(true)
    try {
      const data = await resetPasswordApi(resetToken.trim(), resetNewPassword)
      const msg = data?.message || 'Password reset successful! You can now sign in with your new password.'
      if (data?.email) {
        setEmail(data.email)
        if (rememberMe) saveRememberMePreference(data.email, true)
      }
      setPassword('')
      setResetNewPassword('')
      setResetConfirmPassword('')
      setStep('credentials')
      setStatusSuccess(msg)
      if (urlResetToken) {
        navigate('/login', { replace: true })
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to reset password. Request a new reset link and try again.')
    } finally {
      setLoading(false)
    }
  }

  const handleTOTPSubmit = async (e) => {
    e.preventDefault()
    if (!validateTOTP()) return
    setError('')
    setStatusSuccess('')
    setLoading(true)

    const code = totpCode.join('')

    try {
      const data = await verify2FAApi(verifiedEmail, code, rememberMe)
      saveRememberMePreference(data.user?.email || email, rememberMe)
      navigatingRef.current = true
      setAuth({
        user: data.user,
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        rememberMe,
      })
      await new Promise((r) => setTimeout(r, 150))
      navigate(from, { replace: true })
    } catch (err) {
      setTotpCode(Array.from({ length: TOTP_LENGTH }, () => ''))
      if (inputRefs.current[0]) inputRefs.current[0].focus()
      if (err.response?.data?.message) {
        setError(err.response.data.message)
      } else if (err.response?.status === 423) {
        setError(err.response.data.message || 'Account is locked. Try again later.')
      } else if (err.response?.status === 429) {
        setError('Too many 2FA attempts. Try again in 15 minutes.')
      } else {
        setError('Invalid verification code. Please try again.')
      }
    } finally {
      setLoading(false)
    }
  }

  const handleTotpChange = useCallback((index, e) => {
    const val = e.target.value
    if (!/^\d*$/.test(val)) return

    const digit = val.slice(-1)
    setTotpCode((prev) => {
      const next = [...prev]
      next[index] = digit
      return next
    })
    setErrors((prev) => ({ ...prev, totpCode: '' }))

    if (digit && index < TOTP_LENGTH - 1) {
      inputRefs.current[index + 1].focus()
    }
  }, [])

  const handleTotpKeyDown = useCallback((index, e) => {
    if (e.key === 'Backspace') {
      if (!totpCode[index] && index > 0) {
        setTotpCode((prev) => {
          const next = [...prev]
          next[index - 1] = ''
          return next
        })
        inputRefs.current[index - 1].focus()
      } else if (totpCode[index]) {
        setTotpCode((prev) => {
          const next = [...prev]
          next[index] = ''
          return next
        })
      }
    }
  }, [totpCode])

  const handleTotpPaste = useCallback((e) => {
    e.preventDefault()
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, TOTP_LENGTH)
    if (!pasted) return
    setTotpCode((prev) => {
      const next = [...prev]
      for (let i = 0; i < pasted.length; i++) {
        next[i] = pasted[i]
      }
      return next
    })
    const focusIndex = Math.min(pasted.length, TOTP_LENGTH - 1)
    inputRefs.current[focusIndex].focus()
  }, [])

  const handleTotpFocus = useCallback((index, e) => {
    e.target.select()
  }, [])

  function resetToCredentials() {
    setStep('credentials')
    setTotpCode(Array.from({ length: TOTP_LENGTH }, () => ''))
    setError('')
    setStatusSuccess('')
    setErrors({})
    if (urlResetToken) {
      navigate('/login', { replace: true })
    }
  }

  function openForgotStep() {
    setForgotEmail(email.trim() || getRememberedEmail())
    setError('')
    setStatusSuccess('')
    setErrors({})
    setStep('forgot')
  }

  function handleRememberMeChange(checked) {
    setRememberMe(checked)
    saveRememberMePreference(email, checked)
  }

  function handleTelegramLogin() {
    setError('')
    setStatusSuccess('')
    setTelegramLoading(true)
    const base = (api.defaults.baseURL || '/api').replace(/\/+$/, '')
    const rememberParam = rememberMeRef.current ? 'true' : 'false'
    window.location.assign(`${base}/auth/telegram/login?rememberMe=${rememberParam}`)
  }

  const inputBaseClass = isDark
    ? 'bg-[#0e1726]/95 border-slate-700/80 text-white placeholder-slate-400 focus:border-sky-400 focus:ring-sky-500/25'
    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-sky-500/20'

  return (
    <div
      className={`h-dvh w-full overflow-hidden relative flex items-center justify-center transition-colors duration-300 ${
        isDark
          ? 'bg-[#050b14] text-white'
          : 'bg-gradient-to-br from-slate-100 via-sky-50 to-slate-200 text-slate-900'
      }`}
    >
      {/* Padlock Photo Background + Atmospheric Overlay & Blue Arcs */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <img
          src="/assets/login-lock-bg.jpg"
          alt=""
          className="w-full h-full object-cover object-center scale-105"
        />
        <div
          className={`absolute inset-0 transition-colors duration-300 ${
            isDark
              ? 'bg-gradient-to-r from-[#040a15]/80 via-[#050d1c]/75 to-[#040914]/90 backdrop-blur-[1px]'
              : 'bg-gradient-to-r from-slate-100/78 via-slate-100/72 to-white/88 backdrop-blur-[1px]'
          }`}
        />
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 w-full h-full"
        >
          <path
            d="M 460 -40 C 310 260, 310 640, 480 940"
            fill="none"
            stroke="#0ea5e9"
            strokeOpacity={isDark ? '0.32' : '0.28'}
            strokeWidth="1.5"
          />
          <path
            d="M 520 -40 C 380 280, 380 620, 560 940"
            fill="none"
            stroke="#2563eb"
            strokeOpacity={isDark ? '0.22' : '0.18'}
            strokeWidth="1"
          />
        </svg>
      </div>

      {/* Main Split Container — fits inside 100dvh with zero scroll */}
      <div className="relative z-10 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-6 lg:gap-8 items-center">
        {/* Left Auto-Rotating 3D Brand Cube (Desktop) */}
        <motion.div
          initial={{ opacity: 0, x: -24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
          className="hidden lg:flex lg:col-span-5 items-center justify-center px-3"
        >
          <BrandCube3D isDark={isDark} />
        </motion.div>

        {/* Right Auth Card */}
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
          className="col-span-12 lg:col-span-7 flex justify-center w-full"
        >
          <div
            className={`relative w-full max-w-[440px] rounded-2xl px-6 py-5 sm:px-8 sm:py-6 backdrop-blur-xl border transition-all duration-300 ${
              isDark
                ? 'bg-[#08101d]/90 border-sky-500/40 shadow-[0_0_55px_-14px_rgba(14,165,233,0.42),inset_0_1px_0_rgba(255,255,255,0.08)]'
                : 'bg-white/95 border-sky-200/90 shadow-[0_20px_50px_-15px_rgba(2,132,199,0.22)]'
            }`}
          >
            {/* Theme Toggle Pill (Sun / Moon) */}
            <div
              className={`absolute top-4 right-4 inline-flex items-center rounded-full p-0.5 border ${
                isDark
                  ? 'bg-[#0e1726] border-slate-700/80'
                  : 'bg-slate-100 border-slate-200'
              }`}
              role="group"
              aria-label="Theme switcher"
            >
              <button
                type="button"
                onClick={() => setThemeMode(false)}
                aria-label="Switch to light mode"
                aria-pressed={!isDark}
                className={`p-1.5 rounded-full transition-colors ${
                  !isDark
                    ? 'bg-white text-amber-500 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sun size={13} />
              </button>
              <button
                type="button"
                onClick={() => setThemeMode(true)}
                aria-label="Switch to dark mode"
                aria-pressed={isDark}
                className={`p-1.5 rounded-full transition-colors ${
                  isDark
                    ? 'bg-slate-700/80 text-sky-400 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Moon size={13} />
              </button>
            </div>

            {/* Header */}
            <div className="text-center mb-4">
              {/* Glowing Shield + Lock Icon */}
              <div className="relative w-11 h-11 mx-auto mb-2.5 flex items-center justify-center">
                {step === 'totp' ? (
                  <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center">
                    <Smartphone size={22} className="text-sky-400" />
                  </div>
                ) : step === 'forgot' ? (
                  <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center">
                    <Mail size={22} className="text-sky-400" />
                  </div>
                ) : step === 'reset' ? (
                  <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center">
                    <KeyRound size={22} className="text-sky-400" />
                  </div>
                ) : (
                  <div className="relative flex items-center justify-center drop-shadow-[0_0_16px_rgba(37,99,235,0.65)]">
                    <Shield size={40} className="text-sky-500 fill-sky-500/15" strokeWidth={1.75} />
                    <Lock size={15} className="absolute text-sky-400 mt-0.5" strokeWidth={2.2} />
                  </div>
                )}
              </div>

              <AnimatePresence mode="wait">
                {step === 'credentials' ? (
                  <motion.div
                    key="creds-title"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2 }}
                  >
                    <h1 className={`text-xl sm:text-2xl font-extrabold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                      Welcome Back, <span className="text-sky-500">Desalegn</span>
                    </h1>
                    <p className={`text-xs sm:text-[13px] mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Verify your identity to manage your professional workspace.
                    </p>
                  </motion.div>
                ) : step === 'forgot' ? (
                  <motion.div
                    key="forgot-title"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2 }}
                  >
                    <h1 className={`text-xl sm:text-2xl font-extrabold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                      Forgot Password
                    </h1>
                    <p className={`text-xs sm:text-[13px] mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Enter your administrator email and we will send a password reset link.
                    </p>
                  </motion.div>
                ) : step === 'reset' ? (
                  <motion.div
                    key="reset-title"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2 }}
                  >
                    <h1 className={`text-xl sm:text-2xl font-extrabold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                      Create New Password
                    </h1>
                    <p className={`text-xs sm:text-[13px] mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Choose a strong new password for your administrator account.
                    </p>
                  </motion.div>
                ) : (
                  <motion.div
                    key="totp-title"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2 }}
                  >
                    <h1 className={`text-xl sm:text-2xl font-extrabold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                      Two-Factor Authentication
                    </h1>
                    <p className={`text-xs sm:text-[13px] mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      A secure verification code is required to proceed.
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {gsiError && (
              <div className="mb-3 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5">
                <AlertCircle size={16} className="text-amber-400 shrink-0 mt-0.5" />
                <span className={`text-xs font-medium ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>{gsiError}</span>
              </div>
            )}

            {statusSuccess && (
              <div role="status" className="mb-3 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-2.5">
                <CheckCircle2 size={16} className="text-emerald-400 shrink-0 mt-0.5" />
                <span className={`text-xs font-medium ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>{statusSuccess}</span>
              </div>
            )}

            {error && (
              <div role="alert" className="mb-3 p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-2.5">
                <AlertCircle size={16} className="text-red-400 shrink-0 mt-0.5" />
                <span className={`text-xs font-medium ${isDark ? 'text-red-300' : 'text-red-700'}`}>{error}</span>
              </div>
            )}

            <AnimatePresence mode="wait">
              {step === 'credentials' ? (
                <motion.form
                  key="creds-form"
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -12 }}
                  transition={{ duration: 0.2 }}
                  onSubmit={handleCredentialsSubmit}
                  noValidate
                >
                  <div className="mb-3">
                    <label htmlFor="login-email" className="sr-only">Email</label>
                    <div className="relative">
                      <Mail size={16} className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 ${isDark ? 'text-slate-400' : 'text-slate-400'}`} />
                      <input
                        id="login-email"
                        type="email"
                        name="email"
                        autoComplete="email"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        value={email}
                        onChange={(e) => { setEmail(e.target.value); if (errors.email) setErrors((prev) => ({ ...prev, email: '' })) }}
                        placeholder="Email Address"
                        className={`w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border focus:outline-none focus:ring-2 transition-all ${inputBaseClass} ${errors.email ? '!border-red-500' : ''}`}
                      />
                    </div>
                    {errors.email && <p className="text-red-400 text-[11px] mt-1 font-medium">{errors.email}</p>}
                  </div>

                  <div className="mb-3">
                    <label htmlFor="login-password" className="sr-only">Password</label>
                    <div className="relative">
                      <Lock size={16} className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 ${isDark ? 'text-slate-400' : 'text-slate-400'}`} />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        name="password"
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => { setPassword(e.target.value); if (errors.password) setErrors((prev) => ({ ...prev, password: '' })) }}
                        placeholder="Password"
                        className={`w-full pl-10 pr-10 py-2.5 text-sm rounded-xl border focus:outline-none focus:ring-2 transition-all ${inputBaseClass} ${errors.password ? '!border-red-500' : ''}`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide Password' : 'Show Password'}
                        className={`absolute right-3 top-1/2 -translate-y-1/2 transition-colors ${isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-400 hover:text-slate-700'}`}
                        tabIndex={-1}
                      >
                        {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                    {errors.password && <p className="text-red-400 text-[11px] mt-1 font-medium">{errors.password}</p>}
                  </div>

                  <div className="mb-3.5 flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => handleRememberMeChange(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-600 bg-transparent text-sky-500 focus:ring-sky-500/40"
                      />
                      <span className={`text-xs sm:text-sm ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>Remember me</span>
                    </label>
                    <button
                      type="button"
                      onClick={openForgotStep}
                      className="text-xs sm:text-sm font-medium text-sky-500 hover:text-sky-400 transition-colors"
                    >
                      Forgot password?
                    </button>
                  </div>

                  <motion.button
                    type="submit"
                    disabled={loading}
                    whileHover={{ scale: loading ? 1 : 1.01 }}
                    whileTap={{ scale: loading ? 1 : 0.99 }}
                    className="w-full py-2.5 bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 text-white font-semibold text-sm rounded-xl shadow-[0_8px_24px_-6px_rgba(37,99,235,0.65)] transition-all disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Signing in...</>
                    ) : (
                      <><LogIn size={17} />Sign In</>
                    )}
                  </motion.button>

                  <div className="flex items-center gap-3 my-3.5">
                    <div className={`flex-1 h-px ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`} />
                    <span className={`text-[11px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>or continue with</span>
                    <div className={`flex-1 h-px ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`} />
                  </div>

                  <div className={`grid gap-2.5 ${GOOGLE_CLIENT_ID ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                    {GOOGLE_CLIENT_ID && (
                      <div className="relative w-full min-h-[40px] rounded-xl overflow-hidden">
                        {!gsiError && (
                          <div
                            ref={googleButtonRef}
                            className={`w-full min-h-[40px] flex items-center justify-center rounded-xl bg-white ${googleLoading ? 'invisible' : ''}`}
                          />
                        )}
                        {googleLoading && (
                          <div className={`absolute inset-0 w-full py-2 flex items-center justify-center gap-2 border rounded-xl ${isDark ? 'border-slate-700 bg-slate-800' : 'border-slate-200 bg-white'}`}>
                            <div className="w-4 h-4 border-2 border-slate-300 border-t-sky-500 rounded-full animate-spin" />
                            <span className="text-xs text-slate-400">Connecting to Google...</span>
                          </div>
                        )}
                        {gsiError && !googleLoading && (
                          <button
                            type="button"
                            onClick={() => {
                              setGsiError('')
                              googleRenderedElement.current = null
                              const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]')
                              if (existing) existing.remove()
                              setTimeout(() => window.location.reload(), 100)
                            }}
                            className="w-full py-2.5 px-4 border border-amber-500/40 rounded-xl bg-amber-500/10 text-amber-400 text-xs font-medium hover:bg-amber-500/20 transition-colors"
                          >
                            Retry Google Sign-In
                          </button>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={handleTelegramLogin}
                      disabled={telegramLoading || loading || googleLoading}
                      className={`w-full min-h-[40px] px-3.5 py-2 rounded-xl border text-xs sm:text-[13px] font-semibold transition-all flex items-center justify-center gap-2 disabled:opacity-60 ${
                        isDark
                          ? 'bg-[#1c93e3] hover:bg-[#229ED9] border-sky-400/30 text-white shadow-[0_6px_18px_-6px_rgba(34,158,217,0.65)]'
                          : 'bg-[#229ED9] hover:bg-[#1b8cc4] border-sky-600/20 text-white shadow-sm'
                      }`}
                    >
                      {telegramLoading ? (
                        <>
                          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          <span>Connecting to Telegram...</span>
                        </>
                      ) : (
                        <>
                          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                            <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
                          </svg>
                          <span>Continue with Telegram</span>
                        </>
                      )}
                    </button>
                  </div>

                  {GOOGLE_CLIENT_ID && (
                    <>

                      <div className="mt-3">
                        <button
                          type="button"
                          onClick={() => setShowDiagnostics((prev) => !prev)}
                          className={`w-full flex items-center justify-between px-3.5 py-2 rounded-xl border text-xs transition-colors ${
                            isDark
                              ? 'border-slate-800 bg-white/[0.03] text-slate-400 hover:text-slate-200 hover:border-slate-700'
                              : 'border-slate-200 bg-slate-50 text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <BarChart3 size={13} />
                            {showDiagnostics ? 'Hide auth diagnostics' : 'Show auth diagnostics'}
                          </span>
                          <ChevronDown size={14} className={`transition-transform duration-200 ${showDiagnostics ? 'rotate-180' : ''}`} />
                        </button>

                        {showDiagnostics && (
                          <div
                            className={`mt-2 p-2.5 rounded-xl border text-[11px] font-mono space-y-0.5 max-h-24 overflow-y-auto ${
                              isDark
                                ? 'bg-[#0c1524] border-slate-800 text-slate-400'
                                : 'bg-slate-50 border-slate-200 text-slate-600'
                            }`}
                          >
                            <div>Origin: <span className={isDark ? 'text-slate-200' : 'text-slate-900'}>{window.location.origin}</span></div>
                            <div>Client ID: <span className={isDark ? 'text-slate-200' : 'text-slate-900'}>{GOOGLE_CLIENT_ID.substring(0, 16)}...</span></div>
                            <div>API URL: <span className={isDark ? 'text-slate-200' : 'text-slate-900'}>{import.meta.env.VITE_API_URL || 'http://localhost:5000/api'}</span></div>
                            <div>
                              GSI loaded:{' '}
                              <span className={window.google?.accounts?.id ? 'text-emerald-400' : 'text-red-400'}>
                                {window.google?.accounts?.id ? 'Yes' : 'No'}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </motion.form>
              ) : step === 'forgot' ? (
                <motion.form
                  key="forgot-form"
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 12 }}
                  transition={{ duration: 0.2 }}
                  onSubmit={handleForgotSubmit}
                  noValidate
                >
                  <div className="mb-4">
                    <label htmlFor="forgot-email" className={`block text-[11px] font-bold uppercase tracking-wider mb-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Administrator Email
                    </label>
                    <div className="relative">
                      <Mail size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        id="forgot-email"
                        type="email"
                        name="forgotEmail"
                        autoComplete="email"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        value={forgotEmail}
                        onChange={(e) => {
                          setForgotEmail(e.target.value)
                          if (errors.forgotEmail) setErrors((prev) => ({ ...prev, forgotEmail: '' }))
                        }}
                        placeholder="Email Address"
                        className={`w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border focus:outline-none focus:ring-2 transition-all ${inputBaseClass} ${errors.forgotEmail ? '!border-red-500' : ''}`}
                      />
                    </div>
                    {errors.forgotEmail && <p className="text-red-400 text-[11px] mt-1 font-medium">{errors.forgotEmail}</p>}
                  </div>

                  <motion.button
                    type="submit"
                    disabled={loading}
                    whileHover={{ scale: loading ? 1 : 1.01 }}
                    whileTap={{ scale: loading ? 1 : 0.99 }}
                    className="w-full py-2.5 bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 text-white font-semibold text-sm rounded-xl shadow-[0_8px_24px_-6px_rgba(37,99,235,0.65)] transition-all disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Sending reset link...</>
                    ) : (
                      <><Mail size={17} />Send Reset Link</>
                    )}
                  </motion.button>

                  <div className="mt-4 flex items-center justify-between gap-2 text-xs sm:text-sm">
                    <button
                      type="button"
                      onClick={resetToCredentials}
                      className={`flex items-center gap-1.5 transition-colors ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
                    >
                      <ArrowLeft size={15} />
                      Back to sign in
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setError('')
                        setStatusSuccess('')
                        setErrors({})
                        setStep('reset')
                      }}
                      className="font-medium text-sky-500 hover:text-sky-400 transition-colors"
                    >
                      Have a reset token?
                    </button>
                  </div>
                </motion.form>
              ) : step === 'reset' ? (
                <motion.form
                  key="reset-form"
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 12 }}
                  transition={{ duration: 0.2 }}
                  onSubmit={handleResetSubmit}
                  noValidate
                >
                  {!urlResetToken && (
                    <div className="mb-3">
                      <label htmlFor="reset-token" className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        Reset Token
                      </label>
                      <input
                        id="reset-token"
                        type="text"
                        value={resetToken}
                        onChange={(e) => {
                          setResetToken(e.target.value)
                          if (errors.resetToken) setErrors((prev) => ({ ...prev, resetToken: '' }))
                        }}
                        placeholder="Paste reset token from your email"
                        className={`w-full px-3.5 py-2 text-sm rounded-xl border focus:outline-none focus:ring-2 transition-all ${inputBaseClass} ${errors.resetToken ? '!border-red-500' : ''}`}
                      />
                      {errors.resetToken && <p className="text-red-400 text-[11px] mt-1 font-medium">{errors.resetToken}</p>}
                    </div>
                  )}

                  <div className="mb-3">
                    <label htmlFor="reset-new-password" className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      New Password
                    </label>
                    <div className="relative">
                      <Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        id="reset-new-password"
                        type={showResetPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={resetNewPassword}
                        onChange={(e) => {
                          setResetNewPassword(e.target.value)
                          if (errors.resetNewPassword) setErrors((prev) => ({ ...prev, resetNewPassword: '' }))
                        }}
                        placeholder="••••••••"
                        className={`w-full pl-10 pr-10 py-2.5 text-sm rounded-xl border focus:outline-none focus:ring-2 transition-all ${inputBaseClass} ${errors.resetNewPassword ? '!border-red-500' : ''}`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowResetPassword((prev) => !prev)}
                        aria-label={showResetPassword ? 'Hide New Password' : 'Show New Password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 transition-colors"
                        tabIndex={-1}
                      >
                        {showResetPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                    {errors.resetNewPassword && <p className="text-red-400 text-[11px] mt-1 font-medium">{errors.resetNewPassword}</p>}
                  </div>

                  {resetNewPassword && (
                    <ul className={`mb-3 grid gap-1 text-[11px] sm:grid-cols-2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      {resetRequirements.map((reqItem) => (
                        <li key={reqItem.label} className={reqItem.met ? 'text-emerald-400' : ''}>
                          {reqItem.met ? '✓' : '○'} {reqItem.label}
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="mb-4">
                    <label htmlFor="reset-confirm-password" className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Confirm New Password
                    </label>
                    <div className="relative">
                      <Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        id="reset-confirm-password"
                        type={showResetConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={resetConfirmPassword}
                        onChange={(e) => {
                          setResetConfirmPassword(e.target.value)
                          if (errors.resetConfirmPassword) setErrors((prev) => ({ ...prev, resetConfirmPassword: '' }))
                        }}
                        placeholder="••••••••"
                        className={`w-full pl-10 pr-10 py-2.5 text-sm rounded-xl border focus:outline-none focus:ring-2 transition-all ${inputBaseClass} ${errors.resetConfirmPassword ? '!border-red-500' : ''}`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowResetConfirmPassword((prev) => !prev)}
                        aria-label={showResetConfirmPassword ? 'Hide Confirm New Password' : 'Show Confirm New Password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 transition-colors"
                        tabIndex={-1}
                      >
                        {showResetConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                    {errors.resetConfirmPassword && <p className="text-red-400 text-[11px] mt-1 font-medium">{errors.resetConfirmPassword}</p>}
                  </div>

                  <motion.button
                    type="submit"
                    disabled={loading}
                    whileHover={{ scale: loading ? 1 : 1.01 }}
                    whileTap={{ scale: loading ? 1 : 0.99 }}
                    className="w-full py-2.5 bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 text-white font-semibold text-sm rounded-xl shadow-[0_8px_24px_-6px_rgba(37,99,235,0.65)] transition-all disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Resetting password...</>
                    ) : (
                      <><KeyRound size={17} />Reset Password</>
                    )}
                  </motion.button>

                  <button
                    type="button"
                    onClick={resetToCredentials}
                    className={`w-full flex items-center justify-center gap-1.5 mt-3.5 text-xs sm:text-sm transition-colors ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
                  >
                    <ArrowLeft size={15} />
                    Back to sign in
                  </button>
                </motion.form>
              ) : (
                <motion.form
                  key="totp-form"
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 12 }}
                  transition={{ duration: 0.2 }}
                  onSubmit={handleTOTPSubmit}
                  noValidate
                >
                  <p className={`text-xs mb-3 text-center ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Enter the 6-digit code from your authenticator app.
                  </p>

                  <div className="mb-4">
                    <label className={`block text-[11px] font-bold uppercase tracking-wider mb-2 text-center ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Authentication Code
                    </label>
                    <div className="flex items-center justify-center gap-2">
                      {Array.from({ length: TOTP_LENGTH }, (_, i) => (
                        <input
                          key={i}
                          ref={(el) => { inputRefs.current[i] = el }}
                          type="text"
                          inputMode="numeric"
                          autoComplete={i === 0 ? 'one-time-code' : 'off'}
                          maxLength={1}
                          value={totpCode[i]}
                          onChange={(e) => handleTotpChange(i, e)}
                          onKeyDown={(e) => handleTotpKeyDown(i, e)}
                          onPaste={i === 0 ? handleTotpPaste : undefined}
                          onFocus={(e) => handleTotpFocus(i, e)}
                          className={`w-10 h-12 rounded-xl border-2 text-center text-xl font-bold font-mono outline-none transition-all ${
                            errors.totpCode
                              ? 'border-red-500 bg-red-500/10 text-red-400'
                              : totpCode[i]
                                ? 'border-sky-500 bg-sky-500/10'
                                : isDark
                                  ? 'border-slate-700 bg-[#0e1726] text-white focus:border-sky-400'
                                  : 'border-slate-300 bg-slate-50 text-slate-900 focus:border-sky-500'
                          }`}
                        />
                      ))}
                    </div>
                    {errors.totpCode && (
                      <p className="text-red-400 text-xs mt-2 text-center font-medium">
                        {errors.totpCode}
                      </p>
                    )}
                  </div>

                  <motion.button
                    type="submit"
                    disabled={loading || totpCode.join('').length !== TOTP_LENGTH}
                    whileHover={{ scale: loading || totpCode.join('').length !== TOTP_LENGTH ? 1 : 1.01 }}
                    whileTap={{ scale: loading || totpCode.join('').length !== TOTP_LENGTH ? 1 : 0.99 }}
                    className="w-full py-2.5 bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 text-white font-semibold text-sm rounded-xl shadow-[0_8px_24px_-6px_rgba(37,99,235,0.65)] transition-all disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Verifying...</>
                    ) : (
                      <><Shield size={17} />Verify & Sign In</>
                    )}
                  </motion.button>

                  <button
                    type="button"
                    onClick={resetToCredentials}
                    className={`w-full flex items-center justify-center gap-1.5 mt-3.5 text-xs sm:text-sm transition-colors ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
                  >
                    <ArrowLeft size={15} />
                    Back to credentials
                  </button>
                </motion.form>
              )}
            </AnimatePresence>

            {/* Footer Note */}
            <div className={`mt-4 flex items-center justify-center gap-1.5 text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              <ShieldCheck size={13} className="text-emerald-500 shrink-0" />
              <span>
                {step === 'credentials'
                  ? 'Secure Gateway — Unauthorized Access Prohibited'
                  : step === 'forgot'
                    ? 'Password Recovery — Reset Link Valid for 15 Minutes'
                    : step === 'reset'
                      ? 'Password Recovery — Set New Credentials'
                      : 'Protected Session — Step 2 of 2'}
              </span>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  )
}
