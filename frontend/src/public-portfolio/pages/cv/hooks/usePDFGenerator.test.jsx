import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import usePDFGenerator from './usePDFGenerator'

const mockSave = vi.fn()
const mockText = vi.fn()
const mockAddPage = vi.fn()
const mockSetFont = vi.fn()
const mockSetFontSize = vi.fn()
const mockSplitTextToSize = vi.fn((text) => [text])

vi.mock('html2canvas', () => ({
  default: vi.fn().mockRejectedValue(new Error('Attempting to parse an unsupported color function "oklch"')),
}))

vi.mock('jspdf', () => ({
  jsPDF: function MockJsPDF() {
    this.internal = { pageSize: { getWidth: () => 595, getHeight: () => 842 } }
    this.setFont = mockSetFont
    this.setFontSize = mockSetFontSize
    this.splitTextToSize = mockSplitTextToSize
    this.text = mockText
    this.addPage = mockAddPage
    this.save = mockSave
  },
}))

describe('usePDFGenerator CV PDF export', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('alert', vi.fn())
    vi.stubGlobal('open', vi.fn())
  })

  it('exports CV PDF without opening a popup window and falls back cleanly if html2canvas fails on modern CSS colors', async () => {
    const el = document.createElement('div')
    el.innerHTML = '<h1>Desalegn Kasaye</h1><p>Full-Stack Software Engineer</p>'
    document.body.appendChild(el)

    const { result } = renderHook(() => usePDFGenerator())
    await act(async () => {
      await result.current.generatePDF(el, 'Desalegn_Kasaye_CV')
    })

    expect(window.open).not.toHaveBeenCalled()
    expect(window.alert).not.toHaveBeenCalled()
    expect(mockSave).toHaveBeenCalledWith('Desalegn_Kasaye_CV.pdf')

    document.body.removeChild(el)
  })
})
