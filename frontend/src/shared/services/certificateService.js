import api from './api'

export async function getCertificates(params = {}) {
  const query = new URLSearchParams()
  if (params.status) query.set('status', params.status)
  if (params.featured !== undefined) query.set('featured', params.featured)
  if (params.search) query.set('search', params.search)

  const { data } = await api.get(`/certificates?${query.toString()}`)
  return data
}

export async function getCertificate(id) {
  const { data } = await api.get(`/certificates/${id}`)
  return data
}

export async function createCertificate(body) {
  const { data } = await api.post('/certificates', body)
  return data
}

export async function updateCertificate(id, body) {
  const { data } = await api.put(`/certificates/${id}`, body)
  return data
}

export async function deleteCertificate(id) {
  const { data } = await api.delete(`/certificates/${id}`)
  return data
}

export async function reorderCertificates(order) {
  const { data } = await api.put('/certificates/reorder/all', { order })
  return data
}

export async function getCertificateSettings() {
  const { data } = await api.get('/certificates/settings')
  return data
}

export async function updateCertificateSettings(body) {
  const { data } = await api.put('/certificates/settings', body)
  return data
}
