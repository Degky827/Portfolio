import { Suspense } from 'react'
import { Canvas } from '@react-three/fiber'
import { Preload, Stars } from '@react-three/drei'
import FloatingParticles from './FloatingParticles'
import CinematicLighting from './CinematicLighting'
import HolographicLines from './HolographicLines'
import SmoothCamera from './SmoothCamera'
import ProjectsErrorBoundary from './ProjectsErrorBoundary'
import { useIsMobile } from '../../shared/hooks/useSceneHooks'
import { useViewportActive } from '../../shared/hooks/useViewportActive'

function SceneEnvironment({ isMobile }) {
  return (
    <>
      <SmoothCamera isMobile={isMobile} />
      <CinematicLighting isMobile={isMobile} />
    </>
  )
}

export default function ProjectsScene({ children }) {
  const isMobile = useIsMobile()
  const [viewportRef, isViewportActive] = useViewportActive('240px 0px')

  return (
    <div ref={viewportRef} className="relative w-full min-h-screen" style={{ perspective: '1200px' }}>
      {/* 3D Interactive Canvas - skipped on mobile and paused offscreen for silky smooth scroll */}
      {!isMobile && (
        <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
          <ProjectsErrorBoundary>
            <Canvas
              camera={{ position: [0, 2, 10], fov: 50, near: 0.1, far: 100 }}
              dpr={[1, 1.25]}
              frameloop={isViewportActive ? 'always' : 'never'}
              gl={{
                antialias: true,
                alpha: true,
                powerPreference: 'high-performance',
                stencil: false,
                depth: false,
              }}
              style={{ background: 'transparent' }}
            >
              <Suspense fallback={null}>
                <SceneEnvironment isMobile={isMobile} />
                <Preload all />
              </Suspense>
            </Canvas>
          </ProjectsErrorBoundary>
        </div>
      )}

      {/* Main Content Container with preserve-3d perspective */}
      <div
        className="relative z-10"
        style={{
          transformStyle: 'preserve-3d',
          transform: 'translateZ(0)',
        }}
      >
        {children}
      </div>
    </div>
  )
}
