import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import AboutCenterpiece from '../AboutCenterpiece'

vi.mock('../../../../shared/services/api', () => ({
  getMediaUrl: (url) => {
    if (!url) return ''
    if (url.startsWith('/uploads/')) return `https://api.example.com${url}`
    return url
  },
}))

describe('AboutCenterpiece', () => {
  it('resolves uploaded portrait URLs and falls back to default image on error', () => {
    render(
      <AboutCenterpiece
        photoUrl="/uploads/portrait.jpg"
        name="Desalegn Kasaye"
        badge="Fullstack Developer"
        isInView={true}
      />,
    )

    const img = screen.getByRole('img', { name: /Desalegn Kasaye/i })
    expect(img).toHaveAttribute('src', 'https://api.example.com/uploads/portrait.jpg')

    fireEvent.error(img)
    expect(img).toHaveAttribute('src', '/desalegn-editor.jpg')
  })
})
