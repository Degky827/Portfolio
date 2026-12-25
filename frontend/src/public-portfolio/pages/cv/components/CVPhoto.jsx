import { useState, useEffect } from 'react'
import { getMediaUrl } from '../../../../shared/services/api'

const FALLBACK_PHOTO = '/desalegn-editor.jpg'

export default function CVPhoto({ photo, name, title }) {
  const [imgError, setImgError] = useState(false)
  const [fallbackError, setFallbackError] = useState(false)

  useEffect(() => {
    setImgError(false)
    setFallbackError(false)
  }, [photo])

  const initials = (name || '')
    .split(' ')
    .map(w => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)

  const resolvedPhoto = !imgError && photo ? (getMediaUrl(photo) || photo) : (!fallbackError ? FALLBACK_PHOTO : '')

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden ring-4 ring-white/25 dark:ring-white/15 shadow-xl bg-slate-800">
        {resolvedPhoto ? (
          <img
            src={resolvedPhoto}
            alt={`${name || 'Profile'} — ${title || 'CV'}`}
            className="w-full h-full object-cover object-top"
            loading="eager"
            onError={() => {
              if (!imgError && photo) {
                setImgError(true)
              } else {
                setFallbackError(true)
              }
            }}
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-primary/80 to-primary flex items-center justify-center">
            <span className="text-3xl font-bold text-white">{initials || 'DK'}</span>
          </div>
        )}
      </div>
    </div>
  )
}
