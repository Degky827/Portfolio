import { useState, useCallback, useEffect, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Compass, Clock, Briefcase, Building2, MapPin, ExternalLink,
  CheckCircle2, Sparkles, Filter, ChevronRight, X, Calendar,
} from 'lucide-react'
import Experience3DRoadmap from '../../components/experience/Experience3DRoadmap'
import GuillocheWaves from '../../components/ui/GuillocheWaves'
import { getExperiences } from '../../../shared/services/experienceService'
import { useSocketRefresh } from '../../../shared/hooks/useSocketRefresh'
import Testimonials from './Testimonials'
import FormattedText from '../../../shared/components/FormattedText'
import ProjectTechPill from '../../../components/projects3d/ProjectTechPill'

const DEFAULT_EXPERIENCES = [
  {
    _id: '1',
    badge: 'INTERNSHIP',
    role: 'Software Development Intern',
    company: 'Askuala Link',
    companyUrl: 'https://www.askualalink.com/',
    logo: '/assets/logos/askuala-logo.png',
    period: 'Jan 2023 – Present',
    dateYear: '2023',
    dateSub: 'Present',
    location: 'Addis Ababa, Ethiopia',
    summary: 'Building scalable web applications and learning modern development practices with React, Node.js, and MongoDB.',
    primaryTags: ['React', 'Node.js', 'TypeScript', 'MongoDB'],
    extraTags: ['Docker', 'AWS', 'GraphQL'],
    contributions: [
      'Developed RESTful APIs for internal tools and client services',
      'Implemented real-time features using Socket.IO',
      'Optimized database queries reducing response time by 40%',
    ],
    featured: true,
    status: 'PUBLISHED',
    displayOrder: 1,
    analyticsEnabled: true,
    viewCount: 0,
  },
  {
    _id: '2',
    badge: 'SOFTWARE ENGINEER',
    role: 'Full Stack Developer',
    company: 'Alyah Technologies',
    companyUrl: 'https://alyahsoftware.com/',
    logo: '/assets/logos/alyah-logo.png',
    period: 'Jun 2022 – Dec 2022',
    dateYear: '2022',
    dateSub: 'Dec 2022',
    location: 'Remote',
    summary: 'Delivered custom web solutions, enterprise architectures, and production applications.',
    primaryTags: ['Vue.js', 'Laravel', 'PostgreSQL', 'TailwindCSS'],
    extraTags: ['GraphQL', 'Redis', 'CI/CD'],
    contributions: [
      'Built 5+ production applications for international clients',
      'Implemented authentication and authorization systems',
      'Set up automated deployment pipelines with CI/CD',
    ],
    featured: true,
    status: 'PUBLISHED',
    displayOrder: 2,
    analyticsEnabled: true,
    viewCount: 0,
  },
  {
    _id: '3',
    badge: 'EDUCATION',
    role: 'Computer Science Student',
    company: 'Bahir Dar University',
    companyUrl: 'https://www.bdu.edu.et/',
    logo: '/assets/logos/bdu-logo.png',
    period: 'Sep 2019 – Jun 2023',
    dateYear: '2019',
    dateSub: '2023',
    location: 'Bahir Dar, Ethiopia',
    summary: 'Focused on software engineering, algorithms, data structures, and computer vision research.',
    primaryTags: ['Python', 'C++', 'Java', 'Algorithms'],
    extraTags: ['Machine Learning', 'Computer Vision', 'Research'],
    contributions: [
      'Graduated with distinction (GPA: 3.8/4.0)',
      'Published research on computer vision applications',
      'Led university programming club and mentored students',
    ],
    featured: true,
    status: 'PUBLISHED',
    displayOrder: 3,
    analyticsEnabled: true,
    viewCount: 0,
  },
  {
    _id: '4',
    badge: 'DISTRIBUTED & MOBILE',
    role: 'Distributed Systems & Mobile Developer',
    company: 'Askuala Link',
    companyUrl: 'https://www.askualalink.com/',
    logo: '/assets/logos/askuala-logo.png',
    period: '2024 – Present',
    dateYear: '2024',
    dateSub: 'Present',
    location: 'Bahir Dar, Ethiopia',
    summary: 'Contributing to transport microservices, mobile driver workflows, and containerized Docker deployments.',
    primaryTags: ['Flutter', 'Node.js', 'RabbitMQ', 'Docker'],
    extraTags: ['Prisma', 'PostgreSQL', 'Microservices'],
    contributions: [
      'Worked on Menged Transport Driver App and verification workflows',
      'Integrated microservice architecture with asynchronous RabbitMQ queues',
      'Contributed to containerized development and deployment with Docker',
    ],
    featured: true,
    status: 'PUBLISHED',
    displayOrder: 4,
    analyticsEnabled: true,
    viewCount: 0,
  },
]

