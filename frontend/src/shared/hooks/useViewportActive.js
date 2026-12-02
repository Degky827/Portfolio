import { useEffect, useRef, useState } from 'react'

/**
 * Tracks whether a container is near/within the viewport so offscreen 3D canvases
 * can pause their render loop and keep mobile scrolling smooth.
 */
export function useViewportActive(rootMargin = '220px 0px') {
  const ref = useRef(null)
  const [isActive, setIsActive] = useState(
    () => typeof IntersectionObserver === 'undefined',
  )

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      setIsActive(true)
      return undefined
    }
    const el = ref.current
    if (!el) return undefined

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (entry) {
          setIsActive(entry.isIntersecting)
        }
      },
      { rootMargin },
    )

    observer.observe(el)
    return () => observer.disconnect()
  }, [rootMargin])

  return [ref, isActive]
}
