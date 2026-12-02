import api from './api'

export async function getFooterContent() {
  const { data } = await api.get('/footer')
  return data
}

export async function updateFooterContent(formData) {
  const { data } = await api.put('/footer', formData)
  return data
}

export async function subscribeNewsletter(email, source = 'footer') {
  const { data } = await api.post('/footer/newsletter/subscribe', { email, source })
  return data
}

export async function getNewsletterSubscribers() {
  const { data } = await api.get('/footer/newsletter/subscribers')
  return data
}

export async function deleteNewsletterSubscriber(id) {
  const { data } = await api.delete(`/footer/newsletter/subscribers/${id}`)
  return data
}

export async function sendNewsletterBroadcast({ subject, message }) {
  const { data } = await api.post('/footer/newsletter/broadcast', { subject, message })
  return data
}
