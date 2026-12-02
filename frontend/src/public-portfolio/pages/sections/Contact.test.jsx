import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import Contact from './Contact'
import { getContactContent, createMessage } from '../../../shared/services/contactService'

vi.mock('framer-motion', async () => {
  const React = await import('react')
  const createMotionComponent = (tag) => React.forwardRef(({
    initial,
    animate,
    exit,
    transition,
    whileHover,
    whileTap,
    whileInView,
    viewport,
    ...props
  }, ref) => React.createElement(tag, { ...props, ref }))

  return {
    motion: {
      a: createMotionComponent('a'),
      div: createMotionComponent('div'),
    },
    AnimatePresence: ({ children }) => children,
  }
})

vi.mock('../../../shared/services/api', () => ({
  logPortfolioVisit: vi.fn(),
  logPortfolioEngagement: vi.fn(),
}))

vi.mock('../../../shared/services/contactService', () => ({
  getContactContent: vi.fn(),
  createMessage: vi.fn(),
}))

vi.mock('../../../shared/services/settingsService', () => ({
  getSettings: vi.fn().mockResolvedValue({ settings: {} }),
}))

vi.mock('../../../shared/hooks/useSocketRefresh', () => ({
  useSocketRefresh: vi.fn(),
}))

vi.mock('../../../components/contact3d/GeodesicOrbScene3D', () => ({
  default: () => null,
}))

vi.mock('../../components/ui/GuillocheWaves', () => ({
  default: () => null,
}))

const socialLinks = [
  { platform: 'github', url: 'https://github.com/example', active: true, displayOrder: 0 },
  { platform: 'linkedin', url: 'https://linkedin.com/in/example', active: true, displayOrder: 1 },
  { platform: 'telegram', url: 'https://t.me/example', active: true, displayOrder: 2 },
  { platform: 'youtube', url: 'https://youtube.com/@example', active: true, displayOrder: 3 },
  { platform: 'x', url: 'https://x.com/example', active: true, displayOrder: 4 },
  { platform: 'discord', url: 'https://discord.gg/example', active: true, displayOrder: 5 },
  { platform: 'whatsapp', url: 'https://wa.me/123456789', active: true, displayOrder: 6 },
]

describe('Contact section', () => {
  beforeEach(() => {
    getContactContent.mockResolvedValue({ content: { socialLinks } })
  })

  it('does not render a duplicate Follow Me social links block (covered by footer)', async () => {
    render(<Contact />)

    await waitFor(() => {
      expect(getContactContent).toHaveBeenCalled()
    })

    expect(screen.queryByText('Follow Me')).not.toBeInTheDocument()
    for (const social of socialLinks) {
      expect(screen.queryByRole('link', { name: social.platform })).not.toBeInTheDocument()
    }
  })

  it('shows error feedback without auto-redirecting to mailto when createMessage fails', async () => {
    createMessage.mockRejectedValueOnce({
      response: { data: { message: 'Validation failed on server' } },
    })

    render(<Contact />)

    fireEvent.change(screen.getByPlaceholderText('e.g. John Doe'), { target: { value: 'Abebe' } })
    fireEvent.change(screen.getByPlaceholderText('e.g. john@example.com'), { target: { value: 'abebe@example.com' } })
    fireEvent.change(screen.getByPlaceholderText('Write your message here...'), {
      target: { value: 'Hello, great portfolio work!' },
    })
    fireEvent.click(screen.getByRole('button', { name: /send message/i }))

    await waitFor(() => {
      expect(screen.getByText('Validation failed on server')).toBeInTheDocument()
    })
    expect(screen.queryByText(/Opening your email client/i)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Or send directly via email/i })).toBeInTheDocument()
  })

  it('shows success feedback and resets inputs when createMessage succeeds', async () => {
    createMessage.mockResolvedValueOnce({ success: true })

    render(<Contact />)

    const nameInput = screen.getByPlaceholderText('e.g. John Doe')
    fireEvent.change(nameInput, { target: { value: 'Abebe' } })
    fireEvent.change(screen.getByPlaceholderText('e.g. john@example.com'), { target: { value: 'abebe@example.com' } })
    fireEvent.change(screen.getByPlaceholderText('Write your message here...'), {
      target: { value: 'Hello, great portfolio work!' },
    })
    fireEvent.click(screen.getByRole('button', { name: /send message/i }))

    await waitFor(() => {
      expect(screen.getByText(/Message sent successfully!/i)).toBeInTheDocument()
    })
    expect(nameInput).toHaveValue('')
  })
})
