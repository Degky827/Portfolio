import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import Logo from '../Logo'

vi.mock('../../services/api', () => ({
  getMediaUrl: (url) => url,
}))

describe('Logo', () => {
  it('recovers from a broken image and returns to the default after deletion', () => {
    const { rerender } = render(
      <Logo settings={{ logoImage: '/broken-logo.png', logoText: 'Brand logo' }} showText={false} linkTo={null} />,
    )

    fireEvent.error(screen.getByRole('img'))
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByText('</>')).toBeInTheDocument()

    rerender(
      <Logo settings={{ logoImage: '/new-logo.png', logoText: 'Brand logo' }} showText={false} linkTo={null} />,
    )

    expect(screen.getByRole('img')).toHaveAttribute('src', '/new-logo.png')

    rerender(<Logo settings={{ logoImage: '' }} showText={false} linkTo={null} />)

    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByText('</>')).toBeInTheDocument()
  })
})
