import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Eye, EyeOff, LogIn, AlertCircle, Shield, ArrowLeft, Smartphone, Bug, ExternalLink } from 'lucide-react'
import { useAuth } from './AuthContext'
import { login as loginApi, verify2FA as verify2FAApi, googleAuth } from '../../shared/services/authService'


const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID
const TOTP_LENGTH = 6

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [errors, setErrors] = useState({})

  const [step, setStep] = useState('credentials')
  const [verifiedEmail, setVerifiedEmail] = useState('')
  const [totpCode, setTotpCode] = useState(Array.from({ length: TOTP_LENGTH }, () => ''))
  const [googleLoading, setGoogleLoading] = useState(false)
  const [gsiError, setGsiError] = useState('')
  const [showDiagnostics, setShowDiagnostics] = useState(false)
  const inputRefs = useRef([])
  const navigatingRef = useRef(false)
  const googleButtonRef = useRef(null)
  const googleRenderedElement = useRef(null)
  const rememberMeRef = useRef(rememberMe)

  const { setAuth, isAuthenticated, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = location.state?.from || '/admin/dashboard'

  useEffect(() => {
    if (authLoading) return
    if (isAuthenticated && !navigatingRef.current) {
      navigatingRef.current = true
      navigate(from, { replace: true })
    }
  }, [isAuthenticated, navigate, from, authLoading])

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
    setGsiError('')
    setGoogleLoading(true)
    try {
      const data = await googleAuth(response.credential, rememberMeRef.current)
      if (data?.require2FA) {
        setVerifiedEmail(data.tempToken)
        setStep('totp')
      } else if (data?.success) {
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
        const buttonWidth = Math.min(400, Math.max(220, Math.round(element.offsetWidth || 320)))
        window.google.accounts.id.renderButton(element, {
          theme: 'outline',
          size: 'large',
          width: buttonWidth,
          shape: 'rectangular',
          text: 'continue_with',
          logo_alignment: 'left',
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
    setLoading(true)

    try {
      const data = await loginApi(email.trim(), password, rememberMe)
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

  const handleTOTPSubmit = async (e) => {
    e.preventDefault()
    if (!validateTOTP()) return
    setError('')
    setLoading(true)

    const code = totpCode.join('')

    try {
      const data = await verify2FAApi(verifiedEmail, code, rememberMe)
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
    setErrors({})
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-black px-4 py-8">
      <motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: 'easeOut' }}
        className="w-full max-w-md"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.1, duration: 0.4 }}
          className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl p-8 border border-gray-200 dark:border-slate-800"
        >
          <div className="text-center mb-8">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, type: 'spring', stiffness: 200, damping: 15 }}
              className="w-16 h-16 rounded-2xl bg-sky-600 text-white text-xl font-black flex items-center justify-center mx-auto mb-4 shadow-lg"
            >
              ደካ
            </motion.div>
            <AnimatePresence mode="wait">
              {step === 'credentials' ? (
                <motion.div
                  key="creds-title"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ delay: 0.3 }}
                >
                  <h1 className="text-2xl font-black text-gray-900 dark:text-white">Welcome Back, Desalegn</h1>
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                    Verify your identity to manage your professional workspace.
                  </p>
                </motion.div>
              ) : (
                <motion.div
                  key="totp-title"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ delay: 0.1 }}
                >
                  <div className="w-12 h-12 rounded-xl bg-sky-100 dark:bg-sky-900/30 flex items-center justify-center mx-auto mb-3">
                    <Smartphone size={24} className="text-sky-600 dark:text-sky-400" />
                  </div>
                  <h1 className="text-2xl font-black text-gray-900 dark:text-white">Two-Factor Authentication</h1>
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                    A secure verification code is required to proceed.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {gsiError && (
            <motion.div
              initial={{ opacity: 0, y: -10, height: 0 }}
              animate={{ opacity: 1, y: 0, height: 'auto' }}
              exit={{ opacity: 0 }}
              className="mb-4 p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 flex items-start gap-3"
            >
              <AlertCircle size={18} className="text-amber-500 shrink-0 mt-0.5" />
              <span className="text-amber-700 dark:text-amber-400 text-sm font-medium">{gsiError}</span>
            </motion.div>
          )}

          {error && (
            <motion.div
              initial={{ opacity: 0, y: -10, height: 0 }}
              animate={{ opacity: 1, y: 0, height: 'auto' }}
              exit={{ opacity: 0 }}
              className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 flex items-start gap-3"
            >
              <AlertCircle size={18} className="text-red-500 shrink-0 mt-0.5" />
              <span className="text-red-700 dark:text-red-400 text-sm font-medium">{error}</span>
            </motion.div>
          )}

          <AnimatePresence mode="wait">
            {step === 'credentials' ? (
              <motion.form
                key="creds-form"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.25 }}
                onSubmit={handleCredentialsSubmit}
                noValidate
              >
                <div className="mb-5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1.5">Email</label>
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); if (errors.email) setErrors((prev) => ({ ...prev, email: '' })) }}
                    placeholder="Enter your administrator email"
                    className={`w-full px-4 py-3 rounded-xl border bg-white dark:bg-slate-800 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all ${errors.email ? 'border-red-500 dark:border-red-500' : 'border-gray-300 dark:border-slate-700'}`}
                  />
                  {errors.email && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-red-500 text-xs mt-1 font-medium">{errors.email}</motion.p>}
                </div>

                <div className="mb-5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1.5">Password</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      name="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => { setPassword(e.target.value); if (errors.password) setErrors((prev) => ({ ...prev, password: '' })) }}
                      placeholder="••••••••"
                      className={`w-full px-4 py-3 pr-12 rounded-xl border bg-white dark:bg-slate-800 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all ${errors.password ? 'border-red-500 dark:border-red-500' : 'border-gray-300 dark:border-slate-700'}`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                      tabIndex={-1}
                    >
                      {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                    </button>
                  </div>
                  {errors.password && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-red-500 text-xs mt-1 font-medium">{errors.password}</motion.p>}
                </div>

                <div className="mb-6">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 rounded border-gray-300 dark:border-slate-600 text-primary focus:ring-primary/50"
                    />
                    <span className="text-sm text-gray-600 dark:text-gray-400">Remember me</span>
                  </label>
                </div>

                <motion.button
                  type="submit"
                  disabled={loading}
                  whileHover={{ scale: loading ? 1 : 1.02 }}
                  whileTap={{ scale: loading ? 1 : 0.98 }}
                  className="w-full py-3.5 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-xl hover:shadow-lg hover:shadow-sky-500/25 transition-all disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {loading ? (
                    <><div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />Signing in...</>
                  ) : (
                    <><LogIn size={18} />Sign In</>
                  )}
                </motion.button>

                {GOOGLE_CLIENT_ID && (
                  <>
                    <div className="flex items-center gap-3 my-5">
                      <div className="flex-1 h-px bg-gray-300 dark:bg-slate-700" />
                      <span className="text-xs font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wider">or continue with</span>
                      <div className="flex-1 h-px bg-gray-300 dark:bg-slate-700" />
                    </div>

                    <div className="relative w-full min-h-[40px]">
                      {!gsiError && (
                        <div
                          ref={googleButtonRef}
                          className={`w-full min-h-[40px] ${googleLoading ? 'invisible' : ''}`}
                        />
                      )}
                      {googleLoading && (
                        <div className="absolute inset-0 w-full py-3 flex items-center justify-center gap-2 border border-gray-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800">
                          <div className="w-5 h-5 border-2 border-gray-300 dark:border-gray-600 border-t-sky-600 rounded-full animate-spin" />
                          <span className="text-sm text-gray-500 dark:text-gray-400">Connecting to Google...</span>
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
                          className="w-full py-3 px-4 border border-amber-300 dark:border-amber-700 rounded-xl bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 text-sm font-medium hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors"
                        >
                          Retry Google Sign-In
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowDiagnostics((prev) => !prev)}
                      className="mt-2 w-full flex items-center justify-center gap-1.5 text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                    >
                      <Bug size={12} />
                      {showDiagnostics ? 'Hide' : 'Show'} auth diagnostics
                    </button>

                    {showDiagnostics && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        className="mt-3 p-3 rounded-lg bg-gray-100 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-xs font-mono text-gray-600 dark:text-gray-400 space-y-1"
                      >
                        <div>Origin: <span className="text-gray-900 dark:text-gray-200">{window.location.origin}</span></div>
                        <div>Client ID: <span className="text-gray-900 dark:text-gray-200">{GOOGLE_CLIENT_ID.substring(0, 16)}...</span></div>
                        <div>API URL: <span className="text-gray-900 dark:text-gray-200">{import.meta.env.VITE_API_URL || 'http://localhost:5000/api'}</span></div>
                        <div>Production: <span className="text-gray-900 dark:text-gray-200">{String(import.meta.env.PROD)}</span></div>
                        <div>
                          GSI loaded:{' '}
                          <span className={window.google?.accounts?.id ? 'text-green-600' : 'text-red-600'}>
                            {window.google?.accounts?.id ? 'Yes' : 'No'}
                          </span>
                        </div>
                      </motion.div>
                    )}
                  </>
                )}
              </motion.form>
            ) : (
              <motion.form
                key="totp-form"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                transition={{ duration: 0.25 }}
                onSubmit={handleTOTPSubmit}
                noValidate
              >
                <p className="text-xs text-gray-500 dark:text-gray-400 mb-4 text-center">
                  Please open your hardware or software authenticator app to retrieve your temporary 6-digit access token.
                </p>

                <div className="mb-6">
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2 text-center">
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
                        className={`w-11 h-14 rounded-xl border-2 text-center text-2xl font-bold font-mono outline-none transition-all ${
                          errors.totpCode
                            ? 'border-red-400 dark:border-red-500 bg-red-50 dark:bg-red-900/10 text-red-600 dark:text-red-400'
                            : totpCode[i]
                              ? 'border-primary bg-primary/5 dark:bg-primary/10 text-gray-900 dark:text-white'
                              : 'border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-white focus:border-primary/50 focus:ring-2 focus:ring-primary/20'
                        }`}
                      />
                    ))}
                  </div>
                  {errors.totpCode && (
                    <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-red-500 text-xs mt-2 text-center font-medium">
                      {errors.totpCode}
                    </motion.p>
                  )}
                </div>

                <motion.button
                  type="submit"
                  disabled={loading || totpCode.join('').length !== TOTP_LENGTH}
                  whileHover={{ scale: loading || totpCode.join('').length !== TOTP_LENGTH ? 1 : 1.02 }}
                  whileTap={{ scale: loading || totpCode.join('').length !== TOTP_LENGTH ? 1 : 0.98 }}
                  className="w-full py-3.5 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-xl hover:shadow-lg hover:shadow-sky-500/25 transition-all disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {loading ? (
                    <><div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />Verifying...</>
                  ) : (
                    <><Shield size={18} />Verify & Sign In</>
                  )}
                </motion.button>

                <button
                  type="button"
                  onClick={resetToCredentials}
                  className="w-full flex items-center justify-center gap-1.5 mt-4 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors"
                >
                  <ArrowLeft size={16} />
                  Back to credentials
                </button>
              </motion.form>
            )}
          </AnimatePresence>

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.6 }}
            className="mt-6 text-center text-xs text-gray-400 dark:text-gray-500"
          >
            {step === 'credentials' ? 'Secure Gateway — Unauthorized Access Prohibited' : 'Protected Session — Step 2 of 2'}
          </motion.p>
        </motion.div>
      </motion.div>
    </div>
  )
}
