import { createContext, useContext, useEffect, useRef, useState, useCallback, useMemo } from 'react'
import { io } from 'socket.io-client'
import { useAuth } from '../../admin-manager/authentication/AuthContext'
import { getStoredAccessToken } from '../services/api'

const SocketContext = createContext(null)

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

export function SocketProvider({ children }) {
  const { isAuthenticated } = useAuth()
  const socketRef = useRef(null)
  const [connected, setConnected] = useState(false)
  const listenersRef = useRef(new Map())

  useEffect(() => {
    if (!isAuthenticated) {
      if (socketRef.current) {
        socketRef.current.disconnect()
        socketRef.current = null
        setConnected(false)
      }
      return
    }

    const socket = io(SOCKET_URL, {
      withCredentials: true,
      auth: (cb) => cb({ token: getStoredAccessToken() }),
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
    })

    socket.on('connect', () => setConnected(true))
    socket.on('disconnect', () => setConnected(false))
    socket.on('connect_error', (err) => console.warn('[socket] Connection error:', err.message))

    socketRef.current = socket
    for (const [event, handlers] of listenersRef.current) {
      for (const handler of handlers) socket.on(event, handler)
    }

    return () => {
      socket.disconnect()
      socketRef.current = null
      setConnected(false)
    }
  }, [isAuthenticated])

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

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>
}

export function useSocket() {
  const ctx = useContext(SocketContext)
  if (!ctx) throw new Error('useSocket must be used within SocketProvider')
  return ctx
}
