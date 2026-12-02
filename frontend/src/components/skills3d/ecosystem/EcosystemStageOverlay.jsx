import { memo, useState } from 'react'
import { Database, Terminal, Monitor, Wrench, Scale, ArrowRight } from 'lucide-react'
import TechLogo from './TechLogo'
import { ECOSYSTEM_ENVIRONMENTS } from './ecosystemData'

const ICON_MAP = {
  database: Database,
  backend: Terminal,
  frontend: Monitor,
  tools: Wrench,
}

const SHORT_LABEL_MAP = {
  frontend: 'Frontend',
  backend: 'Backend',
  database: 'Database',
  tools: 'Tools',
}

// Left wing (Frontend + Backend) balanced against Right wing (Database + Tools)
const ORDERED_PAN_IDS = ['frontend', 'database', 'backend', 'tools']

// SVG ViewBox (420 x 300) coordinates matching the reference hub-and-spoke diagram
const RADIAL_POSITIONS_4 = [
  { x: 210, y: 46 },   // Top
  { x: 76, y: 150 },   // Left
  { x: 344, y: 150 },  // Right
  { x: 210, y: 254 },  // Bottom
]

const RADIAL_POSITIONS_5 = [
  { x: 230, y: 44 },   // Top-center
  { x: 84, y: 80 },    // Upper-left
  { x: 80, y: 216 },   // Lower-left
  { x: 212, y: 256 },  // Bottom-center
  { x: 342, y: 168 },  // Middle-right
]

const CENTER_POS = { x: 210, y: 150 }

function computeArrowSegment(target, hubRadius = 46, nodeRx = 54, nodeRy = 32) {
  const dx = target.x - CENTER_POS.x
  const dy = target.y - CENTER_POS.y
  const dist = Math.hypot(dx, dy) || 1
  const ux = dx / dist
  const uy = dy / dist

  // Approximate intersection with outer oval perimeter along vector (-ux, -uy)
  const ovalOffset = Math.hypot(ux * nodeRx, uy * nodeRy) || nodeRx
  const startX = CENTER_POS.x + ux * (hubRadius + 4)
  const startY = CENTER_POS.y + uy * (hubRadius + 4)
  const endX = target.x - ux * Math.min(dist * 0.45, Math.max(30, ovalOffset * 0.62))
  const endY = target.y - uy * Math.min(dist * 0.45, Math.max(24, ovalOffset * 0.56))

  return { x1: startX, y1: startY, x2: endX, y2: endY }
}

