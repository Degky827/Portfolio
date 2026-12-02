jest.mock('../../models/CVContent', () => ({ findOne: jest.fn() }))
jest.mock('../../models/Project', () => ({ find: jest.fn() }))
jest.mock('../../models/Skill', () => ({ find: jest.fn() }))
jest.mock('../../models/Experience', () => ({ find: jest.fn() }))
jest.mock('../../models/Certificate', () => ({ Certificate: { find: jest.fn() } }))
jest.mock('../../models/AboutContent', () => ({ findOne: jest.fn() }))
jest.mock('../../models/HomeContent', () => ({ findOne: jest.fn() }))
jest.mock('../../models/ContactContent', () => ({ findOne: jest.fn() }))
jest.mock('../../models/SiteSettings', () => ({ findOne: jest.fn() }))
jest.mock('../../models/Settings', () => ({ findOne: jest.fn() }))
jest.mock('../../../infrastructure/socket', () => ({ emitToAll: jest.fn() }))

const CVContent = require('../../models/CVContent')
const Project = require('../../models/Project')
const Skill = require('../../models/Skill')
const Experience = require('../../models/Experience')
const { Certificate } = require('../../models/Certificate')
const AboutContent = require('../../models/AboutContent')
const HomeContent = require('../../models/HomeContent')
const ContactContent = require('../../models/ContactContent')
const SiteSettings = require('../../models/SiteSettings')
const Settings = require('../../models/Settings')
const { emitToAll } = require('../../../infrastructure/socket')
const { syncCVContent, analyzePortfolioAndSyncCV } = require('../cvSyncService')

function sortedLean(value) {
  const lean = jest.fn().mockResolvedValue(value)
  const sort = jest.fn().mockReturnValue({ lean })
  return { sort, lean }
}

function singleton(value) {
  return { lean: jest.fn().mockResolvedValue(value) }
}

function cvDocument() {
  return {
    personal: {
      name: 'Manual Name',
      email: 'manual@example.com',
      portfolio: 'https://manual.example.com',
    },
    languages: [{ language: 'Amharic', proficiency: 'Native' }],
    set: jest.fn(function assignUpdates(updates) {
      Object.assign(this, updates)
    }),
    save: jest.fn(async () => {}),
  }
}

