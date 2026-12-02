import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import FooterContent from './FooterContent'
import ContactContent from '../contact-management/ContactContent'

vi.mock('../../shared/services/footerService', () => ({
  getFooterContent: vi.fn().mockResolvedValue({ content: {} }),
  updateFooterContent: vi.fn().mockResolvedValue({}),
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
})
