import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Link, Routes, Route } from 'react-router-dom'
import ErrorBoundary, { PageErrorBoundary } from '../ErrorBoundary'

function ThrowingComponent() {
  throw new Error('Test error')
}

function SafeComponent() {
  return <div>Safe content</div>
}

describe('ErrorBoundary', () => {
  it('renders children when no error', () => {
    render(
      <ErrorBoundary>
        <SafeComponent />
      </ErrorBoundary>
    )

    expect(screen.getByText('Safe content')).toBeInTheDocument()
  })

  it('renders error UI when child throws', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    render(
      <ErrorBoundary>
        <ThrowingComponent />
      </ErrorBoundary>
    )

    expect(screen.getByText('Something went wrong')).toBeInTheDocument()
    expect(screen.getByText('Test error')).toBeInTheDocument()
    expect(screen.getByText('Reload')).toBeInTheDocument()

    consoleSpy.mockRestore()
  })

  it('renders fallback message when error has no message', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    function ThrowingNoMessage() {
      throw new Error()
    }

    render(
      <ErrorBoundary>
        <ThrowingNoMessage />
      </ErrorBoundary>
    )

    expect(screen.getByText(/An unexpected error occurred/)).toBeInTheDocument()

    consoleSpy.mockRestore()
  })

  it('calls reload on button click', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const onReload = vi.fn()

    render(
      <ErrorBoundary onReload={onReload}>
        <ThrowingComponent />
      </ErrorBoundary>
    )

    fireEvent.click(screen.getByText('Reload'))

    expect(onReload).toHaveBeenCalled()

    consoleSpy.mockRestore()
  })

  it('shows the affected page and keeps other routes available', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    render(
      <MemoryRouter initialEntries={['/home']}>
        <Link to="/about">Open About</Link>
        <Routes>
          <Route path="/home" element={
            <PageErrorBoundary pageName="Home">
              <ThrowingComponent />
            </PageErrorBoundary>
          } />
          <Route path="/about" element={
            <PageErrorBoundary pageName="About">
              <SafeComponent />
            </PageErrorBoundary>
          } />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('Home page is unavailable')).toBeInTheDocument()
    expect(screen.getByText(/other pages/)).toBeInTheDocument()

    fireEvent.click(screen.getByText('Open About'))

    expect(screen.getByText('Safe content')).toBeInTheDocument()
    expect(screen.queryByText('Home page is unavailable')).not.toBeInTheDocument()

    consoleSpy.mockRestore()
  })
})
