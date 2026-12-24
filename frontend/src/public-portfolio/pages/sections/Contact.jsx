import { useState, useRef, useEffect, Suspense, useCallback, useMemo, memo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { User, Mail, Phone, Send, MapPin } from 'lucide-react'
import { logPortfolioVisit, logPortfolioEngagement } from '../../../shared/services/api'
import { getContactContent, createMessage } from '../../../shared/services/contactService'
import { getSettings } from '../../../shared/services/settingsService'
import { useSocketRefresh } from '../../../shared/hooks/useSocketRefresh'
import GeodesicOrbScene3D from '../../../components/contact3d/GeodesicOrbScene3D'
import WebGLErrorBoundary from '../../../shared/components/WebGLErrorBoundary'
import GuillocheWaves from '../../components/ui/GuillocheWaves'
import FloatingCubesBackdrop from '../../components/ui/Floating3DCubes'

// 3D Physical Claymorphic Info Card with Layered Z-Depth and High-Contrast Visibility in Both Themes
function ContactInfoCard3D({ icon: Icon, title, subtitle, href }) {
  const cardRef = useRef(null)
  const [rotX, setRotX] = useState(0)
  const [rotY, setRotY] = useState(0)
  const [isHover, setIsHover] = useState(false)

  const handleMouseMove = (e) => {
    if (!cardRef.current) return
    const rect = cardRef.current.getBoundingClientRect()
    const x = e.clientX - rect.left - rect.width / 2
    const y = e.clientY - rect.top - rect.height / 2
    setRotX(-(y / (rect.height / 2)) * 14)
    setRotY((x / (rect.width / 2)) * 14)
  }

  const handleMouseLeave = () => {
    setRotX(0)
    setRotY(0)
    setIsHover(false)
  }

  const content = (
    <motion.div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setIsHover(true)}
      onMouseLeave={handleMouseLeave}
      animate={{
        rotateX: rotX,
        rotateY: rotY,
        y: isHover ? -6 : 0,
        scale: isHover ? 1.03 : 1,
      }}
      transition={{ type: 'spring', stiffness: 350, damping: 25 }}
      style={{
        transformStyle: 'preserve-3d',
        perspective: 800,
        borderRadius: '1.25rem',
      }}
      className="relative py-3.5 px-2.5 sm:px-3 flex flex-col items-center justify-center text-center cursor-pointer select-none group h-full bg-[#f4f7fb] dark:bg-[#1e293b] border border-white/90 dark:border-slate-700/80 shadow-[0_6px_16px_rgba(155,172,195,0.35)] dark:shadow-[0_8px_20px_rgba(0,0,0,0.5)] transition-colors"
    >
      {/* 3D Raised Circular Button / Podium */}
      <div
        className="w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center mb-2 transition-transform duration-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-md group-hover:scale-105"
        style={{
          transform: 'translateZ(26px)',
        }}
      >
        <Icon size={19} className="text-slate-800 dark:text-cyan-400 transition-colors" />
      </div>

      {/* Title with Elevated 3D Depth */}
      <span
        className="text-xs font-bold text-slate-900 dark:text-white tracking-tight block transition-colors"
        style={{ transform: 'translateZ(18px)' }}
      >
        {title}
      </span>

      {/* Subtitle with Elevated 3D Depth */}
      <span
        className="text-[10px] sm:text-[11px] text-slate-600 dark:text-slate-300 font-medium mt-0.5 leading-tight truncate max-w-full block transition-colors px-1"
        style={{ transform: 'translateZ(12px)' }}
      >
        {subtitle}
      </span>
    </motion.div>
  )

  if (href) {
    return (
      <a href={href} className="block h-full">
        {content}
      </a>
    )
  }

  return content
}

// 3D Physical Cylinder Social Coin Button Standing Upright on Floor with Visible Sides
function validate(values) {
  const errors = {}
  const name = (values.from_name || '').trim()
  const email = (values.reply_to || '').trim()
  const phone = (values.phone || '').trim()
  const message = (values.message || '').trim()

  if (!name) {
    errors.from_name = 'Full name is required'
  } else if (name.length < 2) {
    errors.from_name = 'Name must be at least 2 characters'
  }

  if (!email) {
    errors.reply_to = 'Email is required'
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.reply_to = 'Please enter a valid email'
  }

  if (phone && !/^[+]?[\d\s\-()]{7,20}$/.test(phone)) {
    errors.phone = 'Please enter a valid phone number'
  }

  if (!message) {
    errors.message = 'Message is required'
  } else if (message.length < 10) {
    errors.message = 'Message must be at least 10 characters'
  }

  return errors
}

