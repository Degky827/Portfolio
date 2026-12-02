import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import CVManagement from './CVManagement'
import CVProjects from '../../public-portfolio/pages/cv/components/CVProjects'
import { getCVContent, aiSyncCV } from '../../shared/services/cvService'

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

vi.mock('../../shared/services/cvService', () => ({
  getCVContent: vi.fn(),
  updateCVContent: vi.fn(),
  aiSyncCV: vi.fn(),
}))

vi.mock('../../shared/context/SocketContext', () => ({
  useSocket: () => ({ on: vi.fn(() => () => {}) }),
}))

describe('CV AI auto-sync and project activity rendering', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders project names, plain-text descriptions, and activity highlights in CVProjects', () => {
    render(
      <CVProjects
        projects={[
          {
            name: 'Menged Transit',
            description: '<p>Real-time transit dispatch platform.</p>',
            highlights: ['Implemented live GPS tracking', 'Integrated payment webhooks'],
            technologies: ['Flutter', 'Node.js'],
            featured: true,
          },
        ]}
      />,
    )

    expect(screen.getByText('Menged Transit')).toBeInTheDocument()
    expect(screen.getByText('Real-time transit dispatch platform.')).toBeInTheDocument()
    expect(screen.getByText('Implemented live GPS tracking')).toBeInTheDocument()
    expect(screen.getByText('Integrated payment webhooks')).toBeInTheDocument()
  })

  it('triggers AI portfolio analysis and updates CV preview in CVManagement', async () => {
    getCVContent.mockResolvedValue({
      success: true,
      content: {
        personal: { name: 'Desalegn Kasaye', title: 'Full-Stack Developer', email: 'test@example.com' },
        summary: 'Initial summary',
        skills: { frontend: ['React'], backend: [], mobile: [], databases: [], devops: [] },
        experience: [],
        projects: [],
        education: [],
        certifications: [],
        achievements: [],
        languages: [],
        aiMetadata: {
          source: 'smart-analyzer',
          summaryNote: 'Initial sync complete.',
          recommendations: ['Add a live project to showcase your skills.'],
        },
      },
    })

    aiSyncCV.mockResolvedValue({
      success: true,
      message: 'Analyzed 1 project(s) and updated CV.',
      content: {
        personal: { name: 'Desalegn Kasaye', title: 'Full-Stack Developer', email: 'test@example.com' },
        summary: 'Updated AI summary',
        skills: { frontend: ['React'], backend: ['Node.js'], mobile: [], databases: [], devops: [] },
        experience: [],
        projects: [
          {
            name: 'AI Portfolio Project',
            description: 'Built an intelligent CMS.',
            highlights: ['Implemented automated CV synchronization'],
            technologies: ['React', 'Node.js'],
          },
        ],
        education: [],
        certifications: [],
        achievements: [],
        languages: [],
        aiMetadata: {
          source: 'smart-analyzer',
          summaryNote: 'Analyzed 1 project(s) and updated CV.',
          recommendations: ['CV is up to date.'],
        },
      },
    })

    render(<CVManagement />)

    const syncButton = await screen.findByRole('button', { name: /AI Analyze & Update CV/i })
    fireEvent.click(syncButton)

    await waitFor(() => {
      expect(aiSyncCV).toHaveBeenCalledTimes(1)
    })
    expect(await screen.findByText('AI Portfolio Project')).toBeInTheDocument()
    expect(screen.getByText('Implemented automated CV synchronization')).toBeInTheDocument()
  })
})
