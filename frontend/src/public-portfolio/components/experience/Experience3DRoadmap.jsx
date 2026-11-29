import { useState, useRef, useMemo } from 'react'
import { motion, AnimatePresence, useInView } from 'framer-motion'
import {
  Code, Database, Users, Terminal, ExternalLink, Calendar,
  MapPin, CheckCircle2, X, Sparkles, Building2, Globe, Award,
} from 'lucide-react'
import { useDarkMode } from '../../../shared/hooks/useDarkMode'
import GuillocheWaves from '../ui/GuillocheWaves'
import FormattedText from '../../../shared/components/FormattedText'
import ProjectTechPill from '../../../components/projects3d/ProjectTechPill'

// Isometric Translucent Floating 3D Cube Component
const Floating3DCube = ({ className, size = 38, delay = 0 }) => (
  <motion.div
    initial={{ y: 0, rotate: 0 }}
    animate={{ y: [-6, 6, -6], rotate: [0, 4, -4, 0] }}
    transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut', delay }}
    className={`absolute pointer-events-none select-none z-10 ${className}`}
  >
    <svg width={size} height={size * 1.15} viewBox="0 0 100 115" fill="none">
      <defs>
        <linearGradient id={`cubeTop-${size}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#CBD5E1" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#94A3B8" stopOpacity="0.65" />
        </linearGradient>
        <linearGradient id={`cubeLeft-${size}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#475569" stopOpacity="0.75" />
          <stop offset="100%" stopColor="#1E252B" stopOpacity="0.85" />
        </linearGradient>
        <linearGradient id={`cubeRight-${size}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#64748B" stopOpacity="0.6" />
          <stop offset="100%" stopColor="#334155" stopOpacity="0.75" />
        </linearGradient>
      </defs>
      <polygon points="50,5 95,30 50,55 5,30" fill={`url(#cubeTop-${size})`} stroke="#4A5568" strokeWidth="1.5" />
      <polygon points="5,30 50,55 50,110 5,85" fill={`url(#cubeLeft-${size})`} stroke="#36454F" strokeWidth="1.5" />
      <polygon points="50,55 95,30 95,85 50,110" fill={`url(#cubeRight-${size})`} stroke="#1E252B" strokeWidth="1.5" />
    </svg>
  </motion.div>
)

const BASE_ROADMAP_COORDS = [
  {
    nodeX: 110,
    nodeY: 260,
    stemX: 110,
    stemStartY: 185,
    cardLeft: '20px',
    cardTop: '45px',
    cardWidth: '350px',
    cardHeight: '145px',
    cardOffsetX: -50,
    cardOffsetY: -45,
    defaultIcon: Code,
  },
  {
    nodeX: 560,
    nodeY: 275,
    stemX: 560,
    stemStartY: 200,
    cardLeft: '480px',
    cardTop: '60px',
    cardWidth: '350px',
    cardHeight: '145px',
    cardOffsetX: 0,
    cardOffsetY: -65,
    defaultIcon: Terminal,
  },
  {
    nodeX: 860,
    nodeY: 590,
    stemX: 860,
    stemStartY: 515,
    cardLeft: '640px',
    cardTop: '375px',
    cardWidth: '350px',
    cardHeight: '145px',
    cardOffsetX: 65,
    cardOffsetY: -15,
    defaultIcon: Database,
  },
  {
    nodeX: 410,
    nodeY: 655,
    stemX: 410,
    stemStartY: 580,
    cardLeft: '175px',
    cardTop: '440px',
    cardWidth: '350px',
    cardHeight: '145px',
    cardOffsetX: -45,
    cardOffsetY: 55,
    defaultIcon: Users,
  },
]

const DEFAULT_ROADMAP_MILESTONES = [
  {
    id: 'askuala',
    period: '2023 – Present',
    dateSub: 'Jan 2023 – Present',
    role: 'Software Development Intern',
    company: 'Askuala Link',
    companyUrl: 'https://www.askualalink.com/',
    logoUrl: '/assets/logos/askuala-logo.png',
    badge: 'INTERNSHIP',
    location: 'Addis Ababa, Ethiopia',
    description: 'Joined Askuala Link building scalable web apps and modern frontend practices with React, Node.js, and MongoDB.',
    tags: ['React', 'Node.js', 'TypeScript', 'MongoDB'],
    extraTags: ['Docker', 'AWS', 'GraphQL'],
    contributions: [
      'Developed RESTful APIs for internal tools and client services',
      'Implemented real-time features using Socket.IO',
      'Optimized database queries reducing response time by 40%',
    ],
  },
  {
    id: 'alyah',
    period: '2022',
    dateSub: 'Jun 2022 – Dec 2022',
    role: 'Full Stack Developer',
    company: 'Alyah Technologies',
    companyUrl: 'https://alyahsoftware.com/',
    logoUrl: '/assets/logos/alyah-logo.png',
    badge: 'SOFTWARE ENGINEER',
    location: 'Remote',
    description: 'Delivered custom production applications and automated CI/CD deployment pipelines for enterprise clients.',
    tags: ['Vue.js', 'Laravel', 'Docker', 'PostgreSQL'],
    extraTags: ['GraphQL', 'Redis', 'CI/CD'],
    contributions: [
      'Built 5+ production applications for enterprise clients',
      'Implemented secure authentication and role-based access control',
      'Set up automated deployment pipelines with CI/CD',
    ],
  },
  {
    id: 'bdu',
    period: '2019 – 2023',
    dateSub: 'Sep 2019 – Jun 2023',
    role: 'Computer Science Student',
    company: 'Bahir Dar University',
    companyUrl: 'https://www.bdu.edu.et/',
    logoUrl: '/assets/logos/bdu-logo.png',
    badge: 'EDUCATION',
    location: 'Bahir Dar, Ethiopia',
    description: 'Promoted research on computer vision, algorithms, data structures, and software engineering architecture.',
    tags: ['Python', 'C++', 'Java', 'Algorithms'],
    extraTags: ['Machine Learning', 'Computer Vision', 'Research'],
    contributions: [
      'Graduated with distinction (GPA: 3.8 / 4.0)',
      'Published research on computer vision applications',
      'Led university programming club and mentored students',
    ],
  },
  {
    id: 'askuala-link',
    period: '2024 – Present',
    dateSub: '2024 – Present',
    role: 'Distributed Systems & Mobile Developer',
    company: 'Askuala Link',
    companyUrl: 'https://www.askualalink.com/',
    logoUrl: '/assets/logos/askuala-logo.png',
    badge: 'DISTRIBUTED & MOBILE',
    location: 'Bahir Dar, Ethiopia',
    description: 'Contributed to transport microservices, mobile driver workflows, and containerized Docker deployments.',
    tags: ['Flutter', 'Node.js', 'TypeScript', 'Docker'],
    extraTags: ['Prisma', 'PostgreSQL', 'Microservices', 'RabbitMQ'],
    contributions: [
      'Worked on Menged Transport Driver App and verification workflows',
      'Integrated microservice architecture with asynchronous RabbitMQ queues',
      'Contributed to containerized development and deployment with Docker',
    ],
  },
]

export default function Experience3DRoadmap({ customExperiences = [] }) {
  const { darkMode } = useDarkMode()
  const [selectedMilestone, setSelectedMilestone] = useState(null)
  const stageRef = useRef(null)
  const isInView = useInView(stageRef, { once: false, amount: 0.15 })

  // Map custom experiences into the 4 roadmap milestone slots
  const milestones = useMemo(() => {
    if (!customExperiences || customExperiences.length === 0) {
      return DEFAULT_ROADMAP_MILESTONES.map((d, i) => ({
        ...d,
        ...BASE_ROADMAP_COORDS[i],
      }))
    }

    return BASE_ROADMAP_COORDS.map((coord, i) => {
      const item = customExperiences[i] || DEFAULT_ROADMAP_MILESTONES[i]
      const fallback = DEFAULT_ROADMAP_MILESTONES[i]

      const tags = (item.primaryTags && item.primaryTags.length > 0)
        ? item.primaryTags
        : (item.tags && item.tags.length > 0 ? item.tags : fallback.tags)

      const extraTags = item.extraTags || fallback.extraTags || []
      const contributions = (item.contributions && item.contributions.length > 0)
        ? item.contributions
        : fallback.contributions

      return {
        id: item._id || item.id || `milestone-${i}`,
        period: item.period || item.dateYear || fallback.period,
        dateSub: item.dateSub || item.period || fallback.dateSub,
        role: item.role || fallback.role,
        company: item.company || fallback.company,
        companyUrl: item.companyUrl || fallback.companyUrl,
        logoUrl: item.logo || item.logoUrl || fallback.logoUrl,
        badge: item.badge || fallback.badge,
        location: item.location || fallback.location,
        description: item.summary || item.description || fallback.description,
        tags,
        extraTags,
        contributions,
        ...coord,
      }
    })
  }, [customExperiences])

  const activeMilestone = useMemo(() => {
    if (!selectedMilestone) return null
    return (
      milestones.find((m) => m.id === selectedMilestone) ||
      (customExperiences && customExperiences.find((e) => (e._id || e.id) === selectedMilestone)) ||
      milestones[0]
    )
  }, [selectedMilestone, milestones, customExperiences])

  return (
    <div className="relative w-full max-w-6xl mx-auto select-none">
      {/* ── Background: Guilloche Waves + Glow Orbs + 3D Isometric Floating Cubes ── */}
      <div className="absolute -inset-x-8 -inset-y-12 pointer-events-none overflow-hidden -z-10">
        <GuillocheWaves className="absolute inset-0 z-0 opacity-45 dark:opacity-35 pointer-events-none" />
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[800px] h-[500px] bg-slate-700/15 dark:bg-slate-800/25 rounded-full blur-[140px]" />
        <div className="absolute top-1/3 left-10 w-[350px] h-[350px] bg-slate-800/10 dark:bg-slate-900/30 rounded-full blur-[100px]" />
        <div className="absolute top-1/3 right-10 w-[350px] h-[350px] bg-[#2C3539]/10 dark:bg-black/30 rounded-full blur-[100px]" />

        <Floating3DCube size={48} className="top-10 right-8 sm:right-14" delay={0} />
        <Floating3DCube size={36} className="top-[45%] left-4 sm:left-10" delay={1.5} />
        <Floating3DCube size={44} className="bottom-12 right-6 sm:right-16" delay={3} />
      </div>

      {/* ═════════════════════════════════════════════════════════════════
          DESKTOP WIDESCREEN 3D CURVED ROADMAP (lg & xl screens)
          ═════════════════════════════════════════════════════════════════ */}
      <div ref={stageRef} className="hidden lg:block relative w-full h-[740px] my-4">
        {/* ── The 3D Curved Track Vector Layer ── */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
          viewBox="0 0 1150 740"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="trackHighlight2" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#64748b" stopOpacity="0.85" />
              <stop offset="40%" stopColor="#94a3b8" stopOpacity="0.9" />
              <stop offset="70%" stopColor="#cbd5e1" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#475569" stopOpacity="0.8" />
            </linearGradient>

            <filter id="charcoalGlow2" x="-50%" y="-50%" width="200%" height="200%">
              <feDropShadow dx="0" dy="0" stdDeviation="6" floodColor="#36454f" floodOpacity="0.7" />
            </filter>

            <filter id="whiteGlow2" x="-50%" y="-50%" width="200%" height="200%">
              <feDropShadow dx="0" dy="0" stdDeviation="6" floodColor="#ffffff" floodOpacity="0.85" />
            </filter>
          </defs>

          {/* 1. Track Deep Shadow on Floor */}
          <motion.path
            d="M 15,255 C 180,262 400,268 560,275 C 760,285 1070,320 1095,430 C 1110,520 990,570 860,590 C 720,612 530,642 410,655 C 290,670 190,685 100,695"
            stroke="rgba(30, 41, 59, 0.22)"
            strokeWidth="18"
            strokeLinecap="round"
            transform="translate(4, 14)"
            filter="blur(10px)"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={isInView ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: 1.3, ease: [0.25, 0.46, 0.45, 0.94] }}
          />

          {/* 2. Track Soft Ambient Drop Shadow */}
          <motion.path
            d="M 15,255 C 180,262 400,268 560,275 C 760,285 1070,320 1095,430 C 1110,520 990,570 860,590 C 720,612 530,642 410,655 C 290,670 190,685 100,695"
            stroke="rgba(15, 23, 42, 0.16)"
            strokeWidth="12"
            strokeLinecap="round"
            transform="translate(2, 7)"
            filter="blur(5px)"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={isInView ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: 1.3, ease: [0.25, 0.46, 0.45, 0.94] }}
          />

          {/* 3. Main Dark 3D Tube Track */}
          <motion.path
            d="M 15,255 C 180,262 400,268 560,275 C 760,285 1070,320 1095,430 C 1110,520 990,570 860,590 C 720,612 530,642 410,655 C 290,670 190,685 100,695"
            stroke="#1e252b"
            strokeWidth="8.5"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={isInView ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: 1.3, ease: [0.25, 0.46, 0.45, 0.94] }}
          />

          {/* 4. Upper Specular Tube Highlight */}
          <motion.path
            d="M 15,255 C 180,262 400,268 560,275 C 760,285 1070,320 1095,430 C 1110,520 990,570 860,590 C 720,612 530,642 410,655 C 290,670 190,685 100,695"
            stroke="url(#trackHighlight2)"
            strokeWidth="2.5"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={isInView ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }}
            transition={{ duration: 1.3, ease: [0.25, 0.46, 0.45, 0.94] }}
          />

          {/* ── Vertical Branches Connecting to Nodes ── */}
          {milestones.map((m, index) => {
            const isHovered = selectedMilestone === m.id
            const branchColor = darkMode ? '#ffffff' : '#1e252b'
            const stemDelay = 1.3 + index * 0.4
            return (
              <g key={m.id} className="transition-all duration-300">
                {/* Branch Stem Line */}
                <motion.line
                  x1={m.stemX}
                  y1={m.stemStartY}
                  x2={m.nodeX}
                  y2={m.nodeY}
                  stroke={branchColor}
                  strokeWidth={isHovered ? '3.5' : '2'}
                  strokeDasharray="4 3"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={isInView ? { pathLength: 1, opacity: 0.9 } : { pathLength: 0, opacity: 0 }}
                  transition={{ duration: 0.7, delay: stemDelay, ease: 'easeOut' }}
                  filter={darkMode ? 'url(#whiteGlow2)' : 'url(#charcoalGlow2)'}
                />

                {/* Outer Glow Halo on Node */}
                <motion.circle
                  cx={m.nodeX}
                  cy={m.nodeY}
                  r="20"
                  fill="none"
                  stroke={darkMode ? '#ffffff' : '#36454F'}
                  strokeWidth="1.5"
                  strokeOpacity="0.4"
                  initial={{ scale: 0, opacity: 0 }}
                  animate={isInView ? { scale: [1, 1.25, 1], opacity: [0.3, 0.7, 0.3] } : { scale: 0, opacity: 0 }}
                  transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut', delay: stemDelay + 0.3 }}
                />

                {/* Node Outer Ring */}
                <motion.circle
                  cx={m.nodeX}
                  cy={m.nodeY}
                  r="13"
                  fill={darkMode ? '#0f172a' : '#ffffff'}
                  stroke={darkMode ? '#ffffff' : '#36454F'}
                  strokeWidth="2.5"
                  initial={{ scale: 0, opacity: 0 }}
                  animate={isInView ? { scale: 1, opacity: 1 } : { scale: 0, opacity: 0 }}
                  transition={{ duration: 0.5, delay: stemDelay + 0.1, type: 'spring', stiffness: 200 }}
                  filter={darkMode ? 'url(#whiteGlow2)' : 'url(#charcoalGlow2)'}
                />

                {/* Node Inner Core Dot */}
                <motion.circle
                  cx={m.nodeX}
                  cy={m.nodeY}
                  r={isHovered ? 7.5 : 5.5}
                  fill={darkMode ? '#ffffff' : '#1e252b'}
                  initial={{ scale: 0 }}
                  animate={isInView ? { scale: 1 } : { scale: 0 }}
                  transition={{ duration: 0.4, delay: stemDelay + 0.2 }}
                />
              </g>
            )
          })}
        </svg>

        {/* ── 3D Milestone Floating Cards ── */}
        {milestones.map((m, index) => {
          const isSelected = selectedMilestone === m.id
          const cardDelay = 1.4 + index * 0.4

          return (
            <motion.div
              key={m.id}
              initial={{
                opacity: 0,
                x: m.cardOffsetX,
                y: m.cardOffsetY,
                scale: 0.85,
                rotateX: 12,
              }}
              animate={
                isInView
                  ? {
                      opacity: 1,
                      x: 0,
                      y: 0,
                      scale: 1,
                      rotateX: 0,
                    }
                  : {
                      opacity: 0,
                      x: m.cardOffsetX,
                      y: m.cardOffsetY,
                      scale: 0.85,
                      rotateX: 12,
                    }
              }
              transition={{
                duration: 0.8,
                delay: cardDelay,
                ease: [0.16, 1, 0.3, 1],
              }}
              whileHover={{
                y: -6,
                scale: 1.025,
                transition: { duration: 0.2 },
              }}
              onClick={() => setSelectedMilestone(m.id)}
              style={{
                position: 'absolute',
                left: m.cardLeft,
                top: m.cardTop,
                width: m.cardWidth,
                transformStyle: 'preserve-3d',
              }}
              className={`group cursor-pointer rounded-2xl p-4 transition-all duration-300 backdrop-blur-xl ${
                isSelected
                  ? 'bg-white dark:bg-slate-900 border-2 border-indigo-600 dark:border-indigo-400 shadow-2xl ring-4 ring-indigo-500/20'
                  : 'bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 shadow-[0_12px_28px_rgba(0,0,0,0.08)] dark:shadow-[0_12px_28px_rgba(0,0,0,0.45)] hover:border-indigo-400 dark:hover:border-indigo-500'
              }`}
            >
              {/* Card Header & Content */}
              <div className="flex items-start gap-3">
                {/* Logo or Icon */}
                <div className="w-11 h-11 shrink-0 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 shadow-sm flex items-center justify-center p-1.5 transition-transform group-hover:scale-105">
                  {m.logoUrl ? (
                    <img
                      src={m.logoUrl}
                      alt={m.company}
                      className="w-full h-full object-contain select-none"
                      onError={(e) => {
                        e.target.style.display = 'none'
                        e.target.parentNode.innerHTML = '<span class="text-indigo-600 dark:text-indigo-400 font-bold text-sm">💼</span>'
                      }}
                    />
                  ) : (
                    <Building2 size={20} className="text-indigo-600 dark:text-indigo-400" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-black text-slate-900 dark:text-white tracking-tight truncate">
                      {m.period}
                    </span>
                    <span className="text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 border border-slate-200/80 dark:border-slate-700 shrink-0">
                      {m.company}
                    </span>
                  </div>

                  <p className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 truncate mt-0.5">
                    {m.role}
                  </p>

                  <FormattedText
                    text={m.description}
                    as="p"
                    className="text-[11px] font-medium leading-tight text-slate-600 dark:text-slate-300 line-clamp-1 mt-1 block"
                  />
                </div>
              </div>

              {/* Technologies With Real Brand Icons */}
              <div className="flex items-center justify-between pt-2.5 mt-2.5 border-t border-slate-100 dark:border-slate-800/80">
                <div className="flex items-center gap-1.5 overflow-hidden">
                  {m.tags.slice(0, 3).map((tag) => (
                    <ProjectTechPill key={tag} name={tag} size="sm" />
                  ))}
                  {m.tags.length > 3 && (
                    <span className="text-[9.5px] font-bold text-slate-500 dark:text-slate-400 px-1 py-0.5">
                      +{m.tags.length - 3}
                    </span>
                  )}
                </div>

                <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1 opacity-90 group-hover:opacity-100 transition-opacity">
                  <span>Details</span>
                  <ExternalLink size={10} />
                </span>
              </div>
            </motion.div>
          )
        })}
      </div>

      {/* ═════════════════════════════════════════════════════════════════
          MOBILE & TABLET RESPONSIVE 3D TIMELINE TRACK (< lg screens)
          ═════════════════════════════════════════════════════════════════ */}
      <div className="block lg:hidden relative w-full py-4 space-y-6">
        <div className="absolute left-[34px] top-6 bottom-6 w-[6px] bg-[#1e252b] dark:bg-slate-700 rounded-full shadow-[0_0_12px_rgba(54,69,79,0.3)] pointer-events-none" />

        {milestones.map((m, index) => {
          const isSelected = selectedMilestone === m.id

          return (
            <motion.div
              key={m.id}
              initial={{ opacity: 0, x: -15 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.4, delay: index * 0.1 }}
              onClick={() => setSelectedMilestone(m.id)}
              className="relative flex items-start gap-4 pl-2 cursor-pointer group"
            >
              {/* Connector Pin */}
              <div className="relative z-10 shrink-0 mt-5 flex items-center">
                <div className="w-9 h-9 rounded-full border-2 border-[#36454F] dark:border-white bg-white dark:bg-slate-900 shadow-md flex items-center justify-center">
                  <div className="w-3.5 h-3.5 rounded-full bg-[#1e252b] dark:bg-white transition-colors duration-300" />
                </div>
                <div className="w-3 h-[2px] bg-[#1e252b] dark:bg-white" />
              </div>

              {/* Card Container */}
              <div
                className={`flex-1 rounded-2xl p-4.5 backdrop-blur-xl transition-all duration-300 ${
                  isSelected
                    ? 'bg-white dark:bg-slate-900 border-2 border-indigo-600 dark:border-indigo-400 shadow-xl'
                    : 'bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 shadow-md hover:border-indigo-400'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 shrink-0 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs flex items-center justify-center p-1.5">
                    {m.logoUrl ? (
                      <img
                        src={m.logoUrl}
                        alt={m.company}
                        className="w-full h-full object-contain select-none"
                        onError={(e) => {
                          e.target.style.display = 'none'
                          e.target.parentNode.innerHTML = '<span class="text-indigo-600 font-bold text-sm">💼</span>'
                        }}
                      />
                    ) : (
                      <Building2 size={18} className="text-indigo-600 dark:text-indigo-400" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-black text-slate-900 dark:text-white tracking-tight">
                        {m.period}
                      </h3>
                      <span className="text-[9.5px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 border border-slate-200/80 dark:border-slate-700">
                        {m.company}
                      </span>
                    </div>

                    <p className="text-xs font-bold text-indigo-600 dark:text-indigo-400 mt-0.5">
                      {m.role}
                    </p>

                    <FormattedText
                      text={m.description}
                      as="p"
                      className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300 leading-relaxed block line-clamp-2"
                    />

                    {/* Brand Tech Pills */}
                    <div className="flex flex-wrap gap-1.5 mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {m.tags.slice(0, 4).map((tag) => (
                        <ProjectTechPill key={tag} name={tag} size="sm" />
                      ))}
                      {m.tags.length > 4 && (
                        <span className="text-[9.5px] font-bold text-slate-500 self-center">
                          +{m.tags.length - 4}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )
        })}
      </div>

      {/* ── Interactive Popover Modal for Clicked Milestone Card ── */}
      <AnimatePresence>
        {selectedMilestone && activeMilestone && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-md"
            onClick={() => setSelectedMilestone(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-xl max-h-[85vh] flex flex-col p-6 sm:p-8 rounded-[28px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            >
              {/* Close Button */}
              <button
                type="button"
                onClick={() => setSelectedMilestone(null)}
                className="absolute top-5 right-5 w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-white transition-colors cursor-pointer z-10"
                title="Close modal"
              >
                <X size={18} />
              </button>

              <div className="flex flex-col flex-1 min-h-0">
                {/* Header */}
                <div className="flex items-start gap-4 shrink-0 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="w-14 h-14 shrink-0 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-md flex items-center justify-center p-2">
                    {activeMilestone.logoUrl ? (
                      <img
                        src={activeMilestone.logoUrl}
                        alt={activeMilestone.company}
                        className="w-full h-full object-contain select-none"
                        onError={(e) => {
                          e.target.style.display = 'none'
                          e.target.parentNode.innerHTML = '<span class="text-indigo-600 font-bold text-xl">💼</span>'
                        }}
                      />
                    ) : (
                      <Building2 size={26} className="text-indigo-600 dark:text-indigo-400" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 pr-6">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-black px-2.5 py-0.5 rounded-full bg-indigo-600 text-white tracking-wide shadow-xs">
                        {activeMilestone.period}
                      </span>
                      {activeMilestone.badge && (
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60">
                          {activeMilestone.badge}
                        </span>
                      )}
                      <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                        {activeMilestone.company}
                      </span>
                    </div>

                    <h3 className="mt-1.5 text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                      {activeMilestone.role}
                    </h3>

                    {activeMilestone.location && (
                      <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        <MapPin size={12} className="shrink-0" />
                        <span>{activeMilestone.location}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Scrollable Content Body */}
                <div className="overflow-y-auto pr-2 custom-scrollbar flex-1 mt-4 space-y-4">
                  {/* Description with rich formatting */}
                  <div>
                    <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1.5">
                      Overview
                    </h4>
                    <FormattedText
                      text={activeMilestone.description}
                      as="p"
                      className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-normal block"
                    />
                  </div>

                  {/* Core & Extra Technologies with Brand Icons */}
                  <div>
                    <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
                      Technologies & Tools
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {activeMilestone.tags.map((tag) => (
                        <ProjectTechPill key={tag} name={tag} size="base" />
                      ))}
                      {activeMilestone.extraTags && activeMilestone.extraTags.map((tag) => (
                        <ProjectTechPill key={tag} name={tag} size="base" />
                      ))}
                    </div>
                  </div>

                  {/* Key Contributions & Achievements */}
                  {activeMilestone.contributions && activeMilestone.contributions.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                      <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
                        Key Achievements & Responsibilities
                      </h4>
                      <ul className="space-y-2 mt-2">
                        {activeMilestone.contributions.map((c, i) => (
                          <li key={i} className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 flex items-start gap-2.5">
                            <CheckCircle2 size={16} className="text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                            <span className="leading-snug">{c}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Company Website Link */}
                  {activeMilestone.companyUrl && (
                    <div className="pt-2">
                      <a
                        href={activeMilestone.companyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-colors shadow-xs"
                      >
                        <Globe size={14} />
                        <span>Visit {activeMilestone.company}</span>
                        <ExternalLink size={12} />
                      </a>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}
