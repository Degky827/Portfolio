import api from './api'

export async function getMedia(params = {}) {
  const query = new URLSearchParams()
  if (params.page) query.set('page', params.page)
  if (params.limit) query.set('limit', params.limit)
  if (params.search) query.set('search', params.search)
  if (params.fileType) query.set('fileType', params.fileType)
  if (params.folder) query.set('folder', params.folder)
  const { data } = await api.get(`/media?${query.toString()}`)
  return data
}

export async function getMediaItem(id) {
  const { data } = await api.get(`/media/${id}`)
  return data
}

function buildFormData(dataOrFile, optionsOrProgress, onProgress) {
  let fd
  let progressFn = onProgress

  if (dataOrFile instanceof FormData) {
    fd = dataOrFile
    if (typeof optionsOrProgress === 'function') {
      progressFn = optionsOrProgress
    }
  } else {
    // Wrap raw File/Blob into a standard multipart FormData
    fd = new FormData()
    fd.append('file', dataOrFile)

    if (optionsOrProgress && typeof optionsOrProgress === 'object') {
      if (optionsOrProgress.folder) {
        fd.append('folder', optionsOrProgress.folder)
      }
      if (typeof optionsOrProgress.onProgress === 'function') {
        progressFn = optionsOrProgress.onProgress
      }
    } else if (typeof optionsOrProgress === 'function') {
      progressFn = optionsOrProgress
    }
  }

  return { fd, progressFn }
}

export async function uploadMedia(formDataOrFile, optionsOrProgress, onProgress) {
  const { fd, progressFn } = buildFormData(formDataOrFile, optionsOrProgress, onProgress)
  const { data } = await api.post('/media/upload', fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: progressFn,
  })
  return data
}

export async function uploadDocument(formDataOrFile, optionsOrProgress, onProgress) {
  const { fd, progressFn } = buildFormData(formDataOrFile, optionsOrProgress, onProgress)
  const { data } = await api.post('/media/upload-document', fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: progressFn,
  })
  return data
}

export async function updateMedia(id, body) {
  const { data } = await api.put(`/media/${id}`, body)
  return data
}

export async function deleteMedia(id) {
  const { data } = await api.delete(`/media/${id}`)
  return data
}

export async function bulkDeleteMedia(ids) {
  const { data } = await api.post('/media/bulk-delete', { ids })
  return data
}
