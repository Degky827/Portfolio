import api from './api'

const TEXT_EXTENSIONS = [
  '.txt', '.md', '.markdown', '.json', '.csv', '.html', '.htm',
  '.xml', '.yml', '.yaml', '.js', '.jsx', '.ts', '.tsx', '.py', '.dart', '.sql', '.log',
]

function isTextFile(file) {
  const name = String(file?.name || '').toLowerCase()
  const type = String(file?.type || '').toLowerCase()
  return (
    type.startsWith('text/') ||
    type.includes('json') ||
    type.includes('xml') ||
    TEXT_EXTENSIONS.some((ext) => name.endsWith(ext))
  )
}

export function fileToBase64Payload(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve(null)
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const base64 = result.includes(',') ? result.split(',')[1] : result
      resolve({
        base64,
        mimeType: file.type || 'application/octet-stream',
        fileName: file.name || '',
      })
    }
    reader.onerror = () => reject(new Error('Failed to read file'))
    reader.readAsDataURL(file)
  })
}

export async function fileToScanPayload(file) {
  if (!file) return null

  let extractedText = ''
  if (isTextFile(file) && file.size <= 512 * 1024) {
    if (typeof file.text === 'function') {
      extractedText = await file.text()
    }
  }

  const basePayload = await fileToBase64Payload(file)
  return {
    ...basePayload,
    extractedText: extractedText || undefined,
  }
}

export async function autofillAdminForm({
  featureType,
  title = '',
  notes = '',
  imageUrl = '',
  imageFile = null,
  file = null,
  currentValues = {},
}) {
  const attachment = file || imageFile
  let fileData = null
  if (attachment) {
    fileData = await fileToScanPayload(attachment)
  }

  const isImage = Boolean(fileData?.mimeType?.startsWith('image/'))

  const { data } = await api.post('/admin/ai/autofill', {
    featureType,
    title,
    notes,
    imageUrl,
    fileData,
    imageData: isImage ? fileData : null,
    currentValues,
  })
  return data
}

export async function askAdminGuide({
  currentRoute = '',
  pageLabel = '',
  question = '',
  history = [],
  formContext = {},
}) {
  const { data } = await api.post('/admin/ai/guide', {
    currentRoute,
    pageLabel,
    question,
    history,
    formContext,
  })
  return data
}