export default function Experience() {
  const [experienceData, setExperienceData] = useState([])
  const [viewMode, setViewMode] = useState('roadmap') // 'roadmap' | 'timeline'
  const [activeCategory, setActiveCategory] = useState('ALL')
  const [selectedItem, setSelectedItem] = useState(null)

  const fetchExperiences = useCallback(async () => {
    try {
      const data = await getExperiences({ status: 'PUBLISHED' })
      const fetched = data.experiences || []
      setExperienceData(fetched.length > 0 ? fetched : DEFAULT_EXPERIENCES)
    } catch {
      setExperienceData(DEFAULT_EXPERIENCES)
    }
  }, [])

  useEffect(() => {
    fetchExperiences()
  }, [fetchExperiences])

  // Real-time socket auto-update
  useSocketRefresh('content:updated', fetchExperiences, { type: 'experience' })
  useSocketRefresh('experience:updated', fetchExperiences)

  // Unique categories for filtering in Timeline mode
  const categories = useMemo(() => {
    const list = experienceData.map((e) => e.badge?.trim()).filter(Boolean)
    return ['ALL', ...Array.from(new Set(list))]
  }, [experienceData])

  const filteredExperiences = useMemo(() => {
    if (activeCategory === 'ALL') return experienceData
    return experienceData.filter((e) => e.badge?.trim().toUpperCase() === activeCategory.toUpperCase())
  }, [experienceData, activeCategory])

  return (
    <section
      id="experience"
      className="relative min-h-screen py-16 sm:py-20 lg:py-24 bg-white dark:bg-[#1a1a2e] text-slate-900 dark:text-white transition-colors duration-300 overflow-hidden"
      aria-label="Experience section"
    >
      {/* ── Monochromatic Guilloche Waves Background ── */}
      <GuillocheWaves className="absolute inset-0 z-0 opacity-45 dark:opacity-35 pointer-events-none" />

      {/* Subtle background glow orbs */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[800px] h-[500px] bg-slate-700/15 dark:bg-slate-800/25 rounded-full blur-[140px] pointer-events-none" />
      <div className="absolute top-1/3 left-10 w-[350px] h-[350px] bg-slate-800/10 dark:bg-slate-900/30 rounded-full blur-[100px] pointer-events-none" />
      <div className="absolute top-1/3 right-10 w-[350px] h-[350px] bg-[#2C3539]/10 dark:bg-black/30 rounded-full blur-[100px] pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        {/* ── Top Header with 3D Headline ── */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: false, margin: '-60px' }}
          transition={{ duration: 0.6 }}
          className="text-center mb-8 sm:mb-10"
        >
          {/* 3D Title */}
          <h2
            className="text-2xl sm:text-3xl md:text-4xl font-extrabold mb-3 tracking-wider uppercase font-sans select-none transition-transform duration-300 hover:scale-[1.02] text-[#1E252B] dark:text-[#E2E8F0]"
            style={{
              textShadow: `
                0 1px 0 #64748b,
                0 2px 0 #475569,
                0 3px 0 #334155,
                0 4px 0 #1e293b,
                0 5px 0 #1e252b,
                0 6px 1px rgba(0, 0, 0, 0.3),
                0 8px 18px rgba(30, 37, 43, 0.4)
              `,
            }}
          >
            Work Experience
          </h2>

          {/* Subtitle */}
          <p className="text-sm sm:text-base md:text-lg text-slate-600 dark:text-slate-300 max-w-2xl mx-auto leading-relaxed px-4 font-normal">
            A dynamic engineering journey through production architectures, leadership, and technical milestones.
          </p>

          {/* Decorative Diamond Accent Line */}
          <div className="flex items-center justify-center gap-3 mt-4 mb-6">
            <div className="h-[1.5px] w-14 sm:w-20 bg-slate-300 dark:bg-slate-700" />
            <div className="w-2.5 h-2.5 rotate-45 border-2 border-[#36454F] dark:border-slate-300 shadow-[0_0_12px_rgba(54,69,79,0.6)] dark:shadow-[0_0_12px_rgba(255,255,255,0.4)]" />
            <div className="h-[1.5px] w-14 sm:w-20 bg-slate-300 dark:bg-slate-700" />
          </div>

          {/* ── View Switcher: 3D Roadmap vs. Interactive Timeline ── */}
          <div className="inline-flex items-center p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 shadow-inner">
            <button
              type="button"
              onClick={() => setViewMode('roadmap')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all duration-200 cursor-pointer ${
                viewMode === 'roadmap'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-md'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Compass size={16} />
              <span>3D Roadmap</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('timeline')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all duration-200 cursor-pointer ${
                viewMode === 'timeline'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-md'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Clock size={16} />
              <span>Interactive Timeline</span>
            </button>
          </div>
        </motion.div>

        {/* ── View Content: 3D Roadmap or Timeline ── */}
        <AnimatePresence mode="wait">
          {viewMode === 'roadmap' ? (
            <motion.div
              key="roadmap"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.3 }}
              className="w-full"
            >
              <Experience3DRoadmap customExperiences={experienceData} />
            </motion.div>
          ) : (
            <motion.div
              key="timeline"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.3 }}
              className="w-full max-w-4xl mx-auto"
            >
              {/* Category Filter Pills */}
              {categories.length > 2 && (
                <div className="flex items-center justify-center gap-2 flex-wrap mb-8">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setActiveCategory(cat)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                        activeCategory === cat
                          ? 'bg-indigo-600 text-white shadow-md'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700/80'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}

              {/* Vertical Interactive Timeline */}
              <div className="relative pl-6 sm:pl-8 border-l-2 border-indigo-500/30 dark:border-indigo-500/20 space-y-8">
                {filteredExperiences.map((exp, idx) => {
                  const tags = exp.primaryTags?.length ? exp.primaryTags : (exp.tags || [])
                  const logoSrc = exp.logo || exp.logoUrl

                  return (
                    <motion.div
                      key={exp._id || idx}
                      initial={{ opacity: 0, x: -20 }}
                      whileInView={{ opacity: 1, x: 0 }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.4, delay: idx * 0.08 }}
                      className="relative group"
                    >
                      {/* Timeline Node Orb */}
                      <div className="absolute -left-[31px] sm:-left-[39px] top-6 w-8 h-8 rounded-full bg-white dark:bg-slate-900 border-2 border-indigo-600 dark:border-indigo-400 flex items-center justify-center shadow-md">
                        <div className="w-3 h-3 rounded-full bg-indigo-600 dark:bg-indigo-400 transition-transform group-hover:scale-125" />
                      </div>

                      {/* Card Content */}
                      <div
                        onClick={() => setSelectedItem(exp)}
                        className="rounded-2xl p-5 sm:p-6 bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-md hover:shadow-xl hover:border-indigo-400 dark:hover:border-indigo-500 transition-all cursor-pointer backdrop-blur-xl"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                          <div className="flex items-start gap-3.5">
                            <div className="w-12 h-12 shrink-0 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs flex items-center justify-center p-2">
                              {logoSrc ? (
                                <img
                                  src={logoSrc}
                                  alt={exp.company}
                                  className="w-full h-full object-contain select-none"
                                  onError={(e) => {
                                    e.target.style.display = 'none'
                                    e.target.parentNode.innerHTML = '<span class="text-indigo-600 font-bold text-base">💼</span>'
                                  }}
                                />
                              ) : (
                                <Building2 size={22} className="text-indigo-600 dark:text-indigo-400" />
                              )}
                            </div>

                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                                  {exp.role}
                                </h3>
                                {exp.badge && (
                                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/80">
                                    {exp.badge}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 mt-1 flex-wrap">
                                <span className="font-bold text-slate-800 dark:text-slate-200">
                                  {exp.company}
                                </span>
                                {exp.location && (
                                  <span className="flex items-center gap-0.5">
                                    · <MapPin size={11} className="inline" /> {exp.location}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 self-start sm:self-auto">
                            <span className="px-3 py-1 rounded-full text-xs font-black bg-indigo-600 text-white shadow-xs">
                              {exp.period || exp.dateYear}
                            </span>
                          </div>
                        </div>

                        {/* Description */}
                        {exp.summary && (
                          <div className="mt-3">
                            <FormattedText
                              text={exp.summary}
                              as="p"
                              className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed"
                            />
                          </div>
                        )}

                        {/* Key Contributions Preview */}
                        {exp.contributions && exp.contributions.length > 0 && (
                          <ul className="mt-3 space-y-1.5">
                            {exp.contributions.slice(0, 2).map((c, i) => (
                              <li key={i} className="text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2">
                                <CheckCircle2 size={14} className="text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                                <span className="line-clamp-1">{c}</span>
                              </li>
                            ))}
                            {exp.contributions.length > 2 && (
                              <li className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 pl-5">
                                +{exp.contributions.length - 2} more accomplishments (click to view)
                              </li>
                            )}
                          </ul>
                        )}

                        {/* Brand Tech Pills */}
                        {tags.length > 0 && (
                          <div className="flex items-center justify-between gap-2 mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                            <div className="flex flex-wrap gap-1.5">
                              {tags.slice(0, 5).map((tech) => (
                                <ProjectTechPill key={tech} name={tech} size="sm" />
                              ))}
                              {tags.length > 5 && (
                                <span className="text-[10px] font-bold text-slate-500 self-center">
                                  +{tags.length - 5}
                                </span>
                              )}
                            </div>

                            <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1 shrink-0 opacity-80 group-hover:opacity-100">
                              <span>Details</span>
                              <ChevronRight size={14} />
                            </span>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Interactive Popover Modal for Timeline View Clicked Item ── */}
        <AnimatePresence>
          {selectedItem && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-md"
              onClick={() => setSelectedItem(null)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.9, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 20 }}
                transition={{ duration: 0.25, ease: 'easeOut' }}
                onClick={(e) => e.stopPropagation()}
                className="relative w-full max-w-xl max-h-[85vh] flex flex-col p-6 sm:p-8 rounded-[28px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="absolute top-5 right-5 w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-white transition-colors cursor-pointer z-10"
                  title="Close modal"
                >
                  <X size={18} />
                </button>

                <div className="flex flex-col flex-1 min-h-0">
                  {/* Header */}
                  <div className="flex items-start gap-4 shrink-0 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="w-14 h-14 shrink-0 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-md flex items-center justify-center p-2">
                      {selectedItem.logo || selectedItem.logoUrl ? (
                        <img
                          src={selectedItem.logo || selectedItem.logoUrl}
                          alt={selectedItem.company}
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
                          {selectedItem.period || selectedItem.dateYear}
                        </span>
                        {selectedItem.badge && (
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                            {selectedItem.badge}
                          </span>
                        )}
                        <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                          {selectedItem.company}
                        </span>
                      </div>

                      <h3 className="mt-1.5 text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                        {selectedItem.role}
                      </h3>

                      {selectedItem.location && (
                        <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          <MapPin size={12} className="shrink-0" />
                          <span>{selectedItem.location}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Scrollable Content Body */}
                  <div className="overflow-y-auto pr-2 custom-scrollbar flex-1 mt-4 space-y-4">
                    {/* Description */}
                    <div>
                      <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1.5">
                        Overview
                      </h4>
                      <FormattedText
                        text={selectedItem.summary || selectedItem.description}
                        as="p"
                        className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-normal block"
                      />
                    </div>

                    {/* Technologies */}
                    {((selectedItem.primaryTags?.length ? selectedItem.primaryTags : selectedItem.tags) || []).length > 0 && (
                      <div>
                        <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
                          Technologies & Tools
                        </h4>
                        <div className="flex flex-wrap gap-1.5">
                          {((selectedItem.primaryTags?.length ? selectedItem.primaryTags : selectedItem.tags) || []).map((tag) => (
                            <ProjectTechPill key={tag} name={tag} size="base" />
                          ))}
                          {selectedItem.extraTags?.map((tag) => (
                            <ProjectTechPill key={tag} name={tag} size="base" />
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Contributions */}
                    {selectedItem.contributions && selectedItem.contributions.length > 0 && (
                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                        <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
                          Key Achievements & Responsibilities
                        </h4>
                        <ul className="space-y-2 mt-2">
                          {selectedItem.contributions.map((c, i) => (
                            <li key={i} className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 flex items-start gap-2.5">
                              <CheckCircle2 size={16} className="text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                              <span className="leading-snug">{c}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Company Link */}
                    {selectedItem.companyUrl && (
                      <div className="pt-2">
                        <a
                          href={selectedItem.companyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-colors shadow-xs"
                        >
                          <span>Visit {selectedItem.company}</span>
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

        {/* ── Testimonials & Recommendations within Experience Section ── */}
        <div className="mt-16 sm:mt-24 pt-12 sm:pt-16 border-t border-slate-200/80 dark:border-slate-800">
          <Testimonials embedded={true} />
        </div>
      </div>
    </section>
  )
}
