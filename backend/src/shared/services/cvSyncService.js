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

function firstText(...values) {
  return values.map(text).find(Boolean) || ''
}

function strings(value) {
  if (!Array.isArray(value)) return []
  return value.map(text).filter(Boolean)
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
    description: firstText(project.fullDescription, project.shortDescription),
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
      ? Project.find({ published: true, archived: { $ne: true } }).sort({ featured: -1, displayOrder: 1, createdAt: -1 }).lean()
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

function syncCVContent(sections = ALL_SECTIONS) {
  const normalized = normalizeSections(sections)
  if (normalized.size === 0) return Promise.resolve(null)

  syncQueue = syncQueue
    .then(() => performSync(normalized))
    .catch((error) => {
      console.error('[cv-sync] Failed to synchronize CV content:', error)
      return null
    })

  return syncQueue
}

module.exports = { ALL_SECTIONS, syncCVContent }
