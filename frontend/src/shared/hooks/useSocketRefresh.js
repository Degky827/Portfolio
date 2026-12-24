import { useEffect, useRef } from 'react'
import { usePublicSocket } from '../context/PublicSocketContext'

/**
 * Listen for a socket event and call `callback` when it fires.
 * Automatically cleans up the listener on unmount.
 *
 * @param {string} event - Socket event name (e.g. 'content:updated')
 * @param {function} callback - Function to call when event fires
 * @param {object} [filter] - Optional { type: string } to only trigger for specific content type
 */
export function useSocketRefresh(event, callback, filter) {
  const { on, off } = usePublicSocket()
  const filterType = filter?.type

  const callbackRef = useRef(callback)
  useEffect(() => {
    callbackRef.current = callback
  }, [callback])

  useEffect(() => {
    if (!on || !off) return

    const handler = (data) => {
      if (filterType && data?.type && data.type !== filterType) return
      if (typeof callbackRef.current === 'function') {
        callbackRef.current(data)
      }
    }

    const cleanup = on(event, handler)
    const cleanupSync = on('socket:sync', () => {
      if (typeof callbackRef.current === 'function') {
        callbackRef.current({ reason: 'sync' })
      }
    })
    return () => {
      if (typeof cleanup === 'function') {
        cleanup()
      } else {
        off(event, handler)
      }
      if (typeof cleanupSync === 'function') {
        cleanupSync()
      }
    }
  }, [event, filterType, on, off])
}