function TechIconChip({ tech, darkMode }) {
  // Ensure bright yellow JavaScript logo stays sharp in light mode too
  const forceDarkChip = !darkMode && tech.id === 'javascript'
  return (
    <span
      className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center shrink-0 border ${
        forceDarkChip
          ? 'bg-slate-900 border-slate-700'
          : darkMode
            ? 'bg-slate-900 border-slate-600'
            : 'bg-white border-slate-300 shadow-2xs'
      }`}
    >
      <TechLogo
        techId={tech.id}
        size={17}
        darkMode={forceDarkChip ? true : darkMode}
      />
    </span>
  )
}

function RadialCategoryDiagram({ env, darkMode, onSelectTech }) {
  const Icon = ICON_MAP[env.id] || Database
  const coords = env.technologies.length >= 5 ? RADIAL_POSITIONS_5 : RADIAL_POSITIONS_4
  const markerId = `arrow-${env.id}`
  const strokeColor = env.themeColor || '#6C2BFF'

  return (
    <>
      {/* ── Desktop & Tablet Radial Hub-and-Spoke Diagram (>= 640px) ── */}
      <div className="hidden sm:block relative w-full aspect-[420/300] max-h-[340px] mx-auto select-none">
        {/* Directional SVG Arrows from Central Hub to Each Tech Oval */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox="0 0 420 300"
          preserveAspectRatio="xMidYMid meet"
          aria-hidden="true"
        >
          <defs>
            <marker
              id={markerId}
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill={strokeColor} />
            </marker>
          </defs>

          {env.technologies.map((tech, idx) => {
            const target = coords[idx]
            if (!target) return null
            const seg = computeArrowSegment(target)
            return (
              <line
                key={tech.id}
                x1={seg.x1}
                y1={seg.y1}
                x2={seg.x2}
                y2={seg.y2}
                stroke={strokeColor}
                strokeWidth="2"
                strokeLinecap="round"
                markerEnd={`url(#${markerId})`}
                className="opacity-85"
              />
            )
          })}
        </svg>

        {/* Central Hub Circle (Category Name + Icon) */}
        <div
          style={{ left: '50%', top: '50%', transform: 'translate(-50%, -50%)', borderColor: strokeColor }}
          className="absolute z-20 w-[96px] h-[96px] lg:w-[106px] lg:h-[106px] rounded-full border-2 bg-slate-100 dark:bg-slate-800 shadow-md flex flex-col items-center justify-center text-center px-2"
        >
          <div
            className="w-8 h-8 rounded-full flex items-center justify-center text-white mb-1 shadow-xs"
            style={{ backgroundColor: strokeColor }}
          >
            <Icon size={16} />
          </div>
          <span className="text-xs font-extrabold text-slate-900 dark:text-white leading-tight">
            {SHORT_LABEL_MAP[env.id] || env.name}
          </span>
        </div>

        {/* Outer Satellite Tech Oval Nodes */}
        {env.technologies.map((tech, idx) => {
          const target = coords[idx]
          if (!target) return null
          return (
            <button
              key={tech.id}
              type="button"
              onClick={() => onSelectTech(tech.id)}
              style={{
                left: `${(target.x / 420) * 100}%`,
                top: `${(target.y / 300) * 100}%`,
                transform: 'translate(-50%, -50%)',
                borderColor: strokeColor,
              }}
              className="group absolute z-20 min-w-[114px] max-w-[136px] px-3 py-2 rounded-full border-2 bg-slate-100 hover:bg-white dark:bg-slate-800 dark:hover:bg-slate-700 shadow-sm hover:shadow-md transition-all duration-200 cursor-pointer flex items-center gap-2 focus:outline-none focus:ring-2 focus:ring-[#6C2BFF]/40"
              aria-label={`${tech.name} — ${tech.proficiency}%`}
            >
              <TechIconChip tech={tech} darkMode={darkMode} />
              <div className="min-w-0 text-left">
                <div className="text-[11px] lg:text-xs font-extrabold text-slate-900 dark:text-white leading-tight truncate group-hover:text-[#6C2BFF] dark:group-hover:text-cyan-300">
                  {tech.name}
                </div>
                <div className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                  {tech.proficiency}%
                </div>
              </div>
            </button>
          )
        })}
      </div>

      {/* ── Mobile Responsive Branching Hub-and-Spoke Layout (< 640px) ── */}
      <div className="sm:hidden flex flex-col items-center gap-3 pt-1">
        <div
          style={{ borderColor: strokeColor }}
          className="px-5 py-2.5 rounded-full border-2 bg-slate-100 dark:bg-slate-800 shadow-sm flex items-center gap-2.5"
        >
          <span
            className="w-7 h-7 rounded-full flex items-center justify-center text-white shrink-0"
            style={{ backgroundColor: strokeColor }}
          >
            <Icon size={14} />
          </span>
          <span className="text-xs font-extrabold text-slate-900 dark:text-white">
            {SHORT_LABEL_MAP[env.id] || env.name} Hub
          </span>
        </div>

        {/* Connector Stem */}
        <div className="w-0.5 h-3 rounded-full" style={{ backgroundColor: strokeColor }} aria-hidden="true" />

        {/* Oval Satellite Pills */}
        <div className="w-full grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5">
          {env.technologies.map((tech) => (
            <button
              key={tech.id}
              type="button"
              onClick={() => onSelectTech(tech.id)}
              style={{ borderColor: strokeColor }}
              className="group w-full px-3 py-2 rounded-full border-2 bg-slate-100 hover:bg-white dark:bg-slate-800 dark:hover:bg-slate-700 shadow-xs transition-all cursor-pointer flex items-center justify-between gap-2 text-left"
              aria-label={`${tech.name} — ${tech.proficiency}%`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <TechIconChip tech={tech} darkMode={darkMode} />
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                    {tech.name}
                  </div>
                  <div className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                    {tech.proficiency}%
                  </div>
                </div>
              </div>
              <ArrowRight size={12} className="shrink-0 opacity-60" style={{ color: strokeColor }} />
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

export const EcosystemStageOverlay = memo(function EcosystemStageOverlay({
  onSelectTech,
  activeFilter = 'all',
  darkMode = false,
}) {
  const [selectedQuadrant, setSelectedQuadrant] = useState(activeFilter)

  const orderedEnvs = ORDERED_PAN_IDS
    .map((id) => ECOSYSTEM_ENVIRONMENTS.find((env) => env.id === id))
    .filter(Boolean)

  return (
    <div
      data-testid="skills-balanced-stage"
      className="relative w-full rounded-3xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1a1a2e] p-4 sm:p-6 lg:p-8 shadow-xl text-slate-900 dark:text-white transition-colors duration-300"
    >
      {/* Fixed-Color Balanced Header & Category Filter */}
      <div className="flex flex-col items-center mb-6">
        <div className="flex flex-wrap items-center justify-center gap-2 mb-4">
          <button
            type="button"
            onClick={() => setSelectedQuadrant('all')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
              selectedQuadrant === 'all'
                ? 'bg-[#6C2BFF] border-[#6C2BFF] text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#6C2BFF]'
            }`}
          >
            <Scale size={13} />
            <span>Balanced Stack</span>
          </button>

          {orderedEnvs.map((env) => {
            const Icon = ICON_MAP[env.id] || Database
            const isActive = selectedQuadrant === env.id
            return (
              <button
                key={env.id}
                type="button"
                onClick={() => setSelectedQuadrant((prev) => (prev === env.id ? 'all' : env.id))}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                  isActive
                    ? 'text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500'
                }`}
                style={
                  isActive
                    ? {
                        backgroundColor: env.themeColor,
                        borderColor: env.themeColor,
                      }
                    : undefined
                }
              >
                <Icon size={13} style={!isActive ? { color: env.themeColor } : undefined} />
                <span>{SHORT_LABEL_MAP[env.id] || env.name}</span>
              </button>
            )
          })}
        </div>

        {/* Equilibrium Balance Bar Matching Other Sections' Solid Borders & Accent */}
        <div className="hidden md:flex items-center justify-center w-full max-w-3xl gap-3">
          <div className="flex-1 flex items-center justify-end gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Frontend + Backend
            </span>
            <div className="h-[2px] flex-1 bg-slate-300 dark:bg-slate-700 rounded-full" />
          </div>

          <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 border-2 border-[#6C2BFF] flex items-center justify-center shadow-xs shrink-0">
            <Scale size={16} className="text-[#6C2BFF] dark:text-indigo-400" />
          </div>

          <div className="flex-1 flex items-center justify-start gap-2">
            <div className="h-[2px] flex-1 bg-slate-300 dark:bg-slate-700 rounded-full" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Database + Tools
            </span>
          </div>
        </div>
      </div>

      {/* Symmetrical 2x2 Radial Diagram Cards: Left (Frontend/Backend) | Right (Database/Tools) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 lg:gap-6">
        {orderedEnvs.map((env) => {
          const Icon = ICON_MAP[env.id] || Database
          const isDimmed = selectedQuadrant !== 'all' && selectedQuadrant !== env.id

          return (
            <div
              key={env.id}
              data-testid={`balance-pan-${env.id}`}
              className={`rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#161f30] p-4 sm:p-5 shadow-md transition-all duration-300 ${
                isDimmed ? 'opacity-40' : 'opacity-100'
              }`}
              style={{
                borderTop: `4px solid ${env.themeColor}`,
              }}
            >
              {/* Card Title Header */}
              <div className="flex items-center justify-between gap-2 pb-3 mb-2 border-b border-slate-200 dark:border-slate-700/80">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-8 h-8 rounded-xl text-white flex items-center justify-center shadow-xs shrink-0"
                    style={{ backgroundColor: env.themeColor }}
                  >
                    <Icon size={16} />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight leading-none">
                      {SHORT_LABEL_MAP[env.id] || env.name}
                    </h3>
                    <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-0.5">
                      {env.subtitle}
                    </p>
                  </div>
                </div>

                <span
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-bold border bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600"
                >
                  {env.technologies.length} Skills
                </span>
              </div>

              {/* Hub-and-Spoke Radial Diagram with Arrows & Exact Brand Icons */}
              <RadialCategoryDiagram
                env={env}
                darkMode={darkMode}
                onSelectTech={onSelectTech}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
})

export default EcosystemStageOverlay
