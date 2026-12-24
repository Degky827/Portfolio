import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'
import MonitorScreen from '../MonitorScreen'

vi.mock('three', () => {
  class CanvasTexture {
    constructor(canvas) {
      this.image = canvas
      this.needsUpdate = false
    }
    dispose() {}
  }
  class VideoTexture {
    constructor(video) {
      this.image = video
      this.needsUpdate = false
    }
    dispose() {}
  }
  class Color {
    constructor(v) {
      this.value = v
    }
  }
  return {
    CanvasTexture,
    VideoTexture,
    Color,
    LinearFilter: 1006,
    SRGBColorSpace: 'srgb',
  }
})

const mockInvalidate = vi.fn()
const mockThreeState = { gl: {}, invalidate: mockInvalidate }

vi.mock('@react-three/fiber', () => ({
  useFrame: vi.fn(),
  useThree: (selector) => (selector ? selector(mockThreeState) : mockThreeState),
}))

vi.mock('../../../../shared/services/api', () => ({
  getMediaUrl: (url) => {
    if (!url) return ''
    if (url.startsWith('/uploads/')) return `https://api.example.com${url}`
    return url
  },
  getOptimizedVideoUrl: (url) => {
    if (!url) return ''
    if (url.startsWith('/uploads/')) return `https://api.example.com${url}`
    return url
  },
}))

const mockCtx = {
  fillStyle: '',
  strokeStyle: '',
  lineWidth: 1,
  font: '',
  textAlign: 'left',
  shadowColor: '',
  shadowBlur: 0,
  clearRect: vi.fn(),
  fillRect: vi.fn(),
  strokeRect: vi.fn(),
  fillText: vi.fn(),
  measureText: () => ({ width: 50 }),
  beginPath: vi.fn(),
  closePath: vi.fn(),
  moveTo: vi.fn(),
  lineTo: vi.fn(),
  arc: vi.fn(),
  arcTo: vi.fn(),
  rect: vi.fn(),
  ellipse: vi.fn(),
  fill: vi.fn(),
  stroke: vi.fn(),
  clip: vi.fn(),
  save: vi.fn(),
  restore: vi.fn(),
  translate: vi.fn(),
  rotate: vi.fn(),
  scale: vi.fn(),
  setTransform: vi.fn(),
  drawImage: vi.fn(),
  createRadialGradient: () => ({ addColorStop: vi.fn() }),
  createLinearGradient: () => ({ addColorStop: vi.fn() }),
}

describe('MonitorScreen', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(mockCtx)
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  })

  it.each([
    ['code', { mode: 'code', code: 'const x = 1', codeLanguage: 'javascript' }],
    ['text', { mode: 'text', textTitle: 'Terminal', textContent: '<p>Hello World</p>' }],
    ['image', { mode: 'image', imageUrl: '/uploads/screen.png' }],
    ['video', { mode: 'video', videoUrl: '/uploads/demo.mp4' }],
    ['soon', { mode: 'soon', soonTitle: 'Launching', soonMessage: 'Stay tuned' }],
    ['dashboard', { mode: 'dashboard' }],
  ])('renders a screen content mesh for %s mode', (_label, monitorConfig) => {
    const { container } = render(
      <MonitorScreen mode={monitorConfig.mode} monitorConfig={monitorConfig} />,
    )
    const meshes = container.querySelectorAll('mesh')
    expect(meshes.length).toBeGreaterThanOrEqual(2)
  })
})
