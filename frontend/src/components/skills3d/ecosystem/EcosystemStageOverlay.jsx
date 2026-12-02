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
  database: 'DB (Database)',
  tools: 'Tools & Cloud',
}

// Balance arrangement: Left wing (Frontend + Backend) vs Right wing (DB + Tools)
const ORDERED_PAN_IDS = ['frontend', 'database', 'backend', 'tools']

function WireframeBackdrop({ themeColor }) {
  return (
    <div
      className="pointer-events-none absolute inset-x-3 top-10 h-28 flex items-center justify-center gap-2 opacity-25 select-none overflow-hidden"
      aria-hidden="true"
    >
      <div
        className="w-20 h-20 rounded-xl border bg-slate-900/40 backdrop-blur-xs -rotate-3 translate-y-2 p-2 space-y-1.5"
        style={{ borderColor: `${themeColor}55` }}
      >
        <div className="h-1.5 w-8 rounded-full bg-white/30" />
        <div className="h-1 w-12 rounded-full bg-white/15" />
        <div className="h-6 rounded-md border border-white/15 bg-white/5" />
      </div>
      <div
        className="w-28 h-24 rounded-xl border bg-slate-900/50 backdrop-blur-xs p-2 space-y-1.5 shadow-lg"
        style={{ borderColor: `${themeColor}77` }}
      >
        <div className="flex items-center justify-between">
          <div className="w-3 h-3 rounded-full bg-white/25" />
          <div className="h-1.5 w-12 rounded-full bg-white/25" />
        </div>
        <svg viewBox="0 0 100 28" className="w-full h-8 opacity-75">
          <path
            d="M 4 22 Q 22 6, 40 16 T 76 10 T 96 14"
            fill="none"
            stroke={themeColor}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
        <div className="h-1 w-16 rounded-full bg-white/15" />
      </div>
      <div
        className="w-16 h-20 rounded-xl border bg-slate-900/40 backdrop-blur-xs rotate-3 translate-y-2 p-2 space-y-1.5 hidden sm:block"
        style={{ borderColor: `${themeColor}55` }}
      >
        <div className="h-1.5 w-7 rounded-full bg-white/30" />
        <div className="h-1 w-10 rounded-full bg-white/15" />
        <div className="h-1 w-9 rounded-full bg-white/15" />
      </div>
    </div>
  )
}

