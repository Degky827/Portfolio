import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import FooterContent from './FooterContent'
import ContactContent from '../contact-management/ContactContent'
import Footer from '../../public-portfolio/layout/Footer'
import { subscribeNewsletter, sendNewsletterBroadcast } from '../../shared/services/footerService'

vi.mock('../../shared/services/footerService', () => ({
  getFooterContent: vi.fn().mockResolvedValue({ content: {} }),
  updateFooterContent: vi.fn().mockResolvedValue({}),
  subscribeNewsletter: vi.fn().mockResolvedValue({ success: true, message: 'Thank you for subscribing!' }),
  getNewsletterSubscribers: vi.fn().mockResolvedValue({
    subscribers: [{ _id: 'sub-1', email: 'fan@example.com', status: 'active', subscribedAt: '2026-01-01T00:00:00Z' }],
    counts: { total: 1, active: 1, unsubscribed: 0 },
  }),
  deleteNewsletterSubscriber: vi.fn().mockResolvedValue({ success: true }),
  sendNewsletterBroadcast: vi.fn().mockResolvedValue({ success: true, message: 'Update sent to 1 of 1 active subscriber(s).' }),
}))

vi.mock('../../shared/services/navigationService', () => ({
  getNavbarSettings: vi.fn().mockResolvedValue({ settings: {} }),
}))

vi.mock('../../shared/context/SiteSettingsContext', () => ({
  useSiteSettings: () => ({ settings: {} }),
}))

vi.mock('../../shared/services/contactService', () => ({
  getContactContent: vi.fn().mockResolvedValue({ content: {} }),
  updateContactContent: vi.fn().mockResolvedValue({}),
}))

vi.mock('../../shared/hooks/useSocketRefresh', () => ({
  useSocketRefresh: vi.fn(),
}))

vi.mock('../shared/RichTextarea', () => ({
  default: ({ value, onChange }) => (
    <textarea value={value} onChange={(event) => onChange(event.target.value)} />
  ),
}))

describe('Footer and Contact management', () => {
  it.each([
    ['Footer management', FooterContent],
    ['Contact management', ContactContent],
  ])('%s does not expose a separate logo uploader', async (_name, Component) => {
    const { container } = render(<Component />)

    expect(await screen.findByRole('heading', { name: 'Footer & Contact Hub' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Brand & Footer Story/ }))

    expect(screen.getByText('Brand Presentation')).toBeInTheDocument()
    expect(screen.queryByText(/Footer Logo/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Upload Logo/i)).not.toBeInTheDocument()
    expect(container.querySelector('input[type="file"]')).toBeNull()
  })

  it('submits visitor email to newsletter API in public Footer', async () => {
    render(
      <MemoryRouter>
        <Footer />
      </MemoryRouter>,
    )

    const emailInput = screen.getByLabelText('Newsletter email address')
    fireEvent.change(emailInput, { target: { value: 'reader@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: /Subscribe to newsletter/i }))

    await waitFor(() => {
      expect(subscribeNewsletter).toHaveBeenCalledWith('reader@example.com', 'footer')
    })
    expect(await screen.findByText(/Thank you for subscribing!/i)).toBeInTheDocument()
  })

  it('shows subscribers and sends broadcast updates in FooterContent Newsletter tab', async () => {
    render(<FooterContent />)

    expect(await screen.findByRole('heading', { name: 'Footer & Contact Hub' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Newsletter/i }))

    expect(await screen.findByText('fan@example.com')).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText(/Launched a New Full-Stack Project/i), {
      target: { value: 'New Release' },
    })
    fireEvent.change(screen.getByPlaceholderText(/Share what's new in your portfolio/i), {
      target: { value: 'Check out my new project!' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Send Update to Subscribers/i }))

    await waitFor(() => {
      expect(sendNewsletterBroadcast).toHaveBeenCalledWith({
        subject: 'New Release',
        message: 'Check out my new project!',
      })
    })
  })
})
