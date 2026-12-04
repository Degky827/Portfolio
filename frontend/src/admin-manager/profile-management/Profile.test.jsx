import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import Profile from './Profile'
import { updateMe } from '../../shared/services/userService'

const mockSetUserData = vi.fn()
let mockUser = null

vi.mock('../authentication/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    setUserData: mockSetUserData,
  }),
}))

vi.mock('../../shared/services/userService', () => ({
  updateMe: vi.fn(),
}))

vi.mock('../../shared/services/securityService', () => ({
  getSecuritySettings: vi.fn().mockResolvedValue({
    success: true,
    settings: {
      passwordPolicy: {
        minLength: 8,
        requireUppercase: true,
        requireLowercase: true,
        requireNumbers: true,
        requireSpecialChars: true,
        preventReuseCount: 5,
      },
    },
  }),
}))

describe('Profile password creation for Google-signed-in admin', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUser = {
      _id: 'user-1',
      email: 'admin.google@example.com',
      provider: 'google',
      authMethod: 'google',
      hasPassword: true,
    }
  })

  it('auto-fills the Google email, skips current password for Google sessions, and displays success feedback', async () => {
    updateMe.mockResolvedValue({
      success: true,
      user: { ...mockUser, hasPassword: true },
      message: 'Password saved successfully. You can now sign in with admin.google@example.com and your new password.',
    })

    render(<Profile />)

    const emailInput = await screen.findByLabelText(/Email \(Google Account\)/i)
    expect(emailInput).toHaveValue('admin.google@example.com')
    expect(emailInput).toHaveAttribute('readonly')
    expect(screen.queryByLabelText(/Current Password/i)).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/^New Password$/i), {
      target: { value: 'StrongPass!123' },
    })
    fireEvent.change(screen.getByLabelText(/^Confirm New Password$/i), {
      target: { value: 'StrongPass!123' },
    })

    fireEvent.click(screen.getByRole('button', { name: /Create Password/i }))

    await waitFor(() => {
      expect(updateMe).toHaveBeenCalledWith({ password: 'StrongPass!123' })
    })

    expect(mockSetUserData).toHaveBeenCalledWith(expect.objectContaining({
      email: 'admin.google@example.com',
      hasPassword: true,
    }))
    const statuses = await screen.findAllByRole('status')
    expect(statuses.some((el) => /Success! Password created for admin\.google@example\.com/i.test(el.textContent))).toBe(true)
  })

  it('displays clear fail feedback on validation mismatch and on server error', async () => {
    updateMe.mockRejectedValue({
      response: { data: { message: 'Password cannot be reused from the last 5 password(s).' } },
    })

    render(<Profile />)

    await screen.findByLabelText(/Email \(Google Account\)/i)

    // Validation fail (mismatch)
    fireEvent.change(screen.getByLabelText(/^New Password$/i), {
      target: { value: 'StrongPass!123' },
    })
    fireEvent.change(screen.getByLabelText(/^Confirm New Password$/i), {
      target: { value: 'DifferentPass!123' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Create Password/i }))

    let alerts = await screen.findAllByRole('alert')
    expect(alerts.some((el) => /Passwords do not match/i.test(el.textContent))).toBe(true)
    expect(updateMe).not.toHaveBeenCalled()

    // Server error fail
    fireEvent.change(screen.getByLabelText(/^Confirm New Password$/i), {
      target: { value: 'StrongPass!123' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Create Password/i }))

    await waitFor(() => {
      expect(updateMe).toHaveBeenCalledTimes(1)
    })
    alerts = await screen.findAllByRole('alert')
    expect(alerts.some((el) => /Password cannot be reused/i.test(el.textContent))).toBe(true)
  })

  it('requires current password when signed in via local password', async () => {
    mockUser = {
      _id: 'user-1',
      email: 'admin.google@example.com',
      provider: 'local',
      authMethod: 'password',
      hasPassword: true,
    }

    render(<Profile />)

    expect(await screen.findByLabelText(/^Current Password$/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Change Password/i })).toBeInTheDocument()
  })
})