describe('CV content synchronization', () => {
  let content

  beforeEach(() => {
    content = cvDocument()
    CVContent.findOne.mockResolvedValue(content)
    Project.find.mockReturnValue(sortedLean([]))
    Skill.find.mockReturnValue(sortedLean([]))
    Experience.find.mockReturnValue(sortedLean([]))
    Certificate.find.mockReturnValue(sortedLean([]))
    AboutContent.findOne.mockReturnValue(singleton(null))
    HomeContent.findOne.mockReturnValue(singleton(null))
    ContactContent.findOne.mockReturnValue(singleton(null))
    SiteSettings.findOne.mockReturnValue(singleton(null))
    Settings.findOne.mockReturnValue(singleton(null))
  })

  it('rebuilds projects from public portfolio records without touching unrelated CV sections', async () => {
    Project.find.mockReturnValue(sortedLean([
      {
        title: 'Portfolio Website',
        shortDescription: 'Short description',
        fullDescription: 'Full description',
        technologies: ['React', 'Node.js'],
        features: ['Responsive UI', 'CMS'],
        liveDemoUrl: 'https://portfolio.example.com',
        appUrl: '',
        githubUrl: 'https://github.com/example/portfolio',
        featured: true,
      },
      {
        title: 'Draft Project',
        shortDescription: 'Should not be selected by the service query',
      },
    ]))

    await syncCVContent(['projects'])

    expect(Project.find).toHaveBeenCalledWith({ published: true, archived: { $ne: true } })
    expect(Skill.find).not.toHaveBeenCalled()
    expect(content.projects).toEqual([
      {
        name: 'Portfolio Website',
        description: 'Full description',
        technologies: ['React', 'Node.js'],
        highlights: ['Responsive UI', 'CMS'],
        url: 'https://portfolio.example.com',
        github: 'https://github.com/example/portfolio',
        featured: true,
      },
      expect.objectContaining({ name: 'Draft Project' }),
    ])
    expect(content.languages).toEqual([{ language: 'Amharic', proficiency: 'Native' }])
    expect(content.save).toHaveBeenCalledTimes(1)
    expect(emitToAll).toHaveBeenCalledWith('content:updated', { type: 'cv' })
    expect(emitToAll).toHaveBeenCalledWith('cv:updated')
  })

  it('maps skills into CV categories and merges certificates from all public sources', async () => {
    Skill.find.mockReturnValue(sortedLean([
      { name: 'React', category: 'Frontend Development' },
      { name: 'Node.js', category: 'Backend Development' },
      { name: 'Docker', category: 'Tools' },
      { name: 'Google UX', category: 'Certificates', issuer: 'Google', issueDate: '2025', certificateUrl: 'https://google.example.com/cert' },
    ]))
    Certificate.find.mockReturnValue(sortedLean([
      { title: 'AWS Certified', issuer: 'Amazon Web Services', detail: 'Cloud Practitioner', issueDate: '2024', verificationUrl: '' },
    ]))
    AboutContent.findOne.mockReturnValue(singleton({
      certifications: [{ title: 'Draft certificate' }],
      publishedContent: {
        certifications: [{ title: 'AWS Certified', verificationUrl: 'https://aws.example.com/verify' }],
      },
    }))

    await syncCVContent(['skills', 'certifications'])

    expect(content.skills).toEqual({
      frontend: ['React'],
      backend: ['Node.js'],
      mobile: [],
      databases: [],
      devops: ['Docker'],
    })
    expect(content.certifications).toEqual([
      {
        name: 'AWS Certified',
        organization: 'Amazon Web Services',
        track: 'Cloud Practitioner',
        date: '2024',
        url: 'https://aws.example.com/verify',
      },
      {
        name: 'Google UX',
        organization: 'Google',
        track: '',
        date: '2025',
        url: 'https://google.example.com/cert',
      },
    ])
  })

  it('normalizes experience dates and uses published About education instead of draft values', async () => {
    Experience.find.mockReturnValue(sortedLean([
      {
        role: 'Software Developer Intern',
        company: 'Askuals Link',
        location: 'Bahir Dar, Ethiopia',
        period: 'Jan 2026 – Present',
        dateYear: '2026',
        dateSub: 'Present',
        summary: 'Building transport services.',
        contributions: ['Node.js APIs', 'Flutter integration'],
      },
    ]))
    AboutContent.findOne.mockReturnValue(singleton({
      education: [{ degree: 'Draft degree', institution: 'Draft school', year: '2000' }],
      publishedContent: {
        education: [{ degree: 'B.Sc. Computer Science', institution: 'Bahir Dar University', year: '2022 - 2027 (Expected)' }],
        experience: [{ role: 'Software Developer Intern', company: 'Askuals Link', duration: '2026 - Present', description: 'Duplicate should be removed.' }],
      },
    }))

    await syncCVContent(['experience', 'education'])

    expect(Experience.find).toHaveBeenCalledWith({ status: 'PUBLISHED' })
    expect(content.experience).toEqual([
      {
        title: 'Software Developer Intern',
        company: 'Askuals Link',
        location: 'Bahir Dar, Ethiopia',
        startDate: '2026-01',
        endDate: null,
        current: true,
        bullets: ['Building transport services.', 'Node.js APIs', 'Flutter integration'],
      },
    ])
    expect(content.education).toEqual([
      {
        degree: 'B.Sc. Computer Science',
        institution: 'Bahir Dar University',
        location: '',
        startDate: '2022',
        endDate: '2027',
        expected: true,
        description: null,
      },
    ])
  })

  it('syncs identity, summary, social links, and achievements from published home content', async () => {
    HomeContent.findOne.mockReturnValue(singleton({
      hero: { fullName: 'Draft Name' },
      publishedContent: {
        hero: {
          fullName: 'Desalegn Kasaye',
          professionalBadge: 'Full-Stack Developer',
          description: 'Professional summary from the home page.',
          profilePhoto: { url: 'https://example.com/photo.png' },
        },
        socialLinks: { github: 'https://github.com/Degky827', linkedin: 'https://linkedin.com/in/desiye-dev' },
        about: { achievements: [{ title: 'INSA Cyber Talent' }] },
      },
    }))
    AboutContent.findOne.mockReturnValue(singleton({
      publishedContent: { location: 'Bahir Dar, Ethiopia' },
    }))
    ContactContent.findOne.mockReturnValue(singleton({ phone: '0908720092' }))
    SiteSettings.findOne.mockReturnValue(singleton({}))
    Settings.findOne.mockReturnValue(singleton({}))

    await syncCVContent(['personal', 'summary', 'achievements'])

    expect(content.personal).toEqual({
      name: 'Desalegn Kasaye',
      email: 'manual@example.com',
      portfolio: 'https://manual.example.com',
      title: 'Full-Stack Developer',
      photo: 'https://example.com/photo.png',
      location: 'Bahir Dar, Ethiopia',
      phone: '0908720092',
      github: 'https://github.com/Degky827',
      linkedin: 'https://linkedin.com/in/desiye-dev',
    })
    expect(content.summary).toBe('Professional summary from the home page.')
    expect(content.achievements).toEqual([{ title: 'INSA Cyber Talent', description: '' }])
  })

  it('removes deleted projects from the CV', async () => {
    await syncCVContent(['projects'])

    expect(content.projects).toEqual([])
  })

  it('does not fail the source mutation when CV synchronization encounters a database error', async () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
    CVContent.findOne.mockRejectedValue(new Error('database unavailable'))

    await expect(syncCVContent(['projects'])).resolves.toBeNull()

    expect(consoleSpy).toHaveBeenCalledWith('[cv-sync] Failed to synchronize CV content:', expect.any(Error))
  })

  it('strips HTML from project descriptions and analyzes portfolio to update CV projects, activities, and skills in recommended style', async () => {
    const prevKey = process.env.GEMINI_API_KEY
    delete process.env.GEMINI_API_KEY
    try {
      Project.find.mockReturnValue(sortedLean([
        {
          title: 'Smart Transit Tracker',
          shortDescription: 'Real-time transit dispatch platform for drivers and riders.',
          fullDescription: '<p>Built live GPS route tracking. Reduced dispatch wait times by 35%.</p>',
          technologies: ['Flutter', 'Node.js', 'MongoDB', 'Docker'],
          features: ['live GPS route tracking', 'Built automated fare calculation'],
          category: 'Mobile App',
          liveDemoUrl: 'https://transit.example.com',
          githubUrl: 'https://github.com/example/smart-transit',
          featured: true,
        },
      ]))
      Skill.find.mockReturnValue(sortedLean([
        { name: 'React', category: 'Frontend Development' },
      ]))

      await syncCVContent(['projects', 'skills'], { aiAnalyze: true, trigger: 'project_created' })

      expect(content.projects).toEqual([
        expect.objectContaining({
          name: 'Smart Transit Tracker',
          description: 'Real-time transit dispatch platform for drivers and riders.',
          highlights: [
            'Implemented live GPS route tracking',
            'Built automated fare calculation',
          ],
          url: 'https://transit.example.com',
          github: 'https://github.com/example/smart-transit',
          featured: true,
        }),
      ])
      expect(content.skills.frontend).toContain('React')
      expect(content.skills.mobile).toContain('Flutter')
      expect(content.skills.backend).toContain('Node.js')
      expect(content.skills.databases).toContain('MongoDB')
      expect(content.skills.devops).toContain('Docker')
      expect(content.aiMetadata).toEqual(
        expect.objectContaining({
          source: 'smart-analyzer',
          trigger: 'project_created',
          summaryNote: expect.stringContaining('1 project(s)'),
        }),
      )
      expect(emitToAll).toHaveBeenCalledWith('cv:updated', { aiAnalyzed: true, source: 'smart-analyzer' })

      // Also verify direct manual AI sync works cleanly
      await analyzePortfolioAndSyncCV({ trigger: 'manual_ai_sync' })
      expect(content.aiMetadata.trigger).toBe('manual_ai_sync')
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey
    }
  })
})
