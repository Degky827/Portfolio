import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import LoginPage from './LoginPage'
import { AuthProvider } from './AuthContext'
import { login, forgotPassword, resetPassword } from '../../shared/services/authService'
import api, { getStoredAccessToken, getStoredRefreshToken } from '../../shared/services/api'

vi.mock('../../shared/services/authService', () => ({
  login: vi.fn(),
  verify2FA: vi.fn(),
  googleAuth: vi.fn(),
  forgotPassword: vi.fn(),
  resetPassword: vi.fn(),
}))

function createMemoryStorage() {
  const store = new Map()
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  }
}

function renderLogin(initialEntry = '/login') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/reset-password" element={<LoginPage />} />
          <Route path="/admin/dashboard" element={<div>Admin Dashboard</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

describe('LoginPage forgot password, reset password, and remember me', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('localStorage', createMemoryStorage())
    vi.stubGlobal('sessionStorage', createMemoryStorage())
  })

  it('remembers email when Remember me is checked and uses sessionStorage when unchecked', async () => {
    login.mockResolvedValue({
      success: true,
      require2FA: false,
      user: { _id: 'u1', email: 'admin@example.com', role: 'super_admin' },
      accessToken: 'access-123',
      refreshToken: 'refresh-123',
    })

    const { container } = renderLogin('/login')

    expect(container.firstChild).toHaveClass('h-dvh', 'overflow-hidden')
    expect(screen.getByTestId('brand-cube-3d')).toHaveClass('login-cube')
    expect(container.querySelector('img[src="/assets/login-lock-bg.jpg"]')).toBeInTheDocument()
    expect(screen.getAllByText('Desalegn Kasaye').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('Build. Innovate. Inspire.').length).toBeGreaterThanOrEqual(1)

    const emailInput = screen.getByPlaceholderText(/Email Address/i)
    const passwordInput = screen.getByPlaceholderText(/^Password$/i)
    const rememberCheckbox = screen.getByLabelText(/Remember me/i)

    expect(rememberCheckbox).toBeChecked()
    fireEvent.change(emailInput, { target: { value: 'admin@example.com' } })
    fireEvent.change(passwordInput, { target: { value: 'StrongPass!123' } })
    fireEvent.click(rememberCheckbox) // uncheck Remember me
    expect(rememberCheckbox).not.toBeChecked()

    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }))

    await waitFor(() => {
      expect(login).toHaveBeenCalledWith('admin@example.com', 'StrongPass!123', false)
    })

    await waitFor(() => {
      expect(getStoredAccessToken()).toBe('access-123')
      expect(getStoredRefreshToken()).toBe('refresh-123')
      expect(sessionStorage.getItem('accessToken')).toBe('access-123')
      expect(localStorage.getItem('accessToken')).toBeNull()
      expect(sessionStorage.getItem('opencode_auth')).toBe('true')
      expect(localStorage.getItem('opencode_auth')).toBeNull()
      expect(localStorage.getItem('rememberedAdminEmail')).toBeNull()
    })
  })

  it('pre-fills remembered email when Remember me was used previously and supports theme switching', async () => {
    localStorage.setItem('rememberedAdminEmail', 'saved@example.com')
    localStorage.setItem('rememberMePref', 'true')

    renderLogin('/login')

    const emailInput = screen.getByPlaceholderText(/Email Address/i)
    expect(emailInput).toHaveValue('saved@example.com')
    expect(screen.getByLabelText(/Remember me/i)).toBeChecked()

    const lightBtn = screen.getByRole('button', { name: /Switch to light mode/i })
    fireEvent.click(lightBtn)
    expect(lightBtn).toHaveAttribute('aria-pressed', 'true')
    expect(localStorage.getItem('admin-theme')).toBe('light')
  })

  it('handles Forgot password submission and shows clear success or error feedback', async () => {
    forgotPassword.mockResolvedValue({
      success: true,
      message: 'If an administrator account exists for that email, a password reset link has been sent.',
    })

    renderLogin('/login')

    fireEvent.click(screen.getByRole('button', { name: /Forgot password\?/i }))
    expect(await screen.findByRole('heading', { name: /Forgot Password/i })).toBeInTheDocument()

    // Invalid email shows error alert
    fireEvent.click(await screen.findByRole('button', { name: /Send Reset Link/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/valid email address/i)
    expect(forgotPassword).not.toHaveBeenCalled()

    // Valid email sends reset request and shows success status
    fireEvent.change(screen.getByLabelText(/Administrator Email/i), {
      target: { value: 'owner@example.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Send Reset Link/i }))

    await waitFor(() => {
      expect(forgotPassword).toHaveBeenCalledWith('owner@example.com')
    })
    expect(await screen.findByRole('status')).toHaveTextContent(/password reset link has been sent/i)
  })

  it('completes password reset from /reset-password?token=... and pre-fills email for login', async () => {
    resetPassword.mockResolvedValue({
      success: true,
      email: 'owner@example.com',
      message: 'Password reset successful! You can now sign in with your new password.',
    })

    renderLogin('/reset-password?token=valid-reset-token-123')

    expect(screen.getByRole('heading', { name: /Create New Password/i })).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/^New Password$/i), {
      target: { value: 'ResetStrong!123' },
    })
    fireEvent.change(screen.getByLabelText(/^Confirm New Password$/i), {
      target: { value: 'ResetStrong!123' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Reset Password/i }))

    await waitFor(() => {
      expect(resetPassword).toHaveBeenCalledWith('valid-reset-token-123', 'ResetStrong!123')
    })

    expect(await screen.findByRole('status')).toHaveTextContent(/Password reset successful/i)
    expect(screen.getByPlaceholderText(/Email Address/i)).toHaveValue('owner@example.com')
  })

  it('renders Continue with Telegram button, shows unauthorized message, and completes cookie login without storing tokens in localStorage/sessionStorage', async () => {
    const firstRender = renderLogin('/login?telegram_error=unauthorized')

    expect(await screen.findByRole('alert')).toHaveTextContent(/Unauthorized Telegram account/i)
    const telegramBtn = screen.getByRole('button', { name: /Continue with Telegram/i })
    expect(telegramBtn).toBeInTheDocument()
    firstRender.unmount()

    // Mock successful cookie verification on callback return (?telegram=success)
    const getSpy = vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        success: true,
        user: { id: 'admin-1', email: 'owner@example.com', role: 'super_admin' },
      },
    })

    renderLogin('/login?telegram=success')

    expect(await screen.findByText('Admin Dashboard')).toBeInTheDocument()
    expect(getSpy).toHaveBeenCalledWith('/auth/me', expect.objectContaining({ timeout: 15000 }))
    expect(localStorage.getItem('accessToken')).toBeNull()
    expect(localStorage.getItem('refreshToken')).toBeNull()
    expect(localStorage.getItem('token')).toBeNull()
    expect(sessionStorage.getItem('accessToken')).toBeNull()
    expect(sessionStorage.getItem('refreshToken')).toBeNull()
    expect(sessionStorage.getItem('token')).toBeNull()
    getSpy.mockRestore()
  })
})
