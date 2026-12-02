const zlib = require('zlib')
const path = require('path')

const TECH_KEYWORDS = [
  'React', 'Next.js', 'Vue.js', 'Angular', 'TypeScript', 'JavaScript', 'Tailwind CSS',
  'Node.js', 'Express', 'NestJS', 'Python', 'Django', 'FastAPI', 'Flask',
  'Flutter', 'Dart', 'React Native', 'Kotlin', 'Swift', 'Java', 'C++', 'Go', 'Rust',
  'MongoDB', 'PostgreSQL', 'MySQL', 'Redis', 'Prisma', 'GraphQL', 'REST API',
  'Docker', 'Kubernetes', 'AWS', 'Firebase', 'Supabase', 'Three.js', 'Socket.IO',
  'Git', 'Linux', 'Cisco', 'TCP/IP', 'VLAN', 'Cybersecurity', 'HTML', 'CSS',
]

function decodeXmlEntities(str = '') {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
}

function extractTextFromDocxBuffer(buf) {
  // Walk ZIP local file headers (PK\x03\x04) to find word/document.xml
  let offset = 0
  while (offset + 30 <= buf.length) {
    if (buf.readUInt32LE(offset) !== 0x04034b50) {
      offset += 1
      continue
    }
    const compressionMethod = buf.readUInt16LE(offset + 8)
    const compressedSize = buf.readUInt32LE(offset + 18)
    const nameLen = buf.readUInt16LE(offset + 26)
    const extraLen = buf.readUInt16LE(offset + 28)
    const nameStart = offset + 30
    const dataStart = nameStart + nameLen + extraLen
    const entryName = buf.toString('utf8', nameStart, nameStart + nameLen)

    if (entryName === 'word/document.xml' && compressedSize > 0 && dataStart + compressedSize <= buf.length) {
      const slice = buf.subarray(dataStart, dataStart + compressedSize)
      let xml = ''
      if (compressionMethod === 0) {
        xml = slice.toString('utf8')
      } else if (compressionMethod === 8) {
        xml = zlib.inflateRawSync(slice).toString('utf8')
      }
      return decodeXmlEntities(
        xml
          .replace(/<\/w:p>/g, '\n')
          .replace(/<\/w:tr>/g, '\n')
          .replace(/<w:tab\/>/g, ' ')
          .replace(/<[^>]+>/g, ''),
      )
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    }

    offset = compressedSize > 0 ? dataStart + compressedSize : offset + 4
  }
  return ''
}

function decodePdfLiteralString(raw = '') {
  let out = ''
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]
    if (ch !== '\\') {
      out += ch
      continue
    }
    const next = raw[i + 1]
    if (!next) break
    i += 1
    if (next === 'n') out += '\n'
    else if (next === 'r') out += '\n'
    else if (next === 't') out += ' '
    else if (next === '\\' || next === '(' || next === ')') out += next
    else if (/[0-7]/.test(next)) {
      const oct = raw.slice(i, i + 3).match(/^[0-7]{1,3}/)?.[0] || next
      out += String.fromCharCode(parseInt(oct, 8))
      i += oct.length - 1
    } else {
      out += next
    }
  }
  return out
}

