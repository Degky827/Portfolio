import { createContext, useContext, useState, useCallback, useMemo, useRef, useEffect } from 'react'

const AdminContext = createContext(null)

export function AdminProvider({ children }) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [activeAIFormMeta, setActiveAIFormMeta] = useState(null)
  const [pendingAIFill, setPendingAIFill] = useState(null)
  const activeAIFormRef = useRef(null)

  const toggleMobile = useCallback(() => setMobileOpen((prev) => !prev), [])
  const closeMobile = useCallback(() => setMobileOpen(false), [])
  const toggleCollapsed = useCallback(() => setCollapsed((prev) => !prev), [])

  const registerAIForm = useCallback((config) => {
    activeAIFormRef.current = config
    setActiveAIFormMeta(
      config
        ? {
            featureType: config.featureType,
            label: config.label || config.featureType,
          }
        : null,
    )

    return () => {
      if (activeAIFormRef.current === config) {
        activeAIFormRef.current = null
        setActiveAIFormMeta(null)
      }
    }
  }, [])

  const applyAIFormFill = useCallback((fields, attachmentInfo = null) => {
    const active = activeAIFormRef.current
    if (!active || typeof active.onApplyFields !== 'function') {
      return false
    }
    if (attachmentInfo?.url && typeof active.onFileUploaded === 'function') {
      active.onFileUploaded(attachmentInfo.url, attachmentInfo.file, attachmentInfo)
    }
    active.onApplyFields(fields, attachmentInfo)
    return true
  }, [])

  const getActiveAIFormValues = useCallback(() => {
    const active = activeAIFormRef.current
    if (active && typeof active.getCurrentValues === 'function') {
      return active.getCurrentValues() || {}
    }
    return {}
  }, [])

  const queuePendingAIFill = useCallback((payload) => {
    setPendingAIFill(payload)
  }, [])

  const consumePendingAIFill = useCallback(
    (featureType) => {
      if (!pendingAIFill) return null
      if (featureType && pendingAIFill.featureType !== featureType) return null
      const match = pendingAIFill
      setPendingAIFill(null)
      return match
    },
    [pendingAIFill],
  )

  const value = useMemo(
    () => ({
      mobileOpen,
      collapsed,
      toggleMobile,
      closeMobile,
      toggleCollapsed,
      activeAIFormMeta,
      registerAIForm,
      applyAIFormFill,
      getActiveAIFormValues,
      pendingAIFill,
      queuePendingAIFill,
      consumePendingAIFill,
    }),
    [
      mobileOpen,
      collapsed,
      toggleMobile,
      closeMobile,
      toggleCollapsed,
      activeAIFormMeta,
      registerAIForm,
      applyAIFormFill,
      getActiveAIFormValues,
      pendingAIFill,
      queuePendingAIFill,
      consumePendingAIFill,
    ],
  )

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>
}

export function useAdmin() {
  const ctx = useContext(AdminContext)
  if (!ctx) throw new Error('useAdmin must be used within AdminProvider')
  return ctx
}

/**
 * Registers an admin form page or modal with the global AI File Scanner so uploading a file
 * anywhere on the page automatically opens/fills the active form.
 */
export function useAdminAIForm({ featureType, label, getCurrentValues, onApplyFields, onFileUploaded }) {
  const { registerAIForm, pendingAIFill, consumePendingAIFill } = useAdmin()
  const handlersRef = useRef({ getCurrentValues, onApplyFields, onFileUploaded })
  handlersRef.current = { getCurrentValues, onApplyFields, onFileUploaded }

  useEffect(() => {
    return registerAIForm({
      featureType,
      label,
      getCurrentValues: () => handlersRef.current.getCurrentValues?.() || {},
      onApplyFields: (fields, info) => handlersRef.current.onApplyFields?.(fields, info),
      onFileUploaded: (url, file, info) => handlersRef.current.onFileUploaded?.(url, file, info),
    })
  }, [featureType, label, registerAIForm])

  useEffect(() => {
    if (!pendingAIFill || pendingAIFill.featureType !== featureType) return
    const queued = consumePendingAIFill(featureType)
    if (queued?.fields) {
      if (queued.attachmentInfo?.url && handlersRef.current.onFileUploaded) {
        handlersRef.current.onFileUploaded(
          queued.attachmentInfo.url,
          queued.attachmentInfo.file,
          queued.attachmentInfo,
        )
      }
      handlersRef.current.onApplyFields?.(queued.fields, queued.attachmentInfo)
    }
  }, [featureType, pendingAIFill, consumePendingAIFill])
}
