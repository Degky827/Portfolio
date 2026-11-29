const {
  booleanValue,
  fieldValue,
  integerValue,
  listValue,
  parseCSVDocument,
  toCSV,
} = require('../import-export.utils')

describe('import/export CSV utilities', () => {
  it('parses quoted commas, escaped quotes, multiline fields, BOM, and CRLF', () => {
    const csv = '\uFEFFTitle,Short Description,Full Description\r\n"Alpha, Inc.","A ""quoted"" value","Line one\nLine two"\r\n'
    const parsed = parseCSVDocument(csv)
    expect(parsed.sections).toBeNull()
    expect(parsed.records).toEqual([{
      Title: 'Alpha, Inc.',
      'Short Description': 'A "quoted" value',
      'Full Description': 'Line one\nLine two',
    }])
  })

  it('rejects unclosed quoted fields', () => {
    expect(() => parseCSVDocument('Title,Description\n"Unclosed,value')).toThrow('unclosed quoted field')
  })

  it('parses multi-section exports without mixing project and skill rows', () => {
    const csv = '--- PROJECTS ---\nTitle,Category\nProject One,Web\n\n--- SKILLS ---\nName,Category\nReact,Frontend\n'
    const parsed = parseCSVDocument(csv)
    expect(parsed.sections.projects).toEqual([{ Title: 'Project One', Category: 'Web' }])
    expect(parsed.sections.skills).toEqual([{ Name: 'React', Category: 'Frontend' }])
  })

  it('normalizes exported header labels to model field names', () => {
    expect(fieldValue({ 'Short Description': 'Short', 'GitHub URL': 'https://example.com' }, 'shortDescription')).toBe('Short')
    expect(fieldValue({ 'GitHub URL': 'https://example.com' }, 'githubUrl')).toBe('https://example.com')
  })

  it('coerces import values without losing zero or false', () => {
    expect(integerValue('0', 'Display Order')).toBe(0)
    expect(booleanValue('No', 'Published')).toBe(false)
    expect(booleanValue('YES', 'Featured')).toBe(true)
    expect(listValue('React; Node.js', 'Technologies')).toEqual(['React', 'Node.js'])
    expect(() => integerValue('1.5', 'Display Order')).toThrow('whole number')
    expect(() => booleanValue('maybe', 'Featured')).toThrow('true or false')
  })

  it('escapes CSV and prevents spreadsheet formula execution', () => {
    const csv = toCSV([{ title: '=HYPERLINK("https://example.com")', count: -2 }], [
      { key: 'title', label: 'Title' },
      { key: 'count', label: 'Count' },
    ])
    expect(csv).toContain('"Title","Count"')
    expect(csv).toContain('"\'=HYPERLINK(""https://example.com"")"')
    expect(csv).toContain('"-2"')
  })
})
