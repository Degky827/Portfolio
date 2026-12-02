const fs = require('fs')
const path = require('path')
const { GoogleGenerativeAI } = require('@google/generative-ai')
const {
  extractReadableText,
  parseStructuredDocument,
  detectTechnologies,
  extractUrls,
  detectFeatureFromFile,
} = require('../utils/fileReader')

const ALLOWED_PROJECT_CATEGORIES = ['Web App', 'Mobile App', 'Network', 'API', 'Library', 'Other']
const ALLOWED_SKILL_CATEGORIES = [
  'Frontend Development',
  'Backend Development',
  'Mobile Development',
  'Networking',
  'Tools',
  'Certificates',
]
const ALLOWED_EXPERIENCE_BADGES = [
  'Full-Time',
  'Internship',
  'Part-Time',
  'Contract',
  'Education',
  'Freelance',
  'Leadership',
  'Open Source',
]
const ALLOWED_CERT_ICONS = ['award', 'coders', 'eshe', 'network', 'trophy']
const ALLOWED_RELATIONSHIPS = ['Supervisor', 'Team Lead', 'Client', 'Colleague', 'Mentor', 'Other']

const FEATURE_LABELS = {
  project: 'Portfolio Project',
  skill: 'Technical Skill or Certificate',
  experience: 'Work / Education Experience',
  certificate: 'Certificate / Credential',
  testimonial: 'Testimonial / Recommendation',
  'custom-page': 'Custom Portfolio Page',
  home: 'Homepage Hero Content',
  about: 'About Section Content',
}

function getAdminModel(systemInstruction) {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey || (!apiKey.startsWith('AIza') && !apiKey.startsWith('AQ.'))) {
    return null
  }
  const genAI = new GoogleGenerativeAI(apiKey)
  return genAI.getGenerativeModel({
    model: process.env.AI_MODEL || 'gemini-2.5-flash',
    systemInstruction,
  })
}

function slugifyText(text = '') {
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]+/g, '')
    .replace(/--+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function resolveLocalImagePart(imageUrl) {
  if (!imageUrl || typeof imageUrl !== 'string') return null
  if (!imageUrl.startsWith('/uploads/')) return null
  const relative = imageUrl.replace(/^\/+/, '')
  const uploadsRoot = path.resolve(process.cwd(), 'uploads')
  const candidate = path.resolve(process.cwd(), relative)
  if (!candidate.startsWith(uploadsRoot) || !fs.existsSync(candidate)) return null

  const ext = path.extname(candidate).toLowerCase()
  const mimeMap = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
  }
  const mimeType = mimeMap[ext]
  if (!mimeType) return null

  const data = fs.readFileSync(candidate).toString('base64')
  return { inlineData: { data, mimeType } }
}

function buildFilePart({ fileData, imageData, imageUrl }) {
  const source = fileData && typeof fileData.base64 === 'string' && fileData.base64.trim()
    ? fileData
    : imageData

  if (source && typeof source.base64 === 'string' && source.base64.trim()) {
    const cleanBase64 = source.base64.replace(/^data:[^;]+;base64,/, '')
    const mime = String(source.mimeType || '').toLowerCase()
    if (mime.startsWith('image/') || mime === 'application/pdf') {
      return {
        inlineData: {
          data: cleanBase64,
          mimeType: mime,
        },
      }
    }
  }
  return resolveLocalImagePart(imageUrl)
}

