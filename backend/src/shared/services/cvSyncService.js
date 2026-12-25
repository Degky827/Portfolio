const { GoogleGenerativeAI } = require('@google/generative-ai')
const CVContent = require('../models/CVContent')
const Project = require('../models/Project')
const Skill = require('../models/Skill')
const Experience = require('../models/Experience')
const { Certificate } = require('../models/Certificate')
const AboutContent = require('../models/AboutContent')
const HomeContent = require('../models/HomeContent')
const ContactContent = require('../models/ContactContent')
const SiteSettings = require('../models/SiteSettings')
const Settings = require('../models/Settings')
const { emitToAll } = require('../../infrastructure/socket')

const ALL_SECTIONS = [
  'personal',
  'summary',
  'skills',
  'experience',
  'projects',
  'education',
  'certifications',
  'achievements',
]

const SKILL_CATEGORY_MAP = {
  frontend: 'frontend',
  'frontend development': 'frontend',
  backend: 'backend',
  'backend development': 'backend',
  mobile: 'mobile',
  'mobile development': 'mobile',
  databases: 'databases',
  database: 'databases',
  devops: 'devops',
  networking: 'devops',
  tools: 'devops',
}

const MONTHS = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
}

let syncQueue = Promise.resolve()

function text(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function stripHtml(value) {
  const raw = text(value)
  if (!raw) return ''
  return raw
    .replace(/<(br|\/p|\/li|\/div|\/h[1-6])\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function firstText(...values) {
  return values.map(text).find(Boolean) || ''
}

function strings(value) {
  if (!Array.isArray(value)) return []
  return value.map(stripHtml).filter(Boolean)
}

const TECH_CLASSIFIERS = [
  ['mobile', /\b(flutter|dart|react\s*native|android|ios|swift|kotlin|expo|ionic|mobile)\b/i],
  ['databases', /\b(mongo(?:db)?|postgres(?:ql)?|mysql|sqlite|redis|supabase|firebase|dynamodb|prisma|mongoose|oracle|sql)\b/i],
  ['frontend', /\b(react|next\.?js|vue(?:\.?js)?|angular|svelte|tailwind(?:\s*css)?|html5?|css3?|sass|scss|javascript|typescript|vite|redux|three\.?js|webgl|framer\s*motion|ui\/ux)\b/i],
  ['backend', /\b(node\.?js|express|nest\.?js|fastapi|django|flask|python|laravel|php|spring(?:\s*boot)?|go(?:lang)?|rust|graphql|rest(?:\s*apis?)?|microservices?|rabbitmq|socket\.?io|grpc|jwt)\b/i],
  ['devops', /\b(docker|kubernetes|k8s|aws|gcp|azure|linux|git|github\s*actions|ci\/cd|nginx|vercel|netlify|terraform|cisco|vlan|firewall|network(?:ing)?|cybersecurity)\b/i],
]

function classifyTechnology(techName) {
  const clean = text(techName)
  if (!clean) return 'devops'
  for (const [category, pattern] of TECH_CLASSIFIERS) {
    if (pattern.test(clean)) return category
  }
  return 'devops'
}

function publicDocument(document) {
  if (!document) return {}
  return document.publishedContent || document.toObject?.() || document
}

function normalizeSections(sections) {
  const requested = Array.isArray(sections) ? sections : ALL_SECTIONS
  return new Set(requested.filter((section) => ALL_SECTIONS.includes(section)))
}

function normalizeDate(value) {
  const raw = text(value)
  if (!raw) return ''

  const isoMatch = raw.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?$/)
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}`

  const monthMatch = raw.match(/^([A-Za-z]+)[,\s]+(\d{4})$/)
  if (monthMatch && MONTHS[monthMatch[1].toLowerCase()]) {
    return `${monthMatch[2]}-${String(MONTHS[monthMatch[1].toLowerCase()]).padStart(2, '0')}`
  }

  const slashMatch = raw.match(/^(\d{1,2})\/(\d{4})$/)
  if (slashMatch) return `${slashMatch[2]}-${slashMatch[1].padStart(2, '0')}`

  return raw
}

function parsePeriod(period, dateYear = '', dateSub = '') {
  const rawPeriod = text(period)
  const parts = rawPeriod.split(/\s*(?:-|–|—|\bto\b)\s*/i).map(text).filter(Boolean)
  const startRaw = parts[0] || firstText(dateYear, rawPeriod)
  const endRaw = parts[1] || firstText(dateSub, parts[0] ? '' : rawPeriod)
  const current = /present|current|now|today/i.test(endRaw)

  return {
    startDate: normalizeDate(startRaw),
    endDate: current ? null : normalizeDate(endRaw),
    current,
  }
}

function buildProjects(projects) {
  return projects.map((project) => ({
    name: text(project.title),
    description: firstText(stripHtml(project.fullDescription), stripHtml(project.shortDescription)),
    technologies: strings(project.technologies),
    highlights: strings(project.features),
    url: firstText(project.liveDemoUrl, project.appUrl) || null,
    github: text(project.githubUrl) || null,
    featured: project.featured === true,
  })).filter((project) => project.name)
}

function buildSkills(skills) {
  const grouped = { frontend: [], backend: [], mobile: [], databases: [], devops: [] }

  skills.forEach((skill) => {
    const name = text(skill.name)
    const categoryKey = text(skill.category).toLowerCase()
    if (!name || categoryKey === 'certificates' || categoryKey === 'certificate') return

    const category = SKILL_CATEGORY_MAP[categoryKey] || 'devops'
    if (!grouped[category].some((item) => item.toLowerCase() === name.toLowerCase())) {
      grouped[category].push(name)
    }
  })

  return grouped
}

function experienceKey(experience) {
  return `${text(experience.title).toLowerCase()}|${text(experience.company).toLowerCase()}`
}

function buildExperience(experiences, about) {
  const result = experiences.map((experience) => {
    const dates = parsePeriod(experience.period, experience.dateYear, experience.dateSub)
    const contributions = strings(experience.contributions)
    const summary = text(experience.summary)

    return {
      title: text(experience.role),
      company: text(experience.company),
      location: text(experience.location),
      ...dates,
      bullets: summary ? [summary, ...contributions] : contributions,
    }
  })

  const seen = new Set(result.map(experienceKey))
  ;(about.experience || []).forEach((experience) => {
    const dates = parsePeriod(experience.duration)
    const item = {
      title: text(experience.role),
      company: text(experience.company),
      location: '',
      ...dates,
      bullets: text(experience.description) ? [text(experience.description)] : [],
    }
    const key = experienceKey(item)
    if (item.title && !seen.has(key)) {
      seen.add(key)
      result.push(item)
    }
  })

  return result.filter((experience) => experience.title)
}

function buildEducation(about) {
  const currentYear = new Date().getFullYear()

  return (about.education || []).map((education) => {
    const rawYear = text(education.year)
    const years = rawYear.match(/\d{4}/g) || []
    const endYear = years[1] || ''
    const expected = /expected|present|current/i.test(rawYear) || Boolean(endYear && Number(endYear) > currentYear)

    return {
      degree: text(education.degree),
      institution: text(education.institution),
      location: '',
      startDate: years[0] || rawYear,
      endDate: endYear,
      expected,
      description: null,
    }
  }).filter((education) => education.degree || education.institution)
}

function buildCertificates(certificates, about, skills) {
  const result = []
  const seen = new Set()

  function add(certificate) {
    const name = text(certificate.name)
    if (!name) return
    const key = name.toLowerCase()
    const existing = seen.has(key) ? result.find((item) => item.name.toLowerCase() === key) : null

    if (existing) {
      Object.keys(certificate).forEach((field) => {
        if (!existing[field] && certificate[field]) existing[field] = certificate[field]
      })
      return
    }

    seen.add(key)
    result.push(certificate)
  }

  certificates.forEach((certificate) => add({
    name: text(certificate.title),
    organization: text(certificate.issuer),
    track: firstText(certificate.detail, certificate.type),
    date: text(certificate.issueDate) || null,
    url: firstText(certificate.verificationUrl, certificate.fileUrl) || null,
  }))

  ;(about.certifications || []).forEach((certificate) => add({
    name: text(certificate.title),
    organization: '',
    track: '',
    date: null,
    url: text(certificate.verificationUrl) || null,
  }))

  skills
    .filter((skill) => ['certificates', 'certificate'].includes(text(skill.category).toLowerCase()))
    .forEach((skill) => add({
      name: text(skill.name),
      organization: text(skill.issuer),
      track: text(skill.description),
      date: text(skill.issueDate) || null,
      url: text(skill.certificateUrl) || null,
    }))

  return result
}

function socialLink(sources, platform) {
  for (const source of sources) {
    const direct = text(source?.socialLinks?.[platform])
    if (direct) return direct

    const ordered = (source?.socialLinksOrder || []).find((item) => text(item.platform).toLowerCase() === platform)
    if (ordered && ordered.active !== false && ordered.visible !== false && text(ordered.url)) return text(ordered.url)

    const channel = (source?.socialChannels || []).find((item) => text(item.channelName).toLowerCase() === platform)
    if (channel && text(channel.linkUrl)) return text(channel.linkUrl)
  }

  return ''
}

function buildProfile(home, about, contact, site, settings) {
  return {
    name: firstText(home.hero?.fullName, site.brandName, settings.ownerName, about.badgeName),
    title: firstText(home.hero?.professionalBadge, site.professionalBadge, settings.title),
    photo: firstText(home.hero?.profilePhoto?.url, about.profileImage, site.logoImage, settings.logo),
    location: firstText(about.location, contact.address, settings.publicAddress, home.about?.location),
    phone: firstText(contact.phone, site.phone, settings.publicPhone),
    email: firstText(contact.email, site.email, settings.publicEmail, home.socialLinks?.email),
    github: socialLink([home, site, settings, contact], 'github'),
    linkedin: socialLink([home, site, settings, contact], 'linkedin'),
    portfolio: '',
  }
}

function buildSummary(home, about, site, settings) {
  return firstText(
    home.hero?.description,
    home.hero?.shortIntroduction,
    site.shortIntroduction,
    settings.description,
    about.subtitle,
  )
}

function buildAchievements(home) {
  return (home.about?.achievements || [])
    .map((achievement) => ({
      title: text(achievement.title),
      description: text(achievement.description),
    }))
    .filter((achievement) => achievement.title)
}

async function loadSources(sections) {
  const needsProfile = sections.has('personal') || sections.has('summary')
  const needsAbout = needsProfile || sections.has('education') || sections.has('experience') || sections.has('certifications')
  const needsHome = needsProfile || sections.has('achievements')

  const [projects, skills, experiences, certificates, aboutDocument, homeDocument, contact, site, settings] = await Promise.all([
    sections.has('projects')
      ? Project.find({ published: true, archived: { $ne: true }, inStorage: { $ne: true } }).sort({ featured: -1, displayOrder: 1, createdAt: -1 }).lean()
      : [],
    sections.has('skills') || sections.has('certifications')
      ? Skill.find({ status: 'active' }).sort({ displayOrder: 1, name: 1 }).lean()
      : [],
    sections.has('experience')
      ? Experience.find({ status: 'PUBLISHED' }).sort({ displayOrder: 1, createdAt: -1 }).lean()
      : [],
    sections.has('certifications')
      ? Certificate.find({ status: 'active' }).sort({ displayOrder: 1, createdAt: -1 }).lean()
      : [],
    needsAbout ? AboutContent.findOne().lean() : null,
    needsHome ? HomeContent.findOne().lean() : null,
    sections.has('personal') ? ContactContent.findOne().lean() : null,
    needsProfile ? SiteSettings.findOne().lean() : null,
    needsProfile ? Settings.findOne().lean() : null,
  ])

  return {
    projects: projects || [],
    skills: skills || [],
    experiences: experiences || [],
    certificates: certificates || [],
    about: publicDocument(aboutDocument),
    home: publicDocument(homeDocument),
    contact: contact || {},
    site: site || {},
    settings: settings || {},
  }
}

async function performSync(sections) {
  const sources = await loadSources(sections)
  let content = await CVContent.findOne()
  if (!content) content = new CVContent()

  const updates = {}

  if (sections.has('personal')) {
    const profile = buildProfile(sources.home, sources.about, sources.contact, sources.site, sources.settings)
    const currentProfile = content.personal?.toObject?.() || content.personal || {}
    updates.personal = { ...currentProfile }

    Object.entries(profile).forEach(([field, value]) => {
      if (value) updates.personal[field] = value
    })
  }

  if (sections.has('summary')) {
    const summary = buildSummary(sources.home, sources.about, sources.site, sources.settings)
    if (summary) updates.summary = summary
  }

  if (sections.has('skills')) updates.skills = buildSkills(sources.skills)
  if (sections.has('projects')) updates.projects = buildProjects(sources.projects)
  if (sections.has('experience')) updates.experience = buildExperience(sources.experiences, sources.about)
  if (sections.has('education')) updates.education = buildEducation(sources.about)
  if (sections.has('certifications')) updates.certifications = buildCertificates(sources.certificates, sources.about, sources.skills)
  if (sections.has('achievements')) updates.achievements = buildAchievements(sources.home)

  content.set(updates)
  await content.save()

  emitToAll('content:updated', { type: 'cv' })
  emitToAll('cv:updated')
  return content
}

const ACTION_VERB_PREFIX = /^(built|designed|developed|architected|engineered|implemented|created|integrated|deployed|optimized|led|managed|automated|delivered|launched|configured|secured|streamlined|tested|maintained)\b/i

function formatRecommendedActivity(rawActivity, fallbackVerb = 'Implemented') {
  const clean = stripHtml(rawActivity).replace(/^[-•*\s]+/, '').trim()
  if (!clean) return ''
  const capitalized = clean.charAt(0).toUpperCase() + clean.slice(1)
  if (ACTION_VERB_PREFIX.test(capitalized)) return capitalized
  return `${fallbackVerb} ${clean.charAt(0).toLowerCase()}${clean.slice(1)}`
}

function summarizeProjectForCV(project) {
  const shortDesc = stripHtml(project.shortDescription)
  const fullDesc = stripHtml(project.fullDescription)
  const base = shortDesc || fullDesc
  if (!base) return ''
  if (base.length <= 240) return base
  const firstTwoSentences = base.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ').trim()
  if (firstTwoSentences && firstTwoSentences.length <= 260) return firstTwoSentences
  return `${base.slice(0, 237).trimEnd()}...`
}

function buildRecommendedHighlightsForProject(project) {
  const features = strings(project.features)
  if (features.length > 0) {
    const verbs = ['Implemented', 'Built', 'Engineered', 'Integrated', 'Delivered']
    return features.slice(0, 5).map((item, idx) => formatRecommendedActivity(item, verbs[idx % verbs.length]))
  }

  const derived = []
  const fullDesc = stripHtml(project.fullDescription)
  if (fullDesc) {
    const sentences = fullDesc
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 16 && s.length <= 160)
    sentences.slice(0, 2).forEach((s, idx) => {
      derived.push(formatRecommendedActivity(s.replace(/\.$/, ''), idx === 0 ? 'Architected' : 'Delivered'))
    })
  }

  const techs = strings(project.technologies)
  const category = text(project.category) || text(project.platform) || 'software'
  if (derived.length === 0 && techs.length > 0) {
    derived.push(`Built ${category.toLowerCase()} solution using ${techs.slice(0, 4).join(', ')}`)
  }
  if (techs.length > 1 && derived.length < 3) {
    derived.push(`Integrated ${techs.slice(0, 3).join(' and ')} for scalable performance and maintainability`)
  }
  return [...new Set(derived)].slice(0, 4)
}

function mergeTechIntoSkills(baseSkills, projects = [], experiences = []) {
  const next = {
    frontend: [...(baseSkills?.frontend || [])],
    backend: [...(baseSkills?.backend || [])],
    mobile: [...(baseSkills?.mobile || [])],
    databases: [...(baseSkills?.databases || [])],
    devops: [...(baseSkills?.devops || [])],
  }
  const existingLower = new Set(
    Object.values(next).flat().map((item) => text(item).toLowerCase()).filter(Boolean),
  )

  const candidates = []
  projects.forEach((p) => {
    strings(p.technologies).forEach((t) => candidates.push(t))
  })
  experiences.forEach((exp) => {
    strings(exp.primaryTags).forEach((t) => candidates.push(t))
    strings(exp.extraTags).forEach((t) => candidates.push(t))
  })

  candidates.forEach((tech) => {
    const key = tech.toLowerCase()
    if (existingLower.has(key)) return
    existingLower.add(key)
    const bucket = classifyTechnology(tech)
    next[bucket].push(tech)
  })

  return next
}

function parseAiJson(rawText) {
  if (!rawText || typeof rawText !== 'string') return null
  const trimmed = rawText.trim()
  try {
    return JSON.parse(trimmed)
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
    if (fenced) {
      try {
        return JSON.parse(fenced[1].trim())
      } catch {
        // continue
      }
    }
    const start = trimmed.indexOf('{')
    const end = trimmed.lastIndexOf('}')
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1))
      } catch {
        return null
      }
    }
    return null
  }
}

function buildSmartPortfolioAnalysis(sources, currentCV, trigger = 'portfolio_sync') {
  const baseProjects = buildProjects(sources.projects)
  const recommendedProjects = baseProjects.map((proj, index) => {
    const rawProject = sources.projects[index] || {}
    return {
      ...proj,
      description: summarizeProjectForCV(rawProject) || proj.description,
      highlights: buildRecommendedHighlightsForProject(rawProject),
    }
  })

  const baseSkills = buildSkills(sources.skills)
  const mergedSkills = mergeTechIntoSkills(baseSkills, sources.projects, sources.experiences)
  const totalSkillCount = Object.values(mergedSkills).flat().length

  const baseSummary = buildSummary(sources.home, sources.about, sources.site, sources.settings)
  const existingSummary = text(currentCV?.summary)
  const topTechs = [
    ...mergedSkills.frontend.slice(0, 2),
    ...mergedSkills.backend.slice(0, 2),
    ...mergedSkills.mobile.slice(0, 1),
  ].filter(Boolean)

  let recommendedSummary = existingSummary || baseSummary
  if (!recommendedSummary && recommendedProjects.length > 0) {
    const projectNames = recommendedProjects.slice(0, 2).map((p) => p.name).join(' and ')
    recommendedSummary = `Software developer experienced with ${topTechs.join(', ') || 'modern web & mobile technologies'}, delivering projects such as ${projectNames}.`
  }

  const recommendations = []
  const missingHighlights = baseProjects.filter((p) => !p.highlights || p.highlights.length === 0)
  if (missingHighlights.length > 0) {
    recommendations.push(`Generated action-oriented activity bullets for ${missingHighlights.length} project(s); review them in the Projects tab.`)
  }
  if (recommendedProjects.length > 0 && !recommendedProjects.some((p) => p.url || p.github)) {
    recommendations.push('Add live demo or GitHub repository URLs to your portfolio projects so recruiters can inspect your work.')
  }
  if (totalSkillCount > 0) {
    recommendations.push(`Synced ${totalSkillCount} technical skills across Frontend, Backend, Mobile, Databases, and DevOps from your portfolio.`)
  }
  if (recommendations.length === 0) {
    recommendations.push('Your CV is aligned with your portfolio projects, skills, and experience.')
  }

  const triggerLabel = trigger ? trigger.replace(/_/g, ' ') : 'portfolio sync'
  return {
    summary: recommendedSummary,
    projects: recommendedProjects,
    skills: mergedSkills,
    recommendations: recommendations.slice(0, 4),
    summaryNote: `Analyzed ${recommendedProjects.length} project(s), ${totalSkillCount} skill(s), and ${sources.experiences.length} experience record(s) (${triggerLabel}).`,
    source: 'smart-analyzer',
  }
}

async function runGeminiPortfolioAnalysis(sources, currentCV, trigger) {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey || (!apiKey.startsWith('AIza') && !apiKey.startsWith('AQ.'))) {
    return null
  }

  const snapshot = {
    trigger,
    owner: buildProfile(sources.home, sources.about, sources.contact, sources.site, sources.settings),
    currentSummary: text(currentCV?.summary) || buildSummary(sources.home, sources.about, sources.site, sources.settings),
    projects: sources.projects.slice(0, 12).map((p) => ({
      name: text(p.title),
      category: text(p.category),
      platform: text(p.platform),
      status: text(p.status),
      shortDescription: stripHtml(p.shortDescription),
      fullDescription: stripHtml(p.fullDescription).slice(0, 600),
      technologies: strings(p.technologies),
      features: strings(p.features),
      featured: p.featured === true,
    })),
    skills: sources.skills.slice(0, 40).map((s) => ({ name: text(s.name), category: text(s.category) })),
    experiences: sources.experiences.slice(0, 8).map((e) => ({
      role: text(e.role),
      company: text(e.company),
      summary: stripHtml(e.summary),
      contributions: strings(e.contributions),
      tags: [...strings(e.primaryTags), ...strings(e.extraTags)],
    })),
    achievements: buildAchievements(sources.home),
  }

  const prompt = `You are an expert Technical Career Coach & Resume Writer. Analyze this developer's live portfolio data and update their CV in the recommended resume style.

Rules:
1. Keep every project's exact "name" from the portfolio projects list.
2. For each project, write a crisp, recruiter-ready plain-text "description" (1-2 sentences, no HTML) and 2-4 strong action-verb "highlights" representing key project activities, technical architecture, and outcomes.
3. Recommend categorized technical skills (frontend, backend, mobile, databases, devops) combining explicit skills plus technologies discovered in projects/experiences, without duplicates.
4. Refine "summary" into a compelling 2-3 sentence professional CV summary reflecting their actual projects and stack.
5. Provide a concise "summaryNote" describing what was updated and 2-4 actionable "recommendations".

Portfolio Snapshot:
${JSON.stringify(snapshot)}

Respond with ONLY valid JSON matching:
{
  "summary": "2-3 sentence professional summary",
  "projects": [
    {
      "name": "Exact Project Title",
      "description": "Concise 1-2 sentence CV description",
      "highlights": ["Action-verb activity bullet 1", "Action-verb activity bullet 2"]
    }
  ],
  "skills": {
    "frontend": [],
    "backend": [],
    "mobile": [],
    "databases": [],
    "devops": []
  },
  "summaryNote": "1-2 sentence summary of updates made",
  "recommendations": ["Tip 1", "Tip 2"]
}`

  try {
    const genAI = new GoogleGenerativeAI(apiKey)
    const model = genAI.getGenerativeModel({
      model: process.env.AI_MODEL || 'gemini-2.5-flash',
      systemInstruction: 'Always return strictly valid JSON matching the requested CV analysis schema.',
    })
    const result = await model.generateContent(prompt)
    const parsed = parseAiJson(result?.response?.text?.() || '')
    if (parsed && typeof parsed === 'object') {
      return parsed
    }
  } catch (err) {
    console.warn('[cv-ai-sync] Gemini portfolio analysis unavailable, using smart analyzer:', err.message)
  }
  return null
}

async function performAIPortfolioSync({ trigger = 'manual_ai_sync' } = {}) {
  const sources = await loadSources(new Set(ALL_SECTIONS))
  let content = await CVContent.findOne()
  if (!content) content = new CVContent()

  const fallback = buildSmartPortfolioAnalysis(sources, content, trigger)
  const aiResult = await runGeminiPortfolioAnalysis(sources, content, trigger)

  let finalProjects = fallback.projects
  let finalSkills = fallback.skills
  let finalSummary = fallback.summary
  let finalRecommendations = fallback.recommendations
  let finalSummaryNote = fallback.summaryNote
  let source = fallback.source

  if (aiResult) {
    source = 'gemini'
    if (text(aiResult.summary)) finalSummary = stripHtml(aiResult.summary)

    if (Array.isArray(aiResult.projects) && aiResult.projects.length > 0) {
      const aiByName = new Map(
        aiResult.projects
          .filter((item) => item && text(item.name))
          .map((item) => [text(item.name).toLowerCase(), item]),
      )
      finalProjects = fallback.projects.map((proj) => {
        const match = aiByName.get(proj.name.toLowerCase())
        if (!match) return proj
        const aiHighlights = strings(match.highlights)
        return {
          ...proj,
          description: stripHtml(match.description) || proj.description,
          highlights: aiHighlights.length > 0 ? aiHighlights.slice(0, 5) : proj.highlights,
        }
      })
    }

    if (aiResult.skills && typeof aiResult.skills === 'object') {
      const merged = { ...finalSkills }
      ;['frontend', 'backend', 'mobile', 'databases', 'devops'].forEach((cat) => {
        const existingLower = new Set((merged[cat] || []).map((s) => s.toLowerCase()))
        strings(aiResult.skills[cat]).forEach((skillName) => {
          if (!existingLower.has(skillName.toLowerCase())) {
            existingLower.add(skillName.toLowerCase())
            merged[cat] = [...(merged[cat] || []), skillName]
          }
        })
      })
      finalSkills = merged
    }

    if (Array.isArray(aiResult.recommendations) && aiResult.recommendations.length > 0) {
      finalRecommendations = strings(aiResult.recommendations).slice(0, 4)
    }
    if (text(aiResult.summaryNote)) {
      finalSummaryNote = stripHtml(aiResult.summaryNote)
    }
  }

  const profile = buildProfile(sources.home, sources.about, sources.contact, sources.site, sources.settings)
  const currentProfile = content.personal?.toObject?.() || content.personal || {}
  const mergedProfile = { ...currentProfile }
  Object.entries(profile).forEach(([field, value]) => {
    if (value) mergedProfile[field] = value
  })

  content.set({
    personal: mergedProfile,
    summary: finalSummary,
    skills: finalSkills,
    projects: finalProjects,
    experience: buildExperience(sources.experiences, sources.about),
    education: buildEducation(sources.about),
    certifications: buildCertificates(sources.certificates, sources.about, sources.skills),
    achievements: buildAchievements(sources.home),
    aiMetadata: {
      lastAnalyzedAt: new Date(),
      source,
      trigger,
      summaryNote: finalSummaryNote,
      recommendations: finalRecommendations,
    },
  })

  await content.save()
  emitToAll('content:updated', { type: 'cv' })
  emitToAll('cv:updated', { aiAnalyzed: true, source })
  return content
}

function syncCVContent(sections = ALL_SECTIONS, options = {}) {
  const normalized = normalizeSections(sections)
  if (normalized.size === 0) return Promise.resolve(null)

  syncQueue = syncQueue
    .then(async () => {
      const synced = await performSync(normalized)
      if (options?.aiAnalyze) {
        return performAIPortfolioSync({ trigger: options.trigger || 'portfolio_updated' })
      }
      return synced
    })
    .catch((error) => {
      console.error('[cv-sync] Failed to synchronize CV content:', error)
      return null
    })

  return syncQueue
}

function analyzePortfolioAndSyncCV(options = {}) {
  syncQueue = syncQueue
    .then(() => performAIPortfolioSync({ trigger: options.trigger || 'manual_ai_sync' }))
    .catch((error) => {
      console.error('[cv-sync] Failed to run AI CV analysis:', error)
      return null
    })

  return syncQueue
}

module.exports = {
  ALL_SECTIONS,
  syncCVContent,
  analyzePortfolioAndSyncCV,
  stripHtml,
  classifyTechnology,
  buildRecommendedHighlightsForProject,
}
