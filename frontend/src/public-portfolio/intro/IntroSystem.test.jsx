import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import IntroSystem from './IntroSystem'
import { IntroProvider } from './IntroContext'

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

vi.mock('../../shared/context/SiteSettingsContext', () => ({
  useSiteSettings: () => ({
    settings: {
      brandName: 'Desalegn Kasaye',
      professionalBadge: 'Full-Stack Developer',
    },
  }),
}))

describe('IntroSystem splash screen', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the splash immediately on home route and transitions directly to the main page', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <IntroProvider>
          <IntroSystem />
          <main data-testid="main-page">Portfolio Main Page</main>
        </IntroProvider>
      </MemoryRouter>,
    )

    expect(screen.getByLabelText('Welcome splash screen')).toBeInTheDocument()
    expect(screen.getByTestId('main-page')).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(1600)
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
})
