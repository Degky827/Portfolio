import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  getMediaUrl,
  getStoredAccessToken,
  storeAccessToken,
  clearStoredAccessToken,
} from '../api'

function createMemoryStorage() {
  const store = new Map()
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  }
}

describe('api auth token storage and getMediaUrl', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage())
    vi.stubGlobal('sessionStorage', createMemoryStorage())
    clearStoredAccessToken()
  })

  it('persists access tokens according to rememberMe and clears both storages', () => {
    storeAccessToken('token-remember', true)
    expect(localStorage.getItem('accessToken')).toBe('token-remember')
    expect(sessionStorage.getItem('accessToken')).toBeNull()
    expect(getStoredAccessToken()).toBe('token-remember')

    storeAccessToken('token-session', false)
    expect(localStorage.getItem('accessToken')).toBeNull()
    expect(sessionStorage.getItem('accessToken')).toBe('token-session')
    expect(getStoredAccessToken()).toBe('token-session')

    clearStoredAccessToken()
    expect(getStoredAccessToken()).toBeNull()
  })

  it('preserves frontend public assets while resolving backend upload paths', () => {
    expect(getMediaUrl('/desalegn-editor.jpg')).toBe('/desalegn-editor.jpg')
    expect(getMediaUrl('/assets/logos/bdu-logo.png')).toBe('/assets/logos/bdu-logo.png')
    expect(getMediaUrl('https://res.cloudinary.com/demo/image/upload/v1/sample.jpg')).toBe(
      'https://res.cloudinary.com/demo/image/upload/v1/sample.jpg',
    )
    expect(getMediaUrl('/uploads/photo.jpg')).toMatch(/\/uploads\/photo\.jpg$/)
    expect(getMediaUrl('uploads/photo.jpg')).toMatch(/\/uploads\/photo\.jpg$/)
    expect(getMediaUrl('/minio/portfolio/video.mp4')).toMatch(/\/minio\/portfolio\/video\.mp4$/)
  })
})
