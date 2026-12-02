import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import GeodesicOrbScene3D from './GeodesicOrbScene3D'

vi.mock('@react-three/fiber', () => ({
  Canvas: ({ children }) => <div data-testid="geodesic-orb-canvas">{children}</div>,
  useFrame: vi.fn(),
}))

vi.mock('@react-three/drei', () => ({
  OrbitControls: () => null,
  Float: ({ children }) => <>{children}</>,
}))

describe('GeodesicOrbScene3D', () => {
  it('renders the 3D geodesic orb canvas without crashing', () => {
    render(<GeodesicOrbScene3D />)
    expect(screen.getByTestId('geodesic-orb-canvas')).toBeInTheDocument()
  })
})