export default function Contact() {
  const [result, setResult] = useState('')
  const [resultType, setResultType] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [content, setContent] = useState(null)

  const [values, setValues] = useState({ from_name: '', reply_to: '', phone: '', message: '' })
  const [errors, setErrors] = useState({})
  const [touched, setTouched] = useState({})
  const [contactFormEnabled, setContactFormEnabled] = useState(true)

  const fetchContactContent = useCallback(() => {
    getContactContent()
      .then(({ content }) => setContent(content))
      .catch(() => {})
  }, [])

  const fetchSettings = useCallback(() => {
    getSettings()
      .then(({ settings }) => {
        if (settings?.enableContactForm !== undefined) {
          setContactFormEnabled(settings.enableContactForm)
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    fetchContactContent()
    fetchSettings()
  }, [fetchContactContent, fetchSettings])

  useSocketRefresh('content:updated', fetchContactContent, { type: 'contact' })
  useSocketRefresh('contact:updated', fetchContactContent)
  useSocketRefresh('footer:updated', fetchContactContent)
  useSocketRefresh('content:updated', fetchSettings, { type: 'settings' })

  const validationErrors = validate(values)
  const isValid = Object.keys(validationErrors).length === 0

  const handleChange = (field) => (e) => {
    const val = e.target.value
    setValues((prev) => ({ ...prev, [field]: val }))
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: '' }))
  }

  const handleBlur = (field) => () => {
    setTouched((prev) => ({ ...prev, [field]: true }))
    const fieldErrors = validate({ ...values, [field]: values[field] })
    if (fieldErrors[field]) {
      setErrors((prev) => ({ ...prev, [field]: fieldErrors[field] }))
    }
  }

  const fieldError = (field) => {
    if (!touched[field]) return ''
    return errors[field] || validationErrors[field] || ''
  }

  const handleSubmit = async (e) => {
    e.preventDefault()

    setTouched({ from_name: true, reply_to: true, phone: true, message: true })
    const errs = validate(values)
    setErrors(errs)
    if (Object.keys(errs).length > 0) return

    setIsSubmitting(true)
    setResult('')

    const name = values.from_name.trim()
    const email = values.reply_to.trim()
    const phone = values.phone.trim()
    const message = values.message.trim()

    try {
      await createMessage({ name, email, phone, message })
      logPortfolioEngagement({ action: 'contact_submit', page: window.location.pathname })
      logPortfolioVisit({ viewerName: name, page: window.location.pathname })
      setResult('Message sent successfully! Thank you for your feedback — I will get back to you soon.')
      setResultType('success')
      setValues({ from_name: '', reply_to: '', phone: '', message: '' })
      setTouched({})
      setErrors({})
    } catch (err) {
      const serverMsg = err?.response?.data?.message
      const errMsg = serverMsg || 'Unable to send your message right now. Please try again in a moment.'
      setResult(errMsg)
      setResultType('error')
    } finally {
      setIsSubmitting(false)
    }
  }

  // Location, Email, and Phone data
  const locationText = content?.address || content?.locationHeadline || content?.location || 'Addis Ababa, Ethiopia'
  const emailText = content?.email || content?.emailAddress || 'desalegnky827@gmail.com'
  const phoneText = content?.phone || content?.phoneNumber || '+251 908 720 092'
  const mapLink = content?.mapLink || content?.locationMapUrl || ''

  // Social Links
  return (
    <section
      id="contact"
      className="relative min-h-screen py-16 sm:py-20 lg:py-24 bg-white dark:bg-[#1a1a2e] text-slate-900 dark:text-white transition-colors duration-300 overflow-hidden select-none"
      aria-label="Contact section"
    >
      {/* ── Monochromatic Purple Guilloche Ribbon Wave Background (matching other pages) ── */}
      <GuillocheWaves className="absolute inset-0 z-0 opacity-45 dark:opacity-35 pointer-events-none" />
      <FloatingCubesBackdrop />

      {/* ── Ambient Background Glow Orbs (matching About, Skills, Experience, and Projects) ── */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[800px] h-[500px] bg-slate-700/15 dark:bg-slate-800/25 rounded-full blur-[140px] pointer-events-none" />
      <div className="absolute top-1/3 left-10 w-[350px] h-[350px] bg-slate-800/10 dark:bg-slate-900/30 rounded-full blur-[100px] pointer-events-none" />
      <div className="absolute top-1/3 right-10 w-[350px] h-[350px] bg-[#2C3539]/10 dark:bg-black/30 rounded-full blur-[100px] pointer-events-none" />

      <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-7xl relative z-10 w-full">
        {/* ── Header with 3D Extruded Title: "Let's collaborate!" (Matching other pages) ── */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: false, margin: '-60px' }}
          transition={{ duration: 0.6 }}
          className="text-center mb-10 sm:mb-14"
        >
          {/* 3D Extruded Title: Let's collaborate! (Refined minimized text size) */}
          <h2 className="text-2xl sm:text-3xl md:text-4xl font-extrabold mb-3 tracking-wider uppercase font-sans text-slate-900 dark:text-white text-3d-extruded select-none transition-transform duration-300 hover:scale-[1.02]">
            Let&apos;s collaborate!
          </h2>

          {/* Subtitle */}
          <p className="text-sm sm:text-base md:text-lg text-slate-600 dark:text-slate-300 max-w-2xl mx-auto leading-relaxed px-4 font-normal">
            {content?.subtitle || "Have a 3D project or enterprise initiative in mind? Let's bring it to life together."}
          </p>

          {/* Decorative Diamond Accent Line: <> ◇ <> matching other pages */}
          <div className="flex items-center justify-center gap-3 mt-5">
            <div className="h-[1.5px] w-14 sm:w-20 bg-gradient-to-r from-transparent via-[#36454F] dark:via-slate-400 to-transparent" />
            <div className="w-2.5 h-2.5 rotate-45 border-2 border-[#36454F] dark:border-slate-300 shadow-[0_0_12px_rgba(54,69,79,0.6)] dark:shadow-[0_0_12px_rgba(255,255,255,0.4)]" />
            <div className="h-[1.5px] w-14 sm:w-20 bg-gradient-to-r from-transparent via-[#36454F] dark:via-slate-400 to-transparent" />
          </div>
        </motion.div>

        {/* ── Symmetrical 2-Column Stage (Equal Length and Width) ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-stretch max-w-6xl mx-auto">
          
          {/* ══════════════════════════════════════════════════════════════
              LEFT SIDE: Pure Claymorphic / Neumorphic Contact Form Card
              ══════════════════════════════════════════════════════════════ */}
          <div className="w-full flex justify-center h-full">
            <motion.div
              initial={{ opacity: 0, x: -40, y: 20 }}
              whileInView={{ opacity: 1, x: 0, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.7, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
              className="w-full h-full rounded-[2.25rem] p-6 sm:p-8 flex flex-col justify-between bg-[#f4f6f9] dark:bg-[#1e232d] text-slate-900 dark:text-white"
              style={{
                boxShadow: `
                  14px 14px 32px rgba(166, 180, 200, 0.45),
                  -14px -14px 32px rgba(255, 255, 255, 0.95),
                  inset 1px 1px 2px rgba(255, 255, 255, 0.8),
                  inset -1px -1px 2px rgba(166, 180, 200, 0.2)
                `,
                border: '1px solid rgba(255, 255, 255, 0.8)',
              }}
            >
              <div>
                {/* Top Accent Subtitle with Horizontal Line */}
                <div className="flex items-center gap-3 mb-1.5">
                  <div className="w-8 h-[2px] bg-slate-500 rounded-full" />
                  <span className="text-xs sm:text-sm font-semibold tracking-wide text-slate-600 dark:text-slate-300">
                    Get In Touch
                  </span>
                </div>

                {/* Main Headline */}
                <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight mb-1.5">
                  Contact Me
                </h2>

                {/* Subtitle */}
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed mb-5 font-medium">
                  {content?.subtitle || "Have a 3D project in mind? Let's bring it to life together."}
                </p>
              </div>

              {/* Form Element */}
              {!contactFormEnabled ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-10 px-4 rounded-2xl bg-[#ebf0f5] dark:bg-[#161a23]">
                  <Mail size={28} className="text-slate-500 dark:text-slate-400 mb-3" />
                  <p className="text-sm font-bold text-slate-800 dark:text-white mb-1">
                    Contact form is currently paused
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                    Please reach out directly via email or phone using the contact cards.
                  </p>
                  <a
                    href={`mailto:${emailText}`}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-slate-900 dark:bg-sky-600 hover:opacity-90 transition-opacity"
                  >
                    Email {emailText}
                  </a>
                </div>
              ) : (
              <form onSubmit={handleSubmit} className="space-y-3.5 flex-1 flex flex-col justify-between" noValidate>
                {/* Full Name */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 ml-1">
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <div
                    className="flex items-center px-3.5 py-2.5 rounded-xl transition-all duration-200 bg-[#ebf0f5] dark:bg-[#161a23]"
                    style={{
                      boxShadow: `
                        inset 3px 3px 6px rgba(166, 180, 200, 0.45),
                        inset -3px -3px 6px rgba(255, 255, 255, 0.9)
                      `,
                    }}
                  >
                    <User size={16} className="text-slate-500 dark:text-slate-400 mr-2.5 shrink-0" />
                    <input
                      type="text"
                      name="from_name"
                      value={values.from_name}
                      onChange={handleChange('from_name')}
                      onBlur={handleBlur('from_name')}
                      placeholder="e.g. John Doe"
                      className="w-full bg-transparent text-sm text-slate-800 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 font-medium focus:outline-none"
                    />
                  </div>
                  {fieldError('from_name') && (
                    <p className="text-[11px] text-rose-500 font-semibold mt-1 ml-2">{fieldError('from_name')}</p>
                  )}
                </div>

                {/* Email Address */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 ml-1">
                    Email Address <span className="text-rose-500">*</span>
                  </label>
                  <div
                    className="flex items-center px-3.5 py-2.5 rounded-xl transition-all duration-200 bg-[#ebf0f5] dark:bg-[#161a23]"
                    style={{
                      boxShadow: `
                        inset 3px 3px 6px rgba(166, 180, 200, 0.45),
                        inset -3px -3px 6px rgba(255, 255, 255, 0.9)
                      `,
                    }}
                  >
                    <Mail size={16} className="text-slate-500 dark:text-slate-400 mr-2.5 shrink-0" />
                    <input
                      type="email"
                      name="reply_to"
                      value={values.reply_to}
                      onChange={handleChange('reply_to')}
                      onBlur={handleBlur('reply_to')}
                      placeholder="e.g. john@example.com"
                      className="w-full bg-transparent text-sm text-slate-800 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 font-medium focus:outline-none"
                    />
                  </div>
                  {fieldError('reply_to') && (
                    <p className="text-[11px] text-rose-500 font-semibold mt-1 ml-2">{fieldError('reply_to')}</p>
                  )}
                </div>

                {/* Phone Number (Optional) */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 ml-1">
                    Phone Number <span className="text-slate-400 dark:text-slate-500 font-normal">(Optional)</span>
                  </label>
                  <div
                    className="flex items-center px-3.5 py-2.5 rounded-xl transition-all duration-200 bg-[#ebf0f5] dark:bg-[#161a23]"
                    style={{
                      boxShadow: `
                        inset 3px 3px 6px rgba(166, 180, 200, 0.45),
                        inset -3px -3px 6px rgba(255, 255, 255, 0.9)
                      `,
                    }}
                  >
                    <Phone size={16} className="text-slate-500 dark:text-slate-400 mr-2.5 shrink-0" />
                    <input
                      type="tel"
                      name="phone"
                      value={values.phone}
                      onChange={handleChange('phone')}
                      onBlur={handleBlur('phone')}
                      placeholder="e.g. +1 (555) 123-4567"
                      className="w-full bg-transparent text-sm text-slate-800 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 font-medium focus:outline-none"
                    />
                  </div>
                  {fieldError('phone') && (
                    <p className="text-[11px] text-rose-500 font-semibold mt-1 ml-2">{fieldError('phone')}</p>
                  )}
                </div>

                {/* Message */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 ml-1">
                    Message <span className="text-rose-500">*</span>
                  </label>
                  <div
                    className="px-3.5 py-2.5 rounded-xl transition-all duration-200 bg-[#ebf0f5] dark:bg-[#161a23]"
                    style={{
                      boxShadow: `
                        inset 3px 3px 6px rgba(166, 180, 200, 0.45),
                        inset -3px -3px 6px rgba(255, 255, 255, 0.9)
                      `,
                    }}
                  >
                    <textarea
                      name="message"
                      rows={3}
                      value={values.message}
                      onChange={handleChange('message')}
                      onBlur={handleBlur('message')}
                      placeholder="Write your message here..."
                      className="w-full bg-transparent text-sm text-slate-800 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 font-medium focus:outline-none resize-none"
                    />
                  </div>
                  {fieldError('message') && (
                    <p className="text-[11px] text-rose-500 font-semibold mt-1 ml-2">{fieldError('message')}</p>
                  )}
                </div>

                {/* Submission Feedback Message */}
                <AnimatePresence>
                  {result && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      className={`p-3 rounded-xl text-xs font-bold text-center ${
                        resultType === 'success'
                          ? 'bg-emerald-100/90 text-emerald-800 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                          : 'bg-rose-100/90 text-rose-800 border border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                      }`}
                    >
                      <p>{result}</p>
                      {resultType === 'error' && (
                        <a
                          href={`mailto:${emailText}?subject=${encodeURIComponent(`Portfolio Contact from ${values.from_name.trim() || 'Visitor'}`)}&body=${encodeURIComponent(values.message.trim())}`}
                          className="inline-block mt-1.5 underline font-semibold hover:opacity-80"
                        >
                          Or send directly via email ({emailText})
                        </a>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Send Message Button (Dark Claymorphic Pill) */}
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full mt-1 py-3 px-6 rounded-xl text-sm font-bold text-white flex items-center justify-center gap-2 transition-all duration-200 hover:scale-[1.01] active:scale-[0.99] cursor-pointer shadow-md"
                  style={{
                    background: 'linear-gradient(145deg, #2b313a, #1a1e24)',
                    boxShadow: `
                      5px 5px 14px rgba(30, 41, 59, 0.35),
                      -2px -2px 6px rgba(255, 255, 255, 0.4),
                      inset 0 1px 1px rgba(255, 255, 255, 0.2)
                    `,
                  }}
                >
                  <Send size={15} />
                  <span>{isSubmitting ? 'Sending...' : 'Send Message'}</span>
                </button>
              </form>
              )}
            </motion.div>
          </div>

          {/* ══════════════════════════════════════════════════════════════
              RIGHT SIDE: 3D Geodesic Orb & Contact Info / Social Pills
              ══════════════════════════════════════════════════════════════ */}
          <div className="w-full flex flex-col justify-between h-full pl-0 lg:pl-4">
            {/* 1. 3D Geodesic Metallic Orb Scene (Arrives after form) */}
            <motion.div
              initial={{ opacity: 0, scale: 0.8, y: -20 }}
              whileInView={{ opacity: 1, scale: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.7, delay: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="w-full h-[220px] sm:h-[240px] lg:h-[250px] relative flex items-center justify-center overflow-visible mb-1"
            >
              <WebGLErrorBoundary fallback={<div className="w-24 h-24 rounded-full bg-sky-500/10 flex items-center justify-center text-xs font-mono text-sky-400">3D Orb</div>}>
                <Suspense
                  fallback={
                    <div className="w-36 h-36 rounded-full bg-slate-200/60 animate-pulse flex items-center justify-center" />
                  }
                >
                  <GeodesicOrbScene3D className="w-full h-full" />
                </Suspense>
              </WebGLErrorBoundary>
            </motion.div>

            {/* 2. Contact Information Block (Arrives after Orb) */}
            <motion.div
              initial={{ opacity: 0, x: 30, y: 15 }}
              whileInView={{ opacity: 1, x: 0, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.6, delay: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className="w-full text-left pt-1 flex flex-col justify-between"
            >
              <div>
                <h3 className="text-2xl sm:text-3xl font-extrabold text-[#111827] dark:text-white tracking-tight mb-1">
                  Contact Information
                </h3>
                <p className="text-xs sm:text-sm text-[#4b5563] dark:text-slate-300 font-medium leading-relaxed mb-4">
                  Feel free to reach out. I&apos;m always open to collaborations, project inquiries, or just to say hello!
                </p>
              </div>

              {/* 3 Minimized Soft Clay Neumorphic 3D Interactive Cards (Staggered one by one) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
                {/* Location Card */}
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.45, delay: 0.5 }}
                >
                  <ContactInfoCard3D
                    icon={MapPin}
                    title="Location"
                    subtitle={locationText}
                    href={mapLink || undefined}
                  />
                </motion.div>

                {/* Email Card */}
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.45, delay: 0.62 }}
                >
                  <ContactInfoCard3D
                    icon={Mail}
                    title="Email"
                    subtitle={emailText}
                    href={`mailto:${emailText}`}
                  />
                </motion.div>

                {/* Phone Card */}
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.45, delay: 0.74 }}
                >
                  <ContactInfoCard3D
                    icon={Phone}
                    title="Phone"
                    subtitle={phoneText}
                    href={`tel:${phoneText.replace(/\s+/g, '')}`}
                  />
                </motion.div>
              </div>


            </motion.div>
          </div>
        </div>
      </div>
    </section>
  )
}
