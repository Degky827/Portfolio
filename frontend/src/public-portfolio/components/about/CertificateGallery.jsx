import { memo, useRef, useState, useCallback, useEffect } from 'react'
import { motion, useMotionValue, useSpring, useTransform, AnimatePresence } from 'framer-motion'
import {
  GraduationCap,
  Trophy,
  Code2,
  Award,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  X,
  Sparkles,
  FileText,
  Download,
  ChevronLeft,
  ChevronRight,
  Eye,
  Layers,
  ArrowLeft,
} from 'lucide-react'
import Certificate3DBrain from './Certificate3DBrain'
import GuillocheWaves from '../ui/GuillocheWaves'
import { getCertificates, getCertificateSettings } from '../../../shared/services/certificateService'
import { getMediaUrl, getCertificateFileUrl } from '../../../shared/services/api'
import { useSocketRefresh } from '../../../shared/hooks/useSocketRefresh'
import FormattedText from '../../../shared/components/FormattedText'
import PdfFirstPagePreview from '../../../shared/components/PdfFirstPagePreview'

function isPdfCertificate(cert) {
  return Boolean(
    cert?.fileUrl && (cert.fileType === 'pdf' || /\.pdf($|\?)/i.test(cert.fileUrl) || /\.pdf$/i.test(cert.fileName || '')),
  )
}

// ── Chrome Corner Screw Bolt (Solid, No Gradients) ──
const ChromeBolt = ({ className = '' }) => (
  <div
    className={`w-3 h-3 sm:w-3.5 sm:h-3.5 rounded-full absolute flex items-center justify-center select-none pointer-events-none z-20 ${className}`}
    style={{
      background: '#cbd5e1',
      boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
      border: '1px solid #94a3b8',
    }}
  >
    <div className="w-1.5 h-0.5 bg-slate-600 rounded-[0.5px]" />
  </div>
)

// ── Hanging Ribbon Medal Seal (Solid, No Gradients) ──
const RibbonSeal = () => (
  <div className="relative flex flex-col items-center pointer-events-none select-none">
    {/* Medal Disc */}
    <div
      className="w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center z-10"
      style={{
        background: '#e2e8f0',
        boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
        border: '1.5px solid #cbd5e1',
      }}
    >
      <div className="w-4 h-4 sm:w-4.5 sm:h-4.5 rounded-full border border-slate-400 flex items-center justify-center">
        <Award size={11} className="text-slate-700 dark:text-slate-800" />
      </div>
    </div>
    {/* Ribbon Tails */}
    <div className="flex gap-0.5 -mt-1.5 z-0">
      <div
        className="w-2.5 h-4 bg-slate-500 origin-top -rotate-12"
        style={{
          clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 75%, 0 100%)',
        }}
      />
      <div
        className="w-2.5 h-4 bg-slate-500 origin-top rotate-12"
        style={{
          clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 75%, 0 100%)',
        }}
      />
    </div>
  </div>
)

// ── Default 4 Fallback Credentials ──
const CREDENTIALS = [
  {
    id: 'ethio-coders',
    cardGroup: 'coders',
    title: 'Ethio Coders',
    type: 'Certificate of Completion',
    detail: 'Advanced Web Development',
    issuer: 'Ministry of Innovation and Technology & Udacity',
    issueDate: '2024',
    credentialId: 'ETH-WD-84920',
    description: 'Rigorous specialized program covering modern full-stack web engineering, component architecture, performant APIs, and scalable application deployment.',
    skills: ['Frontend Architecture', 'Full-Stack JavaScript', 'Web Performance'],
    iconType: 'coders',
    category: 'code',
    verificationUrl: 'https://ethiocoders.et/',
    badgeColor: '#0284c7',
  },
  {
    id: 'e-she',
    cardGroup: 'eshe',
    title: 'e-SHE',
    type: 'e-SHE Online Learning',
    detail: 'Digital Skills for Professionals',
    issuer: 'Ministry of Education & Arizona State University',
    issueDate: '2023',
    credentialId: 'ESHE-DIG-59218',
    description: 'Comprehensive digital transformation and cloud computing course designed to equip modern engineers with resilient problem-solving and IT leadership competencies.',
    skills: ['Digital Transformation', 'Professional Computing', 'Cloud Systems'],
    iconType: 'eshe',
    category: 'education',
    verificationUrl: 'https://eshe.edu.et/',
    badgeColor: '#0d9488',
  },
  {
    id: 'networking',
    cardGroup: 'network',
    title: 'Networking Designing',
    type: 'Certificate of Achievement',
    detail: 'Network Infrastructure & Security',
    issuer: 'Cisco Networking Academy',
    issueDate: '2023',
    credentialId: 'CSCO-NET-10943',
    description: 'Rigorous certification covering enterprise routing protocols, switch configurations, VLAN isolation, firewall rules, and network defense architecture.',
    skills: ['Routing & Switching', 'VLAN & Subnetting', 'Firewall Policies', 'Network Security'],
    iconType: 'network',
    category: 'award',
    verificationUrl: 'https://www.netacad.com/',
    badgeColor: '#2563eb',
  },
  {
    id: 'hackathon',
    cardGroup: 'trophy',
    title: 'Hackathon Computation in 24h',
    type: 'Certificate of Participation',
    detail: 'Innovation & Problem Solving',
    issuer: 'Bahir Dar University Innovation Hub',
    issueDate: '2024',
    credentialId: 'BDU-HACK-24HR',
    description: 'High-intensity 24-hour engineering hackathon developing real-time software prototypes, rapid architectural modeling, and collaborative agile solution delivery.',
    skills: ['Rapid Prototyping', 'Team Collaboration', 'Real-time Systems', 'Creative Problem Solving'],
    iconType: 'trophy',
    category: 'trophy',
    verificationUrl: 'https://bdu.edu.et/',
    badgeColor: '#d97706',
  },
]

