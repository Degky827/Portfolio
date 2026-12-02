import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import EcosystemInteractiveView from './EcosystemInteractiveView'
import { getSiteSettings } from '../../../shared/services/siteSettingsService'

vi.mock('@react-three/fiber', () => ({
  Canvas: ({ children }) => <div data-testid="mock-r3f-canvas">{children}</div>,
}))

vi.mock('./EcosystemScene3D', () => ({
  default: () => <div data-testid="mock-ecosystem-3d" />,
}))

vi.mock('./TechDetailModal', () => ({
  default: ({ techId, onClose }) => (
    <div data-testid="tech-detail-modal">
      <span>{techId}</span>
      <button onClick={onClose}>Close</button>
    </div>
  ),
}))

vi.mock('../../../shared/services/siteSettingsService', () => ({
  getSiteSettings: vi.fn(),
}))

vi.mock('../../../shared/hooks/useSocketRefresh', () => ({
  useSocketRefresh: vi.fn(),
}))

describe('EcosystemInteractiveView admin-controlled display mode', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('does not render mode-switch or category-filter buttons on the public page and renders balanced orbiting icons when configured in admin', async () => {
    getSiteSettings.mockResolvedValueOnce({
      settings: { skillsViewMode: 'balanced' },
    })

    render(<EcosystemInteractiveView />)

    await waitFor(() => {
      expect(screen.getByTestId('skills-balanced-stage')).toBeInTheDocument()
    })

    // View mode and category filter buttons must not appear on the public skills page
    expect(screen.queryByRole('button', { name: /3D Ecosystem/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Balanced Stage/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Cards View/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Balanced Stack/i })).not.toBeInTheDocument()

    expect(screen.getByTestId('balance-pan-frontend')).toBeInTheDocument()
    expect(screen.getByTestId('balance-pan-backend')).toBeInTheDocument()
    expect(screen.getByTestId('balance-pan-database')).toBeInTheDocument()
    expect(screen.getByTestId('balance-pan-tools')).toBeInTheDocument()

    const reactBtn = screen.getByRole('button', { name: 'React' })
    const tooltip = reactBtn.querySelector('[role="tooltip"]')
    expect(tooltip).toHaveTextContent('React')
    expect(tooltip).toHaveClass('opacity-0')

    fireEvent.click(reactBtn)
    expect(screen.getByTestId('tech-detail-modal')).toHaveTextContent('react')
  })

  it('renders 3D Ecosystem scene when skillsViewMode is set to 3d', async () => {
    getSiteSettings.mockResolvedValueOnce({
      settings: { skillsViewMode: '3d' },
    })

    render(<EcosystemInteractiveView />)

    await waitFor(() => {
      expect(screen.getByTestId('mock-r3f-canvas')).toBeInTheDocument()
    })
  })
})
