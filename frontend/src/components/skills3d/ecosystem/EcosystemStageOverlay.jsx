import { memo, useState } from 'react'
import { Database, Terminal, Monitor, Wrench, Scale } from 'lucide-react'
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

// Symmetrical balance order: Left (Frontend + Backend), Right (Database + Tools)
const ORDERED_PAN_IDS = ['frontend', 'database', 'backend', 'tools']

function OrbitingTechOrb3D({ tech, angleDeg, darkMode, onSelectTech }) {
  const rad = (angleDeg * Math.PI) / 180
  // Circular orbit percentage from stage center (radius ~36% of stage box)
  const orbitPct = 36
  const leftPct = 50 + orbitPct * Math.cos(rad)
  const topPct = 50 + orbitPct * Math.sin(rad)

  // Keep bright yellow JavaScript logo crisp in light mode
  const forceDarkBadge = !darkMode && tech.id === 'javascript'

  return (
    <div
      style={{
        left: `${leftPct.toFixed(2)}%`,
        top: `${topPct.toFixed(2)}%`,
        transform: 'translate(-50%, -50%)',
      }}
      className="absolute z-20"
    >
      {/* Counter-rotates at the exact same speed so icon and hover label stay upright */}
      <div className="skill-orbit-counter">
        <button
          type="button"
          onClick={() => onSelectTech(tech.id)}
          aria-label={tech.name}
          title={tech.name}
          className="group relative flex items-center justify-center focus:outline-none cursor-pointer"
        >
          {/* 3D Sculpted Sphere / Puck Medallion — Icon Only */}
          <span
            className={`relative w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center border-2 transition-transform duration-300 group-hover:scale-115 group-focus-visible:scale-115 ${
              forceDarkBadge
                ? 'bg-slate-900 border-slate-700'
                : darkMode
                  ? 'bg-slate-800 border-slate-600'
                  : 'bg-white border-slate-300'
            }`}
            style={{
              transform: 'perspective(500px) rotateX(10deg)',
              boxShadow: darkMode
                ? '0 8px 0 #0f172a, 0 14px 20px rgba(0, 0, 0, 0.55), inset 0 2px 3px rgba(255, 255, 255, 0.16)'
                : '0 7px 0 #cbd5e1, 0 12px 18px rgba(15, 23, 42, 0.16), inset 0 2px 4px rgba(255, 255, 255, 0.95)',
            }}
          >
            {/* Subtle top-left specular highlight for 3D spherical gloss */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1 left-2 w-4 h-2 rounded-full bg-white/40 dark:bg-white/15 blur-[1px]"
            />

            <TechLogo
              techId={tech.id}
              size={24}
              darkMode={forceDarkBadge ? true : darkMode}
            />
          </span>

          {/* Hover / Focus Name Tooltip (Hidden until hovered) */}
          <span
            role="tooltip"
            className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-1 rounded-lg text-[11px] font-extrabold tracking-tight bg-slate-900 text-white dark:bg-white dark:text-slate-900 border border-slate-700 dark:border-slate-300 shadow-lg opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 group-focus-visible:opacity-100 group-focus-visible:translate-y-0 transition-all duration-200 z-40"
          >
            {tech.name}
          </span>
        </button>
      </div>
    </div>
  )
}

function OrbitCategoryCard({ env, isDimmed, darkMode, onSelectTech }) {
  const Icon = ICON_MAP[env.id] || Database
  const count = env.technologies.length

  return (
    <div
      data-testid={`balance-pan-${env.id}`}
      className={`rounded-3xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-[#161f30] p-4 sm:p-5 shadow-md transition-opacity duration-300 ${
        isDimmed ? 'opacity-40' : 'opacity-100'
      }`}
    >
      {/* Fixed-Color Card Header */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-700/80">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#6C2BFF] text-white flex items-center justify-center shadow-xs shrink-0">
            <Icon size={16} />
          </div>
          <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight">
            {SHORT_LABEL_MAP[env.id] || env.name}
          </h3>
        </div>

        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600">
          {count} Icons
        </span>
      </div>

      {/* Circular Auto-Rotating 3D Orbit Stage */}
      <div className="skill-orbit-stage relative w-full max-w-[310px] sm:max-w-[340px] aspect-square mx-auto my-2 flex items-center justify-center select-none">
        {/* Static Orbit Track Ring */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute w-[72%] h-[72%] rounded-full border-2 border-dashed border-slate-300 dark:border-slate-600/80"
        />

        {/* Central 3D Category Hub */}
        <div
          className="relative z-10 w-20 h-20 sm:w-24 sm:h-24 rounded-full border-2 border-[#6C2BFF]/70 dark:border-[#8B5CF6]/70 bg-slate-100 dark:bg-slate-800 flex flex-col items-center justify-center text-center px-2"
          style={{
            transform: 'perspective(500px) rotateX(10deg)',
            boxShadow: darkMode
              ? '0 8px 0 #0f172a, 0 14px 24px rgba(0, 0, 0, 0.5)'
              : '0 7px 0 #cbd5e1, 0 12px 20px rgba(15, 23, 42, 0.14)',
          }}
        >
          <Icon size={20} className="text-[#6C2BFF] dark:text-indigo-400 mb-1" />
          <span className="text-[11px] sm:text-xs font-black text-slate-900 dark:text-white leading-tight">
            {SHORT_LABEL_MAP[env.id] || env.name}
          </span>
        </div>

        {/* Slowly Rotating Satellite Ring of 3D Skill Icons */}
        <div className="skill-orbit-track absolute inset-0">
          {env.technologies.map((tech, idx) => {
            const angleDeg = -90 + (idx * 360) / count
            return (
              <OrbitingTechOrb3D
                key={tech.id}
                tech={tech}
                angleDeg={angleDeg}
                darkMode={darkMode}
                onSelectTech={onSelectTech}
              />
            )
          })}
        </div>
      </div>
    </div>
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
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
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
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#6C2BFF] border-[#6C2BFF] text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#6C2BFF]'
                }`}
              >
                <Icon size={13} />
                <span>{SHORT_LABEL_MAP[env.id] || env.name}</span>
              </button>
            )
          })}
        </div>

        {/* Equilibrium Balance Beam */}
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

      {/* Symmetrical 2x2 Balanced Orbit Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 lg:gap-6">
        {orderedEnvs.map((env) => (
          <OrbitCategoryCard
            key={env.id}
            env={env}
            isDimmed={selectedQuadrant !== 'all' && selectedQuadrant !== env.id}
            darkMode={darkMode}
            onSelectTech={onSelectTech}
          />
        ))}
      </div>
    </div>
  )
})

export default EcosystemStageOverlay
