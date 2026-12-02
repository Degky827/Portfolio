import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import NavigationManagement from './NavigationManagement'
import {
  getNavigation,
  getNavbarSettings,
  resetNavbarColors,
  updateNavbarSettings,
} from '../../shared/services/navigationService'

vi.mock('framer-motion', async () => {
  const React = await import('react')
  const createMotionComponent = (tag) =>
    React.forwardRef(({ initial, animate, exit, transition, whileHover, whileTap, layout, ...props }, ref) =>
      React.createElement(tag, { ...props, ref })
    )
  return {
    motion: {
      div: createMotionComponent('div'),
    },
    AnimatePresence: ({ children }) => children,
  }
})

vi.mock('../authentication/AuthContext', () => ({
  useAuth: () => ({ setUserData: vi.fn(), user: { name: 'Admin' } }),
}))

vi.mock('../../shared/context/SiteSettingsContext', () => ({
  useSiteSettings: () => ({ refreshSettings: vi.fn(), settings: {} }),
}))

vi.mock('../../shared/services/navigationService', () => ({
  getNavigation: vi.fn(),
  createNavigation: vi.fn(),
  updateNavigation: vi.fn(),
  deleteNavigation: vi.fn(),
  reorderNavigation: vi.fn(),
  getNavbarSettings: vi.fn(),
  updateNavbarSettings: vi.fn(),
  resetNavbarColors: vi.fn(),
}))

vi.mock('../../shared/services/siteSettingsService', () => ({
  updateSiteSettings: vi.fn().mockResolvedValue({ success: true }),
}))

describe('NavigationManagement color & default controls', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getNavigation.mockResolvedValue({
      items: [{ _id: '1', title: 'Home', url: '/', sectionId: 'home', visible: true, order: 0 }],
    })
    getNavbarSettings.mockResolvedValue({
      settings: {
        useDefaultColors: true,
        bgColor: '#ffffff',
        textColor: '#1f2937',
        hoverColor: '#6C2BFF',
        activeLinkColor: '#6C2BFF',
        drawerBgColor: '#ffffff',
        lightTheme: { bgColor: '#ffffff', textColor: '#1f2937', hoverColor: '#6C2BFF' },
        darkTheme: { bgColor: '#0f172a', textColor: '#e2e8f0', hoverColor: '#8B5CF6' },
      },
    })
  })

  it('exposes background color, text color, and Reset to Default in Appearance & Layout tab', async () => {
    resetNavbarColors.mockResolvedValue({
      success: true,
      settings: {
        useDefaultColors: true,
        bgColor: '#ffffff',
        textColor: '#1f2937',
        hoverColor: '#6C2BFF',
        activeLinkColor: '#6C2BFF',
        drawerBgColor: '#ffffff',
        lightTheme: { bgColor: '#ffffff', textColor: '#1f2937', hoverColor: '#6C2BFF' },
        darkTheme: { bgColor: '#0f172a', textColor: '#e2e8f0', hoverColor: '#8B5CF6' },
      },
    })
    updateNavbarSettings.mockResolvedValue({ success: true })

    render(<NavigationManagement />)

    const appearanceTab = await screen.findByRole('button', { name: /Appearance & Layout/i })
    fireEvent.click(appearanceTab)

    expect(screen.getByLabelText('Background Color hex')).toHaveValue('#ffffff')
    expect(screen.getByLabelText('Text Color hex')).toHaveValue('#1f2937')
    expect(screen.getByLabelText('Dark Background Color hex')).toHaveValue('#0f172a')
    expect(screen.getByLabelText('Dark Text Color hex')).toHaveValue('#e2e8f0')

    fireEvent.change(screen.getByLabelText('Background Color hex'), { target: { value: '#112233' } })
    expect(screen.getByLabelText('Background Color hex')).toHaveValue('#112233')

    fireEvent.click(screen.getByRole('button', { name: /Reset to Default/i }))

    await waitFor(() => {
      expect(resetNavbarColors).toHaveBeenCalledTimes(1)
    })
    expect(screen.getByLabelText('Background Color hex')).toHaveValue('#ffffff')
  })
})