function extractPdfOperatorsText(streamText = '') {
  const tokens = []
  const literalRegex = /\(((?:\\.|[^\\()])*)\)\s*(?:Tj|'|")/g
  let m
  while ((m = literalRegex.exec(streamText)) !== null) {
    tokens.push(decodePdfLiteralString(m[1]))
  }

  const tjArrayRegex = /\[((?:\\.|[^\]])*?)\]\s*TJ/g
  while ((m = tjArrayRegex.exec(streamText)) !== null) {
    const inner = m[1]
    const parts = []
    const partRegex = /\(((?:\\.|[^\\()])*)\)/g
    let pm
    while ((pm = partRegex.exec(inner)) !== null) {
      parts.push(decodePdfLiteralString(pm[1]))
    }
    if (parts.length > 0) tokens.push(parts.join(''))
  }

  return tokens
    .join(' ')
    .replace(/[^\x20-\x7E\n\r\t\u00A0-\u024F]/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

function extractTextFromPdfBuffer(buf) {
  const rawLatin = buf.toString('latin1')
  const chunks = []

  // First try decompressing any FlateDecode or general zlib streams inside the PDF
  let searchPos = 0
  while (searchPos < buf.length) {
    const streamIdx = rawLatin.indexOf('stream', searchPos)
    if (streamIdx === -1) break
    let dataStart = streamIdx + 6
    if (rawLatin[dataStart] === '\r' && rawLatin[dataStart + 1] === '\n') dataStart += 2
    else if (rawLatin[dataStart] === '\n' || rawLatin[dataStart] === '\r') dataStart += 1

    const endIdx = rawLatin.indexOf('endstream', dataStart)
    if (endIdx === -1) break

    const streamBuf = buf.subarray(dataStart, endIdx)
    let textContent = ''
    try {
      textContent = zlib.inflateSync(streamBuf).toString('latin1')
    } catch {
      textContent = streamBuf.toString('latin1')
    }

    const extracted = extractPdfOperatorsText(textContent)
    if (extracted) chunks.push(extracted)
    searchPos = endIdx + 9
  }

  if (chunks.length === 0) {
    const direct = extractPdfOperatorsText(rawLatin)
    if (direct) chunks.push(direct)
  }

  return chunks.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

function extractReadableText({ base64 = '', mimeType = '', fileName = '', extractedText = '' }) {
  const lowerName = String(fileName || '').toLowerCase()
  const ext = path.extname(lowerName)
  const mime = String(mimeType || '').toLowerCase()

  if (typeof extractedText === 'string' && extractedText.trim()) {
    const kind = ext === '.pdf' ? 'pdf' : ext === '.docx' ? 'docx' : 'text'
    return {
      text: extractedText.trim().slice(0, 16000),
      kind,
      fileName: fileName || '',
    }
  }

  if (!base64 || typeof base64 !== 'string') {
    return { text: '', kind: mime.startsWith('image/') ? 'image' : 'unknown', fileName: fileName || '' }
  }

  if (mime.startsWith('image/') || ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) {
    return { text: '', kind: 'image', fileName: fileName || '' }
  }

  const cleanBase64 = base64.replace(/^data:[^;]+;base64,/, '')
  let buf
  try {
    buf = Buffer.from(cleanBase64, 'base64')
  } catch {
    return { text: '', kind: 'unknown', fileName: fileName || '' }
  }

  if (mime === 'application/pdf' || ext === '.pdf') {
    try {
      return {
        text: extractTextFromPdfBuffer(buf).slice(0, 16000),
        kind: 'pdf',
        fileName: fileName || '',
      }
    } catch {
      return { text: '', kind: 'pdf', fileName: fileName || '' }
    }
  }

  if (
    mime.includes('wordprocessingml') ||
    ext === '.docx'
  ) {
    try {
      return {
        text: extractTextFromDocxBuffer(buf).slice(0, 16000),
        kind: 'docx',
        fileName: fileName || '',
      }
    } catch {
      return { text: '', kind: 'docx', fileName: fileName || '' }
    }
  }

  const isTextLike =
    mime.startsWith('text/') ||
    mime.includes('json') ||
    mime.includes('xml') ||
    ['.txt', '.md', '.markdown', '.json', '.csv', '.html', '.htm', '.xml', '.yml', '.yaml', '.js', '.jsx', '.ts', '.tsx', '.py', '.dart', '.sql', '.env', '.log'].includes(ext)

  if (isTextLike) {
    let raw = buf.toString('utf8')
    if (ext === '.html' || ext === '.htm' || mime.includes('html')) {
      raw = raw.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')
    }
    return {
      text: raw.replace(/\s+\n/g, '\n').trim().slice(0, 16000),
      kind: 'text',
      fileName: fileName || '',
    }
  }

  // Fallback UTF-8 inspection if mostly printable ASCII
  const sample = buf.subarray(0, 512).toString('utf8')
  const printableCount = (sample.match(/[\x20-\x7E\n\r\t]/g) || []).length
  if (sample.length > 0 && printableCount / sample.length > 0.85) {
    return {
      text: buf.toString('utf8').trim().slice(0, 16000),
      kind: 'text',
      fileName: fileName || '',
    }
  }

  return { text: '', kind: 'unknown', fileName: fileName || '' }
}

function detectTechnologies(text = '') {
  const found = []
  for (const tech of TECH_KEYWORDS) {
    const escaped = tech.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i')
    if (re.test(text) && !found.includes(tech)) {
      found.push(tech)
    }
  }
  return found
}

function extractUrls(text = '') {
  const matches = String(text || '').match(/https?:\/\/[^\s"'<>)\]]+/gi) || []
  const clean = matches.map((u) => u.replace(/[.,;]+$/, ''))
  return {
    githubUrl: clean.find((u) => /github\.com/i.test(u)) || '',
    liveDemoUrl: clean.find((u) => !/github\.com|linkedin\.com/i.test(u)) || '',
    allUrls: clean,
  }
}

function parseStructuredDocument(text = '') {
  const trimmed = String(text || '').trim()
  if (!trimmed) return { kv: {}, bullets: [], paragraphs: [], parsedJson: null }

  let parsedJson = null
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const json = JSON.parse(trimmed)
      if (json && typeof json === 'object') {
        parsedJson = Array.isArray(json) ? json[0] : json
      }
    } catch {
      // not valid JSON; proceed with line parsing
    }
  }

  // Normalize inline "Key: Value OtherKey: Value" segments often produced by PDF text runs
  const inlineKeyPattern = /\s+(?=(?:Title|Name|Project|Role|Company|Organization|Issuer|Issued By|Issue Date|Date|Credential ID|Skills|Tech Stack|Technologies|Category|Summary|Description|Overview|Location|Period|Duration|Platform|GitHub|Live|URL)\s*:)/gi
  const normalized = trimmed.replace(inlineKeyPattern, '\n')

  const kv = {}
  const bullets = []
  const paragraphs = []
  const lines = normalized.split(/\r?\n/)

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue

    const bulletMatch = line.match(/^(?:[-*•●]|\d+[.)])\s+(.+)$/)
    if (bulletMatch) {
      bullets.push(bulletMatch[1].trim())
      continue
    }

    const kvMatch = line.match(/^([A-Za-z][A-Za-z0-9 _/-]{1,32}):\s+(.+)$/)
    if (kvMatch) {
      const normalizedKey = kvMatch[1].toLowerCase().replace(/[\s_-]+/g, '')
      kv[normalizedKey] = kvMatch[2].trim()
      continue
    }

    if (!line.startsWith('#') && line.length > 20) {
      paragraphs.push(line)
    } else if (line.startsWith('#')) {
      const heading = line.replace(/^#+\s*/, '').trim()
      if (heading && !kv.title) kv.heading = heading
    }
  }

  return { kv, bullets, paragraphs, parsedJson }
}

function detectFeatureFromFile({ fileName = '', text = '' }) {
  const combined = `${fileName} ${text}`.toLowerCase()
  if (/certificate|certification|accreditation|credential id|coursera|udacity|cisco networking academy|awarded to|this certifies/.test(combined)) {
    return 'certificate'
  }
  if (/testimonial|recommend|endorse|worked closely with|pleasure working/.test(combined)) {
    return 'testimonial'
  }
  if (/\bcurriculum vitae\b|\bresume\b|\bwork experience\b|\bemployment history\b|\binternship\b|\bresponsibilities\b/.test(combined)) {
    return 'experience'
  }
  if (/proficiency|tech stack|skills matrix|programming languages/.test(combined)) {
    return 'skill'
  }
  return 'project'
}

module.exports = {
  extractReadableText,
  parseStructuredDocument,
  detectTechnologies,
  extractUrls,
  detectFeatureFromFile,
}
