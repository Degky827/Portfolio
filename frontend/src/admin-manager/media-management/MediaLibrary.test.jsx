import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import MediaLibrary from './MediaLibrary'
import { getMedia, bulkDeleteMedia, deleteMedia } from '../../shared/services/mediaService'

vi.mock('../../shared/services/mediaService', () => ({
  getMedia: vi.fn(),
  uploadMedia: vi.fn(),
  deleteMedia: vi.fn(),
  bulkDeleteMedia: vi.fn(),
  updateMedia: vi.fn(),
}))

const sampleMedia = [
  {
    _id: '507f1f77bcf86cd799439011',
    originalName: 'hero-banner.png',
    url: 'https://cdn.example.com/hero-banner.png',
    fileType: 'image',
    mimeType: 'image/png',
    fileSize: 20480,
    createdAt: '2026-01-10T00:00:00Z',
  },
  {
    _id: '507f1f77bcf86cd799439012',
    originalName: 'resume-cv.pdf',
    url: 'https://cdn.example.com/resume-cv.pdf',
    fileType: 'document',
    mimeType: 'application/pdf',
    fileSize: 51200,
    createdAt: '2026-01-11T00:00:00Z',
  },
  {
    _id: '507f1f77bcf86cd799439013',
    originalName: 'avatar.jpg',
    url: 'https://cdn.example.com/avatar.jpg',
    fileType: 'image',
    mimeType: 'image/jpeg',
    fileSize: 10240,
    createdAt: '2026-01-12T00:00:00Z',
  },
]

describe('MediaLibrary multi-file selection and bulk delete', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getMedia.mockResolvedValue({
      success: true,
      totalCount: sampleMedia.length,
      media: sampleMedia,
      pagination: { totalPages: 1 },
    })
    bulkDeleteMedia.mockResolvedValue({
      success: true,
      deletedCount: 2,
      deletedIds: [sampleMedia[0]._id, sampleMedia[1]._id],
      failedCount: 0,
      failedIds: [],
      message: '2 file(s) deleted successfully.',
    })
    deleteMedia.mockResolvedValue({ success: true })
  })

  it('allows selecting multiple files in grid view and deleting them via bulk delete', async () => {
    render(<MediaLibrary />)

    expect(await screen.findByText('hero-banner.png')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Select hero-banner.png'))
    fireEvent.click(screen.getByLabelText('Select resume-cv.pdf'))

    expect(screen.getByText('2 selected')).toBeInTheDocument()
    const bulkBtn = screen.getByRole('button', { name: /Delete Selected \(2\)/i })
    fireEvent.click(bulkBtn)

    expect(await screen.findByText(/Are you sure you want to delete 2 selected file\(s\)\?/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Delete Selected Files' }))

    await waitFor(() => {
      expect(bulkDeleteMedia).toHaveBeenCalledWith([
        sampleMedia[0]._id,
        sampleMedia[1]._id,
      ])
    })

    expect(await screen.findByText(/2 file\(s\) deleted successfully\./i)).toBeInTheDocument()
  })

  it('supports selecting all files on the page and deleting them together', async () => {
    bulkDeleteMedia.mockResolvedValueOnce({
      success: true,
      deletedCount: 3,
      deletedIds: sampleMedia.map((m) => m._id),
      failedCount: 0,
      failedIds: [],
      message: '3 file(s) deleted successfully.',
    })

    render(<MediaLibrary />)
    expect(await screen.findByText('avatar.jpg')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Select all files'))
    expect(screen.getByText('3 selected')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Delete Selected \(3\)/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Selected Files' }))

    await waitFor(() => {
      expect(bulkDeleteMedia).toHaveBeenCalledWith(sampleMedia.map((m) => m._id))
    })
  })
})
