import { useState, useEffect, useMemo, useCallback } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Mail, Phone, MapPin, Send, Heart, ExternalLink, Loader2 } from 'lucide-react'
import { getFooterContent, subscribeNewsletter } from '../../shared/services/footerService'
import { getNavbarSettings } from '../../shared/services/navigationService'
import { useSiteSettings } from '../../shared/context/SiteSettingsContext'
import { useSocketRefresh } from '../../shared/hooks/useSocketRefresh'
import { resolveSocialIcon } from '../../shared/utils/socialIcons'
import Logo from '../../shared/components/Logo'
import FormattedText from '../../shared/components/FormattedText'

const DEFAULT_QUICK_LINKS = [
  { label: 'About', href: '#about' },
  { label: 'Skills', href: '#skills' },
  { label: 'Experience', href: '#experience' },
  { label: 'Projects', href: '#projects' },
  { label: 'Contact', href: '#contact' },
]

const DEFAULT_SOCIAL_LINKS = [
  { icon: resolveSocialIcon('github'), href: 'https://github.com/desalegnkasayemuluyekasaye-tech', title: 'GitHub' },
  { icon: resolveSocialIcon('linkedin'), href: 'https://linkedin.com', title: 'LinkedIn' },
  { icon: resolveSocialIcon('telegram'), href: 'https://t.me/Abirsh13', title: 'Telegram' },
  { icon: resolveSocialIcon('youtube'), href: 'https://youtube.com', title: 'YouTube' },
]

