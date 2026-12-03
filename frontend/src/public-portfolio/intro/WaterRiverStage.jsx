import { useEffect, useRef, memo } from 'react'

// Normalized timestamps across the full 10s (10000ms) splash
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

function createDroplets(count) {
  return Array.from({ length: count }, (_, i) => {
    const spreadRatio = i / count
    const angle = spreadRatio * Math.PI * 2 + ((i % 5) - 2) * 0.06
    // Distribute outward across horizontal directions (land plane) with varied upward crown loft
    const dirX = Math.cos(angle)
    const depthTilt = Math.sin(angle)
    const reach = 0.16 + ((i * 41) % 100) / 135
    const loft = 0.08 + ((i * 29) % 100) / 260
    const lane = i % 5
    const side = dirX < 0 ? -1 : 1
    return {
      angle,
      dirX,
      depthTilt,
      reach,
      loft,
      lane,
      side,
      size: 2.0 + (i % 4) * 1.1,
      phase: (i * 0.6180339) % 1,
      hueShift: i % 3,
    }
  })
}

function drawHorizonAndLand(ctx, width, height, cx, surfaceY, progress) {
  // Subtle dark atmospheric sky glow at top center before and during drop
  const beamAlpha = progress < DROP_END
    ? 0.28 + 0.18 * (progress / DROP_END)
    : Math.max(0.08, 0.28 * (1 - (progress - DROP_END) * 1.8))

  const beamGrad = ctx.createRadialGradient(cx, 0, 8, cx, surfaceY * 0.45, Math.max(width, height) * 0.48)
  beamGrad.addColorStop(0, `rgba(125, 211, 252, ${beamAlpha})`)
  beamGrad.addColorStop(0.4, `rgba(14, 165, 233, ${beamAlpha * 0.45})`)
  beamGrad.addColorStop(1, 'rgba(2, 6, 23, 0)')
  ctx.fillStyle = beamGrad
  ctx.fillRect(0, 0, width, surfaceY + 40)

  // Terrain/land silhouettes along horizon edge
  const terrainFade = progress < COMBINE_END ? 0.85 : Math.max(0.35, 0.85 - (progress - COMBINE_END) * 1.1)
  ctx.save()
  ctx.globalAlpha = terrainFade
  ctx.fillStyle = '#061124'
  ctx.beginPath()
  ctx.moveTo(0, surfaceY + 12)
  ctx.quadraticCurveTo(width * 0.16, surfaceY - 22, width * 0.34, surfaceY + 4)
  ctx.quadraticCurveTo(width * 0.5, surfaceY + 10, width * 0.68, surfaceY + 2)
  ctx.quadraticCurveTo(width * 0.85, surfaceY - 24, width, surfaceY + 10)
  ctx.lineTo(width, height)
  ctx.lineTo(0, height)
  ctx.closePath()
  ctx.fill()

  // Subtle horizontal water/land plane sheen
  const horizonGrad = ctx.createLinearGradient(0, surfaceY - 2, width, surfaceY - 2)
  horizonGrad.addColorStop(0, 'rgba(14, 165, 233, 0.04)')
  horizonGrad.addColorStop(0.5, 'rgba(125, 211, 252, 0.42)')
  horizonGrad.addColorStop(1, 'rgba(14, 165, 233, 0.04)')
  ctx.strokeStyle = horizonGrad
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(0, surfaceY)
  ctx.lineTo(width, surfaceY)
  ctx.stroke()
  ctx.restore()
}

