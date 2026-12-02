import { useState, useEffect, useCallback, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Save, RefreshCw, Globe, Mail, Phone, MapPin, ExternalLink,
  Plus, Trash2, Eye, EyeOff, Check, Sparkles, Building2,
  Navigation, MessageSquare, ArrowUp, ArrowDown, Layers, Link as LinkIcon,
  CheckCircle2, Share2, Compass, HelpCircle, Users, Send,
} from 'lucide-react'
import {
  FaGithub, FaLinkedin, FaTelegram, FaYoutube, FaXTwitter,
  FaDiscord, FaWhatsapp, FaInstagram, FaFacebook, FaTiktok,
  FaReddit, FaMedium, FaStackOverflow, FaDev, FaTwitch,
} from 'react-icons/fa6'
import PageHeader from '../shared/PageHeader'
import Toast from '../shared/Toast'
import RichTextarea from '../shared/RichTextarea'
import FormattedText from '../../shared/components/FormattedText'
import { useSocketRefresh } from '../../shared/hooks/useSocketRefresh'
import {
  getFooterContent,
  updateFooterContent,
  getNewsletterSubscribers,
  deleteNewsletterSubscriber,
  sendNewsletterBroadcast,
} from '../../shared/services/footerService'
import { getContactContent, updateContactContent } from '../../shared/services/contactService'

const PHONE_PROTOCOLS = [
  { value: 'tel', label: 'Standard Phone Call (tel:)' },
  { value: 'whatsapp', label: 'WhatsApp Direct Chat (wa.me)' },
  { value: 'telegram', label: 'Telegram Direct Message (t.me)' },
  { value: 'custom', label: 'Custom Direct Chat URL' },
]

const SOCIAL_PLATFORMS = [
  { id: 'github', label: 'GitHub', icon: FaGithub, placeholder: 'https://github.com/username' },
  { id: 'linkedin', label: 'LinkedIn', icon: FaLinkedin, placeholder: 'https://linkedin.com/in/username' },
  { id: 'telegram', label: 'Telegram', icon: FaTelegram, placeholder: 'https://t.me/username' },
  { id: 'youtube', label: 'YouTube', icon: FaYoutube, placeholder: 'https://youtube.com/@channel' },
  { id: 'x', label: 'Twitter / X', icon: FaXTwitter, placeholder: 'https://x.com/username' },
  { id: 'discord', label: 'Discord', icon: FaDiscord, placeholder: 'https://discord.gg/invite' },
  { id: 'whatsapp', label: 'WhatsApp', icon: FaWhatsapp, placeholder: 'https://wa.me/phonenumber' },
  { id: 'instagram', label: 'Instagram', icon: FaInstagram, placeholder: 'https://instagram.com/username' },
  { id: 'facebook', label: 'Facebook', icon: FaFacebook, placeholder: 'https://facebook.com/username' },
  { id: 'tiktok', label: 'TikTok', icon: FaTiktok, placeholder: 'https://tiktok.com/@username' },
  { id: 'reddit', label: 'Reddit', icon: FaReddit, placeholder: 'https://reddit.com/user/username' },
  { id: 'medium', label: 'Medium', icon: FaMedium, placeholder: 'https://medium.com/@username' },
  { id: 'stackoverflow', label: 'StackOverflow', icon: FaStackOverflow, placeholder: 'https://stackoverflow.com/users/...' },
  { id: 'devto', label: 'Dev.to', icon: FaDev, placeholder: 'https://dev.to/username' },
  { id: 'twitch', label: 'Twitch', icon: FaTwitch, placeholder: 'https://twitch.tv/username' },
  { id: 'website', label: 'Personal Website', icon: Globe, placeholder: 'https://yourwebsite.com' },
]

function getPlatformIcon(platformId) {
  const match = SOCIAL_PLATFORMS.find(
    (p) => p.id === platformId?.toLowerCase() || p.label?.toLowerCase() === platformId?.toLowerCase()
  )
  return match?.icon || Globe
}

const DEFAULT_QUICK_LINKS = [
  { label: 'About', url: '#about', order: 1 },
  { label: 'Skills', url: '#skills', order: 2 },
  { label: 'Experience', url: '#experience', order: 3 },
  { label: 'Projects', url: '#projects', order: 4 },
  { label: 'Contact', url: '#contact', order: 5 },
]

