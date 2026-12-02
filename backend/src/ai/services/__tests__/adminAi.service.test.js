const zlib = require('zlib')
const {
  predictFormFields,
  generateAdminGuide,
  extractJsonObject,
  buildHeuristicFallback,
} = require('../adminAi.service')

function buildMinimalZipWithDocxXml(xmlText) {
  const nameBuf = Buffer.from('word/document.xml', 'utf8')
  const compressed = zlib.deflateRawSync(Buffer.from(xmlText, 'utf8'))
  const header = Buffer.alloc(30)
  header.writeUInt32LE(0x04034b50, 0)
  header.writeUInt16LE(20, 4)
  header.writeUInt16LE(0, 6)
  header.writeUInt16LE(8, 8)
  header.writeUInt32LE(compressed.length, 18)
  header.writeUInt32LE(Buffer.byteLength(xmlText, 'utf8'), 22)
  header.writeUInt16LE(nameBuf.length, 26)
  header.writeUInt16LE(0, 28)
  return Buffer.concat([header, nameBuf, compressed]).toString('base64')
}

function buildMinimalPdfWithText(text) {
  const streamBody = `BT\n/F1 12 Tf\n72 720 Td\n(${text.replace(/([()\\])/g, '\\$1')}) Tj\nET`
  const compressed = zlib.deflateSync(Buffer.from(streamBody, 'latin1'))
  const pdf = Buffer.concat([
    Buffer.from('%PDF-1.4\n1 0 obj\n<< /Length ' + compressed.length + ' /Filter /FlateDecode >>\nstream\n', 'latin1'),
    compressed,
    Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1'),
  ])
  return pdf.toString('base64')
}

describe('adminAi.service', () => {
  const originalEnv = process.env

  beforeEach(() => {
    process.env = { ...originalEnv }
    delete process.env.GEMINI_API_KEY
  })

  afterAll(() => {
    process.env = originalEnv
  })

  it('extracts JSON objects from plain or markdown-fenced responses', () => {
    expect(extractJsonObject('{"title":"Portfolio"}')).toEqual({ title: 'Portfolio' })
    expect(extractJsonObject('```json\n{"title":"Fenced"}\n```')).toEqual({ title: 'Fenced' })
    expect(extractJsonObject('Sure! Here is JSON: {"name":"React"} Hope it helps.')).toEqual({ name: 'React' })
    expect(extractJsonObject('not json')).toBeNull()
  })

  it('predicts project fields via smart fallback when GEMINI_API_KEY is unset', async () => {
    const result = await predictFormFields({
      featureType: 'project',
      title: 'Menged Transport Flutter App',
      notes: 'Mobile app for drivers using Flutter and Node.js API',
    })

    expect(result.source).toBe('smart-fallback')
    expect(result.fields.title).toBe('Menged Transport Flutter App')
    expect(result.fields.slug).toBe('menged-transport-flutter-app')
    expect(result.fields.category).toBe('Mobile App')
    expect(result.fields.technologies).toEqual(expect.arrayContaining(['Flutter', 'Dart', 'Node.js', 'Express']))
    expect(result.fields.metaTitle).toContain('Menged Transport Flutter App')
  })

  it('predicts skill and certificate fields from title/notes', async () => {
    const skillResult = await predictFormFields({
      featureType: 'skill',
      title: 'Docker & Kubernetes',
    })
    expect(skillResult.fields.name).toBe('Docker & Kubernetes')
    expect(skillResult.fields.category).toBe('Tools')
    expect(skillResult.fields.proficiency).toBe(85)

    const backendSkill = await predictFormFields({
      featureType: 'skill',
      title: 'Node.js & Express',
    })
    expect(backendSkill.fields.category).toBe('Backend Development')

    const certFields = buildHeuristicFallback('certificate', {
      title: 'Cisco CCNA Networking Security',
    })
    expect(certFields.iconType).toBe('network')
    expect(certFields.issuer).toContain('Cisco')
  })

  it('provides contextual admin guide responses when GEMINI_API_KEY is unset', async () => {
    const navGuide = await generateAdminGuide({
      currentRoute: '/admin/navigation',
      question: 'How do I reset navbar colors?',
    })
    expect(navGuide.source).toBe('built-in-guide')
    expect(navGuide.answer).toContain('Reset to Default')

    const projGuide = await generateAdminGuide({
      currentRoute: '/admin/projects/new',
      question: 'Help me add a project',
    })
    expect(projGuide.answer).toContain('AI Predict & Fill')
  })

  it('scans and reads uploaded markdown/text files to auto-fill project forms', async () => {
    const mdContent = [
      '# Smart Transit Tracker',
      'Category: Mobile App',
      'GitHub: https://github.com/example/smart-transit',
      'Live: https://smarttransit.example.com',
      '',
      'A real-time bus & taxi dispatch app built with Flutter, Node.js, and MongoDB.',
      '- Live GPS route tracking',
      '- Offline fare receipts',
    ].join('\n')

    const result = await predictFormFields({
      featureType: 'project',
      fileData: {
        base64: Buffer.from(mdContent, 'utf8').toString('base64'),
        mimeType: 'text/markdown',
        fileName: 'smart-transit-readme.md',
      },
    })

    expect(result.scanSummary.fileName).toBe('smart-transit-readme.md')
    expect(result.scanSummary.kind).toBe('text')
    expect(result.fields.title).toBe('Smart Transit Tracker')
    expect(result.fields.category).toBe('Mobile App')
    expect(result.fields.githubUrl).toBe('https://github.com/example/smart-transit')
    expect(result.fields.liveDemoUrl).toBe('https://smarttransit.example.com')
    expect(result.fields.technologies).toEqual(expect.arrayContaining(['Flutter', 'Node.js', 'MongoDB']))
    expect(result.fields.features).toEqual(expect.arrayContaining(['Live GPS route tracking', 'Offline fare receipts']))
  })

  it('scans uploaded PDF and DOCX files and auto-detects certificate or experience fields', async () => {
    const pdfBase64 = buildMinimalPdfWithText('Title: AWS Cloud Architect Certificate Issuer: Amazon Web Services Credential ID: AWS-998821')
    const pdfResult = await predictFormFields({
      featureType: 'auto',
      fileData: {
        base64: pdfBase64,
        mimeType: 'application/pdf',
        fileName: 'aws-certificate.pdf',
      },
    })

    expect(pdfResult.featureType).toBe('certificate')
    expect(pdfResult.scanSummary.kind).toBe('pdf')
    expect(pdfResult.fields.title).toContain('AWS Cloud Architect Certificate')
    expect(pdfResult.fields.issuer).toContain('Amazon Web Services')
    expect(pdfResult.fields.credentialId).toBe('AWS-998821')

    const docxBase64 = buildMinimalZipWithDocxXml(
      '<w:document><w:body><w:p><w:r><w:t>Role: Backend Engineer</w:t></w:r></w:p><w:p><w:r><w:t>Company: Askuala Link</w:t></w:r></w:p><w:p><w:r><w:t>Built scalable REST APIs with Node.js and PostgreSQL.</w:t></w:r></w:p></w:body></w:document>',
    )
    const docxResult = await predictFormFields({
      featureType: 'experience',
      fileData: {
        base64: docxBase64,
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        fileName: 'resume-2025.docx',
      },
    })

    expect(docxResult.scanSummary.kind).toBe('docx')
    expect(docxResult.fields.role).toBe('Backend Engineer')
    expect(docxResult.fields.company).toBe('Askuala Link')
    expect(docxResult.fields.primaryTags).toEqual(expect.arrayContaining(['Node.js', 'PostgreSQL']))
  })
})
