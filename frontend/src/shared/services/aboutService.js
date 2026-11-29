import api from './api'

export async function getAboutContent() {
  const { data } = await api.get('/about')
  return data
}

export async function getAboutContentDraft() {
  const { data } = await api.get('/about/admin')
  return data
}

export async function publishAboutContent() {
  const { data } = await api.post('/about/publish')
  return data
}

export async function updateAboutContent(formData) {
  const { data } = await api.put('/about', formData)
  return data
}
