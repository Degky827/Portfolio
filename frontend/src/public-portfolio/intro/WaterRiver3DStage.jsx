import { Component, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import WaterRiverStage from './WaterRiverStage'

const DROP_END = 0.18
const SCATTER_END = 0.40
const COMBINE_END = 0.65

function clamp01(value) {
  return Math.max(0, Math.min(1, value))
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - clamp01(t), 3)
}

function easeInCubic(t) {
  const x = clamp01(t)
  return x * x * x
}

function easeInOutCubic(t) {
  const x = clamp01(t)
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

function supportsWebGL() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  try {
    const canvas = document.createElement('canvas')
    return Boolean(
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('experimental-webgl'),
    )
  } catch {
    return false
  }
}

class WebGLErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback
    }
    return this.props.children
  }
}

function createDropletSeeds(count) {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 + ((i % 5) - 2) * 0.08
    const reach = 1.6 + ((i * 43) % 100) / 26 // 1.6 .. 5.45 units radially across 3D land
    const loft = 0.8 + ((i * 29) % 100) / 48 // 0.8 .. 2.85 upward crown height
    const streamIndex = i % 6
    const phase = (i * 0.6180339) % 1
    return {
      angle,
      dirX: Math.cos(angle),
      dirZ: Math.sin(angle),
      reach,
      loft,
      streamIndex,
      phase,
      scale: 0.75 + (i % 4) * 0.28,
    }
  })
}

function createRiverCurves() {
  const defs = [
    // Left tributaries winding from hills/outer terrain into center confluence
    [
      new THREE.Vector3(-6.2, 0.32, -2.6),
      new THREE.Vector3(-4.1, 0.14, -1.2),
      new THREE.Vector3(-2.3, 0.08, 0.25),
      new THREE.Vector3(-1.0, 0.16, 0.55),
      new THREE.Vector3(0, 0.52, 0.3),
    ],
    [
      new THREE.Vector3(-5.8, 0.2, 0.8),
      new THREE.Vector3(-3.6, 0.1, 1.55),
      new THREE.Vector3(-1.9, 0.07, 0.75),
      new THREE.Vector3(-0.75, 0.2, 0.45),
      new THREE.Vector3(0, 0.55, 0.3),
    ],
    [
      new THREE.Vector3(-4.6, 0.25, 2.8),
      new THREE.Vector3(-2.8, 0.09, 2.1),
      new THREE.Vector3(-1.4, 0.08, 1.1),
      new THREE.Vector3(-0.5, 0.24, 0.6),
      new THREE.Vector3(0, 0.55, 0.3),
    ],
    // Right tributaries mirroring into the center confluence
    [
      new THREE.Vector3(6.2, 0.32, -2.6),
      new THREE.Vector3(4.1, 0.14, -1.2),
      new THREE.Vector3(2.3, 0.08, 0.25),
      new THREE.Vector3(1.0, 0.16, 0.55),
      new THREE.Vector3(0, 0.52, 0.3),
    ],
    [
      new THREE.Vector3(5.8, 0.2, 0.8),
      new THREE.Vector3(3.6, 0.1, 1.55),
      new THREE.Vector3(1.9, 0.07, 0.75),
      new THREE.Vector3(0.75, 0.2, 0.45),
      new THREE.Vector3(0, 0.55, 0.3),
    ],
    [
      new THREE.Vector3(4.6, 0.25, 2.8),
      new THREE.Vector3(2.8, 0.09, 2.1),
      new THREE.Vector3(1.4, 0.08, 1.1),
      new THREE.Vector3(0.5, 0.24, 0.6),
      new THREE.Vector3(0, 0.55, 0.3),
    ],
  ]
  return defs.map((pts) => new THREE.CatmullRomCurve3(pts))
}

