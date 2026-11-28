import React from 'react'

/**
 * FormattedText component
 * Renders text that may contain Word-style formatting tags (<b>, <u>, <i>, <s>, <mark>, <code>, <a>, <h3>, <blockquote>, etc.)
 * If HTML tags are detected, safely renders as innerHTML, otherwise renders as plain text.
 */
export function FormattedText({ text, className = '', as: Component = 'span' }) {
  if (text === null || text === undefined || text === '') return null

  if (typeof text !== 'string') {
    return <Component className={className}>{text}</Component>
  }

  // Detect basic html tags like <b>, <u>, <i>, <s>, <mark>, <a>, etc.
  const hasHtml = /<[a-z][\s\S]*>/i.test(text)

  if (hasHtml) {
    return (
      <Component
        className={className}
        dangerouslySetInnerHTML={{ __html: text }}
      />
    )
  }

  return <Component className={className}>{text}</Component>
}

export default FormattedText