// ── Default 4 Fallback Categories ──
const DEFAULT_CATEGORIES = [
  {
    key: 'coders',
    title: 'Ethio Coders',
    type: 'Certificate of Completion',
    detail: 'Advanced Web Development',
    issuer: 'Ministry of Innovation and Technology & Udacity',
    issueDate: '2024',
    iconType: 'coders',
    badgeColor: '#0284c7',
    displayOrder: 1,
  },
  {
    key: 'eshe',
    title: 'e-SHE',
    type: 'e-SHE Online Learning',
    detail: 'Digital Skills for Professionals',
    issuer: 'Ministry of Education & Arizona State University',
    issueDate: '2023',
    iconType: 'eshe',
    badgeColor: '#0d9488',
    displayOrder: 2,
  },
  {
    key: 'network',
    title: 'Networking Designing',
    type: 'Certificate of Achievement',
    detail: 'Network Infrastructure & Security',
    issuer: 'Cisco Networking Academy',
    issueDate: '2023',
    iconType: 'network',
    badgeColor: '#2563eb',
    displayOrder: 3,
  },
  {
    key: 'trophy',
    title: 'Hackathon Computation in 24h',
    type: 'Certificate of Participation',
    detail: 'Innovation & Problem Solving',
    issuer: 'Bahir Dar University Innovation Hub',
    issueDate: '2024',
    iconType: 'trophy',
    badgeColor: '#d97706',
    displayOrder: 4,
  },
]

// ── Solid Icons (No Gradients) ──
const CredentialIcon = ({ type, imageUrl, color }) => {
  if (imageUrl) {
    return (
      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl overflow-hidden shadow-md border border-slate-300 dark:border-slate-700 shrink-0 bg-slate-900">
        <img src={getMediaUrl(imageUrl)} alt="" className="w-full h-full object-cover" />
      </div>
    )
  }
  if (type === 'coders') {
    return (
      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-cyan-600 flex items-center justify-center text-white shadow-md border border-cyan-400 shrink-0">
        <Code2 size={20} />
      </div>
    )
  }
  if (type === 'eshe') {
    return (
      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-teal-600 flex items-center justify-center text-white shadow-md border border-teal-400 shrink-0">
        <GraduationCap size={20} />
      </div>
    )
  }
  if (type === 'network') {
    return (
      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-md border border-blue-400 shrink-0">
        <ShieldCheck size={20} />
      </div>
    )
  }
  return (
    <div
      className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center text-white shadow-md border border-amber-400 shrink-0"
      style={{ backgroundColor: color || '#d97706' }}
    >
      <Trophy size={20} />
    </div>
  )
}

// ── Physical Plaque Stage Positions Around Central Brain ──
const PLAQUE_POSITIONS = [
  {
    slot: 0,
    positionClasses: 'top-4 left-2 sm:left-6 md:left-12',
    rotate: { rotateY: 10, rotateX: 4 },
  },
  {
    slot: 1,
    positionClasses: 'top-4 right-2 sm:right-6 md:right-12',
    rotate: { rotateY: -10, rotateX: 4 },
  },
  {
    slot: 2,
    positionClasses: 'bottom-6 left-2 sm:left-6 md:left-12',
    rotate: { rotateY: 8, rotateX: -2 },
  },
  {
    slot: 3,
    positionClasses: 'bottom-6 right-2 sm:right-6 md:right-12',
    rotate: { rotateY: -8, rotateX: -2 },
  },
  {
    slot: 4,
    positionClasses: '-bottom-10 sm:-bottom-12 left-1/2 -translate-x-1/2',
    rotate: { rotateY: 0, rotateX: 6 },
  },
  {
    slot: 5,
    positionClasses: '-top-8 sm:-top-10 left-1/2 -translate-x-1/2',
    rotate: { rotateY: 0, rotateX: -6 },
  },
]

function useIsDesktopStage() {
  const getMatches = () => {
    if (typeof window === 'undefined') return true
    if (typeof window.matchMedia === 'function') {
      const mql = window.matchMedia('(min-width: 1024px)')
      if (typeof mql?.matches === 'boolean' && window.innerWidth) {
        return window.innerWidth >= 1024
      }
      return mql.matches
    }
    return window.innerWidth >= 1024
  }

  const [isDesktop, setIsDesktop] = useState(getMatches)

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const handleResize = () => setIsDesktop(getMatches())
    window.addEventListener('resize', handleResize, { passive: true })
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  return isDesktop
}