function createWingCurves() {
  const defs = [
    [
      new THREE.Vector3(0, -0.28, 0.45),
      new THREE.Vector3(-1.3, -0.45, 0.65),
      new THREE.Vector3(-2.75, 0.08, 0.4),
      new THREE.Vector3(-4.1, 0.72, -0.2),
    ],
    [
      new THREE.Vector3(0, -0.28, 0.45),
      new THREE.Vector3(1.3, -0.45, 0.65),
      new THREE.Vector3(2.75, 0.08, 0.4),
      new THREE.Vector3(4.1, 0.72, -0.2),
    ],
  ]
  return defs.map((pts) => new THREE.CatmullRomCurve3(pts))
}

export function WaterScene3D({ durationMs = 10000, startedAtMs = 0 }) {
  const { camera } = useThree()
  const fallbackStartRef = useRef(null)

  const dropGroupRef = useRef()
  const shaftMatRef = useRef()
  const impactLightRef = useRef()
  const rippleRefs = useRef([])
  const rippleMatRefs = useRef([])
  const crownGroupRef = useRef()
  const dropletsInstancedRef = useRef()
  const riverMatRefs = useRef([])
  const wingMatRefs = useRef([])
  const portalGroupRef = useRef()
  const portalRing1Ref = useRef()
  const portalRing2Ref = useRef()
  const terrainMatRef = useRef()

  const seeds = useMemo(() => createDropletSeeds(120), [])
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const tempVec = useMemo(() => new THREE.Vector3(), [])
  const lookTarget = useMemo(() => new THREE.Vector3(0, 0.35, 0), [])

  // Prebuild 3D sculpted dark landscape terrain + river valley basin
  const terrainGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(24, 18, 48, 36)
    geo.rotateX(-Math.PI / 2)
    const pos = geo.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const distFromCenter = Math.hypot(x * 0.68, z)
      const bankRise = Math.max(0, distFromCenter - 2.6) * 0.085
      const ridge = Math.sin(x * 0.75) * Math.cos(z * 0.85) * 0.22 * clamp01((distFromCenter - 1.8) / 4)
      pos.setY(i, bankRise + ridge - 0.05)
    }
    geo.computeVertexNormals()
    return geo
  }, [])

  const riverCurves = useMemo(() => createRiverCurves(), [])
  const riverGeos = useMemo(() => (
    riverCurves.map((curve, idx) => {
      const geo = new THREE.TubeGeometry(curve, 52, idx % 3 === 1 ? 0.075 : 0.048, 8, false)
      geo.setDrawRange(0, 0)
      return geo
    })
  ), [riverCurves])

  const wingCurves = useMemo(() => createWingCurves(), [])
  const wingGeos = useMemo(() => (
    wingCurves.map((curve) => {
      const geo = new THREE.TubeGeometry(curve, 44, 0.08, 8, false)
      geo.setDrawRange(0, 0)
      return geo
    })
  ), [wingCurves])

  const dropletSphereGeo = useMemo(() => new THREE.SphereGeometry(0.048, 10, 10), [])
  const crownGeo = useMemo(() => new THREE.ConeGeometry(0.065, 0.95, 8), [])
  const crownMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.85 }),
    [],
  )
  const crownAngles = useMemo(
    () => Array.from({ length: 14 }, (_, i) => (i / 14) * Math.PI * 2),
    [],
  )

  useEffect(() => () => {
    terrainGeo.dispose()
    dropletSphereGeo.dispose()
    crownGeo.dispose()
    crownMat.dispose()
    riverGeos.forEach((g) => g.dispose())
    wingGeos.forEach((g) => g.dispose())
  }, [terrainGeo, dropletSphereGeo, crownGeo, crownMat, riverGeos, wingGeos])

  useFrame(() => {
    const now = performance.now()
    if (!startedAtMs && fallbackStartRef.current === null) {
      fallbackStartRef.current = now
    }
    const baseStart = startedAtMs || fallbackStartRef.current || now
    const elapsedMs = Math.max(0, now - baseStart)
    const progress = clamp01(elapsedMs / durationMs)

    // Smooth cinematic 3D camera choreography across the 4 stages
    if (progress < DROP_END) {
      const t = easeInOutCubic(progress / DROP_END)
      camera.position.set(Math.sin(t * 0.6) * 0.35, lerp(2.6, 2.0, t), lerp(8.4, 7.6, t))
      lookTarget.set(0, lerp(1.2, 0.25, t), 0)
    } else if (progress < COMBINE_END) {
      const t = easeInOutCubic((progress - DROP_END) / (COMBINE_END - DROP_END))
      camera.position.set(Math.sin(t * Math.PI) * 0.65, lerp(2.0, 2.45, t), lerp(7.6, 6.9, t))
      lookTarget.set(0, lerp(0.25, 0.45, t), 0)
    } else {
      const t = easeOutCubic((progress - COMBINE_END) / (1 - COMBINE_END))
      camera.position.set(Math.sin(t * Math.PI * 0.5) * 0.25, lerp(2.45, 1.35, t), lerp(6.9, 6.2, t))
      lookTarget.set(0, lerp(0.45, 0.72, t), 0)
    }
    camera.lookAt(lookTarget)

    // Stage 1: Sky beam & descending 3D teardrop hitting land at (0, 0, 0), flattening immediately on contact
    if (dropGroupRef.current) {
      const squashDuration = 0.035
      const visible = progress < DROP_END + squashDuration
      dropGroupRef.current.visible = visible
      if (visible) {
        if (progress < DROP_END) {
          const fallT = easeInOutCubic(progress / DROP_END)
          dropGroupRef.current.position.set(0, lerp(3.75, 0.14, fallT), 0)
          const stretch = 1.2 + Math.sin(fallT * Math.PI) * 0.55
          dropGroupRef.current.scale.set(0.86, stretch, 0.86)
        } else {
          const impactFade = clamp01((progress - DROP_END) / squashDuration)
          dropGroupRef.current.position.set(0, lerp(0.14, 0.02, impactFade), 0)
          dropGroupRef.current.scale.set(lerp(0.95, 1.9, impactFade), lerp(0.9, 0.14, impactFade), lerp(0.95, 1.9, impactFade))
        }
      }
    }
    if (shaftMatRef.current) {
      const beamFade = progress < DROP_END
        ? 0.16 + (progress / DROP_END) * 0.14
        : Math.max(0, 0.30 * (1 - (progress - DROP_END) / 0.12))
      shaftMatRef.current.opacity = beamFade
    }

    // Controlled deep cyan lighting — avoids ACESFilmic white specular blowout on impact
    if (impactLightRef.current) {
      let intensity = 0.9
      if (progress >= DROP_END && progress < SCATTER_END) {
        intensity = 1.15 + 1.05 * Math.sin(((progress - DROP_END) / (SCATTER_END - DROP_END)) * Math.PI)
      } else if (progress >= COMBINE_END) {
        intensity = 1.85
      }
      impactLightRef.current.intensity = intensity
    }

    // Stage 2: 3D Expanding elliptical ripple toruses on land surface (instant on contact, continuous rings)
    const rippleWindow = COMBINE_END + 0.08 - DROP_END
    const rippleP = progress >= DROP_END && progress <= COMBINE_END + 0.08
      ? (progress - DROP_END) / rippleWindow
      : -1
    rippleRefs.current.forEach((mesh, idx) => {
      const mat = rippleMatRefs.current[idx]
      if (!mesh || !mat) return
      const localP = rippleP < 0 ? 0 : clamp01(rippleP * 1.35 - idx * 0.14)
      const active = rippleP >= 0 && localP < 1
      mesh.visible = active
      if (active) {
        const radiusScale = 0.18 + easeOutCubic(localP) * (3.2 + idx * 0.95)
        mesh.scale.set(radiusScale, radiusScale, 1)
        mat.opacity = (1 - localP) * 0.72
      }
    })

    // Stage 2: 3D Splash Crown Spires rising immediately around impact point
    if (crownGroupRef.current) {
      const crownActive = progress >= DROP_END && progress <= SCATTER_END
      crownGroupRef.current.visible = crownActive
      if (crownActive) {
        const crownP = clamp01((progress - DROP_END) / (SCATTER_END - DROP_END))
        const rise = Math.sin(Math.pow(crownP, 0.65) * Math.PI)
        const s = 0.42 + easeOutCubic(crownP) * 1.5
        crownGroupRef.current.scale.set(s, Math.max(0.22, rise * 1.35), s)
        crownGroupRef.current.rotation.y = crownP * 0.45
        crownMat.opacity = (1 - Math.pow(crownP, 2.2)) * 0.85
      }
    }

    // Stage 2-4: 120 3D Instanced Water Spheres (Immediate radial burst -> River tributaries -> Crest spray)
    if (dropletsInstancedRef.current) {
      const inst = dropletsInstancedRef.current
      for (let i = 0; i < seeds.length; i++) {
        const d = seeds[i]
        let x = 0
        let y = -10
        let z = 0
        let s = 0

        if (progress >= DROP_END && progress < SCATTER_END) {
          const rawScatter = (progress - DROP_END) / (SCATTER_END - DROP_END)
          const scatterT = easeOutCubic(rawScatter)
          // Spread cleanly from tiny impact ring outward without stacking all 120 spheres on 1 bright white dot
          const radialDist = lerp(0.18 + d.phase * 0.28, d.reach, scatterT)
          x = d.dirX * radialDist
          z = d.dirZ * radialDist
          y = Math.sin(Math.pow(clamp01(rawScatter), 0.75) * Math.PI) * d.loft + 0.08
          s = d.scale
        } else if (progress >= SCATTER_END && progress < COMBINE_END) {
          const sx = d.dirX * d.reach
          const sz = d.dirZ * d.reach
          const combineT = easeInOutCubic((progress - SCATTER_END) / (COMBINE_END - SCATTER_END))
          const curveT = clamp01(0.06 + combineT * 0.84 + d.phase * 0.1)
          riverCurves[d.streamIndex].getPoint(curveT, tempVec)
          x = lerp(sx, tempVec.x, combineT)
          y = lerp(0.08, tempVec.y + 0.08, combineT)
          z = lerp(sz, tempVec.z, combineT)
          s = d.scale * 0.95
        } else if (progress >= COMBINE_END) {
          const waveP = clamp01((progress - COMBINE_END) / (1 - COMBINE_END))
          const drift = (waveP * 1.3 + d.phase) % 1
          const side = i % 2 === 0 ? -1 : 1
          x = side * (1.1 + d.reach * 0.72) + side * drift * 0.45
          y = Math.sin(drift * Math.PI) * (0.45 + d.loft * 0.55) - 0.1
          z = (d.dirZ * 0.65) + 0.25
          s = d.scale * Math.sin(drift * Math.PI) * 0.9
        }

        dummy.position.set(x, y, z)
        dummy.scale.setScalar(Math.max(0.001, s))
        dummy.updateMatrix()
        inst.setMatrixAt(i, dummy.matrix)
      }
      inst.instanceMatrix.needsUpdate = true
    }

    // Stage 3: Animated growing 3D River Tubes converging into center
    const riverStart = SCATTER_END - 0.03
    riverGeos.forEach((geo, idx) => {
      const mat = riverMatRefs.current[idx]
      if (!mat) return
      if (progress < riverStart) {
        geo.setDrawRange(0, 0)
        mat.opacity = 0
        return
      }
      const totalIdx = geo.index ? geo.index.count : 0
      const growT = easeInOutCubic(clamp01((progress - riverStart) / (COMBINE_END - riverStart)))
      const fadeOut = progress > COMBINE_END
        ? clamp01(1 - (progress - COMBINE_END) / 0.18)
        : 1
      const drawCount = Math.floor((totalIdx * growT) / 3) * 3
      geo.setDrawRange(0, drawCount)
      mat.opacity = fadeOut * (idx % 3 === 1 ? 0.92 : 0.62)
    })

    // Stage 4: Animated 3D Cresting Wave Wings & Glowing Water Portal Rings
    const portalStart = COMBINE_END - 0.04
    const portalP = progress >= portalStart ? clamp01((progress - portalStart) / (1 - portalStart)) : 0
    const portalEase = easeOutCubic(Math.min(1, portalP * 1.85))

    wingGeos.forEach((geo, idx) => {
      const mat = wingMatRefs.current[idx]
      if (!mat) return
      if (portalP <= 0) {
        geo.setDrawRange(0, 0)
        mat.opacity = 0
        return
      }
      const totalIdx = geo.index ? geo.index.count : 0
      const drawCount = Math.floor((totalIdx * portalEase) / 3) * 3
      geo.setDrawRange(0, drawCount)
      mat.opacity = 0.85 * portalEase
    })

    if (portalGroupRef.current) {
      portalGroupRef.current.visible = portalP > 0
      portalGroupRef.current.scale.setScalar(0.55 + portalEase * 0.55)
    }
    if (portalRing1Ref.current) {
      portalRing1Ref.current.rotation.z = portalP * Math.PI * 1.5
      portalRing1Ref.current.rotation.x = Math.sin(portalP * Math.PI) * 0.25
    }
    if (portalRing2Ref.current) {
      portalRing2Ref.current.rotation.z = -portalP * Math.PI * 1.1
      portalRing2Ref.current.rotation.y = Math.cos(portalP * Math.PI) * 0.3
    }

    if (terrainMatRef.current) {
      terrainMatRef.current.emissiveIntensity = progress >= DROP_END && progress < COMBINE_END ? 0.11 : 0.06
    }
  })

  return (
    <>
      <fog attach="fog" args={['#030816', 7, 19]} />
      <ambientLight intensity={0.65} color="#0c4a6e" />
      <directionalLight position={[0, 8, 4]} intensity={0.95} color="#38bdf8" />
      <pointLight ref={impactLightRef} position={[0, 1.2, 0.8]} intensity={1.0} distance={12} color="#0ea5e9" />

      {/* 3D Landscape & Water Surface Basin (matte dark navy so overhead light never blows out white) */}
      <mesh geometry={terrainGeo} position={[0, -0.02, 0]} receiveShadow>
        <meshStandardMaterial
          ref={terrainMatRef}
          color="#041124"
          emissive="#0369a1"
          emissiveIntensity={0.09}
          roughness={0.68}
          metalness={0.22}
        />
      </mesh>

      {/* Luminous sky light shaft */}
      <mesh position={[0, 3.2, 0]}>
        <cylinderGeometry args={[0.03, 0.32, 6.6, 16, 1, true]} />
        <meshBasicMaterial
          ref={shaftMatRef}
          color="#38bdf8"
          transparent
          opacity={0.18}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Step 1: 3D Teardrop falling from sky to land */}
      <group ref={dropGroupRef} position={[0, 5.2, 0]}>
        <mesh>
          <sphereGeometry args={[0.17, 24, 24]} />
          <meshStandardMaterial
            color="#7dd3fc"
            emissive="#0ea5e9"
            emissiveIntensity={0.95}
            roughness={0.16}
            metalness={0.2}
          />
        </mesh>
      </group>

      {/* Step 2: 4 Expanding 3D Impact Ripples on XZ land/water plane */}
      {[0, 1, 2, 3].map((idx) => (
        <mesh
          key={`ripple-${idx}`}
          ref={(el) => { rippleRefs.current[idx] = el }}
          position={[0, 0.03, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={false}
        >
          <torusGeometry args={[1, 0.028, 10, 48]} />
          <meshBasicMaterial
            ref={(el) => { rippleMatRefs.current[idx] = el }}
            color="#7dd3fc"
            transparent
            opacity={0}
          />
        </mesh>
      ))}

      {/* Step 2: 3D Crown Splash Spires */}
      <group ref={crownGroupRef} position={[0, 0, 0]} visible={false}>
        {crownAngles.map((angle, idx) => (
          <group key={`spire-${idx}`} rotation={[0, angle, 0]}>
            <mesh geometry={crownGeo} material={crownMat} position={[0.42, 0.42, 0]} rotation={[0, 0, -0.58]} />
          </group>
        ))}
      </group>

      {/* Step 2-4: 120 3D Water Droplets in a single GPU InstancedMesh */}
      <instancedMesh
        ref={dropletsInstancedRef}
        args={[dropletSphereGeo, undefined, seeds.length]}
        frustumCulled={false}
      >
        <meshStandardMaterial
          color="#7dd3fc"
          emissive="#0ea5e9"
          emissiveIntensity={0.78}
          roughness={0.18}
          metalness={0.22}
        />
      </instancedMesh>

      {/* Step 3: 6 Sinuous 3D River Channels combining into center */}
      {riverGeos.map((geo, idx) => (
        <mesh key={`river-${idx}`} geometry={geo} frustumCulled={false}>
          <meshStandardMaterial
            ref={(el) => { riverMatRefs.current[idx] = el }}
            color={idx % 3 === 1 ? '#7dd3fc' : '#0ea5e9'}
            emissive="#0284c7"
            emissiveIntensity={idx % 3 === 1 ? 0.95 : 0.68}
            transparent
            opacity={0}
            roughness={0.2}
          />
        </mesh>
      ))}

      {/* Step 4: Framing 3D Cresting Wave Wings */}
      {wingGeos.map((geo, idx) => (
        <mesh key={`wing-${idx}`} geometry={geo} position={[0, 0.48, 0.2]} frustumCulled={false}>
          <meshStandardMaterial
            ref={(el) => { wingMatRefs.current[idx] = el }}
            color="#38bdf8"
            emissive="#0284c7"
            emissiveIntensity={0.9}
            transparent
            opacity={0}
            roughness={0.18}
          />
        </mesh>
      ))}

      {/* Step 4: Twin Rotating 3D Portal Water Halo Rings behind Portrait */}
      <group ref={portalGroupRef} position={[0, 0.95, 0.1]} visible={false}>
        <mesh ref={portalRing1Ref}>
          <torusGeometry args={[1.05, 0.032, 14, 64]} />
          <meshStandardMaterial
            color="#7dd3fc"
            emissive="#0ea5e9"
            emissiveIntensity={0.95}
            transparent
            opacity={0.85}
          />
        </mesh>
        <mesh ref={portalRing2Ref} rotation={[0.45, 0.3, 0]}>
          <torusGeometry args={[1.22, 0.018, 12, 64]} />
          <meshBasicMaterial color="#7dd3fc" transparent opacity={0.48} />
        </mesh>
      </group>
    </>
  )
}