export default function Footer() {
  const navigate = useNavigate()
  const location = useLocation()
  const currentYear = new Date().getFullYear()
  const { settings: siteSettings } = useSiteSettings()
  const [content, setContent] = useState(null)
  const [ns, setNs] = useState(null)
  const [newsletterEmail, setNewsletterEmail] = useState('')
  const [newsletterStatus, setNewsletterStatus] = useState(null) // { type: 'success' | 'error', text: string }
  const [newsletterSubmitting, setNewsletterSubmitting] = useState(false)

  const fetchFooterContent = useCallback(() => {
    getFooterContent()
      .then(({ content }) => setContent(content))
      .catch(() => {})
  }, [])

  const fetchNavbarSettings = useCallback(() => {
    getNavbarSettings()
      .then((res) => setNs(res.settings || null))
      .catch(() => {})
  }, [])

  useEffect(() => {
    fetchFooterContent()
    fetchNavbarSettings()
  }, [fetchFooterContent, fetchNavbarSettings])

  useSocketRefresh('content:updated', fetchFooterContent, { type: 'footer' })
  useSocketRefresh('footer:updated', fetchFooterContent)
  useSocketRefresh('content:updated', fetchNavbarSettings, { type: 'navbar' })

  const mergedSettings = useMemo(() => ({
    ...siteSettings,
    logoImage: ns?.logo || siteSettings?.logoImage || '',
    logoSvg: ns?.logoSvg || siteSettings?.logoSvg || '',
    brandName: ns?.brandName || siteSettings?.brandName || '',
    logoText: ns?.logoAlt || siteSettings?.logoText || '',
    logoWidth: ns?.logoWidth ?? siteSettings?.logoWidth ?? 36,
    logoHeight: ns?.logoHeight ?? siteSettings?.logoHeight ?? 36,
    logoBorderRadius: ns?.logoBorderRadius ?? siteSettings?.logoBorderRadius ?? 8,
    logoBgColor: ns?.logoBgColor || siteSettings?.logoBgColor || 'transparent',
    logoPosition: ns?.logoPosition || siteSettings?.logoPosition || 'left',
    logoEnabled: ns?.logoEnabled !== false,
  }), [siteSettings, ns])

  const brandName = mergedSettings?.brandName || content?.brandName || 'Desalegn Kasaye'
  const emailAddress = content?.emailAddress || siteSettings?.email || 'desalegnky827@gmail.com'
  const phoneNumber = content?.phoneNumber || siteSettings?.phone || '+251 908 720 092'
  const locationHeadline = content?.locationHeadline || 'Addis Ababa, Ethiopia'
  const mapUrl = content?.locationMapUrl || ''

  // Dynamic or fallback navigation links
  const quickLinks = useMemo(() => {
    if (content?.navigation && content.navigation.length > 0) {
      return content.navigation.map((n) => ({
        label: n.label,
        href: n.url,
      }))
    }
    return DEFAULT_QUICK_LINKS
  }, [content?.navigation])

  // Dynamic or fallback social links
  const socialLinks = useMemo(() => {
    if (content?.socialLinks && content.socialLinks.length > 0) {
      const active = content.socialLinks
        .filter((s) => s.active !== false && s.url)
        .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0))

      if (active.length > 0) {
        return active.map((s) => ({
          icon: resolveSocialIcon(s.platform),
          href: s.url,
          title: s.platform ? s.platform.charAt(0).toUpperCase() + s.platform.slice(1) : 'Link',
        }))
      }
    }
    return DEFAULT_SOCIAL_LINKS
  }, [content?.socialLinks])

  // Phone protocol resolver
  const phoneHref = useMemo(() => {
    const cleanNumber = phoneNumber.replace(/[^+\d]/g, '')
    if (content?.phoneProtocol === 'whatsapp') {
      return `https://wa.me/${cleanNumber.replace('+', '')}`
    }
    if (content?.phoneProtocol === 'telegram') {
      return `https://t.me/${cleanNumber}`
    }
    if (content?.phoneProtocol === 'custom' && content?.phoneCustomUrl) {
      return content.phoneCustomUrl
    }
    return `tel:${cleanNumber}`
  }, [phoneNumber, content?.phoneProtocol, content?.phoneCustomUrl])

  const scrollToSection = (e, href) => {
    if (!href || !href.startsWith('#')) return
    e.preventDefault()
    const targetId = href.replace('#', '')
    const target = document.getElementById(targetId)
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } else {
      window.location.hash = href
    }
  }

  const handleNewsletterSubmit = async (e) => {
    e.preventDefault()
    const cleanEmail = newsletterEmail.trim()
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setNewsletterStatus({ type: 'error', text: 'Please enter a valid email address.' })
      return
    }
    setNewsletterSubmitting(true)
    setNewsletterStatus(null)
    try {
      const res = await subscribeNewsletter(cleanEmail, 'footer')
      setNewsletterStatus({
        type: 'success',
        text: res?.message || 'Thank you for subscribing!',
      })
      setNewsletterEmail('')
    } catch (err) {
      setNewsletterStatus({
        type: 'error',
        text: err.response?.data?.message || 'Could not subscribe right now. Please try again.',
      })
    } finally {
      setNewsletterSubmitting(false)
    }
  }

  const copyrightText = useMemo(() => {
    const raw = content?.copyrightText || '© {year} {brandName}. All rights reserved.'
    return raw
      .replace(/{year}/g, currentYear)
      .replace(/{brandName}/g, brandName)
  }, [content?.copyrightText, currentYear, brandName])

  return (
    <footer className="relative w-full py-12 px-3 sm:px-6 bg-white dark:bg-[#1a1a2e] flex flex-col items-center justify-center transition-colors duration-300">
      {/* ── Outer Monitor Unit Container ── */}
      <div className="relative w-full max-w-6xl mx-auto flex flex-col items-center">
        {/* Top-Mounted Monitor Webcam (matches reference photo) */}
        <div className="relative z-20 flex flex-col items-center -mb-2">
          {/* Webcam body */}
          <div className="w-16 sm:w-20 h-6 sm:h-7 rounded-t-lg bg-[#181a20] border-t border-x border-slate-700/80 shadow-2xl flex items-center justify-between px-3">
            {/* Ambient sensor */}
            <div className="w-1.5 h-1.5 rounded-full bg-slate-800 ring-1 ring-slate-700" />
            {/* Center camera glass lens */}
            <div className="w-3.5 h-3.5 rounded-full bg-black ring-1 ring-slate-600 flex items-center justify-center shadow-inner">
              <div className="w-1.5 h-1.5 rounded-full bg-[#1e3a8a]/90 flex items-center justify-center">
                <div className="w-0.5 h-0.5 rounded-full bg-blue-300" />
              </div>
            </div>
            {/* Status LED */}
            <div className="w-1.5 h-1.5 rounded-full bg-slate-800" />
          </div>
          {/* Webcam monitor mount clip */}
          <div className="w-10 h-2 bg-[#252833] rounded-b" />
        </div>

        {/* ── Monitor Bezel Frame (Clean edge without dark outline) ── */}
        <div className="relative w-full rounded-[2rem] bg-white dark:bg-[#1a1a2e] shadow-[0_20px_50px_-15px_rgba(0,0,0,0.25)] overflow-hidden">
          {/* ══════════════════════════════════════════════════════
              UPPER SECTION (White background matching reference)
             ══════════════════════════════════════════════════════ */}
          <div className="pt-10 sm:pt-14 pb-8 sm:pb-10 px-4 sm:px-8 text-center bg-white dark:bg-[#1a1a2e]">
            {/* Header with decorative flanking lines */}
            <div className="flex items-center justify-center gap-4 sm:gap-8 max-w-2xl mx-auto mb-2">
              <div className="h-[1px] flex-1 bg-slate-300 dark:bg-slate-700" />
              <h2 className="text-xl sm:text-3xl md:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight font-sans">
                Let's Stay Connected
              </h2>
              <div className="h-[1px] flex-1 bg-slate-300 dark:bg-slate-700" />
            </div>

            {/* Subtitle */}
            <p className="text-xs sm:text-sm md:text-base text-slate-500 dark:text-slate-400 font-medium mb-6">
              Follow me for updates and more projects.
            </p>

            {/* Social Icons Row (Black circular pills matching reference) */}
            <div className="flex items-center justify-center gap-3 sm:gap-4 flex-wrap">
              {socialLinks.map((item, idx) => {
                const Icon = item.icon
                return (
                  <motion.a
                    key={idx}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    whileHover={{ scale: 1.1, y: -2 }}
                    whileTap={{ scale: 0.95 }}
                    className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#111827] text-white flex items-center justify-center shadow-md hover:bg-slate-800 transition-colors"
                    aria-label={item.title}
                    title={item.title}
                  >
                    <Icon size={19} />
                  </motion.a>
                )
              })}
            </div>
          </div>

          {/* ══════════════════════════════════════════════════════
              LOWER SECTION (Dark Charcoal Card matching reference)
             ══════════════════════════════════════════════════════ */}
          <div className="mx-3 sm:mx-6 md:mx-8 mb-4 sm:mb-6 rounded-[1.75rem] sm:rounded-[2rem] bg-[#111827] text-white p-6 sm:p-9 md:p-11 shadow-2xl">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-10 text-left">
              {/* ── Column 1: Profile & Brand Overview ── */}
              <div className="flex flex-col items-start">
                {/* Home Page Portfolio Logo */}
                <div className="mb-4">
                  <Logo
                    settings={mergedSettings}
                    showText={false}
                    linkTo="/"
                    onNavClick={(e) => {
                      e.preventDefault()
                      if (location.pathname === '/' || location.pathname === '/home') {
                        window.scrollTo({ top: 0, behavior: 'smooth' })
                      } else {
                        navigate('/')
                      }
                    }}
                  />
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight mb-1">
                  {brandName}
                </h3>

                {/* Formatted Brand Narrative */}
                <div className="text-xs text-slate-400 leading-relaxed font-normal">
                  {content?.brandDescription ? (
                    <FormattedText text={content.brandDescription} />
                  ) : (
                    <>
                      <p className="font-semibold text-slate-300 mb-1">Fullstack & Flutter Developer</p>
                      <p>Build. Innovate. Inspire.</p>
                    </>
                  )}
                </div>
              </div>

              {/* ── Column 2: Quick Links ── */}
              <div>
                <h4 className="text-sm font-bold text-white uppercase tracking-wider mb-4">
                  Quick Links
                </h4>
                <ul className="space-y-2.5 text-xs sm:text-sm">
                  {quickLinks.map((link, idx) => (
                    <li key={idx}>
                      <a
                        href={link.href}
                        onClick={(e) => scrollToSection(e, link.href)}
                        className="text-slate-400 hover:text-white transition-colors flex items-center gap-1.5 group font-medium cursor-pointer"
                      >
                        <span className="text-slate-500 group-hover:text-white transition-colors">&gt;</span>
                        <span>{link.label}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>

              {/* ── Column 3: Contact Info ── */}
              <div>
                <h4 className="text-sm font-bold text-white uppercase tracking-wider mb-4">
                  Contact
                </h4>
                <ul className="space-y-3.5 text-xs sm:text-sm text-slate-300">
                  <li className="flex items-center gap-3">
                    <Mail size={16} className="text-slate-400 shrink-0" />
                    <a
                      href={`mailto:${emailAddress}`}
                      className="text-slate-400 hover:text-white transition-colors truncate"
                      title={emailAddress}
                    >
                      {emailAddress}
                    </a>
                  </li>
                  <li className="flex items-center gap-3">
                    <Phone size={16} className="text-slate-400 shrink-0" />
                    <a
                      href={phoneHref}
                      className="text-slate-400 hover:text-white transition-colors"
                      title={phoneNumber}
                    >
                      {phoneNumber}
                    </a>
                  </li>
                  <li className="flex items-start gap-3">
                    <MapPin size={16} className="text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      {mapUrl ? (
                        <a
                          href={mapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-slate-400 hover:text-white transition-colors inline-flex items-center gap-1"
                        >
                          <span>{locationHeadline}</span>
                          <ExternalLink size={10} className="inline opacity-70" />
                        </a>
                      ) : (
                        <span className="text-slate-400">{locationHeadline}</span>
                      )}
                      {content?.subLocation && (
                        <p className="text-[11px] text-slate-500 mt-0.5">{content.subLocation}</p>
                      )}
                    </div>
                  </li>
                </ul>
              </div>

              {/* ── Column 4: Newsletter ── */}
              <div>
                <h4 className="text-sm font-bold text-white uppercase tracking-wider mb-1">
                  Newsletter
                </h4>
                <p className="text-xs text-slate-400 mb-3.5">
                  Get the latest updates.
                </p>
                <form onSubmit={handleNewsletterSubmit} noValidate className="relative flex items-center w-full max-w-xs">
                  <div className="relative flex items-center w-full rounded-full bg-[#1f2937] border border-slate-700/80 px-4 py-1.5 shadow-inner focus-within:border-sky-500 transition-colors">
                    <input
                      type="email"
                      value={newsletterEmail}
                      onChange={(e) => {
                        setNewsletterEmail(e.target.value)
                        if (newsletterStatus) setNewsletterStatus(null)
                      }}
                      placeholder="Your Email"
                      disabled={newsletterSubmitting}
                      aria-label="Newsletter email address"
                      className="bg-transparent text-xs text-white placeholder-slate-400 outline-none flex-1 pr-9"
                    />
                    <button
                      type="submit"
                      disabled={newsletterSubmitting}
                      className="absolute right-1.5 w-7 h-7 rounded-full bg-white text-slate-900 flex items-center justify-center hover:bg-slate-200 active:scale-95 transition-all shadow-md shrink-0 cursor-pointer disabled:opacity-60"
                      title="Subscribe"
                      aria-label="Subscribe to newsletter"
                    >
                      {newsletterSubmitting ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Send size={12} className="ml-0.5" />
                      )}
                    </button>
                  </div>
                </form>
                {newsletterStatus && (
                  <p
                    role="status"
                    className={`text-[11px] mt-2 font-medium ${
                      newsletterStatus.type === 'error' ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {newsletterStatus.type === 'success' ? '✓ ' : ''}
                    {newsletterStatus.text}
                  </p>
                )}
              </div>
            </div>

            {/* ── Bottom Divider & Copyright Row ── */}
            <div className="mt-8 pt-6 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
              <p>{copyrightText}</p>
              <p className="flex items-center gap-1">
                {content?.attributionText ? (
                  <span>{content.attributionText}</span>
                ) : (
                  <>
                    <span>Made with</span>
                    <Heart size={12} className="text-red-500 fill-red-500 inline" />
                    <span>by {brandName.split(' ')[0]}</span>
                  </>
                )}
              </p>
            </div>
          </div>
        </div>
      </div>
    </footer>
  )
}
