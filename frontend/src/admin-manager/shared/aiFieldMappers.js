/**
 * Shared field mapping helpers between AI file-scan responses and Admin form states.
 */
export function applyProjectModalFields(prev, fields) {
  const nextCategory = fields.category || prev.category
  const isMobile = String(nextCategory).toLowerCase().includes('mobile')
  const techs = Array.isArray(fields.technologies)
    ? fields.technologies.join(', ')
    : (fields.technologies || prev.technologies)

  return {
    ...prev,
    title: fields.title || prev.title,
    category: nextCategory,
    platform: fields.platform || (isMobile ? 'Cross-platform' : prev.platform || 'Web'),
    shortDescription: fields.shortDescription || prev.shortDescription,
    fullDescription: fields.fullDescription || prev.fullDescription,
    technologies: techs,
    githubUrl: fields.githubUrl || prev.githubUrl,
    liveDemoUrl: fields.liveDemoUrl || prev.liveDemoUrl,
    appUrl: fields.liveDemoUrl || prev.appUrl,
    status: ['completed', 'in_progress', 'planned'].includes(fields.status) ? fields.status : prev.status,
  }
}

export function applyProjectPageFields(prev, fields, { categories = [], isEditing = false, slugify }) {
  return {
    ...prev,
    title: fields.title || prev.title,
    slug: isEditing ? prev.slug : (fields.slug || slugify(fields.title || prev.title)),
    shortDescription: fields.shortDescription || prev.shortDescription,
    fullDescription: fields.fullDescription || prev.fullDescription,
    category: categories.includes(fields.category) ? fields.category : prev.category,
    technologies: Array.isArray(fields.technologies) && fields.technologies.length ? fields.technologies : prev.technologies,
    platform: fields.platform ?? prev.platform,
    features: Array.isArray(fields.features) && fields.features.length ? fields.features : prev.features,
    githubUrl: fields.githubUrl || prev.githubUrl,
    liveDemoUrl: fields.liveDemoUrl || prev.liveDemoUrl,
    icon: fields.icon || prev.icon,
    accentColor: fields.accentColor || prev.accentColor,
    status: ['completed', 'in_progress', 'planned'].includes(fields.status) ? fields.status : prev.status,
    metaTitle: fields.metaTitle || prev.metaTitle,
    metaDescription: fields.metaDescription || prev.metaDescription,
    keywords: fields.keywords || prev.keywords,
  }
}

export function applySkillFields(prev, fields, categories = []) {
  const matchedCat = categories.find(
    (c) => c.title?.toLowerCase() === String(fields.category || '').toLowerCase(),
  )
  return {
    ...prev,
    name: fields.name || prev.name,
    category: matchedCat ? matchedCat.title : (fields.category || prev.category),
    proficiency:
      fields.proficiency != null
        ? Math.min(100, Math.max(0, Number(fields.proficiency)))
        : prev.proficiency,
    description: fields.description || prev.description,
    issuer: fields.issuer !== undefined ? fields.issuer : prev.issuer,
    issueDate: fields.issueDate !== undefined ? fields.issueDate : prev.issueDate,
    featured: fields.featured !== undefined ? Boolean(fields.featured) : prev.featured,
  }
}

export function applyCertificateFields(prev, fields) {
  return {
    ...prev,
    title: fields.title || prev.title,
    type: fields.type || prev.type,
    detail: fields.detail || prev.detail,
    issuer: fields.issuer || prev.issuer,
    issueDate: fields.issueDate || prev.issueDate,
    credentialId: fields.credentialId ?? prev.credentialId,
    description: fields.description || prev.description,
    skills: Array.isArray(fields.skills) ? fields.skills.join(', ') : (fields.skills || prev.skills),
    badgeColor: fields.badgeColor || prev.badgeColor,
    iconType: ['award', 'coders', 'eshe', 'network', 'trophy'].includes(fields.iconType)
      ? fields.iconType
      : prev.iconType,
  }
}

export function applyExperienceFields(prev, fields) {
  return {
    ...prev,
    role: fields.role || prev.role,
    company: fields.company || prev.company,
    badge: fields.badge || prev.badge,
    period: fields.period || prev.period,
    dateYear: fields.dateYear || prev.dateYear,
    dateSub: fields.dateSub || prev.dateSub,
    location: fields.location || prev.location,
    summary: fields.summary || prev.summary,
    primaryTags: Array.isArray(fields.primaryTags) && fields.primaryTags.length ? fields.primaryTags : prev.primaryTags,
    extraTags: Array.isArray(fields.extraTags) && fields.extraTags.length ? fields.extraTags : prev.extraTags,
    contributions: Array.isArray(fields.contributions) && fields.contributions.length ? fields.contributions : prev.contributions,
  }
}

export function applyTestimonialFields(prev, fields, relationshipOptions = []) {
  return {
    ...prev,
    name: fields.name || prev.name,
    role: fields.role || prev.role,
    organization: fields.organization || prev.organization,
    relationship: relationshipOptions.includes(fields.relationship) ? fields.relationship : prev.relationship,
    project: fields.project || prev.project,
    rating: fields.rating ? Number(fields.rating) : prev.rating,
    content: fields.content || prev.content,
    highlights: Array.isArray(fields.highlights) && fields.highlights.length ? fields.highlights : prev.highlights,
  }
}