function WaterRiver3DStage({ durationMs = 10000, startedAtMs = 0 }) {
  const [webglReady] = useState(() => supportsWebGL())
  const [contextLost, setContextLost] = useState(false)
  const canvasElRef = useRef(null)
  const lostHandlerRef = useRef(null)

  const handleCreated = useCallback(({ gl }) => {
    gl.setClearColor?.(0x000000, 0)
    const domEl = gl.domElement
    if (!domEl) return
    if (canvasElRef.current && lostHandlerRef.current) {
      canvasElRef.current.removeEventListener('webglcontextlost', lostHandlerRef.current)
    }
    const onLost = (event) => {
      event.preventDefault?.()
      setContextLost(true)
    }
    domEl.addEventListener('webglcontextlost', onLost, false)
    canvasElRef.current = domEl
    lostHandlerRef.current = onLost
  }, [])

  useEffect(() => () => {
    if (canvasElRef.current && lostHandlerRef.current) {
      canvasElRef.current.removeEventListener('webglcontextlost', lostHandlerRef.current)
    }
  }, [])

  if (!webglReady || contextLost) {
    return <WaterRiverStage durationMs={durationMs} startedAtMs={startedAtMs} />
  }

  return (
    <WebGLErrorBoundary fallback={<WaterRiverStage durationMs={durationMs} startedAtMs={startedAtMs} />}>
      <div
        data-testid="water-river-splash"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <Canvas
          dpr={[1, 1.5]}
          camera={{ position: [0, 2.6, 8.4], fov: 46, near: 0.1, far: 45 }}
          gl={{
            alpha: true,
            antialias: true,
            powerPreference: 'default',
            failIfMajorPerformanceCaveat: false,
          }}
          onCreated={handleCreated}
        >
          <WaterScene3D durationMs={durationMs} startedAtMs={startedAtMs} />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  )
}

export default memo(WaterRiver3DStage)