function drawSkyDrop(ctx, cx, surfaceY, progress) {
  const fallT = easeInCubic(progress / DROP_END)
  const startY = -36
  const y = lerp(startY, surfaceY, fallT)
  const stretch = 1 + fallT * 0.55

  // Anticipatory highlight on land/water surface right beneath falling drop
  const spotRadius = 18 + fallT * 52
  const spotGrad = ctx.createRadialGradient(cx, surfaceY, 2, cx, surfaceY, spotRadius)
  spotGrad.addColorStop(0, `rgba(186, 230, 253, ${0.15 + fallT * 0.45})`)
  spotGrad.addColorStop(1, 'rgba(14, 165, 233, 0)')
  ctx.save()
  ctx.scale(1, 0.35)
  ctx.fillStyle = spotGrad
  ctx.beginPath()
  ctx.arc(cx, surfaceY / 0.35, spotRadius, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // Vertical sky light trail behind falling water point
  const trailLen = 75 + fallT * 95
  const trailGrad = ctx.createLinearGradient(cx, y - trailLen, cx, y)
  trailGrad.addColorStop(0, 'rgba(56, 189, 248, 0)')
  trailGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.42)')
  trailGrad.addColorStop(1, 'rgba(224, 242, 254, 0.95)')
  ctx.strokeStyle = trailGrad
  ctx.lineWidth = 3.2
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(cx, y - trailLen)
  ctx.lineTo(cx, y)
  ctx.stroke()

  // Single glossy teardrop point descending from sky to land
  ctx.save()
  ctx.translate(cx, y)
  ctx.scale(1, stretch)
  ctx.shadowColor = '#38bdf8'
  ctx.shadowBlur = 24
  const dropGrad = ctx.createRadialGradient(-2, -3, 1, 0, 0, 14)
  dropGrad.addColorStop(0, '#ffffff')
  dropGrad.addColorStop(0.35, '#bae6fd')
  dropGrad.addColorStop(0.75, '#0ea5e9')
  dropGrad.addColorStop(1, 'rgba(2, 132, 199, 0.2)')
  ctx.fillStyle = dropGrad
  ctx.beginPath()
  ctx.moveTo(0, -15)
  ctx.bezierCurveTo(10, -2, 11, 9, 0, 13)
  ctx.bezierCurveTo(-11, 9, -10, -2, 0, -15)
  ctx.fill()
  ctx.restore()
}