function extractJsonObject(rawText) {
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
        // continue to brace extraction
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

function buildPromptForFeature(featureType, { title = '', notes = '', fileName = '', scannedText = '', imageUrl = '', currentValues = {} }) {
  const contextText = [
    title ? `Provided Title / Name: "${title}"` : '',
    fileName ? `Uploaded File Name: "${fileName}"` : '',
    notes ? `Admin Notes / Context: "${notes}"` : '',
    scannedText ? `Scanned Content Extracted from Uploaded File:\n"""\n${scannedText.slice(0, 8000)}\n"""` : '',
    imageUrl ? `Associated File/Image URL: "${imageUrl}"` : '',
    Object.keys(currentValues || {}).length > 0
      ? `Existing form values: ${JSON.stringify(currentValues)}`
      : '',
  ].filter(Boolean).join('\n\n')

  const schemas = {
    project: `Return ONLY valid JSON with keys:
{
  "title": "concise project title",
  "slug": "url-friendly-slug",
  "shortDescription": "1-2 sentence compelling summary (max 180 chars)",
  "fullDescription": "<p>Detailed multi-paragraph HTML description covering problem, architecture, and impact.</p>",
  "category": one of ${JSON.stringify(ALLOWED_PROJECT_CATEGORIES)},
  "technologies": ["Tech1", "Tech2", ...],
  "platform": "Web" | "Android" | "iOS" | "Cross-platform" (empty string unless Mobile App),
  "features": ["Key feature 1", "Key feature 2", "Key feature 3"],
  "icon": "Code" | "Globe" | "Smartphone" | "Layers" | "Server" | "Shield",
  "accentColor": "#hexcolor",
  "status": "completed" | "in_progress" | "planned",
  "metaTitle": "SEO title",
  "metaDescription": "SEO description (max 160 chars)",
  "keywords": "comma, separated, keywords",
  "guidance": "1-2 sentence tip for the admin on what to review or customize next"
}`,
    skill: `Return ONLY valid JSON with keys:
{
  "name": "concise skill or certificate name",
  "category": one of ${JSON.stringify(ALLOWED_SKILL_CATEGORIES)},
  "proficiency": integer between 25 and 100 (multiples of 5, e.g. 85),
  "description": "brief description if relevant",
  "issuer": "issuing organization if certificate, else empty string",
  "issueDate": "year or month year if certificate, else empty string",
  "featured": boolean,
  "guidance": "1-2 sentence tip for the admin"
}`,
    experience: `Return ONLY valid JSON with keys:
{
  "role": "job or academic role title",
  "company": "company or institution name",
  "badge": one of ${JSON.stringify(ALLOWED_EXPERIENCE_BADGES)},
  "period": "e.g. Jan 2024 – Present",
  "dateYear": "e.g. 2024",
  "dateSub": "e.g. Present",
  "location": "e.g. Addis Ababa, Ethiopia or Remote",
  "summary": "2-3 sentence summary of responsibilities and outcomes",
  "primaryTags": ["PrimaryTech1", "PrimaryTech2", "PrimaryTech3", "PrimaryTech4"],
  "extraTags": ["ExtraTech1", "ExtraTech2"],
  "contributions": ["Actionable achievement 1", "Actionable achievement 2", "Actionable achievement 3"],
  "guidance": "1-2 sentence tip for the admin"
}`,
    certificate: `If an image is attached, carefully read any text, organization, recipient, date, or credential ID visible on the certificate. Return ONLY valid JSON with keys:
{
  "title": "certificate title",
  "type": "Certificate of Completion" | "Certificate of Achievement" | "Certificate of Participation",
  "detail": "short focus area / specialization",
  "issuer": "issuing organization",
  "issueDate": "year or Month Year",
  "credentialId": "credential ID if visible, else empty string",
  "description": "2 sentence description of what was achieved",
  "skills": "comma, separated, skills",
  "badgeColor": "#0284c7" | "#0d9488" | "#2563eb" | "#d97706" | "#7c3aed" | "#10b981",
  "iconType": one of ${JSON.stringify(ALLOWED_CERT_ICONS)},
  "guidance": "1-2 sentence tip for the admin"
}`,
    testimonial: `Return ONLY valid JSON with keys:
{
  "name": "reviewer name (keep existing if provided, else realistic placeholder)",
  "role": "reviewer job title",
  "organization": "company or organization",
  "relationship": one of ${JSON.stringify(ALLOWED_RELATIONSHIPS)},
  "project": "related project name",
  "rating": 5,
  "content": "authentic, specific 2-3 sentence recommendation",
  "highlights": ["short highlight 1", "short highlight 2"],
  "guidance": "1-2 sentence tip for the admin"
}`,
    'custom-page': `Return ONLY valid JSON with keys:
{
  "title": "page title",
  "slug": "url-slug",
  "description": "concise page summary",
  "metaTitle": "SEO title",
  "metaDescription": "SEO description",
  "sections": [
    {
      "sectionType": "text",
      "displayOrder": 0,
      "sectionData": {
        "heading": "Section Heading",
        "subheading": "Section Subheading",
        "body": "<p>Starter rich HTML content for this page.</p>",
        "alignment": "left"
      }
    }
  ],
  "guidance": "1-2 sentence tip for the admin"
}`,
    home: `Return ONLY valid JSON with keys:
{
  "fullName": "portfolio owner name if provided or inferred",
  "professionalBadge": "concise professional role badge",
  "eyebrow": "short uppercase eyebrow tag",
  "greeting": "short greeting like Hi, I'm",
  "shortIntroduction": "compelling 2 sentence hero bio",
  "guidance": "1-2 sentence tip for the admin"
}`,
    about: `Return ONLY valid JSON with keys:
{
  "title": "WHO AM I ?",
  "subtitle": "compelling 1-2 sentence About subtitle",
  "badgeTitle": "concise role & location badge",
  "guidance": "1-2 sentence tip for the admin"
}`,
  }

  const schema = schemas[featureType] || schemas.project
  return `You are an intelligent Portfolio CMS Assistant helping the portfolio owner auto-fill an admin form for "${FEATURE_LABELS[featureType] || featureType}" by scanning and reading the uploaded file.
Carefully read ALL attached file text, PDF/image visual content, title, notes, and existing values, and extract or predict accurate, ready-to-edit form fields.
Only include URLs actually present in the file/notes (leave unknown URLs empty). Respond with ONLY valid JSON matching the schema below, with no markdown wrapper if possible.

${contextText || 'No text hints provided; infer from the attached file or provide a clean starter template.'}

${schema}`
}

function splitListValue(val) {
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean)
  if (typeof val === 'string') return val.split(/[,;|]/).map((v) => v.trim()).filter(Boolean)
  return []
}

