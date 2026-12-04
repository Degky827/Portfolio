import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import MediaPicker from './MediaPicker'
import { getMedia, uploadMedia } from '../../shared/services/mediaService'

vi.mock('../../shared/services/mediaService', () => ({
  getMedia: vi.fn(),
  uploadMedia: vi.fn(),
}))

const sampleMedia = [
  {
    _id: 'm-img',
    originalName: 'portrait.jpg',
    url: 'https://cdn.example.com/portrait.jpg',
    fileType: 'image',
    mimeType: 'image/jpeg',
  },
  {
    _id: 'm-doc',
    originalName: 'certificate.pdf',
    url: 'https://cdn.example.com/certificate.pdf',
    fileType: 'document',
    mimeType: 'application/pdf',
  },
]

describe('MediaPicker shared dual-source upload and library selection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getMedia.mockResolvedValue({ success: true, media: sampleMedia })
    uploadMedia.mockResolvedValue({
      success: true,
      media: {
        _id: 'm-new',
        originalName: 'uploaded.png',
        url: 'https://cdn.example.com/uploaded.png',
        fileType: 'image',
      },
    })
  })

  it('supports filtering all media types and selecting an item from the Media Library', async () => {
    const onSelect = vi.fn()
    const onClose = vi.fn()

    render(
      <MediaPicker
        open
        fileType=""
        folder="certificates"
        title="Select Certificate File"
        onSelect={onSelect}
        onClose={onClose}
      />,
    )

    expect(await screen.findByText('certificate.pdf')).toBeInTheDocument()
    fireEvent.click(screen.getByTitle('certificate.pdf'))
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))

    expect(onSelect).toHaveBeenCalledWith('https://cdn.example.com/certificate.pdf', sampleMedia[1])
    expect(onClose).toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Docs' }))
    await waitFor(() => {
      expect(getMedia).toHaveBeenCalledWith(expect.objectContaining({ fileType: 'document' }))
    })
  })

  it('allows uploading a new file directly from device inside MediaPicker', async () => {
    const onSelect = vi.fn()
    const onClose = vi.fn()

    const { container } = render(
      <MediaPicker
        open
        fileType="image"
        folder="projects"
        onSelect={onSelect}
        onClose={onClose}
      />,
    )

    await screen.findByText('Select Media')
    const input = container.querySelector('input[type="file"]')
    const file = new File(['png-bytes'], 'device-photo.png', { type: 'image/png' })
    fireEvent.change(input, { target: { files: [file] } })

    await waitFor(() => {
      expect(uploadMedia).toHaveBeenCalled()
      expect(onSelect).toHaveBeenCalledWith(
        'https://cdn.example.com/uploaded.png',
        expect.objectContaining({ _id: 'm-new' }),
      )
      expect(onClose).toHaveBeenCalled()
    })
  })
})
