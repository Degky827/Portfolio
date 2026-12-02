import { Suspense, useState, useCallback } from 'react'
import { Canvas } from '@react-three/fiber'
import { ZoomIn, ZoomOut, RotateCcw, Play, Pause, LayoutGrid, Box } from 'lucide-react'
import EcosystemScene3D from './EcosystemScene3D'
import EcosystemStageOverlay from './EcosystemStageOverlay'
import TechDetailModal from './TechDetailModal'
import { useDarkModeScene, useIsMobile } from '../../../shared/hooks/useSceneHooks'
import { useViewportActive } from '../../../shared/hooks/useViewportActive'
import WebGLErrorBoundary from '../../../shared/components/WebGLErrorBoundary'

export default function EcosystemInteractiveView() {
  const darkMode = useDarkModeScene()
  const isMobile = useIsMobile()
  const [viewportRef, isViewportActive] = useViewportActive('240px 0px')
  const [viewMode, setViewMode] = useState('3d') // '3d' | 'grid'
  const [zoomMultiplier, setZoomMultiplier] = useState(1.0)
  const [tourPaused, setTourPaused] = useState(false)
  const [resetSignal, setResetSignal] = useState(0)
  const [selectedTechId, setSelectedTechId] = useState(null)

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
      {/* Top Interactive Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80">
          <button
            type="button"
            onClick={() => setViewMode('3d')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              viewMode === '3d'
                ? 'bg-[#6C2BFF] text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Box size={14} />
            <span>3D Ecosystem</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              viewMode === 'grid'
                ? 'bg-[#6C2BFF] text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <LayoutGrid size={14} />
            <span>Cards View</span>
          </button>
        </div>

        {viewMode === '3d' && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleZoomIn}
              className="p-2 rounded-xl bg-white/90 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#6C2BFF] hover:text-[#6C2BFF] transition-colors shadow-xs cursor-pointer"
              title="Zoom In"
              aria-label="Zoom In"
            >
              <ZoomIn size={15} />
            </button>
            <button
              type="button"
              onClick={handleZoomOut}
              className="p-2 rounded-xl bg-white/90 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#6C2BFF] hover:text-[#6C2BFF] transition-colors shadow-xs cursor-pointer"
              title="Zoom Out (Fit Full Ecosystem)"
              aria-label="Zoom Out"
            >
              <ZoomOut size={15} />
            </button>
            <button
              type="button"
              onClick={() => setTourPaused((p) => !p)}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/90 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#6C2BFF] hover:text-[#6C2BFF] text-xs font-semibold transition-colors shadow-xs cursor-pointer"
              title={tourPaused ? 'Resume Auto Tour' : 'Pause Auto Tour'}
              aria-label={tourPaused ? 'Resume Auto Tour' : 'Pause Auto Tour'}
            >
              {tourPaused ? <Play size={14} /> : <Pause size={14} />}
              <span className="hidden sm:inline">{tourPaused ? 'Play Tour' : 'Overview'}</span>
            </button>
            <button
              type="button"
              onClick={handleResetView}
              className="p-2 rounded-xl bg-white/90 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#6C2BFF] hover:text-[#6C2BFF] transition-colors shadow-xs cursor-pointer"
              title="Reset Full View"
              aria-label="Reset Full View"
            >
              <RotateCcw size={15} />
            </button>
          </div>
        )}
      </div>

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
                  <div className="w-10 h-10 border-4 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin" />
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
