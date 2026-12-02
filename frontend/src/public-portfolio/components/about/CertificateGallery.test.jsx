import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import CertificateGallery from './CertificateGallery'

vi.mock('./Certificate3DBrain', () => ({
  default: () => <div data-testid="certificate-3d-brain" />,
}))

vi.mock('../ui/GuillocheWaves', () => ({
  default: () => <div data-testid="guilloche-waves" />,
}))

vi.mock('../../../shared/hooks/useSocketRefresh', () => ({
  useSocketRefresh: vi.fn(),
}))

vi.mock('../../../shared/services/certificateService', () => ({
  getCertificates: vi.fn().mockResolvedValue({ certificates: [] }),
  getCertificateSettings: vi.fn().mockResolvedValue({}),
}))

describe('CertificateGallery responsive stage', () => {
  const originalInnerWidth = window.innerWidth

  beforeEach(() => {
    window.innerWidth = 375
  })

  afterEach(() => {
    window.innerWidth = originalInnerWidth
  })

  it('renders a stacked grid stage without overlapping absolute cards on mobile viewports', async () => {
    render(<CertificateGallery />)

    await waitFor(() => {
      expect(screen.getByTestId('certificates-mobile-stage')).toBeInTheDocument()
    })

    const mobileStage = screen.getByTestId('certificates-mobile-stage')
    expect(within(mobileStage).getByTestId('certificate-3d-brain')).toBeInTheDocument()
    expect(within(mobileStage).getByText('Ethio Coders')).toBeInTheDocument()
    expect(within(mobileStage).getAllByRole('button', { name: /View Details/i }).length).toBeGreaterThan(0)
  })
})
