import React, { useState, useRef, useCallback } from 'react'
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Highlighter,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Code,
  Link as LinkIcon,
  Eraser,
  Eye,
  Edit3,
} from 'lucide-react'

/**
 * RichTextarea - A Word-style rich text editor component for admin descriptions.
 * Supports:
 * - Bold (Ctrl+B), Italic (Ctrl+I), Underline (Ctrl+U), Strikethrough
 * - Highlight, Heading, Bullet List, Numbered List, Quote, Code, Link
 * - Strip formatting
 * - Live Character & Word counter
 * - Live Preview toggle tab
 */
export default function RichTextarea({
  label,
  value = '',
  onChange,
  placeholder = 'Write description with rich formatting...',
  rows = 4,
  maxLength,
  className = '',
  helperText,
  id,
}) {
  const [activeTab, setActiveTab] = useState('write') // 'write' | 'preview'
  const textareaRef = useRef(null)

  const textValue = typeof value === 'string' ? value : ''

  // Word count & Char count calculation
  const wordsCount = textValue.trim() ? textValue.trim().split(/\s+/).filter(Boolean).length : 0
  const charsCount = textValue.length

  const triggerChange = useCallback((newVal) => {
    if (!onChange) return
    const event = {
      target: { value: newVal, id, name: id },
      value: newVal,
    }
    onChange(event)
  }, [onChange, id])

  const applyFormat = useCallback((openTag, closeTag, defaultText = 'sample text') => {
    const textarea = textareaRef.current
    if (!textarea) return

    const start = textarea.selectionStart ?? 0
    const end = textarea.selectionEnd ?? 0
    const currentVal = textarea.value || ''

    let selected = currentVal.substring(start, end)
    let replacement = ''
    let newCursorStart = start
    let newCursorEnd = end

    if (selected.length > 0) {
      // If user already wrapped with this tag, toggle off (unwrap)
      if (selected.startsWith(openTag) && selected.endsWith(closeTag)) {
        replacement = selected.slice(openTag.length, -closeTag.length)
        newCursorStart = start
        newCursorEnd = start + replacement.length
      } else {
        replacement = `${openTag}${selected}${closeTag}`
        newCursorStart = start
        newCursorEnd = start + replacement.length
      }
    } else {
      replacement = `${openTag}${defaultText}${closeTag}`
      newCursorStart = start + openTag.length
      newCursorEnd = newCursorStart + defaultText.length
    }

    const nextVal = currentVal.substring(0, start) + replacement + currentVal.substring(end)
    triggerChange(nextVal)

    // Preserve focus and selection after update
    setTimeout(() => {
      textarea.focus()
      textarea.setSelectionRange(newCursorStart, newCursorEnd)
    }, 0)
  }, [triggerChange])

  const insertLink = useCallback(() => {
    const url = window.prompt('Enter destination URL (e.g. https://example.com):', 'https://')
    if (!url) return
    const textarea = textareaRef.current
    const start = textarea?.selectionStart ?? 0
    const end = textarea?.selectionEnd ?? 0
    const currentVal = textarea?.value || ''
    const selected = currentVal.substring(start, end) || 'link'
    const replacement = `<a href="${url}" target="_blank" rel="noopener noreferrer">${selected}</a>`
    const nextVal = currentVal.substring(0, start) + replacement + currentVal.substring(end)
    triggerChange(nextVal)
    setTimeout(() => {
      textarea?.focus()
      const newPos = start + replacement.length
      textarea?.setSelectionRange(newPos, newPos)
    }, 0)
  }, [triggerChange])

  const clearFormatting = useCallback(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    const start = textarea.selectionStart ?? 0
    const end = textarea.selectionEnd ?? 0
    const currentVal = textarea.value || ''
    const selected = currentVal.substring(start, end)
    if (!selected) return

    // Strip HTML tags from selected text
    const stripped = selected.replace(/<[^>]*>/g, '')
    const nextVal = currentVal.substring(0, start) + stripped + currentVal.substring(end)
    triggerChange(nextVal)
    setTimeout(() => {
      textarea.focus()
      textarea.setSelectionRange(start, start + stripped.length)
    }, 0)
  }, [triggerChange])

  const handleKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey) {
      if (e.key === 'b' || e.key === 'B') {
        e.preventDefault()
        applyFormat('<b>', '</b>', 'bold text')
      } else if (e.key === 'i' || e.key === 'I') {
        e.preventDefault()
        applyFormat('<i>', '</i>', 'italic text')
      } else if (e.key === 'u' || e.key === 'U') {
        e.preventDefault()
        applyFormat('<u>', '</u>', 'underlined text')
      }
    }
  }

  return (
    <div className={`space-y-1.5 ${className}`}>
      {/* Header with Label and Write / Preview tabs */}
      <div className="flex items-center justify-between">
        {label && (
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            {label}
          </label>
        )}
        <div className="flex items-center space-x-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('write')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
              activeTab === 'write'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Edit3 size={12} />
            <span>Write</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('preview')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
              activeTab === 'preview'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Eye size={12} />
            <span>Preview</span>
          </button>
        </div>
      </div>

      {/* Editor Box */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shadow-xs focus-within:ring-2 focus-within:ring-blue-500/50 focus-within:border-blue-500 transition-all">
        {/* Word-Style Toolbar */}
        <div className="flex flex-wrap items-center gap-1 p-1.5 bg-slate-50/90 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700 select-none">
          <button
            type="button"
            onClick={() => applyFormat('<b>', '</b>', 'bold text')}
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors"
            title="Bold (Ctrl+B)"
          >
            <Bold size={14} className="stroke-[2.5]" />
          </button>
          <button
            type="button"
            onClick={() => applyFormat('<i>', '</i>', 'italic text')}
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors"
            title="Italic (Ctrl+I)"
          >
            <Italic size={14} />
          </button>
          <button
            type="button"
            onClick={() => applyFormat('<u>', '</u>', 'underlined text')}
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors"
            title="Underline (Ctrl+U)"
          >
            <Underline size={14} />
          </button>
          <button
            type="button"
            onClick={() => applyFormat('<s>', '</s>', 'strikethrough text')}
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors"
            title="Strikethrough"
          >
            <Strikethrough size={14} />
          </button>
          <button
            type="button"
            onClick={() => applyFormat('<mark class="px-1 rounded bg-amber-400/20 text-amber-500 dark:text-amber-300">', '</mark>', 'highlighted text')}
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors"
            title="Highlight text"
          >
            <Highlighter size={14} />
          </button>

          <span className="w-px h-4 bg-slate-300 dark:bg-slate-700 mx-0.5" />

          <button
            type="button"
            onClick={() => applyFormat('<h3>', '</h3>', 'Heading')}
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors"
            title="Heading 3"
          >
            <Heading3 size={14} />
          </button>
          <button
            type="button"
            onClick={() => applyFormat('• ', '', 'Bullet item')}
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors"
            title="Bullet point"
          >
            <List size={14} />
          </button>
          <button
            type="button"
            onClick={() => applyFormat('1. ', '', 'Numbered item')}
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors"
            title="Numbered list"
          >
            <ListOrdered size={14} />
          </button>
          <button
            type="button"
            onClick={() => applyFormat('<blockquote class="border-l-2 border-blue-500 pl-3 italic text-slate-400">', '</blockquote>', 'Quote text')}
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors"
            title="Quote block"
          >
            <Quote size={14} />
          </button>
          <button
            type="button"
            onClick={() => applyFormat('<code class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-xs">', '</code>', 'code')}
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors"
            title="Inline Code"
          >
            <Code size={14} />
          </button>
          <button
            type="button"
            onClick={insertLink}
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors"
            title="Insert Link"
          >
            <LinkIcon size={14} />
          </button>

          <span className="w-px h-4 bg-slate-300 dark:bg-slate-700 mx-0.5" />

          <button
            type="button"
            onClick={clearFormatting}
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 hover:text-red-500 transition-colors"
            title="Clear formatting on selection"
          >
            <Eraser size={14} />
          </button>
        </div>

        {/* Input Area or Live Preview */}
        {activeTab === 'write' ? (
          <textarea
            ref={textareaRef}
            id={id}
            rows={rows}
            value={textValue}
            onChange={(e) => triggerChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            maxLength={maxLength}
            className="w-full px-3.5 py-2.5 bg-transparent text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none resize-y leading-relaxed font-sans"
          />
        ) : (
          <div
            className="w-full px-3.5 py-2.5 min-h-[100px] text-sm text-slate-900 dark:text-slate-100 leading-relaxed font-sans prose prose-sm dark:prose-invert max-w-none break-words bg-slate-50/50 dark:bg-slate-900/50"
            dangerouslySetInnerHTML={{
              __html: textValue.trim()
                ? textValue.replace(/\n/g, '<br />')
                : '<span class="text-slate-400 italic">No content to preview yet. Start typing in the Write tab!</span>',
            }}
          />
        )}

        {/* Status / Count Footer */}
        <div className="flex items-center justify-between px-3 py-1.5 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <span>{wordsCount} {wordsCount === 1 ? 'word' : 'words'}</span>
            <span>•</span>
            <span>
              {charsCount} {maxLength ? `/ ${maxLength}` : ''} chars
            </span>
          </div>
          <div className="hidden sm:flex items-center gap-1.5 text-[10px] text-slate-400">
            <span className="font-mono bg-slate-200 dark:bg-slate-700 px-1 rounded">Ctrl+B</span> Bold
            <span className="font-mono bg-slate-200 dark:bg-slate-700 px-1 rounded ml-1">Ctrl+U</span> Underline
            <span className="font-mono bg-slate-200 dark:bg-slate-700 px-1 rounded ml-1">Ctrl+I</span> Italic
          </div>
        </div>
      </div>

      {helperText && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">{helperText}</p>
      )}
    </div>
  )
}
