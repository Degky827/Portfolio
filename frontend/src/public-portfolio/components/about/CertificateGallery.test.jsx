import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react'
import CertificateGallery from './CertificateGallery'
import { getCertificates } from '../../../shared/services/certificateService'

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

  it('renders high-contrast white title on bottom showcase card and working PDF view/download links in modal', async () => {
    getCertificates.mockResolvedValueOnce({
      certificates: [
        {
          _id: '507f1f77bcf86cd799439099',
          title: 'CCNA: Introduction to Networks',
          type: 'Certificate of Achievement',
          issuer: 'Cisco Networking Academy',
          cardGroup: 'network',
          fileUrl: 'https://res.cloudinary.com/demo/raw/upload/v1/ccna.pdf',
          fileName: 'ccna.pdf',
          fileType: 'pdf',
          status: 'active',
        },
      ],
    })

    render(<CertificateGallery />)

    const heading = await screen.findByRole('heading', { level: 3, name: 'CCNA: Introduction to Networks' })
    expect(heading).toHaveStyle({ color: 'rgb(255, 255, 255)' })

    fireEvent.click(heading.closest('div[class*="aspect-[16/9]"]'))

    const viewLink = await screen.findByRole('link', { name: /^View$/i })
    const downloadLink = screen.getByRole('link', { name: /^Download$/i })
    expect(viewLink.getAttribute('href')).toContain('/certificates/507f1f77bcf86cd799439099/file')
    expect(viewLink.getAttribute('href')).not.toContain('download=1')
    expect(downloadLink.getAttribute('href')).toContain('/certificates/507f1f77bcf86cd799439099/file?download=1')
  })
})