function CertificateCenterpiece() {
  return (
    <div className="relative z-30 flex flex-col items-center justify-center pointer-events-none">
      <div className="relative z-40 -mb-2 pointer-events-auto">
        <Certificate3DBrain />
      </div>

      {/* Stepped Pedestal (Solid Colors with Borders) */}
      <div className="relative flex flex-col items-center pointer-events-none z-10">
        <div
          className="w-40 sm:w-52 lg:w-56 h-5 sm:h-6 rounded-full border border-slate-300 dark:border-slate-600"
          style={{
            background: '#e2e8f0',
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
          }}
        />
        <div
          className="w-48 sm:w-64 lg:w-68 h-4 sm:h-5 rounded-full -mt-2.5 sm:-mt-3 border border-slate-300 dark:border-slate-600"
          style={{
            background: '#cbd5e1',
            boxShadow: '0 6px 16px rgba(0,0,0,0.2)',
          }}
        />
        <div
          className="w-56 sm:w-76 lg:w-84 h-4 sm:h-5 rounded-full -mt-2 sm:-mt-2.5 border border-slate-400 dark:border-slate-600"
          style={{
            background: '#94a3b8',
            boxShadow: '0 8px 20px rgba(0,0,0,0.25)',
          }}
        />
        <div className="mt-3 px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[10px] sm:text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 shadow-sm select-none pointer-events-none">
          <Sparkles size={12} className="text-cyan-500 animate-pulse" />
          <span>3D INTERACTIVE • DRAG TO ROTATE</span>
        </div>
      </div>
    </div>
  )
}

function CertificatePlaqueCard({
  cardItem,
  idx,
  activeCategory,
  position,
  variant = 'orbital',
  onCardClick,
  onOpenDetail,
}) {
  const cert = cardItem.cert
  const isCategoryView = activeCategory !== 'all'
  const isOrbital = variant === 'orbital'
  const hasImage = Boolean(cert.imageUrl)
  const isPdf = !hasImage && isPdfCertificate(cert)
  const hasVisualPreview = hasImage || isPdf

  return (
    <motion.div
      role="button"
      tabIndex={0}
      aria-label={`Certificate: ${cert.title}`}
      onClick={(e) => {
        e.stopPropagation()
        onCardClick(cardItem)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onCardClick(cardItem)
        }
      }}
      initial={{ opacity: 0, scale: isOrbital ? 0.85 : 0.96, y: isOrbital ? 30 : 14 }}
      animate={{
        opacity: 1,
        scale: 1,
        y: 0,
        ...(isOrbital && position ? position.rotate : {}),
      }}
      exit={{ opacity: 0, scale: isOrbital ? 0.85 : 0.96, y: -16 }}
      transition={{ duration: isOrbital ? 0.5 : 0.35, delay: Math.min(idx, 5) * 0.06, ease: [0.16, 1, 0.3, 1] }}
      whileHover={isOrbital ? { scale: 1.05, y: -6 } : undefined}
      whileTap={{ scale: 0.98 }}
      className={
        isOrbital
          ? `group absolute ${position?.positionClasses || ''} z-30 w-[250px] sm:w-[290px] pointer-events-auto cursor-pointer rounded-2xl p-3.5 sm:p-4 transition-all duration-300 select-auto outline-none bg-white dark:bg-[#161f30] border-2 border-slate-300 dark:border-slate-700 shadow-xl`
          : 'group relative z-10 w-full pointer-events-auto cursor-pointer rounded-2xl p-3.5 sm:p-4 transition-colors duration-200 select-auto outline-none bg-white dark:bg-[#161f30] border-2 border-slate-300 dark:border-slate-700 shadow-lg flex flex-col justify-between'
      }
    >
      <ChromeBolt className="top-2 left-2" />
      <ChromeBolt className="top-2 right-2" />
      <ChromeBolt className="bottom-2 left-2" />
      <ChromeBolt className="bottom-2 right-2" />

      {/* Top Badge: Solid Blue */}
      {!isCategoryView && cardItem.count > 1 && (
        <div className="absolute -top-3 right-3 z-30 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-600 text-white shadow-md border border-white/60 flex items-center gap-1">
          <Layers size={10} />
          <span>{cardItem.count} Cards</span>
        </div>
      )}

      <div>
        {hasVisualPreview ? (
          <div className="relative w-full h-32 sm:h-36 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950 mb-3">
            {hasImage ? (
              <img
                src={getMediaUrl(cert.imageUrl)}
                alt={cert.title}
                loading="lazy"
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
            ) : (
              <>
                <PdfFirstPagePreview
                  src={getCertificateFileUrl(cert)}
                  title={`${cert.title} preview`}
                  className="transition-transform duration-500 group-hover:scale-105"
                />
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-red-600/90 text-white shadow-sm pointer-events-none">
                  PDF
                </span>
              </>
            )}

            {/* Hover View Details Overlay */}
            <div
              onClick={(e) => {
                e.stopPropagation()
                onOpenDetail(cert, cardItem.groupKey)
              }}
              className="absolute inset-0 bg-slate-950/60 backdrop-blur-[2px] opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center z-10"
            >
              <span className="px-3.5 py-1.5 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg transform translate-y-1 group-hover:translate-y-0 transition-transform duration-200">
                <Eye size={13} />
                <span>View Details</span>
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <CredentialIcon
                type={cert.iconType || cardItem.groupKey}
                imageUrl={cert.imageUrl}
                color={cert.badgeColor || cardItem.catMeta?.badgeColor}
              />
              <div className="text-left min-w-0 flex-1">
                <h4 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight leading-tight group-hover:text-blue-600 dark:group-hover:text-cyan-400 transition-colors break-words">
                  {cert.title}
                </h4>
              </div>
            </div>
          </div>
        )}

        {hasVisualPreview && (
          <h4 className="text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight leading-tight group-hover:text-blue-600 dark:group-hover:text-cyan-400 transition-colors line-clamp-1 text-center">
            {cert.title}
          </h4>
        )}

        <div className="text-center my-1">
          <p className="text-xs font-bold text-slate-800 dark:text-slate-100 leading-snug line-clamp-1">
            {cert.type}
          </p>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 font-medium mt-0.5 line-clamp-1">
            {cert.detail || cert.issuer}
          </p>
        </div>

        {!hasVisualPreview && (
          <div className="flex items-center justify-center gap-2 mt-2">
            <RibbonSeal />
          </div>
        )}
      </div>

      {/* ── Detail Button on Each Card (Solid Background, Crisp Text) ── */}
      <div className="mt-2.5 flex items-center justify-center">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onOpenDetail(cert, cardItem.groupKey)
          }}
          className="w-full py-1.5 px-3 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white dark:hover:bg-blue-600 dark:hover:text-white text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer group-hover:bg-blue-600 group-hover:text-white"
        >
          <Eye size={13} />
          <span>View Details ↗</span>
        </button>
      </div>
    </motion.div>
  )
}

