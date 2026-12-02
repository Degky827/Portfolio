import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import EcosystemInteractiveView from './EcosystemInteractiveView'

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

describe('EcosystemInteractiveView Balanced Stage', () => {
  it('renders orbiting 3D icon medallions with hover tooltips across Frontend, Backend, Database, and Tools', () => {
    render(<EcosystemInteractiveView />)

    expect(screen.queryByRole('button', { name: /Cards View/i })).not.toBeInTheDocument()

    const stageToggle = screen.getByRole('button', { name: /Balanced Stage/i })
    fireEvent.click(stageToggle)

    const stage = screen.getByTestId('skills-balanced-stage')
    expect(stage).toBeInTheDocument()
    expect(screen.getByTestId('balance-pan-frontend')).toBeInTheDocument()
    expect(screen.getByTestId('balance-pan-backend')).toBeInTheDocument()
    expect(screen.getByTestId('balance-pan-database')).toBeInTheDocument()
    expect(screen.getByTestId('balance-pan-tools')).toBeInTheDocument()

    // Tech button shows icon with hover-only tooltip and opens modal on click
    const reactBtn = screen.getByRole('button', { name: 'React' })
    const tooltip = reactBtn.querySelector('[role="tooltip"]')
    expect(tooltip).toHaveTextContent('React')
    expect(tooltip).toHaveClass('opacity-0')

    fireEvent.click(reactBtn)
    expect(screen.getByTestId('tech-detail-modal')).toHaveTextContent('react')
  })
})