function drawImpactRipples(ctx, cx, surfaceY, progress, maxRadius) {
  if (progress < DROP_END || progress > COMBINE_END + 0.08) return
  const rippleP = (progress - DROP_END) / (COMBINE_END + 0.08 - DROP_END)
  for (let ring = 0; ring < 4; ring++) {
    const localP = clamp01(rippleP * 1.45 - ring * 0.16)
    if (localP <= 0 || localP >= 1) continue
    const r = easeOutCubic(localP) * maxRadius * (0.42 + ring * 0.15)
    ctx.save()
    ctx.strokeStyle = `rgba(125, 211, 252, ${(1 - localP) * 0.62})`
    ctx.lineWidth = 2.6 - localP * 1.5
    ctx.shadowColor = '#38bdf8'
    ctx.shadowBlur = 10
    ctx.beginPath()
    ctx.ellipse(cx, surfaceY, r, r * 0.24, 0, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }
}

function drawImpactCrown(ctx, width, height, cx, surfaceY, progress) {
  if (progress < DROP_END || progress > SCATTER_END + 0.08) return
  const crownP = clamp01((progress - DROP_END) / (SCATTER_END + 0.08 - DROP_END))
  const rise = Math.sin(crownP * Math.PI)
  const spread = easeOutCubic(crownP) * Math.min(width * 0.28, 220)
  const crownHeight = Math.min(height * 0.17, 130) * rise
  const fade = 1 - Math.pow(crownP, 2.2)

  ctx.save()
  ctx.globalAlpha = fade * 0.92
  ctx.shadowColor = '#38bdf8'
  ctx.shadowBlur = 16

  const rays = 11
  for (let i = 0; i < rays; i++) {
    const frac = (i / (rays - 1)) * 2 - 1 // -1 .. +1
    const baseOffset = frac * spread * 0.45
    const tipX = cx + frac * spread
    const tipY = surfaceY - crownHeight * (1 - Math.abs(frac) * 0.45)
    const ctrlX = cx + frac * spread * 0.65
    const ctrlY = surfaceY - crownHeight * 0.35

    const grad = ctx.createLinearGradient(cx + baseOffset, surfaceY, tipX, tipY)
    grad.addColorStop(0, 'rgba(14, 165, 233, 0.78)')
    grad.addColorStop(0.65, 'rgba(125, 211, 252, 0.92)')
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.95)')

    ctx.strokeStyle = grad
    ctx.lineWidth = Math.max(1.5, 4.2 * (1 - Math.abs(frac) * 0.45))
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(cx + baseOffset * 0.4, surfaceY)
    ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY)
    ctx.stroke()

    // Glistening bead at the tip of each crown plume
    ctx.fillStyle = '#e0f2fe'
    ctx.beginPath()
    ctx.arc(tipX, tipY, 2.4 + (1 - Math.abs(frac)) * 1.4, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

function getStreamPoint(t, lane, side, width, height, cx, confluenceY) {
  // Distributed water tributaries winding across the land plane from both sides & bottom corners into the central river
  const laneSpread = (lane - 2) * (height * 0.075)
  const startX = side < 0 ? width * 0.04 : width * 0.96
  const startY = confluenceY + height * 0.16 + laneSpread * 1.15
  const ctrl1X = lerp(startX, cx, 0.38)
  const ctrl1Y = confluenceY + laneSpread * 0.55 + Math.sin(lane * 1.4 + side) * (height * 0.055)
  const ctrl2X = lerp(startX, cx, 0.74)
  const ctrl2Y = confluenceY + height * 0.04 + laneSpread * 0.18 - Math.cos(lane * 1.2) * (height * 0.03)
  const endX = cx
  const endY = confluenceY

  const inv = 1 - t
  const x =
    inv * inv * inv * startX +
    3 * inv * inv * t * ctrl1X +
    3 * inv * t * t * ctrl2X +
    t * t * t * endX
  const y =
    inv * inv * inv * startY +
    3 * inv * inv * t * ctrl1Y +
    3 * inv * t * t * ctrl2Y +
    t * t * t * endY
  return { x, y }
}

function drawRiverStreams(ctx, width, height, cx, confluenceY, progress) {
  if (progress < SCATTER_END - 0.03) return
  const combineT = clamp01((progress - (SCATTER_END - 0.03)) / (COMBINE_END - (SCATTER_END - 0.03)))
  const postRevealFade = progress > COMBINE_END
    ? clamp01(1 - (progress - COMBINE_END) / 0.16)
    : 1
  if (postRevealFade <= 0) return

  const alpha = Math.min(1, combineT * 1.5) * postRevealFade
  const colors = ['#0369a1', '#0284c7', '#38bdf8', '#7dd3fc', '#e0f2fe']

  for (const side of [-1, 1]) {
    for (let lane = 0; lane < 5; lane++) {
      ctx.save()
      ctx.strokeStyle = colors[lane]
      ctx.globalAlpha = alpha * (lane === 2 ? 0.92 : 0.56)
      ctx.lineWidth = lane === 2 ? 5.2 : 2.6
      ctx.shadowColor = '#38bdf8'
      ctx.shadowBlur = lane === 2 ? 18 : 10
      ctx.lineCap = 'round'
      ctx.beginPath()

      const steps = 32
      const startFrac = progress > COMBINE_END ? clamp01((progress - COMBINE_END) / 0.16) * 0.65 : 0
      const endFrac = easeInOutCubic(combineT)
      for (let s = 0; s <= steps; s++) {
        const t = lerp(startFrac, Math.max(startFrac + 0.02, endFrac), s / steps)
        const pt = getStreamPoint(t, lane, side, width, height, cx, confluenceY)
        if (s === 0) ctx.moveTo(pt.x, pt.y)
        else ctx.lineTo(pt.x, pt.y)
      }
      ctx.stroke()
      ctx.restore()
    }
  }
}

function getScatterPosition(d, scatterT, width, height, cx, surfaceY) {
  const maxReach = Math.max(width, height) * 0.44 * d.reach
  const x = cx + d.dirX * maxReach * scatterT
  // Parabolic arc rising from impact then settling down across the land/water plane
  const arcLift = Math.sin(scatterT * Math.PI) * height * d.loft
  const groundOffset = d.depthTilt * height * 0.14 * scatterT
  const y = surfaceY + groundOffset - arcLift
  return { x, y }
}

function drawDroplets(ctx, droplets, width, height, cx, surfaceY, confluenceY, progress) {
  if (progress < DROP_END || progress > COMBINE_END + 0.14) return
  const palette = ['#e0f2fe', '#7dd3fc', '#38bdf8']

  droplets.forEach((d) => {
    let x = cx
    let y = surfaceY
    let alpha = 1
    let size = d.size

    if (progress < SCATTER_END) {
      // Step 2: distribute in all different directions with ballistic arcs & spray tails
      const scatterT = easeOutCubic((progress - DROP_END) / (SCATTER_END - DROP_END))
      const pos = getScatterPosition(d, scatterT, width, height, cx, surfaceY)
      const prevPos = getScatterPosition(d, Math.max(0, scatterT - 0.09), width, height, cx, surfaceY)
      x = pos.x
      y = pos.y
      alpha = 0.96

      ctx.save()
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.5)'
      ctx.lineWidth = Math.max(1, d.size * 0.65)
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(prevPos.x, prevPos.y)
      ctx.lineTo(x, y)
      ctx.stroke()
      ctx.restore()
    } else if (progress < COMBINE_END) {
      // Step 3: dispersed droplets gather across land into the flowing river channels
      const scatterEndPos = getScatterPosition(d, 1, width, height, cx, surfaceY)
      const combineT = easeInOutCubic((progress - SCATTER_END) / (COMBINE_END - SCATTER_END))
      const streamT = clamp01(0.08 + combineT * 0.78 + d.phase * 0.12)
      const target = getStreamPoint(streamT, d.lane, d.side, width, height, cx, confluenceY)
      x = lerp(scatterEndPos.x, target.x, combineT)
      y = lerp(scatterEndPos.y, target.y, combineT)
      alpha = 0.94
    } else {
      // Final river surge into the central profile ring
      const surgeT = easeInOutCubic((progress - COMBINE_END) / 0.14)
      const streamT = lerp(0.45 + d.phase * 0.4, 1, surgeT)
      const pt = getStreamPoint(streamT, d.lane, d.side, width, height, cx, confluenceY)
      x = lerp(pt.x, cx, surgeT * 0.92)
      y = lerp(pt.y, confluenceY, surgeT * 0.92)
      alpha = 1 - surgeT
      size = d.size * (1 - surgeT * 0.35)
    }

    if (alpha <= 0.01) return

    ctx.save()
    ctx.globalAlpha = Math.max(0, alpha)
    ctx.fillStyle = palette[d.hueShift]
    ctx.shadowColor = '#38bdf8'
    ctx.shadowBlur = 10
    ctx.beginPath()
    ctx.arc(x, y, size, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  })
}

function drawProfileWaveCrest(ctx, droplets, width, height, cx, confluenceY, progress) {
  if (progress < COMBINE_END - 0.04) return
  const waveP = clamp01((progress - (COMBINE_END - 0.04)) / (1 - (COMBINE_END - 0.04)))
  const revealScale = easeOutCubic(Math.min(1, waveP * 2.2))

  // Glowing portal aura behind the emerging profile portrait
  const glowRadius = (46 + revealScale * 115)
  const glow = ctx.createRadialGradient(cx, confluenceY, 8, cx, confluenceY, glowRadius)
  glow.addColorStop(0, `rgba(186, 230, 253, ${0.42 * revealScale})`)
  glow.addColorStop(0.45, `rgba(14, 165, 233, ${0.32 * revealScale})`)
  glow.addColorStop(1, 'rgba(2, 132, 199, 0)')
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(cx, confluenceY, glowRadius, 0, Math.PI * 2)
  ctx.fill()

  // Framing cresting water wings below and around the profile card (panel 4 motion)
  const baseWaveY = confluenceY + Math.min(height * 0.22, 170)
  const wingSpread = width * 0.46 * revealScale

  for (const side of [-1, 1]) {
    for (let layer = 0; layer < 3; layer++) {
      const crestH = (44 + layer * 24) * revealScale + Math.sin(waveP * Math.PI * 3 + layer) * 6
      const outerX = cx + side * wingSpread * (0.72 + layer * 0.14)
      const outerY = baseWaveY - crestH * (0.55 + layer * 0.18)
      const midX = cx + side * wingSpread * 0.34
      const midY = baseWaveY + 18 - layer * 10

      ctx.save()
      const grad = ctx.createLinearGradient(cx, baseWaveY, outerX, outerY)
      grad.addColorStop(0, 'rgba(2, 132, 199, 0.55)')
      grad.addColorStop(0.55, 'rgba(56, 189, 248, 0.72)')
      grad.addColorStop(1, 'rgba(224, 242, 254, 0.25)')
      ctx.strokeStyle = grad
      ctx.lineWidth = 4 - layer * 0.9
      ctx.shadowColor = '#38bdf8'
      ctx.shadowBlur = 14
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(cx, baseWaveY + 12)
      ctx.quadraticCurveTo(midX, midY, outerX, outerY)
      ctx.stroke()
      ctx.restore()
    }
  }

  // Drifting water spray pearls around the cresting wings
  droplets.slice(0, 36).forEach((d, idx) => {
    const side = idx % 2 === 0 ? -1 : 1
    const drift = (waveP + d.phase * 0.6) % 1
    const px = cx + side * (55 + d.reach * width * 0.42 * revealScale + drift * 22)
    const py = baseWaveY - Math.sin(drift * Math.PI) * (50 + d.loft * 180)
    const pa = Math.sin(drift * Math.PI) * 0.78 * revealScale
    if (pa <= 0.02) return

    ctx.save()
    ctx.globalAlpha = pa
    ctx.fillStyle = idx % 3 === 0 ? '#e0f2fe' : '#38bdf8'
    ctx.shadowColor = '#38bdf8'
    ctx.shadowBlur = 8
    ctx.beginPath()
    ctx.arc(px, py, d.size * 0.85, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  })
}

function WaterRiverStage({ durationMs = 10000, startedAtMs = 0 }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined

    let ctx = null
    try {
      ctx = canvas.getContext('2d')
    } catch {
      return undefined
    }
    if (!ctx) return undefined

    const droplets = createDroplets(76)
    let rafId = null
    const start = startedAtMs || performance.now()

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const width = window.innerWidth || 1024
      const height = window.innerHeight || 768
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      return { width, height }
    }

    let dims = syncSize()
    const onResize = () => {
      dims = syncSize()
    }
    window.addEventListener('resize', onResize, { passive: true })

    const renderFrame = (now) => {
      const elapsed = now - start
      const progress = clamp01(elapsed / durationMs)
      const { width, height } = dims
      const cx = width / 2
      const surfaceY = height * 0.56
      const confluenceY = height * 0.43

      ctx.clearRect(0, 0, width, height)

      drawHorizonAndLand(ctx, width, height, cx, surfaceY, progress)

      if (progress < DROP_END) {
        drawSkyDrop(ctx, cx, surfaceY, progress)
      }

      drawImpactRipples(ctx, cx, surfaceY, progress, Math.min(width, height) * 0.58)
      drawImpactCrown(ctx, width, height, cx, surfaceY, progress)
      drawRiverStreams(ctx, width, height, cx, confluenceY, progress)
      drawDroplets(ctx, droplets, width, height, cx, surfaceY, confluenceY, progress)
      drawProfileWaveCrest(ctx, droplets, width, height, cx, confluenceY, progress)

      if (progress < 1) {
        rafId = requestAnimationFrame(renderFrame)
      }
    }

    rafId = requestAnimationFrame(renderFrame)

    return () => {
      window.removeEventListener('resize', onResize)
      if (rafId) cancelAnimationFrame(rafId)
    }
  }, [durationMs, startedAtMs])

  return (
    <canvas
      ref={canvasRef}
      data-testid="water-river-splash"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  )
}

export default memo(WaterRiverStage)