function buildHeuristicFallback(featureType, { title = '', notes = '', fileName = '', scannedText = '', imageUrl = '', currentValues = {} }) {
  const combinedSourceText = [scannedText, notes].filter(Boolean).join('\n')
  const { kv, bullets, paragraphs, parsedJson } = parseStructuredDocument(combinedSourceText)
  const urls = extractUrls(combinedSourceText)
  const detectedTechs = detectTechnologies(`${title} ${combinedSourceText}`)

  const rawTitle = (
    title ||
    parsedJson?.title ||
    parsedJson?.name ||
    parsedJson?.role ||
    kv.title ||
    kv.name ||
    kv.project ||
    kv.role ||
    kv.heading ||
    currentValues?.title ||
    currentValues?.name ||
    currentValues?.role ||
    ''
  ).trim()

  const sourcePathForName = fileName || imageUrl
  const fileGuess = sourcePathForName
    ? path.basename(sourcePathForName).replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim()
    : ''
  const topic = rawTitle || fileGuess || 'New Portfolio Item'
  const lower = `${topic} ${combinedSourceText}`.toLowerCase()
  const primarySummary =
    parsedJson?.shortDescription ||
    parsedJson?.summary ||
    parsedJson?.description ||
    kv.summary ||
    kv.description ||
    kv.overview ||
    notes?.trim() ||
    paragraphs[0] ||
    ''

  const credMatch = combinedSourceText.match(/(?:credential\s*(?:id|no|number|#)|certificate\s*id)\s*[:#-]?\s*([A-Za-z0-9_-]{4,40})/i)
  const yearMatch = combinedSourceText.match(/\b(20\d{2}|19\d{2})\b/)

  if (featureType === 'project') {
    const isMobile = /flutter|android|ios|mobile|app\b/.test(lower)
    const isApi = /\bapi\b|backend|microservice|server|express|node/.test(lower)
    const isNetwork = /network|cisco|vlan|firewall|router|security/.test(lower)
    const category = parsedJson?.category || kv.category || (isMobile ? 'Mobile App' : isNetwork ? 'Network' : isApi ? 'API' : 'Web App')
    const explicitTechs = splitListValue(parsedJson?.technologies || kv.technologies || kv.techstack || kv.stack || kv.skills)
    const companionTechs = []
    if (/react|next|vite|web/.test(lower)) companionTechs.push('React', 'Tailwind CSS')
    if (/flutter|dart|mobile/.test(lower)) companionTechs.push('Flutter', 'Dart')
    if (/node|express|api/.test(lower)) companionTechs.push('Node.js', 'Express')
    if (/mongo/.test(lower)) companionTechs.push('MongoDB')
    if (/three|3d/.test(lower)) companionTechs.push('Three.js')

    const mergedTechs = [...new Set([...explicitTechs, ...detectedTechs, ...companionTechs])]
    const techs = mergedTechs.length > 0 ? mergedTechs : ['React', 'Node.js', 'MongoDB', 'Tailwind CSS']
    const features = splitListValue(parsedJson?.features).length > 0
      ? splitListValue(parsedJson?.features)
      : (bullets.length > 0 ? bullets.slice(0, 6) : ['Responsive modern UI', 'Real-time data synchronization', 'Modular scalable architecture'])
    const longBody = parsedJson?.fullDescription
      || (paragraphs.length > 0
        ? paragraphs.slice(0, 4).map((p) => `<p>${p}</p>`).join('')
        : `<p><strong>${topic}</strong> is designed with a modular architecture, responsive interface, and production-ready backend integration.</p><p>Key focus areas include fast load times, intuitive workflows, and maintainable code structure.</p>`)

    return {
      title: topic,
      slug: slugifyText(parsedJson?.slug || topic),
      shortDescription: primarySummary || `${topic} — a modern, scalable solution engineered for performance, reliability, and clean user experience.`,
      fullDescription: longBody,
      category,
      technologies: techs,
      platform: parsedJson?.platform ?? kv.platform ?? (isMobile ? 'Cross-platform' : ''),
      features,
      githubUrl: parsedJson?.githubUrl || kv.github || urls.githubUrl || currentValues?.githubUrl || '',
      liveDemoUrl: parsedJson?.liveDemoUrl || kv.demo || kv.url || urls.liveDemoUrl || currentValues?.liveDemoUrl || '',
      icon: isMobile ? 'Smartphone' : 'Code',
      accentColor: '#6366f1',
      status: ['completed', 'in_progress', 'planned'].includes(parsedJson?.status) ? parsedJson.status : 'completed',
      metaTitle: parsedJson?.metaTitle || `${topic} | Portfolio Project`,
      metaDescription: parsedJson?.metaDescription || `Explore ${topic}, built with ${techs.slice(0, 3).join(', ')}.`,
      keywords: [topic.toLowerCase(), ...techs.map((t) => t.toLowerCase())].join(', '),
      guidance: 'Review the predicted category, technologies, and descriptions, then add your GitHub or live demo link before saving.',
    }
  }

  if (featureType === 'skill') {
    let category = parsedJson?.category || kv.category || 'Frontend Development'
    if (!parsedJson?.category && !kv.category) {
      if (/node|express|python|django|postgres|mongo|sql|redis|docker|api/.test(lower)) category = 'Backend Development'
      if (/flutter|dart|android|ios|react native/.test(lower)) category = 'Mobile Development'
      if (/cisco|network|vlan|firewall|tcp|wireshark/.test(lower)) category = 'Networking'
      if (/git|docker|linux|figma|vs code|postman|aws/.test(lower)) category = 'Tools'
      if (/cert|udacity|cisco|coursera|diploma/.test(lower)) category = 'Certificates'
    }
    const parsedProf = Number(parsedJson?.proficiency ?? String(kv.proficiency || kv.level || '').replace(/[^\d]/g, ''))
    const proficiency = Number.isFinite(parsedProf) && parsedProf >= 10 && parsedProf <= 100 ? parsedProf : 85

    return {
      name: topic,
      category,
      proficiency,
      description: primarySummary || `Hands-on production experience applying ${topic} in modern software projects.`,
      issuer: parsedJson?.issuer || kv.issuer || (category === 'Certificates' ? 'Accredited Institution' : ''),
      issueDate: parsedJson?.issueDate || kv.date || kv.issuedate || (category === 'Certificates' ? (yearMatch?.[1] || String(new Date().getFullYear())) : ''),
      featured: parsedJson?.featured !== undefined ? Boolean(parsedJson.featured) : true,
      guidance: 'Adjust the proficiency slider and verify the category before saving.',
    }
  }

  if (featureType === 'experience') {
    const isIntern = /intern/.test(lower)
    const isEdu = /university|student|bachelor|degree|college/.test(lower)
    const periodVal = parsedJson?.period || kv.period || kv.duration || kv.dates || currentValues?.period || (yearMatch ? `${yearMatch[1]} – Present` : '2024 – Present')
    const contribs = splitListValue(parsedJson?.contributions).length > 0
      ? splitListValue(parsedJson?.contributions)
      : (bullets.length > 0
        ? bullets.slice(0, 5)
        : [
          'Architected and delivered responsive user-facing features',
          'Collaborated across engineering teams to improve performance and reliability',
          'Wrote clean, tested, and maintainable code following best practices',
        ])

    return {
      role: rawTitle || 'Software Developer',
      company: parsedJson?.company || kv.company || kv.organization || currentValues?.company || 'Tech Organization',
      badge: parsedJson?.badge || kv.type || (isEdu ? 'Education' : isIntern ? 'Internship' : 'Full-Time'),
      period: periodVal,
      dateYear: parsedJson?.dateYear || yearMatch?.[1] || '2024',
      dateSub: parsedJson?.dateSub || (/present/i.test(periodVal) ? 'Present' : ''),
      location: parsedJson?.location || kv.location || currentValues?.location || 'Addis Ababa, Ethiopia',
      summary: primarySummary || `Contributed to designing, building, and deploying scalable software solutions as ${topic}.`,
      primaryTags: detectedTechs.length > 0 ? detectedTechs.slice(0, 4) : ['React', 'Node.js', 'MongoDB', 'TypeScript'],
      extraTags: detectedTechs.length > 4 ? detectedTechs.slice(4, 7) : ['Docker', 'REST APIs'],
      contributions: contribs,
      guidance: 'Check the company name, dates, and achievement bullets before creating this milestone.',
    }
  }

  if (featureType === 'certificate') {
    const isNet = /network|cisco|security/.test(lower)
    const isCode = /coder|web|udacity|react|js|dev/.test(lower)
    const issuerVal = parsedJson?.issuer || kv.issuer || kv.organization || kv.issuedby || currentValues?.issuer || (isNet ? 'Cisco Networking Academy' : 'Ministry of Innovation & Technology')
    const skillsList = splitListValue(parsedJson?.skills || kv.skills)
    const skillsStr = skillsList.length > 0
      ? skillsList.join(', ')
      : (detectedTechs.length > 0
        ? detectedTechs.join(', ')
        : (isNet ? 'Networking, Routing, Switching, Security' : 'JavaScript, React, Problem Solving, Clean Code'))

    return {
      title: topic,
      type: parsedJson?.type || kv.type || 'Certificate of Completion',
      detail: parsedJson?.detail || kv.detail || kv.focus || (isNet ? 'Network Infrastructure & Security' : 'Software Engineering & Development'),
      issuer: issuerVal,
      issueDate: parsedJson?.issueDate || kv.date || kv.issuedate || kv.issued || yearMatch?.[1] || String(new Date().getFullYear()),
      credentialId: parsedJson?.credentialId || kv.credentialid || kv.id || (credMatch?.[1] || ''),
      description: primarySummary || `Successfully completed ${topic}, demonstrating practical mastery and hands-on engineering skills.`,
      skills: skillsStr,
      badgeColor: isNet ? '#2563eb' : '#0284c7',
      iconType: isNet ? 'network' : isCode ? 'coders' : 'award',
      guidance: 'Verify the certificate title, issuer, and issue date extracted from the file before saving.',
    }
  }

  if (featureType === 'testimonial') {
    return {
      name: parsedJson?.name || kv.name || kv.author || currentValues?.name || rawTitle || 'Colleague Name',
      role: parsedJson?.role || kv.role || kv.title || currentValues?.role || 'Engineering Lead',
      organization: parsedJson?.organization || kv.organization || kv.company || currentValues?.organization || 'Partner Organization',
      relationship: ALLOWED_RELATIONSHIPS.includes(parsedJson?.relationship) ? parsedJson.relationship : 'Colleague',
      project: parsedJson?.project || kv.project || currentValues?.project || 'Software Platform',
      rating: Number(parsedJson?.rating) || 5,
      content: parsedJson?.content || primarySummary || `Working together on ${currentValues?.project || 'our software project'} was seamless. Delivered clean, reliable architecture on schedule with strong technical ownership.`,
      highlights: splitListValue(parsedJson?.highlights).length > 0
        ? splitListValue(parsedJson?.highlights)
        : (bullets.length > 0 ? bullets.slice(0, 3) : ['clean, reliable architecture', 'strong technical ownership']),
      guidance: 'Personalize the reviewer name, role, and specific quote before publishing.',
    }
  }

  if (featureType === 'custom-page') {
    return {
      title: topic,
      slug: slugifyText(parsedJson?.slug || topic),
      description: primarySummary || `Explore ${topic} — overview, highlights, and key resources.`,
      metaTitle: parsedJson?.metaTitle || `${topic} | Portfolio`,
      metaDescription: parsedJson?.metaDescription || `Learn more about ${topic}.`,
      sections: Array.isArray(parsedJson?.sections) && parsedJson.sections.length > 0
        ? parsedJson.sections
        : [
          {
            sectionType: 'text',
            displayOrder: 0,
            sectionData: {
              heading: topic,
              subheading: 'Overview & Highlights',
              body: paragraphs.length > 0
                ? paragraphs.slice(0, 4).map((p) => `<p>${p}</p>`).join('')
                : `<p>${primarySummary || `Welcome to ${topic}. Edit this section to add detailed content, links, and media.`}</p>`,
              alignment: 'left',
            },
          },
        ],
      guidance: 'Review the generated page title, slug, and starter text block, then add more sections if needed.',
    }
  }

  if (featureType === 'home') {
    return {
      fullName: parsedJson?.fullName || kv.name || currentValues?.fullName || 'Desalegn Kasaye',
      professionalBadge: parsedJson?.professionalBadge || kv.role || kv.title || currentValues?.professionalBadge || 'Fullstack & Flutter Developer',
      eyebrow: parsedJson?.eyebrow || 'WELCOME TO MY DIGITAL SPACE',
      greeting: parsedJson?.greeting || "Hi, I'm",
      shortIntroduction: primarySummary || 'Passionate software engineer building scalable full-stack web architectures, interactive 3D experiences, and cross-platform Flutter applications.',
      guidance: 'Edit any hero fields you want, save as draft to inspect Live Preview, then Publish to Public.',
    }
  }

  return {
    title: parsedJson?.title || currentValues?.title || 'WHO AM I ?',
    subtitle: primarySummary || 'A passionate full-stack developer and network architect building secure, human-centered digital products.',
    badgeTitle: parsedJson?.badgeTitle || kv.role || currentValues?.badgeTitle || 'Fullstack & Flutter Developer',
    guidance: 'Review the updated copy in Live Preview before publishing.',
  }
}

async function predictFormFields({
  featureType = 'project',
  title = '',
  notes = '',
  imageUrl = '',
  imageData = null,
  fileData = null,
  fileName = '',
  extractedText = '',
  currentValues = {},
}) {
  const effectiveAttachment = fileData && (fileData.base64 || fileData.extractedText || fileData.fileName)
    ? fileData
    : imageData

  const extracted = extractReadableText({
    base64: effectiveAttachment?.base64 || '',
    mimeType: effectiveAttachment?.mimeType || '',
    fileName: effectiveAttachment?.fileName || fileName || '',
    extractedText: effectiveAttachment?.extractedText || extractedText || '',
  })

  const scannedText = extracted.text || ''
  const resolvedFileName = extracted.fileName || fileName || ''

  const safeType = featureType === 'auto'
    ? detectFeatureFromFile({ fileName: resolvedFileName, text: `${title} ${notes} ${scannedText}` })
    : (FEATURE_LABELS[featureType] ? featureType : 'project')

  const scanSummary = {
    fileName: resolvedFileName,
    kind: extracted.kind,
    extractedChars: scannedText.length,
    previewText: scannedText.slice(0, 240),
  }

  const model = getAdminModel(
    'You are an expert CMS form-filling assistant for a software engineer portfolio admin dashboard. Read any uploaded documents, PDFs, or images carefully and always return strictly valid JSON matching the requested schema.'
  )

  if (!model) {
    return {
      featureType: safeType,
      fields: buildHeuristicFallback(safeType, {
        title,
        notes,
        fileName: resolvedFileName,
        scannedText,
        imageUrl,
        currentValues,
      }),
      source: 'smart-fallback',
      scanSummary,
    }
  }

  try {
    const prompt = buildPromptForFeature(safeType, {
      title,
      notes,
      fileName: resolvedFileName,
      scannedText,
      imageUrl,
      currentValues,
    })
    const parts = [{ text: prompt }]
    const filePart = buildFilePart({ fileData, imageData, imageUrl })
    if (filePart) parts.push(filePart)

    const result = await model.generateContent(parts)
    const raw = result?.response?.text?.() || ''
    const parsed = extractJsonObject(raw)

    if (parsed && typeof parsed === 'object') {
      return {
        featureType: safeType,
        fields: parsed,
        source: 'gemini',
        scanSummary,
      }
    }
  } catch (err) {
    console.warn('[admin-ai] Gemini autofill failed, using smart fallback:', err.message)
  }

  return {
    featureType: safeType,
    fields: buildHeuristicFallback(safeType, {
      title,
      notes,
      fileName: resolvedFileName,
      scannedText,
      imageUrl,
      currentValues,
    }),
    source: 'smart-fallback',
    scanSummary,
  }
}

function buildFallbackGuide(currentRoute = '', question = '') {
  const r = currentRoute.toLowerCase()
  const q = question.toLowerCase()

  if (r.includes('project') || q.includes('project')) {
    return [
      '**Adding or Editing a Project:**',
      '1. Upload a **Thumbnail** photo or type a **Project Title** in the **AI Smart Auto-Fill** bar at the top.',
      '2. Click **AI Predict & Fill** — it will populate the slug, short/full descriptions, category, tech tags, features, and SEO fields.',
      '3. Review and edit any fields, add your **GitHub** and **Live Demo** URLs, and click **Create Project**.',
    ].join('\n')
  }
  if (r.includes('skill') || q.includes('skill')) {
    return [
      '**Adding a Skill or Certificate:**',
      '1. Enter the skill name (or upload a certificate image if category is **Certificates**) in the **AI Smart Auto-Fill** bar.',
      '2. Click **AI Predict & Fill** to automatically select the best category, proficiency level, and details.',
      '3. Adjust the proficiency slider or category color, then click **Create Skill**.',
    ].join('\n')
  }
  if (r.includes('navigation') || q.includes('nav') || q.includes('color')) {
    return [
      '**Customizing Navigation & Colors:**',
      '1. Open the **Appearance & Layout** tab in Navigation Studio.',
      '2. Switch Color Mode to **Custom Colors** and adjust Background Color, Text Color (Light & Dark modes), and Accent colors.',
      '3. Click **Reset to Default** anytime to restore the original theme, then click **Save Configuration**.',
    ].join('\n')
  }
  if (r.includes('home') || r.includes('about')) {
    return [
      '**Editing & Publishing Content:**',
      '1. Make changes in the editor tabs and inspect them in **Live Preview**.',
      '2. Click **Save Draft** to store work-in-progress without changing the live public site.',
      '3. Click **Publish to Public** when you are ready for visitors to see your updates.',
    ].join('\n')
  }

  return [
    '**Admin Console Quick Guide:**',
    '- **AI Auto-Fill:** On Projects, Skills, Experience, Certificates, Testimonials, and Custom Pages, upload a photo or enter a title in the **AI Smart Auto-Fill** bar to populate the entire form, then edit and save.',
    '- **Navigation Studio:** Manage menu links, Light/Dark background & text colors, or click **Reset to Default**.',
    '- **Home & About:** Edit in Draft mode, preview live, and click **Publish to Public** when ready.',
    '- **Messages:** View and reply to visitor inquiries submitted from the public contact form.',
  ].join('\n')
}

async function generateAdminGuide({ currentRoute = '', pageLabel = '', question = '', history = [], formContext = {} }) {
  const model = getAdminModel(
    `You are the Portfolio Admin Console AI Guide. You help the portfolio owner (Desalegn) navigate and use the admin dashboard efficiently:
- Adding/editing Projects, Skills, Certificates, Experience, Testimonials, and Custom Pages (especially using the AI Smart Auto-Fill bar by providing a photo or title).
- Customizing Navigation links, Light/Dark background & text colors, and resetting to defaults.
- Editing Home 3D workstation monitor modes (Code, Text, Image, Video, Coming Soon) & About pillars and publishing drafts.
- Managing Contact messages, Media Library, Backups, and Security settings.
Be concise, practical, step-by-step, and encouraging.`
  )

  if (!model) {
    return {
      answer: buildFallbackGuide(currentRoute, question),
      source: 'built-in-guide',
    }
  }

  try {
    const safeHistory = Array.isArray(history)
      ? history.slice(-8).map((h) => `${h.role === 'user' ? 'Admin' : 'Guide'}: ${String(h.content || '').slice(0, 600)}`).join('\n')
      : ''

    const prompt = [
      `Current Admin Page: ${pageLabel || currentRoute || 'Admin Console'} (${currentRoute || '/admin'})`,
      Object.keys(formContext || {}).length > 0 ? `Current Form State: ${JSON.stringify(formContext).slice(0, 1200)}` : '',
      safeHistory ? `Conversation History:\n${safeHistory}` : '',
      `Admin Question: ${question || 'Guide me on what I can do on this page.'}`,
    ].filter(Boolean).join('\n\n')

    const result = await model.generateContent(prompt)
    const text = result?.response?.text?.()
    if (text && text.trim()) {
      return { answer: text.trim(), source: 'gemini' }
    }
  } catch (err) {
    console.warn('[admin-ai] Gemini guide failed, using built-in guide:', err.message)
  }

  return {
    answer: buildFallbackGuide(currentRoute, question),
    source: 'built-in-guide',
  }
}

module.exports = {
  predictFormFields,
  generateAdminGuide,
  extractJsonObject,
  buildHeuristicFallback,
}
