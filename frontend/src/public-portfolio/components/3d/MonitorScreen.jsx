import { useMemo, useState, useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import CodeScreenCanvas from './CodeScreenCanvas'
import PortfolioDashboardScreen from './PortfolioDashboardScreen'
import PortfolioPreviewScreen from './PortfolioPreviewScreen'

const W = 1920
const H = 1080

/**
 * TextScreenCanvas
 * High-definition futuristic terminal canvas texture
 */
function TextScreenCanvas({ screenW = 1.72, screenH = 0.95, textTitle, textContent }) {
  const { gl } = useThree()
  const canvasRef = useRef(null)
  const [texture, setTexture] = useState(null)
  const blinkRef = useRef(0)
  const cursorVisRef = useRef(true)

  const title = (textTitle || 'DESALEGN_DEV_TERMINAL // v2.4').replace(/<[^>]*>/g, '')
  const rawBody = textContent || 'Welcome to my digital interactive workspace.\nCrafting ultra-modern web architectures, 3D interactive graphics, and enterprise Flutter applications.\n\nStatus: Available for high-impact software engineering roles & selected freelance contracts.'
  const body = rawBody.replace(/<br\s*[\/]?>/gi, '\n').replace(/<[^>]*>/g, '')

  useEffect(() => {
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    canvasRef.current = canvas

    const tex = new THREE.CanvasTexture(canvas)
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.magFilter = THREE.LinearFilter
    tex.generateMipmaps = true
    tex.anisotropy = gl?.capabilities?.getMaxAnisotropy?.() || 16

    drawTextScreen(canvas.getContext('2d'), title, body, true)
    tex.needsUpdate = true
    setTexture(tex)
    return () => {
      tex.dispose()
    }
  }, [gl, title, body])

  useFrame((_, delta) => {
    blinkRef.current += delta
    if (blinkRef.current >= 0.5) {
      blinkRef.current = 0
      cursorVisRef.current = !cursorVisRef.current
      if (canvasRef.current && texture) {
        drawTextScreen(canvasRef.current.getContext('2d'), title, body, cursorVisRef.current)
        texture.needsUpdate = true
      }
    }
  })

  if (!texture) return null

  return (
    <mesh position={[0, 0, 0.008]}>
      <planeGeometry args={[screenW, screenH]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  )
}

function drawTextScreen(ctx, title, body, cursorVisible) {
  // Deep obsidian terminal background
  ctx.fillStyle = '#080c14'
  ctx.fillRect(0, 0, W, H)

  // Header Bar
  ctx.fillStyle = '#0f172a'
  ctx.fillRect(0, 0, W, 64)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)'
  ctx.fillRect(0, 63, W, 1)

  // Window dots
  const dots = ['#ff5f56', '#ffbd2e', '#27c93f']
  dots.forEach((color, i) => {
    ctx.beginPath()
    ctx.arc(36 + i * 28, 32, 8, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
  })

  // Title
  ctx.fillStyle = '#38bdf8'
  ctx.font = 'bold 20px "Segoe UI", system-ui, monospace'
  ctx.textAlign = 'center'
  ctx.fillText(title, W / 2, 40)

  // Grid scanlines
  ctx.fillStyle = 'rgba(0, 200, 255, 0.015)'
  for (let y = 64; y < H; y += 4) {
    ctx.fillRect(0, y, W, 2)
  }

  // Terminal Prompt & Body Content
  ctx.textAlign = 'left'
  ctx.fillStyle = '#22c55e'
  ctx.font = 'bold 26px "Fira Code", monospace'
  ctx.fillText('guest@desalegn-workstation:~$ cat about_me.md', 80, 140)

  // Decorative divider
  ctx.fillStyle = 'rgba(56, 189, 248, 0.3)'
  ctx.fillRect(80, 168, W - 160, 2)

  // Body paragraphs
  ctx.font = '500 32px "Segoe UI", system-ui, sans-serif'
  ctx.fillStyle = '#f8fafc'
  const lines = body.split('\n')
  let curY = 240
  lines.forEach((l) => {
    ctx.fillText(l, 80, curY)
    curY += 56
  })

  // Blinking block cursor
  if (cursorVisible) {
    ctx.fillStyle = '#38bdf8'
    ctx.fillRect(80, curY + 20, 22, 38)
  }

  // Footer status bar
  ctx.fillStyle = '#1e1b4b'
  ctx.fillRect(0, H - 48, W, 48)
  ctx.fillStyle = '#a5b4fc'
  ctx.font = 'bold 18px monospace'
  ctx.fillText('STATUS: ONLINE  •  ENCRYPTION: AES-256  •  MODE: TEXT_BROADCAST', 40, H - 18)
}

/**
 * ImageScreenCanvas
 * Clean textured image renderer
 */
function ImageScreenCanvas({ screenW = 1.72, screenH = 0.95, imageUrl }) {
  const { gl } = useThree()
  const [texture, setTexture] = useState(null)

  useEffect(() => {
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H

    const tex = new THREE.CanvasTexture(canvas)
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.magFilter = THREE.LinearFilter
    tex.generateMipmaps = true
    tex.anisotropy = gl?.capabilities?.getMaxAnisotropy?.() || 16

    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#0a0e17'
    ctx.fillRect(0, 0, W, H)

    if (imageUrl) {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        ctx.drawImage(img, 0, 0, W, H)
        const grad = ctx.createRadialGradient(W / 2, H / 2, W * 0.35, W / 2, H / 2, W * 0.7)
        grad.addColorStop(0, 'rgba(0,0,0,0)')
        grad.addColorStop(1, 'rgba(0,0,0,0.65)')
        ctx.fillStyle = grad
        ctx.fillRect(0, 0, W, H)
        tex.needsUpdate = true
      }
      img.onerror = () => {
        drawFallbackImage(ctx, 'Image failed to load')
        tex.needsUpdate = true
      }
      img.src = imageUrl
    } else {
      drawFallbackImage(ctx, 'No image URL specified in Admin')
      tex.needsUpdate = true
    }

    setTexture(tex)
    return () => {
      tex.dispose()
    }
  }, [gl, imageUrl])

  if (!texture) return null

  return (
    <mesh position={[0, 0, 0.008]}>
      <planeGeometry args={[screenW, screenH]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  )
}

function drawFallbackImage(ctx, msg) {
  ctx.fillStyle = '#0f172a'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#6366f1'
  ctx.font = 'bold 48px system-ui'
  ctx.textAlign = 'center'
  ctx.fillText('🖼️ Image Display Mode', W / 2, H / 2 - 30)
  ctx.fillStyle = '#94a3b8'
  ctx.font = '28px system-ui'
  ctx.fillText(msg, W / 2, H / 2 + 30)
}

/**
 * VideoScreenCanvas
 * High-performance VideoTexture renderer
 */
function VideoScreenCanvas({ screenW = 1.72, screenH = 0.95, videoUrl }) {
  const [videoTexture, setVideoTexture] = useState(null)
  const videoRef = useRef(null)

  useEffect(() => {
    if (!videoUrl) return

    const video = document.createElement('video')
    video.src = videoUrl
    video.crossOrigin = 'anonymous'
    video.loop = true
    video.muted = true
    video.playsInline = true
    video.autoplay = true
    videoRef.current = video

    video.play().catch((e) => console.log('3D monitor video autoplay:', e.message))

    const texture = new THREE.VideoTexture(video)
    texture.minFilter = THREE.LinearFilter
    texture.magFilter = THREE.LinearFilter
    setVideoTexture(texture)

    return () => {
      video.pause()
      video.removeAttribute('src')
      video.load()
      texture.dispose()
    }
  }, [videoUrl])

  if (!videoUrl || !videoTexture) {
    return <ImageScreenCanvas screenW={screenW} screenH={screenH} imageUrl="" />
  }

  return (
    <mesh position={[0, 0, 0.008]}>
      <planeGeometry args={[screenW, screenH]} />
      <meshBasicMaterial map={videoTexture} toneMapped={false} />
    </mesh>
  )
}

/**
 * SoonScreenCanvas
 * Animated Coming Soon radar & countdown interface
 */
function SoonScreenCanvas({ screenW = 1.72, screenH = 0.95, soonTitle, soonMessage }) {
  const { gl } = useThree()
  const canvasRef = useRef(null)
  const [texture, setTexture] = useState(null)
  const rotRef = useRef(0)

  const title = soonTitle || 'FEATURE IN DEVELOPMENT'
  const subtitle = soonMessage || 'Exciting new project showcase & interactive modules launching soon.'

  useEffect(() => {
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    canvasRef.current = canvas

    const tex = new THREE.CanvasTexture(canvas)
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.magFilter = THREE.LinearFilter
    tex.generateMipmaps = true
    tex.anisotropy = gl?.capabilities?.getMaxAnisotropy?.() || 16
    drawSoonScreen(canvas.getContext('2d'), title, subtitle, 0)
    tex.needsUpdate = true
    setTexture(tex)
    return () => {
      tex.dispose()
    }
  }, [gl, title, subtitle])

  useFrame((_, delta) => {
    rotRef.current += delta * 1.2
    if (canvasRef.current && texture) {
      drawSoonScreen(canvasRef.current.getContext('2d'), title, subtitle, rotRef.current)
      texture.needsUpdate = true
    }
  })

  if (!texture) return null

  return (
    <mesh position={[0, 0, 0.008]}>
      <planeGeometry args={[screenW, screenH]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  )
}

function drawSoonScreen(ctx, title, subtitle, rot) {
  ctx.fillStyle = '#05070d'
  ctx.fillRect(0, 0, W, H)

  // Radar rings
  const cx = W / 2
  const cy = H / 2 - 40
  const rings = [100, 180, 260, 340]
  rings.forEach((r, idx) => {
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.strokeStyle = `rgba(108, 43, 255, ${0.15 + idx * 0.08})`
    ctx.lineWidth = 2
    ctx.stroke()
  })

  // Sweep ray
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(rot)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(340, 0)
  ctx.strokeStyle = '#00f0ff'
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.restore()

  // Center core
  ctx.beginPath()
  ctx.arc(cx, cy, 18, 0, Math.PI * 2)
  ctx.fillStyle = '#00f0ff'
  ctx.shadowColor = '#00f0ff'
  ctx.shadowBlur = 20
  ctx.fill()
  ctx.shadowBlur = 0

  // Title
  ctx.fillStyle = '#ffffff'
  ctx.font = '900 52px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(title, W / 2, H - 230)

  // Subtitle
  ctx.fillStyle = '#94a3b8'
  ctx.font = '500 28px system-ui, sans-serif'
  ctx.fillText(subtitle, W / 2, H - 170)

  // Progress Bar
  const barW = 600
  const barH = 14
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)'
  ctx.fillRect(W / 2 - barW / 2, H - 110, barW, barH)

  const fillW = ((Math.sin(rot * 0.8) + 1) / 2) * barW
  ctx.fillStyle = '#6C2BFF'
  ctx.fillRect(W / 2 - barW / 2, H - 110, fillW, barH)
}

/**
 * MonitorScreen
 * Proportioned to fit precisely within the MonitorFrame (1.72 x 0.95).
 */
export default function MonitorScreen({
  position = [0, 0, 0],
  mode = 'code',
  monitorConfig = {},
  profileData,
}) {
  const screenW = 1.72
  const screenH = 0.95

  const screenColor = useMemo(() => new THREE.Color('#0b0f17'), [])
  const emissiveColor = useMemo(() => new THREE.Color('#131822'), [])
  const glowColor = useMemo(() => new THREE.Color('#6C2BFF'), [])

  const [glowIntensity, setGlowIntensity] = useState(0.25)

  useEffect(() => {
    const id = setInterval(() => {
      if (Math.random() > 0.88) {
        setGlowIntensity(0.20 + Math.random() * 0.12)
        setTimeout(() => setGlowIntensity(0.25), 80)
      }
    }, 300)
    return () => clearInterval(id)
  }, [])

  const currentMode = monitorConfig?.mode || mode || 'code'

  return (
    <group position={position}>
      {/* Screen backing plane */}
      <mesh position={[0, 0, -0.004]}>
        <planeGeometry args={[screenW, screenH]} />
        <meshStandardMaterial
          color={screenColor}
          emissive={emissiveColor}
          emissiveIntensity={glowIntensity}
          roughness={0.8}
          metalness={0.1}
        />
      </mesh>

      {/* Screen glow light */}
      <pointLight
        position={[0, 0, 0.35]}
        intensity={0.35}
        color={glowColor}
        distance={2.0}
        decay={2}
      />

      {/* Screen Content based on selected mode */}
      {currentMode === 'code' ? (
        <CodeScreenCanvas
          screenW={screenW}
          screenH={screenH}
          customCode={monitorConfig?.code}
          codeLanguage={monitorConfig?.codeLanguage}
        />
      ) : currentMode === 'text' ? (
        <TextScreenCanvas
          screenW={screenW}
          screenH={screenH}
          textTitle={monitorConfig?.textTitle}
          textContent={monitorConfig?.textContent}
        />
      ) : currentMode === 'image' ? (
        <ImageScreenCanvas
          screenW={screenW}
          screenH={screenH}
          imageUrl={monitorConfig?.imageUrl}
        />
      ) : currentMode === 'video' ? (
        <VideoScreenCanvas
          screenW={screenW}
          screenH={screenH}
          videoUrl={monitorConfig?.videoUrl}
        />
      ) : currentMode === 'soon' ? (
        <SoonScreenCanvas
          screenW={screenW}
          screenH={screenH}
          soonTitle={monitorConfig?.soonTitle}
          soonMessage={monitorConfig?.soonMessage}
        />
      ) : currentMode === 'preview' ? (
        <PortfolioPreviewScreen screenW={screenW} screenH={screenH} profileData={profileData} />
      ) : (
        <PortfolioDashboardScreen screenW={screenW} screenH={screenH} profileData={profileData} />
      )}
    </group>
  )
}
