import { Suspense, useState, useCallback, useEffect } from 'react'
import { Canvas } from '@react-three/fiber'
import { ZoomIn, ZoomOut, RotateCcw, Play, Pause } from 'lucide-react'
import EcosystemScene3D from './EcosystemScene3D'
import EcosystemStageOverlay from './EcosystemStageOverlay'
import TechDetailModal from './TechDetailModal'
import { useDarkModeScene, useIsMobile } from '../../../shared/hooks/useSceneHooks'
import { useViewportActive } from '../../../shared/hooks/useViewportActive'
import { getSiteSettings } from '../../../shared/services/siteSettingsService'
import { useSocketRefresh } from '../../../shared/hooks/useSocketRefresh'
import WebGLErrorBoundary from '../../../shared/components/WebGLErrorBoundary'

export default function EcosystemInteractiveView({ defaultViewMode }) {
  const darkMode = useDarkModeScene()
  const isMobile = useIsMobile()
  const [viewportRef, isViewportActive] = useViewportActive('240px 0px')
  const [viewMode, setViewMode] = useState(defaultViewMode || '3d') // '3d' | 'balanced'
  const [zoomMultiplier, setZoomMultiplier] = useState(1.0)
  const [tourPaused, setTourPaused] = useState(false)
  const [resetSignal, setResetSignal] = useState(0)
  const [selectedTechId, setSelectedTechId] = useState(null)

  const syncSkillsMode = useCallback(() => {
    if (defaultViewMode) return
    getSiteSettings()
      .then((res) => {
        const mode = res?.settings?.skillsViewMode
        if (mode === '3d' || mode === 'balanced') {
          setViewMode(mode)
        }
      })
      .catch(() => {})
  }, [defaultViewMode])

  useEffect(() => {
    syncSkillsMode()
  }, [syncSkillsMode])

  useSocketRefresh('site-settings:updated', syncSkillsMode)
  useSocketRefresh('content:updated', syncSkillsMode, { type: 'site-settings' })

  const handleZoomIn = useCallback(() => {
    setZoomMultiplier((z) => Math.max(0.65, Number((z - 0.15).toFixed(2))))
  }, [])

  const handleZoomOut = useCallback(() => {
    setZoomMultiplier((z) => Math.min(1.65, Number((z + 0.15).toFixed(2))))
  }, [])

  const handleResetView = useCallback(() => {
    setZoomMultiplier(1.0)
    setTourPaused(false)
    setResetSignal((s) => s + 1)
  }, [])

  return (
    <div className="w-full max-w-7xl mx-auto px-2 sm:px-4 space-y-4">
      {/* Subtle Border-Only Camera Controls (only shown in 3D Orbit mode; no purple background colors) */}
      {viewMode === '3d' && (
        <div className="flex items-center justify-end gap-1.5 px-2">
          <button
            type="button"
            onClick={handleZoomIn}
            className="p-2 rounded-xl bg-transparent border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-500 dark:hover:border-slate-500 transition-colors cursor-pointer"
            title="Zoom In"
            aria-label="Zoom In"
          >
            <ZoomIn size={15} />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            className="p-2 rounded-xl bg-transparent border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-500 dark:hover:border-slate-500 transition-colors cursor-pointer"
            title="Zoom Out (Fit Full Ecosystem)"
            aria-label="Zoom Out"
          >
            <ZoomOut size={15} />
          </button>
          <button
            type="button"
            onClick={() => setTourPaused((p) => !p)}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-transparent border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-500 dark:hover:border-slate-500 text-xs font-semibold transition-colors cursor-pointer"
            title={tourPaused ? 'Resume Auto Tour' : 'Pause Auto Tour'}
            aria-label={tourPaused ? 'Resume Auto Tour' : 'Pause Auto Tour'}
          >
            {tourPaused ? <Play size={14} /> : <Pause size={14} />}
            <span className="hidden sm:inline">{tourPaused ? 'Play Tour' : 'Overview'}</span>
          </button>
          <button
            type="button"
            onClick={handleResetView}
            className="p-2 rounded-xl bg-transparent border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-500 dark:hover:border-slate-500 transition-colors cursor-pointer"
            title="Reset Full View"
            aria-label="Reset Full View"
          >
            <RotateCcw size={15} />
          </button>
        </div>
      )}

      {viewMode === '3d' ? (
        <div
          ref={viewportRef}
          className="w-full relative transition-colors duration-300 overflow-hidden bg-transparent rounded-2xl h-[420px] sm:h-[520px] md:h-[620px] lg:h-[min(74vh,720px)]"
          style={{ touchAction: 'pan-y' }}
        >
          <WebGLErrorBoundary
            fallback={
              <div className="w-full h-full overflow-y-auto px-2">
                <EcosystemStageOverlay darkMode={darkMode} onSelectTech={setSelectedTechId} />
              </div>
            }
          >
            <Suspense
              fallback={
                <div className="w-full h-full flex items-center justify-center">
                  <div className="w-10 h-10 border-4 border-slate-400/30 border-t-slate-500 rounded-full animate-spin" />
                </div>
              }
            >
              <Canvas
                shadows={!isMobile}
                dpr={isMobile ? [1, 1.25] : [1, 1.75]}
                frameloop={isViewportActive ? 'always' : 'never'}
                camera={{ position: [0, 8.8, 14.5], fov: 46 }}
                gl={{
                  antialias: !isMobile,
                  powerPreference: 'high-performance',
                  toneMappingExposure: 1.15,
                  alpha: true,
                }}
                style={{ width: '100%', height: '100%', background: 'transparent', touchAction: 'pan-y' }}
              >
                <EcosystemScene3D
                  darkMode={darkMode}
                  zoomMultiplier={zoomMultiplier}
                  tourPaused={tourPaused}
                  resetSignal={resetSignal}
                />
              </Canvas>
            </Suspense>
          </WebGLErrorBoundary>
        </div>
      ) : (
        <div className="w-full">
          <EcosystemStageOverlay darkMode={darkMode} onSelectTech={setSelectedTechId} />
        </div>
      )}

      {selectedTechId && (
        <TechDetailModal
          techId={selectedTechId}
          darkMode={darkMode}
          onClose={() => setSelectedTechId(null)}
        />
      )}
    </div>
  )
}