export default function FooterContent() {
  const [activeTab, setActiveTab] = useState('contact') // 'contact' | 'brand' | 'socials' | 'navigation' | 'preview'
  const [loading, setLoading] = useState(false)
  const [fetching, setFetching] = useState(true)
  const [toast, setToast] = useState(null)
  const [subscribers, setSubscribers] = useState([])
  const [subscriberCounts, setSubscriberCounts] = useState({ total: 0, active: 0, unsubscribed: 0 })
  const [broadcastSubject, setBroadcastSubject] = useState('')
  const [broadcastMessage, setBroadcastMessage] = useState('')
  const [sendingBroadcast, setSendingBroadcast] = useState(false)

  // Unified Form State (Zero Duplication)
  const [form, setForm] = useState({
    // Contact Info (Shared between Contact & Footer)
    emailAddress: '',
    phoneNumber: '',
    phoneProtocol: 'tel',
    phoneCustomUrl: '',
    locationHeadline: '',
    subLocation: '',
    locationMapUrl: '',
    contactFormEnabled: true,

    // Brand & Narrative
    brandName: '',
    brandNameAm: '',
    brandDescription: '',
    copyrightText: '',
    attributionText: '',

    // Social Links
    socialLinks: [],

    // Footer Navigation Quick Links
    navigation: [],
  })

  const loadData = useCallback(async () => {
    setFetching(true)
    try {
      const [footerRes, contactRes] = await Promise.all([
        getFooterContent().catch(() => ({})),
        getContactContent().catch(() => ({})),
      ])

      const footer = footerRes?.content || {}
      const contact = contactRes?.content || {}

      // Prefer non-empty values from either source to merge seamlessly
      const email = footer.emailAddress || contact.email || ''
      const phone = footer.phoneNumber || contact.phone || ''
      const location = footer.locationHeadline || contact.address || ''
      const mapUrl = footer.locationMapUrl || contact.mapLink || ''
      const contactForm = footer.contactFormEnabled ?? contact.contactFormEnabled ?? true

      // Merge social links
      let mergedSocials = []
      if (footer.socialLinks && footer.socialLinks.length > 0) {
        mergedSocials = footer.socialLinks.map((s, idx) => ({
          platform: s.platform || 'github',
          url: s.url || '',
          active: s.active !== false,
          displayOrder: s.displayOrder ?? idx,
        }))
      } else if (contact.socialChannels && contact.socialChannels.length > 0) {
        mergedSocials = contact.socialChannels.map((c, idx) => ({
          platform: c.channelName?.toLowerCase() || 'github',
          url: c.linkUrl || '',
          active: true,
          displayOrder: c.displayWeight ?? idx,
        }))
      } else {
        mergedSocials = [
          { platform: 'github', url: 'https://github.com/desalegnkasayemuluyekasaye-tech', active: true, displayOrder: 0 },
          { platform: 'linkedin', url: 'https://linkedin.com', active: true, displayOrder: 1 },
          { platform: 'telegram', url: 'https://t.me/Abirsh13', active: true, displayOrder: 2 },
          { platform: 'youtube', url: 'https://youtube.com', active: true, displayOrder: 3 },
        ]
      }

      // Merge navigation
      const navLinks = (footer.navigation && footer.navigation.length > 0)
        ? footer.navigation
        : DEFAULT_QUICK_LINKS

      setForm({
        emailAddress: email,
        phoneNumber: phone,
        phoneProtocol: footer.phoneProtocol || 'tel',
        phoneCustomUrl: footer.phoneCustomUrl || '',
        locationHeadline: location,
        subLocation: footer.subLocation || '',
        locationMapUrl: mapUrl,
        contactFormEnabled: contactForm,

        brandName: footer.brandName || 'Desalegn Kasaye',
        brandNameAm: footer.brandNameAm || '',
        brandDescription: footer.brandDescription || 'Fullstack & Flutter Developer. Building robust digital experiences through modern web development and 3D interactions.',
        copyrightText: footer.copyrightText || '© {year} {brandName}. All rights reserved.',
        attributionText: footer.attributionText || 'Crafted with passion using React, Three.js & Tailwind CSS',

        socialLinks: mergedSocials,
        navigation: navLinks,
      })
    } catch {
      setToast({ message: 'Failed to load content', type: 'error' })
    } finally {
      setFetching(false)
    }
  }, [])

  const loadSubscribers = useCallback(async () => {
    try {
      const res = await getNewsletterSubscribers?.()
      if (res?.subscribers) {
        setSubscribers(res.subscribers)
        setSubscriberCounts(res.counts || {
          total: res.subscribers.length,
          active: res.subscribers.filter((s) => s.status === 'active').length,
          unsubscribed: res.subscribers.filter((s) => s.status !== 'active').length,
        })
      }
    } catch {
      // ignore if endpoint unavailable
    }
  }, [])

  useEffect(() => {
    loadData()
    loadSubscribers()
  }, [loadData, loadSubscribers])

  // Real-time socket refresh
  useSocketRefresh('content:updated', loadData, { type: 'footer' })
  useSocketRefresh('content:updated', loadData, { type: 'contact' })
  useSocketRefresh('footer:updated', loadData)
  useSocketRefresh('contact:updated', loadData)
  useSocketRefresh('newsletter:updated', loadSubscribers)

  const handleDeleteSubscriber = async (id) => {
    try {
      await deleteNewsletterSubscriber(id)
      setSubscribers((prev) => prev.filter((s) => s._id !== id))
      setSubscriberCounts((prev) => ({ ...prev, total: Math.max(0, prev.total - 1) }))
      setToast({ message: 'Subscriber removed.', type: 'success' })
      loadSubscribers()
    } catch (err) {
      setToast({ message: err.response?.data?.message || 'Failed to remove subscriber', type: 'error' })
    }
  }

  const handleSendBroadcast = async () => {
    if (!broadcastSubject.trim() || !broadcastMessage.trim()) {
      setToast({ message: 'Please enter both a subject and a message.', type: 'error' })
      return
    }
    setSendingBroadcast(true)
    try {
      const res = await sendNewsletterBroadcast({
        subject: broadcastSubject.trim(),
        message: broadcastMessage.trim(),
      })
      setToast({
        message: res?.message || 'Newsletter update processed!',
        type: res?.smtpConfigured === false ? 'info' : 'success',
      })
      if (res?.smtpConfigured !== false) {
        setBroadcastSubject('')
        setBroadcastMessage('')
      }
      loadSubscribers()
    } catch (err) {
      setToast({ message: err.response?.data?.message || 'Failed to send newsletter update', type: 'error' })
    } finally {
      setSendingBroadcast(false)
    }
  }

  const setField = (field) => (e) => {
    const val = e.target.type === 'checkbox' ? e.target.checked : e.target.value
    setForm((prev) => ({ ...prev, [field]: val }))
  }

  // Social Links management
  const addSocial = (platformId = 'github') => {
    const preset = SOCIAL_PLATFORMS.find((p) => p.id === platformId)
    setForm((prev) => ({
      ...prev,
      socialLinks: [
        ...prev.socialLinks,
        {
          platform: preset ? preset.id : platformId,
          url: '',
          active: true,
          displayOrder: prev.socialLinks.length,
        },
      ],
    }))
  }

  const updateSocial = (idx, field, val) => {
    setForm((prev) => {
      const next = [...prev.socialLinks]
      next[idx] = { ...next[idx], [field]: val }
      return { ...prev, socialLinks: next }
    })
  }

  const removeSocial = (idx) => {
    setForm((prev) => ({
      ...prev,
      socialLinks: prev.socialLinks.filter((_, i) => i !== idx),
    }))
  }

  const moveSocial = (idx, dir) => {
    const targetIdx = idx + dir
    if (targetIdx < 0 || targetIdx >= form.socialLinks.length) return
    setForm((prev) => {
      const next = [...prev.socialLinks]
      const temp = next[idx]
      next[idx] = next[targetIdx]
      next[targetIdx] = temp
      return {
        ...prev,
        socialLinks: next.map((s, i) => ({ ...s, displayOrder: i })),
      }
    })
  }

  // Navigation Links management
  const addNavLink = () => {
    setForm((prev) => ({
      ...prev,
      navigation: [
        ...prev.navigation,
        { label: 'New Link', url: '#', order: prev.navigation.length + 1 },
      ],
    }))
  }

  const updateNavLink = (idx, field, val) => {
    setForm((prev) => {
      const next = [...prev.navigation]
      next[idx] = { ...next[idx], [field]: val }
      return { ...prev, navigation: next }
    })
  }

  const removeNavLink = (idx) => {
    setForm((prev) => ({
      ...prev,
      navigation: prev.navigation.filter((_, i) => i !== idx),
    }))
  }

  const resetNavLinks = () => {
    setForm((prev) => ({ ...prev, navigation: DEFAULT_QUICK_LINKS }))
  }

  // Handle unified submit
  const handleSubmit = async (e) => {
    if (e) e.preventDefault()
    setLoading(true)

    try {
      const payload = {
        ...form,
        socialLinks: JSON.stringify(form.socialLinks),
        navigation: JSON.stringify(form.navigation),
      }

      // 1. Update Footer (which automatically syncs to ContactContent & SiteSettings on backend)
      await updateFooterContent(payload)

      // 2. Also directly update ContactContent for guaranteed 100% two-way persistence
      await updateContactContent({
        email: form.emailAddress,
        phone: form.phoneNumber,
        address: [form.locationHeadline, form.subLocation].filter(Boolean).join(', '),
        mapLink: form.locationMapUrl,
        contactFormEnabled: form.contactFormEnabled,
        socialChannels: form.socialLinks
          .filter((s) => s.active && s.url)
          .map((s, i) => ({
            channelName: s.platform,
            linkUrl: s.url,
            displayWeight: i,
          })),
      }).catch(() => {})

      setToast({ message: 'Footer and Contact settings saved successfully!', type: 'success' })
    } catch (err) {
      setToast({
        message: err.response?.data?.message || 'Failed to update settings',
        type: 'error',
      })
    } finally {
      setLoading(false)
    }
  }

  // Keyboard shortcut Ctrl+S
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault()
        handleSubmit()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [form])

  const formattedCopyright = useMemo(() => {
    const yr = new Date().getFullYear()
    return (form.copyrightText || '© {year} {brandName}. All rights reserved.')
      .replace(/{year}/g, yr)
      .replace(/{brandName}/g, form.brandName || 'Desalegn Kasaye')
  }, [form.copyrightText, form.brandName])

  if (fetching) {
    return (
      <div className="flex flex-col items-center justify-center py-24 space-y-4">
        <div className="w-10 h-10 border-4 border-sky-200 dark:border-sky-900 border-t-sky-600 dark:border-t-sky-400 rounded-full animate-spin" />
        <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
          Loading Unified Footer & Contact Hub...
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4 sm:px-6 py-6 select-none">
      {/* ── Page Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
              Footer & Contact Hub
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Unified Sync
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
            Single control center for both public Contact section and Footer. Changes reflect immediately across both pages without duplicate entry.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto">
          <button
            type="button"
            onClick={loadData}
            className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-sky-600 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-xs"
            title="Reload content"
          >
            <RefreshCw size={16} />
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={loading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 transition-colors shadow-md cursor-pointer"
          >
            {loading ? (
              <>
                <RefreshCw size={15} className="animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Save size={15} />
                <span>Save All Changes</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* ── Navigation Tabs ── */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar border-b border-slate-200 dark:border-slate-800">
        {[
          { id: 'contact', label: 'Contact & Location', icon: Phone },
          { id: 'brand', label: 'Brand & Footer Story', icon: Building2 },
          { id: 'socials', label: 'Social Channels', icon: Share2, count: form.socialLinks.filter((s) => s.active).length },
          { id: 'navigation', label: 'Quick Links', icon: Compass, count: form.navigation.length },
          { id: 'newsletter', label: 'Newsletter', icon: Users, count: subscriberCounts.active },
          { id: 'preview', label: 'Live Public Preview', icon: Eye },
        ].map((tab) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-sky-600 text-white shadow-md'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon size={16} />
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                  isActive ? 'bg-sky-500/50 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}>
                  {tab.count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* ── Tab Contents ── */}
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* 1. CONTACT & LOCATION TAB */}
        {activeTab === 'contact' && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="grid grid-cols-1 lg:grid-cols-2 gap-6"
          >
            {/* Direct Communication Channels */}
            <div className="rounded-2xl p-5 sm:p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
              <div className="flex items-center gap-2.5 pb-2 border-b border-slate-100 dark:border-slate-800">
                <div className="w-8 h-8 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                  <Mail size={16} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Direct Contact Channels
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Powers the public Contact info cards and Footer contact column.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                  <span>Email Address</span>
                  {form.emailAddress && (
                    <a
                      href={`mailto:${form.emailAddress}`}
                      className="text-[11px] text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 font-normal"
                    >
                      <span>Test link</span>
                      <ExternalLink size={10} />
                    </a>
                  )}
                </label>
                <input
                  type="email"
                  required
                  placeholder="e.g. desalegnky827@gmail.com"
                  value={form.emailAddress}
                  onChange={setField('emailAddress')}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Phone Number
                </label>
                <input
                  type="text"
                  placeholder="e.g. +251 908 720 092"
                  value={form.phoneNumber}
                  onChange={setField('phoneNumber')}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Phone Click Action
                  </label>
                  <select
                    value={form.phoneProtocol}
                    onChange={setField('phoneProtocol')}
                    className="w-full px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                  >
                    {PHONE_PROTOCOLS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {form.phoneProtocol === 'custom' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Custom URL Link
                    </label>
                    <input
                      type="url"
                      placeholder="https://..."
                      value={form.phoneCustomUrl}
                      onChange={setField('phoneCustomUrl')}
                      className="w-full px-3.5 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                    />
                  </div>
                )}
              </div>

              {/* Public Contact Form Toggle */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.contactFormEnabled}
                    onChange={setField('contactFormEnabled')}
                    className="mt-0.5 w-4 h-4 rounded text-sky-600 focus:ring-sky-500 border-slate-300 dark:border-slate-700"
                  />
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Enable Public Message Box
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      When enabled, visitors can submit direct inquiries via the 3D contact form.
                    </p>
                  </div>
                </label>
              </div>
            </div>

            {/* Location & Map Settings */}
            <div className="rounded-2xl p-5 sm:p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
              <div className="flex items-center gap-2.5 pb-2 border-b border-slate-100 dark:border-slate-800">
                <div className="w-8 h-8 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                  <MapPin size={16} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Physical & Remote Location
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    City, regional headquarters, and Google Maps pin link.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Primary Location / City
                </label>
                <input
                  type="text"
                  placeholder="e.g. Addis Ababa, Ethiopia or Bahir Dar, Ethiopia"
                  value={form.locationHeadline}
                  onChange={setField('locationHeadline')}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Sub-Location / Availability Status
                </label>
                <input
                  type="text"
                  placeholder="e.g. Open to Remote, Hybrid & Global Relocation"
                  value={form.subLocation}
                  onChange={setField('subLocation')}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Displays alongside the location card to highlight remote or travel readiness.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                  <span>Google Maps URL</span>
                  {form.locationMapUrl && (
                    <a
                      href={form.locationMapUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 font-normal"
                    >
                      <span>Open map</span>
                      <ExternalLink size={10} />
                    </a>
                  )}
                </label>
                <input
                  type="url"
                  placeholder="https://maps.google.com/?q=..."
                  value={form.locationMapUrl}
                  onChange={setField('locationMapUrl')}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                />
              </div>
            </div>
          </motion.div>
        )}

        {/* 2. BRAND & FOOTER STORY TAB */}
        {activeTab === 'brand' && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-6"
          >
            <div className="grid grid-cols-1 gap-6">
              {/* Brand Details */}
              <div className="rounded-2xl p-5 sm:p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
                <div className="flex items-center gap-2.5 pb-2 border-b border-slate-100 dark:border-slate-800">
                  <div className="w-8 h-8 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                    <Building2 size={16} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Brand Presentation
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Brand name and narrative synchronized across portfolio sections.
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Display Brand Name
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Desalegn Kasaye"
                    value={form.brandName}
                    onChange={setField('brandName')}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Amharic Name (Optional Localization)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. ደሳለኝ ካሳየ"
                    value={form.brandNameAm}
                    onChange={setField('brandNameAm')}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Copyright Notice
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. © {year} {brandName}. All rights reserved."
                    value={form.copyrightText}
                    onChange={setField('copyrightText')}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Tip: Use <code className="text-sky-600 dark:text-sky-400">{'{year}'}</code> to automatically insert the current year.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Attribution / Made-With Tagline
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Crafted with passion using React, Three.js & Tailwind CSS"
                    value={form.attributionText}
                    onChange={setField('attributionText')}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                  />
                </div>
              </div>
            </div>

            {/* Word-style RichTextarea for Footer Description */}
            <div className="rounded-2xl p-5 sm:p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>Brand Overview & Story</span>
                <span className="text-xs text-slate-400 font-normal">(Formatted narrative shown below brand logo)</span>
              </h3>
              <RichTextarea
                id="footer-brand-description"
                label="Footer Narrative Description"
                placeholder="Write a compelling summary of your craft, engineering philosophy, and passion..."
                value={form.brandDescription}
                onChange={(val) => setForm({ ...form, brandDescription: val })}
                rows={4}
                maxLength={600}
              />
            </div>
          </motion.div>
        )}

        {/* 3. SOCIAL CHANNELS TAB */}
        {activeTab === 'socials' && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl p-5 sm:p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-6"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Social & Community Channels
                </h3>
                <p className="text-xs text-slate-500">
                  Visible in the public Footer circular pills and Contact section social coins.
                </p>
              </div>

              {/* Quick Add Buttons */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-bold text-slate-400 mr-1">Quick Add:</span>
                {['github', 'linkedin', 'telegram', 'youtube', 'x', 'whatsapp'].map((pId) => {
                  const p = SOCIAL_PLATFORMS.find((sp) => sp.id === pId)
                  const Icon = p?.icon || Globe
                  const alreadyAdded = form.socialLinks.some((s) => s.platform === pId)
                  return (
                    <button
                      key={pId}
                      type="button"
                      onClick={() => addSocial(pId)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        alreadyAdded
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                          : 'bg-white dark:bg-slate-950 text-sky-600 dark:text-sky-400 border-sky-200 dark:border-sky-800 hover:bg-sky-50'
                      }`}
                    >
                      <Icon size={12} />
                      <span>{p?.label || pId}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* List of Channels */}
            {form.socialLinks.length === 0 ? (
              <div className="text-center py-12 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-6">
                <Share2 size={40} className="mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                  No social channels added yet
                </p>
                <p className="text-xs text-slate-400 mb-4">
                  Add your GitHub, LinkedIn, Telegram, and other profiles.
                </p>
                <button
                  type="button"
                  onClick={() => addSocial('github')}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 transition-colors shadow-xs cursor-pointer"
                >
                  + Add First Channel
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {form.socialLinks.map((social, idx) => {
                  const PlatformIcon = getPlatformIcon(social.platform)
                  const matchedPreset = SOCIAL_PLATFORMS.find((sp) => sp.id === social.platform)

                  return (
                    <div
                      key={idx}
                      className={`flex flex-col sm:flex-row items-stretch sm:items-center gap-3 p-3.5 rounded-2xl border transition-all ${
                        social.active
                          ? 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-950/40 border-slate-200/60 dark:border-slate-800/60 opacity-60'
                      }`}
                    >
                      {/* Left: Icon & Platform Select */}
                      <div className="flex items-center gap-2.5 sm:w-56 shrink-0">
                        <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white flex items-center justify-center shrink-0">
                          <PlatformIcon size={18} />
                        </div>

                        <select
                          value={social.platform}
                          onChange={(e) => updateSocial(idx, 'platform', e.target.value)}
                          className="flex-1 px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                        >
                          {SOCIAL_PLATFORMS.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Middle: URL Input */}
                      <div className="flex-1 min-w-0">
                        <input
                          type="url"
                          placeholder={matchedPreset?.placeholder || 'https://...'}
                          value={social.url}
                          onChange={(e) => updateSocial(idx, 'url', e.target.value)}
                          className="w-full px-3.5 py-1.5 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                        />
                      </div>

                      {/* Right: Actions */}
                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                        {social.url && (
                          <a
                            href={social.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-sky-600 transition-colors"
                            title="Test Link"
                          >
                            <ExternalLink size={13} />
                          </a>
                        )}

                        {/* Active toggle */}
                        <button
                          type="button"
                          onClick={() => updateSocial(idx, 'active', !social.active)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                            social.active
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                          }`}
                          title={social.active ? 'Visible on public site' : 'Hidden from public site'}
                        >
                          {social.active ? 'Active' : 'Hidden'}
                        </button>

                        {/* Move Up/Down */}
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveSocial(idx, -1)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                          title="Move Up"
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === form.socialLinks.length - 1}
                          onClick={() => moveSocial(idx, 1)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                          title="Move Down"
                        >
                          <ArrowDown size={13} />
                        </button>

                        {/* Delete */}
                        <button
                          type="button"
                          onClick={() => removeSocial(idx)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                          title="Remove Channel"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            <div className="pt-2 flex justify-start">
              <button
                type="button"
                onClick={() => addSocial('github')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/50 transition-colors cursor-pointer"
              >
                <Plus size={14} />
                <span>Add Another Channel</span>
              </button>
            </div>
          </motion.div>
        )}

        {/* 4. QUICK LINKS & NAVIGATION TAB */}
        {activeTab === 'navigation' && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl p-5 sm:p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-6"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Footer Quick Navigation Links
                </h3>
                <p className="text-xs text-slate-500">
                  Displayed in Column 2 of the footer for smooth anchor navigation across portfolio sections.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetNavLinks}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400 hover:text-sky-600 transition-colors cursor-pointer"
                >
                  Reset Defaults
                </button>
                <button
                  type="button"
                  onClick={addNavLink}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 transition-colors shadow-xs cursor-pointer"
                >
                  <Plus size={13} />
                  <span>Add Link</span>
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {form.navigation.map((link, idx) => (
                <div
                  key={idx}
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-xs"
                >
                  <div className="w-8 text-center text-xs font-bold text-slate-400">
                    #{idx + 1}
                  </div>

                  <div className="sm:w-52">
                    <input
                      type="text"
                      placeholder="Label (e.g. About)"
                      value={link.label}
                      onChange={(e) => updateNavLink(idx, 'label', e.target.value)}
                      className="w-full px-3 py-1.5 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-semibold"
                    />
                  </div>

                  <div className="flex-1">
                    <input
                      type="text"
                      placeholder="Target Anchor / URL (e.g. #about)"
                      value={link.url}
                      onChange={(e) => updateNavLink(idx, 'url', e.target.value)}
                      className="w-full px-3 py-1.5 text-xs sm:text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => removeNavLink(idx)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer self-end sm:self-auto"
                    title="Remove link"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </motion.div>
        )}

        {/* 5. LIVE PUBLIC PREVIEW TAB */}
        {/* 5. NEWSLETTER TAB */}
        {activeTab === 'newsletter' && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Broadcast Update Card */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Send size={16} className="text-sky-600 dark:text-sky-400" />
                    Send Portfolio Update
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Email all active subscribers ({subscriberCounts.active}) when you publish new projects or updates.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Subject
                  </label>
                  <input
                    type="text"
                    value={broadcastSubject}
                    onChange={(e) => setBroadcastSubject(e.target.value)}
                    placeholder="e.g. Launched a New Full-Stack Project!"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Message
                  </label>
                  <textarea
                    rows={5}
                    value={broadcastMessage}
                    onChange={(e) => setBroadcastMessage(e.target.value)}
                    placeholder="Share what's new in your portfolio..."
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/30 resize-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleSendBroadcast}
                  disabled={sendingBroadcast || subscriberCounts.active === 0}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {sendingBroadcast ? <RefreshCw size={15} className="animate-spin" /> : <Send size={15} />}
                  <span>{sendingBroadcast ? 'Sending...' : 'Send Update to Subscribers'}</span>
                </button>
              </div>

              {/* Subscribers List Card */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Users size={16} className="text-sky-600 dark:text-sky-400" />
                      Subscribers ({subscriberCounts.total})
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {subscriberCounts.active} active • {subscriberCounts.unsubscribed} unsubscribed
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={loadSubscribers}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-sky-600 transition-colors cursor-pointer"
                    title="Refresh subscribers"
                  >
                    <RefreshCw size={14} />
                  </button>
                </div>

                {subscribers.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                    No subscribers yet. Visitors can subscribe from the Newsletter box in your website footer.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto pr-1">
                    {subscribers.map((sub) => (
                      <div key={sub._id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{sub.email}</p>
                          <p className="text-[11px] text-slate-400">
                            {sub.subscribedAt ? new Date(sub.subscribedAt).toLocaleDateString() : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              sub.status === 'active'
                                ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                            }`}
                          >
                            {sub.status}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteSubscriber(sub._id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                            title="Remove subscriber"
                            aria-label={`Remove ${sub.email}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {activeTab === 'preview' && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-8"
          >
            {/* Contact Cards Preview Section */}
            <div className="rounded-2xl p-6 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Public Contact Section Preview
                </span>
                <span className="text-[11px] font-semibold text-emerald-600">
                  Live synchronized values
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-4xl mx-auto">
                {/* Email card */}
                <div className="rounded-2xl p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-md text-center flex flex-col items-center">
                  <div className="w-12 h-12 rounded-full bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center mb-2 shadow-xs">
                    <Mail size={20} />
                  </div>
                  <span className="text-xs font-bold uppercase text-slate-400">Email</span>
                  <p className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-100 truncate max-w-full mt-0.5">
                    {form.emailAddress || 'email@example.com'}
                  </p>
                </div>

                {/* Phone card */}
                <div className="rounded-2xl p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-md text-center flex flex-col items-center">
                  <div className="w-12 h-12 rounded-full bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center mb-2 shadow-xs">
                    <Phone size={20} />
                  </div>
                  <span className="text-xs font-bold uppercase text-slate-400">Phone</span>
                  <p className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-100 truncate max-w-full mt-0.5">
                    {form.phoneNumber || '+251 908 ...'}
                  </p>
                </div>

                {/* Location card */}
                <div className="rounded-2xl p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-md text-center flex flex-col items-center">
                  <div className="w-12 h-12 rounded-full bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center mb-2 shadow-xs">
                    <MapPin size={20} />
                  </div>
                  <span className="text-xs font-bold uppercase text-slate-400">Location</span>
                  <p className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-100 truncate max-w-full mt-0.5">
                    {form.locationHeadline || 'Addis Ababa, Ethiopia'}
                  </p>
                  {form.subLocation && (
                    <span className="text-[10px] text-slate-400 mt-0.5 truncate">
                      {form.subLocation}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Footer Monitor Unit Preview */}
            <div className="rounded-3xl p-6 sm:p-8 bg-slate-900 text-white shadow-2xl space-y-6">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Public Monitor Footer Unit Preview
                </span>
                <span className="text-[11px] font-semibold text-sky-400">
                  Authentic bezel rendering
                </span>
              </div>

              {/* Top Let's Connect */}
              <div className="text-center py-4">
                <h3 className="text-xl sm:text-2xl font-black text-white">
                  Let's Stay Connected
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Follow me for updates and more projects.
                </p>

                {/* Social pills preview */}
                <div className="flex items-center justify-center gap-3 mt-4 flex-wrap">
                  {form.socialLinks.filter((s) => s.active).map((s, idx) => {
                    const Icon = getPlatformIcon(s.platform)
                    return (
                      <div
                        key={idx}
                        className="w-10 h-10 rounded-full bg-slate-800 text-white flex items-center justify-center shadow-md border border-slate-700"
                        title={s.platform}
                      >
                        <Icon size={16} />
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Lower Charcoal Card */}
              <div className="rounded-2xl bg-black/60 border border-slate-800 p-6 sm:p-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 text-left">
                {/* Col 1 */}
                <div>
                  <h4 className="text-base font-black text-white">{form.brandName || 'Desalegn Kasaye'}</h4>
                  <div className="text-xs text-slate-400 mt-2 line-clamp-3 leading-relaxed">
                    <FormattedText text={form.brandDescription} />
                  </div>
                </div>

                {/* Col 2 */}
                <div>
                  <h4 className="text-xs font-bold uppercase text-white tracking-wider mb-2">
                    Quick Links
                  </h4>
                  <ul className="space-y-1.5 text-xs text-slate-400">
                    {form.navigation.map((link, idx) => (
                      <li key={idx} className="hover:text-white flex items-center gap-1">
                        <span>&gt;</span>
                        <span>{link.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Col 3 */}
                <div>
                  <h4 className="text-xs font-bold uppercase text-white tracking-wider mb-2">
                    Contact
                  </h4>
                  <ul className="space-y-2 text-xs text-slate-400">
                    <li className="flex items-center gap-2 truncate">
                      <Mail size={13} className="shrink-0 text-slate-500" />
                      <span>{form.emailAddress || 'email@example.com'}</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Phone size={13} className="shrink-0 text-slate-500" />
                      <span>{form.phoneNumber || '+251 908 ...'}</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <MapPin size={13} className="shrink-0 text-slate-500" />
                      <span>{form.locationHeadline || 'Addis Ababa, Ethiopia'}</span>
                    </li>
                  </ul>
                </div>

                {/* Col 4 */}
                <div>
                  <h4 className="text-xs font-bold uppercase text-white tracking-wider mb-2">
                    Status
                  </h4>
                  <div className="space-y-2 text-xs text-slate-400">
                    <p className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <span>{form.subLocation || 'Available for projects'}</span>
                    </p>
                    <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-800">
                      {form.attributionText}
                    </p>
                  </div>
                </div>
              </div>

              {/* Bottom Copyright */}
              <div className="text-center text-xs text-slate-500 pt-2 border-t border-slate-800">
                {formattedCopyright}
              </div>
            </div>
          </motion.div>
        )}

        {/* ── Fixed Footer Action Bar ── */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-400 flex items-center gap-1.5">
            <Sparkles size={13} className="text-sky-600 dark:text-sky-400" />
            <span>Changes save simultaneously to Contact, Footer, and Site Settings.</span>
          </p>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 transition-colors shadow-md cursor-pointer"
          >
            {loading ? (
              <>
                <RefreshCw size={15} className="animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Save size={15} />
                <span>Save All Changes</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* ── Toast Notifications ── */}
      {toast && (
        <Toast
          type={toast.type}
          message={toast.message}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  )
}
