import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import AdminAIFillBar from './AdminAIFillBar'
import AdminAIGuideWidget from './AdminAIGuideWidget'
import { AdminProvider, useAdminAIForm } from '../context/AdminContext'
import { autofillAdminForm } from '../../shared/services/adminAiService'

vi.mock('../../shared/services/adminAiService', () => ({
  autofillAdminForm: vi.fn(),
  askAdminGuide: vi.fn().mockResolvedValue({ answer: 'Guide tip' }),
}))

vi.mock('../../shared/services/mediaService', () => ({
  uploadMedia: vi.fn().mockResolvedValue({ media: { url: '/uploads/test.txt' } }),
}))

describe('Admin AI file scanner & auto-fill', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('scans an uploaded file in AdminAIFillBar and auto-fills form fields', async () => {
    const onApplyFields = vi.fn()
    autofillAdminForm.mockResolvedValueOnce({
      success: true,
      source: 'smart-fallback',
      scanSummary: { fileName: 'project-spec.md', kind: 'text', extractedChars: 140 },
      fields: {
        title: 'AI Transit Platform',
        category: 'Web App',
        technologies: ['React', 'Node.js'],
      },
    })

    const { container } = render(
      <AdminAIFillBar featureType="project" onApplyFields={onApplyFields} />,
    )

    const fileInput = container.querySelector('input[type="file"]')
    const specFile = new File(['# AI Transit Platform\nReact + Node.js'], 'project-spec.md', {
      type: 'text/markdown',
    })

    fireEvent.change(fileInput, { target: { files: [specFile] } })

    await waitFor(() => {
      expect(autofillAdminForm).toHaveBeenCalledWith(
        expect.objectContaining({
          featureType: 'project',
          file: specFile,
        }),
      )
      expect(onApplyFields).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'AI Transit Platform',
        }),
      )
    })

    expect(screen.getByText(/Scanned project-spec.md/i)).toBeInTheDocument()
  })

  it('floating AI Auto-Fill widget scans uploaded files and populates registered page form', async () => {
    const applySpy = vi.fn()
    autofillAdminForm.mockResolvedValueOnce({
      success: true,
      featureType: 'certificate',
      source: 'smart-fallback',
      scanSummary: { fileName: 'aws-cert.pdf', kind: 'pdf', extractedChars: 96, previewText: 'AWS Certified Architect' },
      fields: {
        title: 'AWS Certified Architect',
        issuer: 'Amazon Web Services',
      },
    })

    function HarnessPage() {
      useAdminAIForm({
        featureType: 'certificate',
        label: 'Certificate Form',
        getCurrentValues: () => ({}),
        onApplyFields: applySpy,
      })
      return <div data-testid="cert-page-form" />
    }

    const { container } = render(
      <MemoryRouter initialEntries={['/admin/certificates']}>
        <AdminProvider>
          <HarnessPage />
          <AdminAIGuideWidget />
        </AdminProvider>
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: /Open AI File Scanner Auto-Fill/i }))

    const fileInput = container.querySelector('input[type="file"]')
    const pdfFile = new File(['%PDF-1.4 fake'], 'aws-cert.pdf', { type: 'application/pdf' })
    fireEvent.change(fileInput, { target: { files: [pdfFile] } })

    await waitFor(() => {
      expect(applySpy).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'AWS Certified Architect',
          issuer: 'Amazon Web Services',
        }),
        expect.objectContaining({ file: pdfFile }),
      )
    })

    expect(screen.getByText(/Auto-filled certificate form!/i)).toBeInTheDocument()
  })
})
