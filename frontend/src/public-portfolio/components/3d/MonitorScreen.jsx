import { useMemo, useState, useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import CodeScreenCanvas from './CodeScreenCanvas'
import PortfolioDashboardScreen from './PortfolioDashboardScreen'
import PortfolioPreviewScreen from './PortfolioPreviewScreen'
import { getMediaUrl, getOptimizedVideoUrl } from '../../../shared/services/api'

const W = 1920
const H = 1080

function createScreenCanvas() {
  const isSmallScreen = typeof window !== 'undefined' && window.innerWidth < 768
  const scale = isSmallScreen ? 2 / 3 : 1
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(W * scale)
  canvas.height = Math.round(H * scale)
  const ctx = canvas.getContext('2d')
  ctx.setTransform(scale, 0, 0, scale, 0, 0)

  const tex = new THREE.CanvasTexture(canvas)
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.SRGBColorSpace
  return { canvas, ctx, tex, scale }
}

function stripRichText(raw) {
  return String(raw || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function wrapParagraphs(ctx, text, maxWidth) {
  const paragraphs = text.split('\n')
  const wrapped = []
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean)
    if (words.length === 0) {
      wrapped.push('')
      continue
    }
    let line = words[0]
    for (let i = 1; i < words.length; i++) {
      const test = `${line} ${words[i]}`
      if (ctx.measureText(test).width > maxWidth) {
        wrapped.push(line)
        line = words[i]
      } else {
        line = test
      }
    }
    wrapped.push(line)
  }
  return wrapped
}

/**
 * TextScreenCanvas
 * High-definition futuristic terminal canvas texture
 */
function TextScreenCanvas({ screenW = 1.72, screenH = 0.95, textTitle, textContent }) {
  const invalidate = useThree((s) => s.invalidate)
  const canvasRef = useRef(null)
  const scaleRef = useRef(1)
  const [texture, setTexture] = useState(null)
  const blinkRef = useRef(0)
  const cursorVisRef = useRef(true)

  const title = stripRichText(textTitle || 'DESALEGN_DEV_TERMINAL // v2.4')
  const rawBody = textContent || 'Welcome to my digital interactive workspace.\nCrafting ultra-modern web architectures, 3D interactive graphics, and enterprise Flutter applications.\n\nStatus: Available for high-impact software engineering roles & selected freelance contracts.'
  const body = stripRichText(rawBody)

  useEffect(() => {
    const { canvas, ctx, tex, scale } = createScreenCanvas()
    canvasRef.current = canvas
    scaleRef.current = scale

    drawTextScreen(ctx, title, body, true)
    tex.needsUpdate = true
    setTexture(tex)
    invalidate()
    return () => {
      tex.dispose()
    }
  }, [invalidate, title, body])

  useFrame((state, delta) => {
    blinkRef.current += delta
    if (blinkRef.current >= 0.5) {
      blinkRef.current = 0
      cursorVisRef.current = !cursorVisRef.current
      if (canvasRef.current && texture) {
        const ctx = canvasRef.current.getContext('2d')
        ctx.setTransform(scaleRef.current, 0, 0, scaleRef.current, 0, 0)
        drawTextScreen(ctx, title, body, cursorVisRef.current)
        texture.needsUpdate = true
        state.invalidate()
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

  // Body paragraphs (wrapped cleanly within terminal bounds)
  ctx.font = '500 32px "Segoe UI", system-ui, sans-serif'
  ctx.fillStyle = '#f8fafc'
  const lines = wrapParagraphs(ctx, body, W - 160).slice(0, 12)
  let curY = 240
  lines.forEach((l) => {
    ctx.fillText(l, 80, curY)
    curY += 54
  })

  // Blinking block cursor
  if (cursorVisible && curY < H - 100) {
    ctx.fillStyle = '#38bdf8'
    ctx.fillRect(80, curY + 14, 22, 36)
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
  const invalidate = useThree((s) => s.invalidate)
  const [texture, setTexture] = useState(null)
  const resolvedUrl = getMediaUrl(imageUrl)

  useEffect(() => {
    let cancelled = false
    const { ctx, tex, scale } = createScreenCanvas()
    drawFallbackImage(ctx, resolvedUrl ? 'Loading display...' : 'No image URL specified in Admin', '🖼️ Image Display Mode')
    tex.needsUpdate = true
    setTexture(tex)
    invalidate()

    if (resolvedUrl) {
      const loadImage = (src, allowCorsRetry) => {
        const img = new Image()
        if (!src.startsWith('data:') && !src.startsWith('blob:')) {
          img.crossOrigin = 'anonymous'
        }
        img.onload = () => {
          if (cancelled) return
          ctx.setTransform(scale, 0, 0, scale, 0, 0)
          ctx.drawImage(img, 0, 0, W, H)
          const grad = ctx.createRadialGradient(W / 2, H / 2, W * 0.35, W / 2, H / 2, W * 0.7)
          grad.addColorStop(0, 'rgba(0,0,0,0)')
          grad.addColorStop(1, 'rgba(0,0,0,0.55)')
          ctx.fillStyle = grad
          ctx.fillRect(0, 0, W, H)
          tex.needsUpdate = true
          invalidate()
        }
        img.onerror = () => {
          if (cancelled) return
          if (allowCorsRetry && /^https?:\/\//i.test(src)) {
            const sep = src.includes('?') ? '&' : '?'
            loadImage(`${src}${sep}_cb=${Date.now()}`, false)
            return
          }
          ctx.setTransform(scale, 0, 0, scale, 0, 0)
          drawFallbackImage(ctx, 'Image failed to load', '🖼️ Image Display Mode')
          tex.needsUpdate = true
          invalidate()
        }
        img.src = src
      }
      loadImage(resolvedUrl, true)
    }

    return () => {
      cancelled = true
      tex.dispose()
    }
  }, [invalidate, resolvedUrl])

  if (!texture) return null

  return (
    <mesh position={[0, 0, 0.008]}>
      <planeGeometry args={[screenW, screenH]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  )
}

function drawFallbackImage(ctx, msg, heading = '🖼️ Image Display Mode') {
  ctx.fillStyle = '#0f172a'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#0284c7'
  ctx.font = 'bold 48px system-ui'
  ctx.textAlign = 'center'
  ctx.fillText(heading, W / 2, H / 2 - 30)
  ctx.fillStyle = '#94a3b8'
  ctx.font = '28px system-ui'
  ctx.fillText(msg, W / 2, H / 2 + 30)
}

/**
 * VideoScreenCanvas
 * High-performance VideoTexture renderer with mobile-safe fallback
 */
function VideoScreenCanvas({ screenW = 1.72, screenH = 0.95, videoUrl }) {
  const invalidate = useThree((s) => s.invalidate)
  const [videoTexture, setVideoTexture] = useState(null)
  const [videoReady, setVideoReady] = useState(false)
  const [videoStatus, setVideoStatus] = useState('Loading video...')
  const videoRef = useRef(null)
  const resolvedUrl = getOptimizedVideoUrl(videoUrl)

  const fallbackTexture = useMemo(() => {
    const { ctx, tex } = createScreenCanvas()
    drawFallbackImage(ctx, resolvedUrl ? videoStatus : 'No video URL specified in Admin', '🎬 Video Display Mode')
    tex.needsUpdate = true
    return tex
  }, [resolvedUrl, videoStatus])

  useEffect(() => () => fallbackTexture.dispose(), [fallbackTexture])

  useEffect(() => {
    setVideoReady(false)
    if (!resolvedUrl) {
      setVideoTexture(null)
      return
    }
    setVideoStatus('Loading video...')

    let cancelled = false
    const video = document.createElement('video')
    video.crossOrigin = 'anonymous'
    video.setAttribute('playsinline', '')
    video.setAttribute('webkit-playsinline', '')
    video.setAttribute('muted', '')
    video.loop = true
    video.muted = true
    video.playsInline = true
    video.autoplay = true
    video.preload = 'auto'
    video.src = resolvedUrl
    videoRef.current = video

    const texture = new THREE.VideoTexture(video)
    texture.minFilter = THREE.LinearFilter
    texture.magFilter = THREE.LinearFilter
    texture.generateMipmaps = false
    texture.colorSpace = THREE.SRGBColorSpace
    setVideoTexture(texture)

    const markReady = () => {
      if (cancelled) return
      if (video.readyState >= 2) {
        texture.needsUpdate = true
        setVideoReady(true)
        invalidate()
      }
    }

    const attemptPlay = () => {
      video.play().then(markReady).catch(() => {
        if (!cancelled) {
          markReady()
          if (video.readyState < 2) setVideoStatus('Tap screen to play video')
        }
      })
    }

    const onError = () => {
      if (!cancelled) {
        setVideoReady(false)
        setVideoStatus('Video failed to load')
      }
    }

    video.addEventListener('loadedmetadata', markReady)
    video.addEventListener('loadeddata', markReady)
    video.addEventListener('canplay', markReady)
    video.addEventListener('playing', markReady)
    video.addEventListener('error', onError)

    if (video.readyState >= 2) {
      markReady()
    }
    attemptPlay()

    const resumeOnGesture = () => {
      if (video.paused) attemptPlay()
    }
    window.addEventListener('pointerdown', resumeOnGesture, { passive: true })
    window.addEventListener('touchstart', resumeOnGesture, { passive: true })

    return () => {
      cancelled = true
      window.removeEventListener('pointerdown', resumeOnGesture)
      window.removeEventListener('touchstart', resumeOnGesture)
      video.removeEventListener('loadedmetadata', markReady)
      video.removeEventListener('loadeddata', markReady)
      video.removeEventListener('canplay', markReady)
      video.removeEventListener('playing', markReady)
      video.removeEventListener('error', onError)
      video.pause()
      video.removeAttribute('src')
      video.load()
      texture.dispose()
    }
  }, [resolvedUrl, invalidate])

  useFrame((state) => {
    const video = videoRef.current
    if (videoReady && videoTexture && video && video.readyState >= 2) {
      videoTexture.needsUpdate = true
      if (!video.paused) {
        state.invalidate()
      }
    }
  })

  if (!resolvedUrl || !videoTexture || !videoReady) {
    return (
      <mesh position={[0, 0, 0.008]}>
        <planeGeometry args={[screenW, screenH]} />
        <meshBasicMaterial map={fallbackTexture} toneMapped={false} />
      </mesh>
    )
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
  const invalidate = useThree((s) => s.invalidate)
  const canvasRef = useRef(null)
  const scaleRef = useRef(1)
  const [texture, setTexture] = useState(null)
  const rotRef = useRef(0)

  const title = soonTitle || 'FEATURE IN DEVELOPMENT'
  const subtitle = soonMessage || 'Exciting new project showcase & interactive modules launching soon.'

  useEffect(() => {
    const { canvas, ctx, tex, scale } = createScreenCanvas()
    canvasRef.current = canvas
    scaleRef.current = scale
    drawSoonScreen(ctx, title, subtitle, 0)
    tex.needsUpdate = true
    setTexture(tex)
    invalidate()
    return () => {
      tex.dispose()
    }
  }, [invalidate, title, subtitle])

  useFrame((state, delta) => {
    rotRef.current += delta * 1.2
    if (canvasRef.current && texture) {
      const ctx = canvasRef.current.getContext('2d')
      ctx.setTransform(scaleRef.current, 0, 0, scaleRef.current, 0, 0)
      drawSoonScreen(ctx, title, subtitle, rotRef.current)
      texture.needsUpdate = true
      state.invalidate()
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
    ctx.strokeStyle = `rgba(2, 132, 199, ${0.15 + idx * 0.08})`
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
  ctx.fillStyle = '#0284c7'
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
  const glowColor = useMemo(() => new THREE.Color('#0284c7'), [])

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