function GlossyMedallionBadge({ tech, themeColor, onSelectTech }) {
  return (
    <button
      type="button"
      onClick={() => onSelectTech(tech.id)}
      className="group relative flex flex-col items-center text-center focus:outline-none cursor-pointer transition-transform duration-300 hover:-translate-y-1.5"
      aria-label={`${tech.name} — ${tech.proficiency}%`}
    >
      {/* Floating 3D-Styled Glossy Emblem */}
      <div className="relative z-10 flex items-center justify-center">
        {/* Ambient Colored Rim Glow */}
        <div
          className="absolute -inset-2 rounded-2xl opacity-45 group-hover:opacity-90 blur-md transition-opacity duration-300"
          style={{ background: `radial-gradient(circle, ${tech.color}88 0%, transparent 72%)` }}
        />

        {/* Metallic Bezel Medallion */}
        <div
          className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-2xl flex items-center justify-center border border-white/25 bg-gradient-to-b from-slate-800/95 via-slate-900/95 to-black shadow-[0_12px_24px_rgba(0,0,0,0.65),inset_0_1px_1px_rgba(255,255,255,0.28)]"
          style={{
            boxShadow: `0 12px 24px rgba(0,0,0,0.65), 0 0 18px ${themeColor}33, inset 0 1px 1px rgba(255,255,255,0.3)`,
          }}
        >
          <TechLogo techId={tech.id} size={30} darkMode />

          {/* Corner Level / Stat Chip (Matching reference image corner pills) */}
          <span
            className="absolute -top-2 -right-2 px-1.5 py-0.5 rounded-md text-[10px] font-black text-white border border-white/35 shadow-md"
            style={{
              background: `linear-gradient(135deg, ${themeColor}, #1d4ed8)`,
            }}
          >
            {tech.proficiency}%
          </span>
        </div>
      </div>

      {/* Label + Neon Underline */}
      <span className="relative z-10 mt-2 text-xs sm:text-sm font-extrabold text-white tracking-tight group-hover:text-cyan-300 transition-colors">
        {tech.name}
      </span>
      <span className="relative z-10 text-[10px] text-slate-400 font-medium line-clamp-1 max-w-[110px]">
        {tech.tagline}
      </span>

      {/* Mirrored Floor Reflection (Reference image studio glow) */}
      <div
        className="w-12 h-3 mt-1 rounded-full blur-[5px] opacity-65 group-hover:opacity-95 transition-opacity pointer-events-none"
        style={{
          background: `radial-gradient(ellipse at center, ${themeColor}AA 0%, transparent 75%)`,
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none select-none text-[10px] font-bold uppercase tracking-wider opacity-30 -mt-1 scale-y-[-0.75] blur-[0.6px] text-cyan-200 hidden sm:block"
      >
        {tech.name}
      </div>
    </button>
  )
}

export const EcosystemStageOverlay = memo(function EcosystemStageOverlay({
  onSelectTech,
  activeFilter = 'all',
}) {
  const [selectedQuadrant, setSelectedQuadrant] = useState(activeFilter)

  const orderedEnvs = ORDERED_PAN_IDS
    .map((id) => ECOSYSTEM_ENVIRONMENTS.find((env) => env.id === id))
    .filter(Boolean)

  return (
    <div
      data-testid="skills-balanced-stage"
      className="relative w-full rounded-3xl overflow-hidden border border-indigo-500/30 bg-gradient-to-b from-[#060919] via-[#091029] to-[#040713] p-4 sm:p-6 lg:p-8 shadow-2xl text-white"
    >
      {/* Neon Horizon Grid & Ambient Lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          backgroundImage:
            'radial-gradient(circle at 20% 25%, rgba(147,51,234,0.22), transparent 42%), radial-gradient(circle at 80% 25%, rgba(37,99,235,0.22), transparent 42%), radial-gradient(circle at 50% 85%, rgba(6,182,212,0.18), transparent 50%)',
        }}
      />

      {/* Symmetrical Balance Equilibrium Beam Header */}
      <div className="relative z-10 flex flex-col items-center mb-6 sm:mb-8">
        <div className="flex flex-wrap items-center justify-center gap-2 mb-4">
          <button
            type="button"
            onClick={() => setSelectedQuadrant('all')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
              selectedQuadrant === 'all'
                ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.3)]'
                : 'bg-slate-900/70 border-slate-700 text-slate-300 hover:border-slate-500'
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
                    ? 'text-white shadow-lg'
                    : 'bg-slate-900/65 border-slate-700/80 text-slate-300 hover:border-slate-500'
                }`}
                style={
                  isActive
                    ? {
                        backgroundColor: `${env.themeColor}40`,
                        borderColor: env.themeColor,
                        boxShadow: `0 0 16px ${env.themeColor}55`,
                      }
                    : undefined
                }
              >
                <Icon size={13} style={{ color: env.accentColor }} />
                <span>{SHORT_LABEL_MAP[env.id] || env.name}</span>
              </button>
            )
          })}
        </div>

        {/* Visual Architectural Balance Beam */}
        <div className="hidden md:flex items-center justify-center w-full max-w-3xl gap-3">
          <div className="flex-1 flex items-center justify-end gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-purple-300/90">
              Client &amp; Server (Frontend + Backend)
            </span>
            <div className="h-[2px] flex-1 bg-gradient-to-r from-purple-500/20 via-purple-400 to-cyan-400 rounded-full" />
          </div>

          <div className="w-10 h-10 rounded-full bg-slate-900 border-2 border-cyan-400/80 flex items-center justify-center shadow-[0_0_20px_rgba(34,211,238,0.45)] shrink-0">
            <Scale size={18} className="text-cyan-300" />
          </div>

          <div className="flex-1 flex items-center justify-start gap-2">
            <div className="h-[2px] flex-1 bg-gradient-to-r from-cyan-400 via-blue-400 to-emerald-500/20 rounded-full" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300/90">
              Data &amp; Delivery (DB + Tools)
            </span>
          </div>
        </div>
      </div>

      {/* Symmetrical 2x2 Balanced Stage Grid: Left (Frontend/Backend) | Right (DB/Tools) */}
      <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 gap-5 lg:gap-6">
        {orderedEnvs.map((env) => {
          const Icon = ICON_MAP[env.id] || Database
          const isDimmed = selectedQuadrant !== 'all' && selectedQuadrant !== env.id

          return (
            <div
              key={env.id}
              data-testid={`balance-pan-${env.id}`}
              className={`relative rounded-2xl border p-5 sm:p-6 overflow-hidden transition-all duration-300 ${
                isDimmed ? 'opacity-35 scale-[0.98]' : 'opacity-100'
              } bg-[#0b1228]/85 border-slate-700/70 shadow-[0_20px_45px_rgba(0,0,0,0.45)]`}
              style={{
                borderTop: `2px solid ${env.themeColor}`,
              }}
            >
              {/* Faint Translucent UI Screens Backdrop matching Reference Image */}
              <WireframeBackdrop themeColor={env.themeColor} />

              {/* Podium Header */}
              <div className="relative z-10 flex items-center justify-between gap-2 mb-6">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-8 h-8 rounded-xl text-white flex items-center justify-center shadow-md"
                    style={{
                      background: `linear-gradient(135deg, ${env.themeColor}, #1e293b)`,
                      boxShadow: `0 0 16px ${env.themeColor}66`,
                    }}
                  >
                    <Icon size={16} />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-white tracking-tight leading-none">
                      {SHORT_LABEL_MAP[env.id] || env.name}
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">{env.subtitle}</p>
                  </div>
                </div>

                <span
                  className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border"
                  style={{
                    backgroundColor: `${env.themeColor}22`,
                    borderColor: `${env.themeColor}66`,
                    color: '#e2e8f0',
                  }}
                >
                  {env.technologies.length} Core
                </span>
              </div>

              {/* Luminous Circuit Floor Line */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-6 bottom-6 h-[1.5px] opacity-60"
                style={{
                  background: `linear-gradient(90deg, transparent, ${env.themeColor}, #22d3ee, ${env.themeColor}, transparent)`,
                }}
              />

              {/* Glossy Medallion Grid */}
              <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5 pt-2 pb-1">
                {env.technologies.map((tech) => (
                  <GlossyMedallionBadge
                    key={tech.id}
                    tech={tech}
                    themeColor={env.themeColor}
                    onSelectTech={onSelectTech}
                  />
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
})

export default EcosystemStageOverlay
