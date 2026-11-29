function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function parseCSVRows(text) {
  const input = String(text).replace(/^\uFEFF/, '')
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false
  let afterQuote = false

  const finishRow = () => {
    row.push(field)
    rows.push(row)
    row = []
    field = ''
    afterQuote = false
  }

  for (let i = 0; i < input.length; i++) {
    const char = input[i]

    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
          afterQuote = true
        }
      } else {
        field += char
      }
      continue
    }

    if (char === '"') {
      if (field.trim() || afterQuote) {
        throw new Error(`Unexpected quote in CSV near row ${rows.length + 1}`)
      }
      field = ''
      inQuotes = true
      afterQuote = false
    } else if (char === ',') {
      row.push(field)
      field = ''
      afterQuote = false
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i++
      finishRow()
    } else if (afterQuote && char.trim()) {
      throw new Error(`Unexpected character after closing quote near row ${rows.length + 1}`)
    } else if (!afterQuote) {
      field += char
    }
  }

  if (inQuotes) {
    throw new Error('CSV contains an unclosed quoted field')
  }

  if (field !== '' || row.length > 0) finishRow()
  return rows
}

function normalizeKey(key) {
  return String(key).replace(/^\uFEFF/, '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')
}

function rowsToRecords(rows) {
  const firstIndex = rows.findIndex((row) => row.some((cell) => String(cell).trim()))
  if (firstIndex === -1) return []

  const headers = rows[firstIndex].map((header) => String(header).trim())
  const normalizedHeaders = headers.map(normalizeKey)
  if (normalizedHeaders.some((header) => !header)) {
    throw new Error('CSV contains an empty column header')
  }
  if (new Set(normalizedHeaders).size !== normalizedHeaders.length) {
    throw new Error('CSV contains duplicate column headers')
  }

  const records = []
  for (let i = firstIndex + 1; i < rows.length; i++) {
    const values = rows[i]
    if (!values.some((cell) => String(cell).trim())) continue
    if (values.length > headers.length) {
      throw new Error(`CSV row ${i + 1} has more values than headers`)
    }
    const record = {}
    headers.forEach((header, index) => {
      record[header] = String(values[index] ?? '').trim()
    })
    records.push(record)
  }
  return records
}

function sectionMarker(row) {
  const populated = row.filter((cell) => String(cell).trim())
  if (populated.length !== 1) return null
  const match = String(populated[0]).trim().match(/^---\s*([a-zA-Z0-9_-]+)\s*---$/)
  return match ? match[1].toLowerCase() : null
}

function parseCSVDocument(text) {
  const rows = parseCSVRows(text)
  const markerIndex = rows.findIndex((row) => sectionMarker(row))
  if (markerIndex === -1) {
    return { sections: null, records: rowsToRecords(rows) }
  }

  const sections = {}
  let current = null
  for (let i = markerIndex; i < rows.length; i++) {
    const marker = sectionMarker(rows[i])
    if (marker) {
      if (Object.prototype.hasOwnProperty.call(sections, marker)) {
        throw new Error(`CSV contains duplicate section: ${marker}`)
      }
      current = marker
      sections[current] = []
    } else if (current) {
      sections[current].push(rows[i])
    }
  }

  return {
    sections: Object.fromEntries(
      Object.entries(sections).map(([key, sectionRows]) => [key, rowsToRecords(sectionRows)]),
    ),
    records: null,
  }
}

function fieldValue(row, key) {
  if (Object.prototype.hasOwnProperty.call(row, key)) return row[key]
  const normalized = normalizeKey(key)
  const match = Object.keys(row).find((candidate) => normalizeKey(candidate) === normalized)
  return match === undefined ? undefined : row[match]
}

function textValue(value) {
  if (value === undefined || value === null) return ''
  if (typeof value === 'object') throw new Error('Expected a text value')
  return String(value).trim()
}

function numberValue(value, label) {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'number' && typeof value !== 'string') {
    throw new Error(`${label} must be a number`)
  }
  const number = Number(value)
  if (!Number.isFinite(number)) throw new Error(`${label} must be a valid number`)
  return number
}

function integerValue(value, label) {
  const number = numberValue(value, label)
  if (number !== undefined && !Number.isInteger(number)) {
    throw new Error(`${label} must be a whole number`)
  }
  return number
}

function booleanValue(value, label) {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value === 'boolean') return value
  if (value === 1 || value === 0) return value === 1
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    if (['true', 'yes', '1', 'on'].includes(normalized)) return true
    if (['false', 'no', '0', 'off'].includes(normalized)) return false
  }
  throw new Error(`${label} must be true or false`)
}

function listValue(value, label) {
  if (value === undefined || value === null || value === '') return []
  if (Array.isArray(value)) return value.map((item) => textValue(item)).filter(Boolean)
  if (typeof value !== 'string') throw new Error(`${label} must be a list`)
  const trimmed = value.trim()
  if (!trimmed) return []
  if (trimmed.startsWith('[')) {
    let parsed
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      throw new Error(`${label} must be a valid JSON list`)
    }
    if (!Array.isArray(parsed)) throw new Error(`${label} must be a list`)
    return parsed.map((item) => textValue(item)).filter(Boolean)
  }
  return trimmed.split(';').map((item) => item.trim()).filter(Boolean)
}

function csvCell(value) {
  let text = value === undefined || value === null ? '' : String(value)
  if (typeof value === 'string' && /^\s*[=+\-@\t\r]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

function toCSV(items, fields) {
  const header = fields.map((field) => csvCell(field.label)).join(',')
  const rows = items.map((item) => fields.map((field) => {
    const value = field.get ? field.get(item) : item[field.key]
    return csvCell(value)
  }).join(','))
  return [header, ...rows].join('\r\n')
}

module.exports = {
  booleanValue,
  csvCell,
  fieldValue,
  integerValue,
  isPlainObject,
  listValue,
  normalizeKey,
  numberValue,
  parseCSVDocument,
  rowsToRecords,
  textValue,
  toCSV,
}
