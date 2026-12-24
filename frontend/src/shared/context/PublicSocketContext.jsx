import { createContext, useContext, useEffect, useRef, useState, useCallback, useMemo } from 'react'
import { io } from 'socket.io-client'

const PublicSocketContext = createContext(null)

const localHosts = ['localhost', '127.0.0.1', '[::1]']

function getSocketUrl() {
  if (import.meta.env.VITE_SOCKET_URL) {
    return import.meta.env.VITE_SOCKET_URL
  }
  if (import.meta.env.VITE_API_URL) {
    return import.meta.env.VITE_API_URL.replace(/\/api\/?$/, '')
  }
  if (typeof window !== 'undefined' && window.location.hostname && !localHosts.includes(window.location.hostname)) {
    return window.location.origin
  }
  if (typeof window !== 'undefined' && window.location.hostname) {
    return `${window.location.protocol}//${window.location.hostname}:5000`
  }
  return 'http://localhost:5000'
}

const SOCKET_URL = getSocketUrl()

export function PublicSocketProvider({ children }) {
  const socketRef = useRef(null)
  const [connected, setConnected] = useState(false)
  const listenersRef = useRef(new Map())

  useEffect(() => {
    let hasConnectedOnce = false
    let lastHiddenAt = 0

    const emitLocalSync = () => {
      const syncHandlers = listenersRef.current.get('socket:sync')
      if (syncHandlers) {
        for (const handler of syncHandlers) {
          try {
            handler({ reason: 'sync' })
          } catch {
            // ignore listener errors
          }
        }
      }
    }

    const socket = io(SOCKET_URL, {
      withCredentials: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    })

    socket.on('connect', () => {
      setConnected(true)
      if (hasConnectedOnce) {
        emitLocalSync()
      }
      hasConnectedOnce = true
    })
    socket.on('disconnect', () => setConnected(false))
    socket.on('connect_error', () => {})

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        lastHiddenAt = Date.now()
      } else if (document.visibilityState === 'visible' && lastHiddenAt > 0 && Date.now() - lastHiddenAt > 3000) {
        emitLocalSync()
      }
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange)
    }

    socketRef.current = socket
    for (const [event, handlers] of listenersRef.current) {
      if (event !== 'socket:sync') {
        for (const handler of handlers) socket.on(event, handler)
      }
    }

    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange)
      }
      socket.disconnect()
      socketRef.current = null
      setConnected(false)
    }
  }, [])

  const on = useCallback((event, handler) => {
    if (!listenersRef.current.has(event)) {
      listenersRef.current.set(event, new Set())
    }
    listenersRef.current.get(event).add(handler)
    socketRef.current?.on(event, handler)
    return () => {
      socketRef.current?.off(event, handler)
      const handlers = listenersRef.current.get(event)
      handlers?.delete(handler)
      if (handlers?.size === 0) listenersRef.current.delete(event)
    }
  }, [])

  const off = useCallback((event, handler) => {
    socketRef.current?.off(event, handler)
    const handlers = listenersRef.current.get(event)
    handlers?.delete(handler)
    if (handlers?.size === 0) listenersRef.current.delete(event)
  }, [])

  const value = useMemo(() => ({ socket: socketRef.current, connected, on, off }), [connected, on, off])

  return <PublicSocketContext.Provider value={value}>{children}</PublicSocketContext.Provider>
}

export function usePublicSocket() {
  const ctx = useContext(PublicSocketContext)
  if (!ctx) throw new Error('usePublicSocket must be used within PublicSocketProvider')
  return ctx
}