const CertificateGallery = memo(function CertificateGallery({ certificates: initialCerts }) {
  const isDesktopStage = useIsDesktopStage()
  const [activeCategory, setActiveCategory] = useState('all')
  const [selectedCert, setSelectedCert] = useState(null)
  const [modalGroup, setModalGroup] = useState([])
  const [certs, setCerts] = useState(Array.isArray(initialCerts) && initialCerts.length > 0 ? initialCerts : CREDENTIALS)
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES)
  const [headerInfo, setHeaderInfo] = useState({
    title: 'Certifications & Recognitions',
    subtitle: 'A testament to my skills, dedication, and commitment to continuous learning.',
  })

  // Bottom Compact Auto-Passing Card State
  const [activeAutoIdx, setActiveAutoIdx] = useState(0)
  const [isAutoPaused, setIsAutoPaused] = useState(false)
  const [progressKey, setProgressKey] = useState(0)

  const containerRef = useRef(null)

  const loadData = useCallback(async () => {
    try {
      const [certRes, settingsRes] = await Promise.all([
        getCertificates({ status: 'active' }),
        getCertificateSettings(),
      ])
      if (certRes?.certificates && certRes.certificates.length > 0) {
        setCerts(certRes.certificates)
      }
      if (settingsRes?.settings) {
        setHeaderInfo({
          title: settingsRes.settings.sectionTitle || 'Certifications & Recognitions',
          subtitle: settingsRes.settings.sectionSubtitle || '',
        })
        if (Array.isArray(settingsRes.settings.categories) && settingsRes.settings.categories.length > 0) {
          setCategories(settingsRes.settings.categories)
        }
      }
    } catch {
      // Keep fallbacks
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  useSocketRefresh('content:updated', loadData, { type: 'certificates' })
  useSocketRefresh('certificates:updated', loadData)

  const mouseX = useMotionValue(0)
  const mouseY = useMotionValue(0)

  const rotateY = useSpring(useTransform(mouseX, [-0.5, 0.5], [4, -4]), {
    stiffness: 90,
    damping: 18,
  })
  const rotateX = useSpring(useTransform(mouseY, [-0.5, 0.5], [-3, 3]), {
    stiffness: 90,
    damping: 18,
  })

  // ── 3D Text Springs for Section Header ──
  const titleRotateY = useSpring(useTransform(mouseX, [-0.5, 0.5], [-8, 8]), {
    stiffness: 110,
    damping: 16,
  })
  const titleRotateX = useSpring(useTransform(mouseY, [-0.5, 0.5], [6, -6]), {
    stiffness: 110,
    damping: 16,
  })

  const handleMouseMove = (e) => {
    if (!containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    const x = (e.clientX - rect.left) / rect.width - 0.5
    const y = (e.clientY - rect.top) / rect.height - 0.5
    mouseX.set(x)
    mouseY.set(y)
  }

  const handleMouseLeave = () => {
    mouseX.set(0)
    mouseY.set(0)
  }

  // ── 1. Group All Certificates into Categories ──
  const groupedPlaques = {}
  categories.forEach((cat) => {
    groupedPlaques[cat.key] = []
  })

  certs.forEach((cert) => {
    const grp = cert.cardGroup || cert.iconType
    if (groupedPlaques[grp]) {
      groupedPlaques[grp].push(cert)
    } else if (cert.category === 'code' && groupedPlaques.coders) {
      groupedPlaques.coders.push(cert)
    } else if (cert.category === 'education' && groupedPlaques.eshe) {
      groupedPlaques.eshe.push(cert)
    } else if (cert.category === 'award' && groupedPlaques.network) {
      groupedPlaques.network.push(cert)
    } else if (cert.category === 'trophy' && groupedPlaques.trophy) {
      groupedPlaques.trophy.push(cert)
    } else if (categories[0]) {
      groupedPlaques[categories[0].key].push(cert)
    }
  })

  CREDENTIALS.forEach((defCert) => {
    if (groupedPlaques[defCert.cardGroup] && groupedPlaques[defCert.cardGroup].length === 0) {
      groupedPlaques[defCert.cardGroup].push(defCert)
    }
  })

  // ── 2. Determine the Cards to Display Around Center Brain ──
  const currentStageCards = (() => {
    if (activeCategory === 'all') {
      return categories.map((cat, idx) => {
        const list = groupedPlaques[cat.key] || []
        const primaryCert = list[0] || {
          title: cat.title,
          type: cat.type,
          detail: cat.detail,
          issuer: cat.issuer,
          iconType: cat.iconType,
          badgeColor: cat.badgeColor,
        }
        return {
          cert: primaryCert,
          groupKey: cat.key,
          count: list.length,
          catMeta: cat,
          categoryIndex: idx,
        }
      })
    }

    const list = groupedPlaques[activeCategory] || []
    return list.slice(0, 4).map((c, i) => ({
      cert: c,
      groupKey: activeCategory,
      count: list.length,
      indexInGroup: i,
    }))
  })()

  // Full list for bottom auto-passing card
  const allCertList = certs.length > 0 ? certs : CREDENTIALS

  // ── 3. Auto-Passing Timer for Bottom Card ──
  useEffect(() => {
    if (isAutoPaused || allCertList.length <= 1) return
    const interval = setInterval(() => {
      setActiveAutoIdx((prev) => (prev + 1) % allCertList.length)
      setProgressKey((k) => k + 1)
    }, 3800)
    return () => clearInterval(interval)
  }, [isAutoPaused, allCertList.length])

  const handleOpenDetailModal = (cert, groupKey) => {
    const related = (groupKey && groupedPlaques[groupKey]) ? groupedPlaques[groupKey] : [cert]
    setModalGroup(related)
    setSelectedCert(cert)
  }

  const handleCardClick = (cardItem) => {
    if (activeCategory === 'all' && cardItem.count > 1) {
      setActiveCategory(cardItem.groupKey)
    } else {
      handleOpenDetailModal(cardItem.cert, cardItem.groupKey)
    }
  }

  const currentAutoCert = allCertList[activeAutoIdx] || allCertList[0]

  return (
    <div
      ref={containerRef}
      onMouseMove={isDesktopStage ? handleMouseMove : undefined}
      onMouseLeave={isDesktopStage ? handleMouseLeave : undefined}
      className="relative w-full max-w-6xl mx-auto py-8 sm:py-12 px-3 sm:px-4 select-none overflow-visible"
      style={isDesktopStage ? { perspective: 1200 } : undefined}
    >
      {/* ── 3D Interactive Extruded Headline ── */}
      <div className="text-center mb-8 sm:mb-10">
        <div style={{ perspective: 1000 }} className="inline-block">
          <motion.div
            style={{
              rotateX: titleRotateX,
              rotateY: titleRotateY,
              transformStyle: 'preserve-3d',
            }}
            whileHover={{ scale: 1.03 }}
            transition={{ type: 'spring', stiffness: 300, damping: 20 }}
            className="relative inline-block cursor-default"
          >
            {/* Ambient Background 3D Glow (Dark mode cyan/blue, light mode slate) */}
            <div
              className="absolute -inset-2 rounded-2xl opacity-0 hover:opacity-100 transition-opacity duration-500 blur-xl pointer-events-none -z-10 bg-gradient-to-r from-blue-500/20 via-cyan-400/25 to-sky-500/20 dark:from-cyan-500/30 dark:via-sky-400/30 dark:to-blue-600/30"
              style={{ transform: 'translateZ(-10px)' }}
            />

            {/* 3D Extruded Title */}
            <h2
              className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-extrabold mb-1 tracking-wider uppercase font-sans select-none transition-transform duration-300 hover:scale-[1.02] text-slate-900 dark:text-white text-3d-extruded"
              style={{
                transform: 'translateZ(25px)',
              }}
            >
              {headerInfo.title}
            </h2>
          </motion.div>
        </div>

        {headerInfo.subtitle && (
          <p className="text-sm sm:text-base md:text-lg text-slate-700 dark:text-slate-200 max-w-2xl mx-auto leading-relaxed mt-3 font-medium">
            {headerInfo.subtitle}
          </p>
        )}

        {/* Decorative 3D Diamond Accent Line matching portfolio theme */}
        <div className="flex items-center justify-center gap-3 mt-4">
          <div className="h-[1.5px] w-14 sm:w-20 bg-slate-300 dark:bg-slate-700" />
          <div className="w-2.5 h-2.5 rotate-45 border-2 border-[#36454F] dark:border-cyan-400/80 bg-slate-200 dark:bg-slate-800 shadow-[0_0_12px_rgba(54,69,79,0.5)] dark:shadow-[0_0_12px_rgba(56,189,248,0.6)]" />
          <div className="h-[1.5px] w-14 sm:w-20 bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Back Button when inside an expanded category */}
        {activeCategory !== 'all' && (
          <div className="flex items-center justify-center mt-5">
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className="px-4 py-1.5 rounded-full text-xs font-bold bg-white dark:bg-slate-800 text-blue-600 dark:text-cyan-400 border border-slate-300 dark:border-slate-700 shadow-sm hover:bg-slate-100 dark:hover:bg-slate-700 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft size={13} />
              <span>← Back to All Cards</span>
            </button>
          </div>
        )}
      </div>

      {/* ── Studio Stage: Orbital 3D Stage on Desktop (lg+), Clean Stacked Grid on Mobile/Tablet ── */}
      {isDesktopStage ? (
        <motion.div
          style={{
            rotateX,
            rotateY,
            transformStyle: 'preserve-3d',
          }}
          className="relative min-h-[640px] flex items-center justify-center overflow-visible"
        >
          {/* Monochromatic Guilloche Background */}
          <GuillocheWaves className="absolute inset-0 z-0 opacity-40 dark:opacity-30 pointer-events-none" />

          {/* Orbital Chrome Wire Loops */}
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none z-0 overflow-visible"
            viewBox="0 0 1000 700"
          >
            <ellipse
              cx="500"
              cy="350"
              rx="460"
              ry="210"
              fill="none"
              stroke="#cbd5e1"
              strokeWidth="3"
              transform="rotate(-15 500 350)"
              className="opacity-80 dark:opacity-40"
            />
            <ellipse
              cx="500"
              cy="350"
              rx="470"
              ry="180"
              fill="none"
              stroke="#94a3b8"
              strokeWidth="2.5"
              transform="rotate(18 500 350)"
              className="opacity-70 dark:opacity-35"
            />
            <ellipse
              cx="500"
              cy="350"
              rx="480"
              ry="140"
              fill="none"
              stroke="#64748b"
              strokeWidth="1.8"
              transform="rotate(38 500 350)"
              className="opacity-55 dark:opacity-25"
            />
          </svg>

          {/* Floating Solid Chrome Spheres (No Gradients) */}
          <motion.div
            animate={{ y: [-5, 5, -5] }}
            transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute top-16 left-1/4 w-8 h-8 rounded-full z-0 pointer-events-none bg-slate-300 dark:bg-slate-600 border border-white/60 shadow-md"
          />
          <motion.div
            animate={{ y: [5, -5, 5] }}
            transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
            className="absolute bottom-24 right-1/4 w-9 h-9 rounded-full z-0 pointer-events-none bg-slate-300 dark:bg-slate-600 border border-white/60 shadow-md"
          />
          <div className="absolute bottom-6 right-10 sm:right-16 w-12 h-12 rounded-full z-20 pointer-events-none bg-slate-300 dark:bg-slate-600 border border-white/60 shadow-md" />
          <div className="absolute bottom-8 left-10 sm:left-16 w-10 h-10 rounded-full z-20 pointer-events-none bg-slate-300 dark:bg-slate-600 border border-white/60 shadow-md" />

          <CertificateCenterpiece />

          {/* ══════════════════════════════════════════════════════
              THE FLOATING CARDS (SOLID STYLING & HIGH CONTRAST)
             ══════════════════════════════════════════════════════ */}
          <div className="absolute inset-0 z-20 pointer-events-none overflow-visible flex items-center justify-center">
            <AnimatePresence mode="popLayout">
              {currentStageCards.map((cardItem, idx) => {
                const position = PLAQUE_POSITIONS[idx]
                if (!position || !cardItem?.cert) return null

                return (
                  <CertificatePlaqueCard
                    key={`${activeCategory}-${cardItem.cert._id || cardItem.cert.id || cardItem.groupKey || idx}`}
                    cardItem={cardItem}
                    idx={idx}
                    activeCategory={activeCategory}
                    position={position}
                    variant="orbital"
                    onCardClick={handleCardClick}
                    onOpenDetail={handleOpenDetailModal}
                  />
                )
              })}
            </AnimatePresence>
          </div>
        </motion.div>
      ) : (
        <div className="relative flex flex-col items-center gap-7 pb-2" data-testid="certificates-mobile-stage">
          <CertificateCenterpiece />

          <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            {currentStageCards.map((cardItem, idx) => {
              if (!cardItem?.cert) return null

              return (
                <CertificatePlaqueCard
                  key={`${activeCategory}-${cardItem.cert._id || cardItem.cert.id || cardItem.groupKey || idx}`}
                  cardItem={cardItem}
                  idx={idx}
                  activeCategory={activeCategory}
                  variant="grid"
                  onCardClick={handleCardClick}
                  onOpenDetail={handleOpenDetailModal}
                />
              )
            })}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════
          MINIMIZED BOTTOM AUTO-PASSING CARD (HALF SIZE, SOLID)
         ══════════════════════════════════════════════════════ */}
      <div className="relative mt-8 sm:mt-12 flex flex-col items-center">
        {/* Solid Accent Divider Line */}
        <div className="w-full max-w-xs h-[1.5px] bg-slate-300 dark:bg-slate-700 mb-6" />

        {/* Minimized Half-Sized Auto-Passing Card */}
        <div
          onMouseEnter={() => setIsAutoPaused(true)}
          onMouseLeave={() => setIsAutoPaused(false)}
          className="group relative w-[240px] sm:w-[270px] max-w-[270px] aspect-[16/9] min-h-[125px] max-h-[145px] rounded-2xl overflow-hidden shadow-xl border-2 border-slate-700 dark:border-slate-800 bg-slate-900 cursor-pointer"
          onClick={() => handleOpenDetailModal(currentAutoCert, currentAutoCert.cardGroup)}
        >
          {/* Solid Top Auto-Pass Progress Line */}
          <div className="absolute top-0 inset-x-0 h-0.5 bg-white/10 z-30">
            <motion.div
              key={progressKey}
              initial={{ width: '0%' }}
              animate={{ width: isAutoPaused ? undefined : '100%' }}
              transition={{ duration: 3.8, ease: 'linear' }}
              className="h-full bg-blue-500"
            />
          </div>

          {/* Left / Right Quick Step Arrows */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setActiveAutoIdx((prev) => (prev - 1 + allCertList.length) % allCertList.length)
              setProgressKey((k) => k + 1)
            }}
            className="absolute left-1.5 top-1/2 -translate-y-1/2 z-30 w-6 h-6 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shadow-lg"
            aria-label="Previous certificate"
          >
            <ChevronLeft size={13} />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setActiveAutoIdx((prev) => (prev + 1) % allCertList.length)
              setProgressKey((k) => k + 1)
            }}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 z-30 w-6 h-6 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shadow-lg"
            aria-label="Next certificate"
          >
            <ChevronRight size={13} />
          </button>

          {/* Card Content with Smooth Cross-Fade Transition */}
          <AnimatePresence mode="wait">
            <motion.div
              key={currentAutoCert._id || currentAutoCert.id || activeAutoIdx}
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.02 }}
              transition={{ duration: 0.45, ease: 'easeInOut' }}
              className="absolute inset-0 w-full h-full"
            >
              {/* Space is the Uploaded Image (or Solid Slate Canvas) */}
              {currentAutoCert.imageUrl ? (
                <img
                  src={getMediaUrl(currentAutoCert.imageUrl)}
                  alt={currentAutoCert.title}
                  className="w-full h-full object-cover select-none transition-transform duration-700 group-hover:scale-105"
                />
              ) : isPdfCertificate(currentAutoCert) ? (
                <PdfFirstPagePreview
                  src={getCertificateFileUrl(currentAutoCert)}
                  title={currentAutoCert.title}
                  className="select-none transition-transform duration-700 group-hover:scale-105"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-slate-900 select-none">
                  <GuillocheWaves className="absolute inset-0 opacity-20 pointer-events-none" />
                </div>
              )}

              {/* Center Certificate Name Overriding the Image (Plain Text, High-Contrast Outline) */}
              <div className="absolute inset-0 flex flex-col items-center justify-center p-3 text-center z-10 pointer-events-none">
                <h3
                  className="text-xs sm:text-sm font-black !text-white tracking-tight leading-tight line-clamp-2 max-w-[92%] transition-transform duration-300 group-hover:scale-105"
                  style={{
                    color: '#ffffff',
                    WebkitTextStroke: '0.6px rgba(15, 23, 42, 0.9)',
                    textShadow:
                      '0 1px 3px rgba(0, 0, 0, 0.98), 0 0 8px rgba(15, 23, 42, 0.95), 0 0 14px rgba(15, 23, 42, 0.85)',
                  }}
                >
                  {currentAutoCert.title}
                </h3>
              </div>

              {/* Hover Overlay: Darkens and shows solid "View Details" button */}
              <div className="absolute inset-0 bg-slate-950/85 opacity-0 group-hover:opacity-100 transition-all duration-300 flex flex-col items-center justify-center z-20 p-2">
                <h4
                  className="text-xs font-black !text-white text-center mb-1 line-clamp-1"
                  style={{ color: '#ffffff' }}
                >
                  {currentAutoCert.title}
                </h4>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    handleOpenDetailModal(currentAutoCert, currentAutoCert.cardGroup)
                  }}
                  className="px-3 py-1.5 rounded-lg font-bold text-[11px] bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1 shadow-md transition-all cursor-pointer"
                >
                  <Eye size={12} />
                  <span>View Details ↗</span>
                </button>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════
          INTERACTIVE CREDENTIAL DETAIL MODAL (SOLID, NO GRADIENTS)
         ══════════════════════════════════════════════════════ */}
      <AnimatePresence>
        {selectedCert && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md p-4 overflow-y-auto"
            onClick={() => setSelectedCert(null)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              transition={{ type: 'spring', stiffness: 320, damping: 25 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-[2rem] p-6 sm:p-8 bg-white dark:bg-slate-900 border-2 border-slate-300 dark:border-slate-700 shadow-2xl relative text-left"
            >
              {/* Top Solid Blue Accent Bar */}
              <div className="absolute top-0 inset-x-0 h-1.5 bg-blue-600" />

              {/* Close Button */}
              <button
                type="button"
                onClick={() => setSelectedCert(null)}
                className="absolute top-5 right-5 w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer shadow-sm z-20"
                aria-label="Close modal"
              >
                <X size={18} />
              </button>

              {/* Multiple Certificates Switcher Tabs */}
              {modalGroup && modalGroup.length > 1 && (
                <div className="mb-5 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-2">
                    <Layers size={13} className="text-blue-600" />
                    <span>{modalGroup.length} Certificates in this Group:</span>
                  </div>
                  <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
                    {modalGroup.map((item, i) => {
                      const isItemActive = (item._id && item._id === selectedCert._id) || item.title === selectedCert.title
                      return (
                        <button
                          key={item._id || item.id || i}
                          type="button"
                          onClick={() => setSelectedCert(item)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                            isItemActive
                              ? 'bg-blue-600 text-white shadow-sm'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {item.title}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Modal Header */}
              <div className="flex items-center gap-4 mb-5">
                <CredentialIcon
                  type={selectedCert.iconType}
                  imageUrl={selectedCert.imageUrl}
                  color={selectedCert.badgeColor}
                />
                <div>
                  <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white leading-tight">
                    {selectedCert.title}
                  </h3>
                  <p className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300">
                    {selectedCert.type} {selectedCert.detail ? `• ${selectedCert.detail}` : ''}
                  </p>
                </div>
              </div>

              {/* Prominent Uploaded Certificate Visual Preview (Image) */}
              {selectedCert.imageUrl && (
                <div className="mb-4 rounded-2xl overflow-hidden border-2 border-slate-300 dark:border-slate-700 bg-slate-950 flex flex-col items-center justify-center shadow-lg relative group">
                  <img
                    src={getMediaUrl(selectedCert.imageUrl)}
                    alt={selectedCert.title}
                    className="max-h-64 w-full object-contain select-none"
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <a
                      href={getMediaUrl(selectedCert.imageUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-white text-slate-900 text-xs font-bold flex items-center gap-1.5 shadow-md"
                    >
                      <ExternalLink size={13} />
                      <span>View Full Image</span>
                    </a>
                  </div>
                </div>
              )}

              {/* Prominent Uploaded Certificate Document (PDF or Files) */}
              {selectedCert.fileUrl && (
                <div className="mb-4 p-4 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 shadow-sm">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-950 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                      <FileText size={20} />
                    </div>
                    <div className="min-w-0">
                      <h5 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-tight truncate">
                        {selectedCert.fileName || 'Official Certificate Document (PDF)'}
                      </h5>
                      <p className="text-[10px] text-slate-600 dark:text-slate-300">
                        {selectedCert.fileType ? selectedCert.fileType.toUpperCase() : 'DOCUMENT'} • Verified Attachment
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={getCertificateFileUrl(selectedCert, { download: false })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-1.5 shadow-xs transition-colors"
                    >
                      <Eye size={13} />
                      <span>View</span>
                    </a>
                    <a
                      href={getCertificateFileUrl(selectedCert, { download: true })}
                      download={selectedCert.fileName || `${selectedCert.title || 'certificate'}.pdf`}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 shadow-sm transition-colors"
                    >
                      <Download size={13} />
                      <span>Download</span>
                    </a>
                  </div>
                </div>
              )}

              {/* Verified Certificate Body Details (Solid Background, Crisp Text) */}
              <div className="p-5 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 mb-5 relative overflow-hidden">
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 text-xs font-black uppercase tracking-wider mb-2">
                  <CheckCircle2 size={16} />
                  <span>Verified Credential & Accreditation</span>
                </div>
                {selectedCert.detail && (
                  <h4 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white mb-1">
                    {selectedCert.detail}
                  </h4>
                )}
                <p className="text-xs text-slate-700 dark:text-slate-300 mb-2">
                  Issued by: <strong className="text-slate-900 dark:text-white">{selectedCert.issuer}</strong>
                </p>

                {/* Certificate Description with Formatted Text */}
                {selectedCert.description && (
                  <FormattedText
                    text={selectedCert.description}
                    as="p"
                    className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed mb-3 pt-1 font-normal block"
                  />
                )}

                {/* Key Skills Tags */}
                {selectedCert.skills && selectedCert.skills.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {selectedCert.skills.map((skill, idx) => (
                      <span
                        key={idx}
                        className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 shadow-xs"
                      >
                        ✓ {skill}
                      </span>
                    ))}
                  </div>
                )}

                {/* Credential ID */}
                <div className="mt-4 pt-3 border-t border-slate-300 dark:border-slate-700 flex items-center justify-between text-[11px] font-mono text-slate-600 dark:text-slate-400">
                  <span>ID: {selectedCert.credentialId || 'N/A'}</span>
                  <span>Issued: {selectedCert.issueDate || 'Verified'}</span>
                </div>
              </div>

              {/* Action Buttons (Solid Colors) */}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedCert(null)}
                  className="flex-1 py-3 px-4 rounded-xl font-bold text-xs bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  Close
                </button>
                {selectedCert.verificationUrl && (
                  <a
                    href={selectedCert.verificationUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 py-3 px-4 rounded-xl font-bold text-xs bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer"
                  >
                    <ExternalLink size={14} />
                    <span>Verify Credential</span>
                  </a>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
})

export default CertificateGallery
