import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import IntroSystem from './IntroSystem'
import WaterRiver3DStage from './WaterRiver3DStage'
import { IntroProvider, useIntro, WATER_PHASE_MS, BRAND_PHASE_MS } from './IntroContext'

let mockWebGLCanvasEl = null

vi.mock('@react-three/fiber', async () => {
  const React = await import('react')
  return {
    Canvas: ({ children, onCreated, dpr, camera, gl, ...props }) => {
      React.useEffect(() => {
        mockWebGLCanvasEl = document.createElement('canvas')
        onCreated?.({
          gl: {
            domElement: mockWebGLCanvasEl,
            setClearColor: vi.fn(),
          },
        })
      }, [onCreated])
      return React.createElement('div', { 'data-testid': 'r3f-water-canvas', ...props }, children)
    },
    useFrame: vi.fn(),
    useThree: () => ({ camera: { position: { set: vi.fn() }, lookAt: vi.fn() } }),
  }
})

vi.mock('framer-motion', async () => {
  const React = await import('react')
  const createMotionComponent = (tag) =>
    React.forwardRef(({ initial, animate, exit, transition, whileHover, whileTap, layout, ...props }, ref) =>
      React.createElement(tag, { ...props, ref }),
    )
  return {
    motion: {
      div: createMotionComponent('div'),
    },
    AnimatePresence: ({ children }) => children,
  }
})

let mockBadge = 'Full-Stack Developer & Network Designer'

function IntroStateProbe() {
  const { introComplete } = useIntro()
  return (
    <div
      data-testid="intro-state-probe"
      data-complete={String(introComplete)}
    />
  )
}

vi.mock('../../shared/context/SiteSettingsContext', () => ({
  useSiteSettings: () => ({
    settings: {
      brandName: 'Desalegn Kasaye',
      professionalBadge: mockBadge,
    },
  }),
}))

vi.mock('../../shared/services/aboutService', () => ({
  getAboutContent: vi.fn(async () => ({
    success: true,
    content: { profileImage: '/uploads/about-portrait.jpg' },
  })),
}))

vi.mock('../../shared/services/api', () => ({
  getMediaUrl: (url) => {
    if (!url) return ''
    if (url.startsWith('/uploads/')) return `https://api.example.com${url}`
    return url
  },
}))

describe('IntroSystem splash screen', () => {
  beforeEach(() => {
    mockBadge = 'Full-Stack Developer & Network Designer'
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('plays the 10s step-by-step water-to-river splash and keeps water crest around the About portrait instead of D', async () => {
    expect(WATER_PHASE_MS + BRAND_PHASE_MS).toBe(10000)
    expect(WATER_PHASE_MS).toBe(6500)
    expect(BRAND_PHASE_MS).toBe(3500)

    render(
      <MemoryRouter initialEntries={['/']}>
        <IntroProvider>
          <IntroStateProbe />
          <IntroSystem />
          <main data-testid="main-page">Portfolio Main Page</main>
        </IntroProvider>
      </MemoryRouter>,
    )

    // Allow getAboutContent promise microtask to resolve
    await act(async () => {
      await Promise.resolve()
    })

    expect(screen.getByTestId('intro-state-probe')).toHaveAttribute('data-complete', 'false')
    expect(screen.getByLabelText('Welcome splash screen')).toBeInTheDocument()
    expect(screen.getByTestId('water-river-splash')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Desalegn\s+Kasaye/i })).not.toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(WATER_PHASE_MS + 50)
    })

    expect(screen.getByTestId('intro-state-probe')).toHaveAttribute('data-complete', 'false')

    // Water canvas remains active to animate framing splash wings during profile reveal
    expect(screen.getByTestId('water-river-splash')).toBeInTheDocument()
    const avatar = screen.getByRole('img', { name: 'Desalegn Kasaye' })
    expect(avatar).toHaveAttribute('src', 'https://api.example.com/uploads/about-portrait.jpg')
    expect(screen.queryByText('D')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Desalegn\s+Kasaye/i })).toBeInTheDocument()
    expect(screen.getByText('Fullstack and Flutter Developer')).toBeInTheDocument()
    expect(screen.queryByText(/Network Designer/i)).not.toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(BRAND_PHASE_MS + 100)
    })

    expect(screen.queryByLabelText('Welcome splash screen')).not.toBeInTheDocument()
    expect(screen.getByTestId('main-page')).toBeInTheDocument()
  })

  it('allows skipping the splash immediately and hides splash on private routes', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/']}>
        <IntroProvider>
          <IntroSystem />
        </IntroProvider>
      </MemoryRouter>,
    )

    expect(screen.getByLabelText('Welcome splash screen')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Skip/i }))
    expect(screen.queryByLabelText('Welcome splash screen')).not.toBeInTheDocument()
    unmount()

    render(
      <MemoryRouter initialEntries={['/admin/dashboard']}>
        <IntroProvider>
          <IntroSystem />
        </IntroProvider>
      </MemoryRouter>,
    )

    expect(screen.queryByLabelText('Welcome splash screen')).not.toBeInTheDocument()
  })

  it('mounts 3D WebGL splash stage when WebGL is available, falls back on context loss, and index.html has no initial D', () => {
    const html = fs.readFileSync(path.resolve(__dirname, '../../../index.html'), 'utf8')
    expect(html).not.toMatch(/>\s*D\s*<\/div>/)

    const origGetContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = vi.fn((type) => (type === 'webgl2' ? {} : null))
    try {
      render(<WaterRiver3DStage durationMs={10000} />)
      expect(screen.getByTestId('water-river-splash')).toBeInTheDocument()
      expect(screen.getByTestId('r3f-water-canvas')).toBeInTheDocument()

      act(() => {
        mockWebGLCanvasEl.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
      })

      expect(screen.queryByTestId('r3f-water-canvas')).not.toBeInTheDocument()
      expect(screen.getByTestId('water-river-splash').tagName).toBe('CANVAS')
    } finally {
      HTMLCanvasElement.prototype.getContext = origGetContext
    }
  })
})
