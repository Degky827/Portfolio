import { useState, useEffect, useRef } from 'react'
import { motion } from 'framer-motion'

function AnimatedCounter({ value, duration = 1.2 }) {
  const [display, setDisplay] = useState(0)
  const startRef = useRef(null)
  const rafRef = useRef(null)

  useEffect(() => {
    startRef.current = null
    const target = Number(value) || 0

    function animate(timestamp) {
      if (!startRef.current) startRef.current = timestamp
      const progress = Math.min((timestamp - startRef.current) / (duration * 1000), 1)
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplay(Math.round(eased * target))
      if (progress < 1) rafRef.current = requestAnimationFrame(animate)
    }

    rafRef.current = requestAnimationFrame(animate)
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current) }
  }, [value, duration])

  return <>{display.toLocaleString()}</>
}

const accentConfig = {
  primary: {
    bg: 'bg-[#6C2BFF] text-white shadow-[#6C2BFF]/25',
    pill: 'bg-purple-50 dark:bg-purple-950/40 text-[#6C2BFF] dark:text-purple-300 border-purple-200/50 dark:border-purple-800/50',
    indicator: 'from-[#6C2BFF] to-[#8B5CF6]',
  },
  emerald: {
    bg: 'bg-emerald-600 text-white shadow-emerald-600/25',
    pill: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-300 border-emerald-200/50 dark:border-emerald-800/50',
    indicator: 'from-emerald-500 to-teal-500',
  },
  blue: {
    bg: 'bg-blue-600 text-white shadow-blue-600/25',
    pill: 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-300 border-blue-200/50 dark:border-blue-800/50',
    indicator: 'from-blue-500 to-cyan-500',
  },
  amber: {
    bg: 'bg-amber-500 text-white shadow-amber-500/25',
    pill: 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-300 border-amber-200/50 dark:border-amber-800/50',
    indicator: 'from-amber-500 to-orange-500',
  },
}

export default function StatCard({
  title,
  value,
  icon: Icon,
  trend,
  trendLabel,
  loading,
  delay = 0,
  accent = 'primary',
  subtitle,
}) {
  const config = accentConfig[accent] || accentConfig.primary

  if (loading) {
    return (
      <div className="relative overflow-hidden rounded-2xl bg-white dark:bg-slate-900 border border-gray-200/70 dark:border-slate-800/80 p-6 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <div className="w-12 h-12 rounded-xl bg-gray-100 dark:bg-slate-800 animate-pulse" />
          <div className="w-14 h-6 rounded-lg bg-gray-100 dark:bg-slate-800 animate-pulse" />
        </div>
        <div className="w-28 h-8 rounded-lg bg-gray-100 dark:bg-slate-800 animate-pulse mb-2" />
        <div className="w-24 h-4 rounded bg-gray-100 dark:bg-slate-800 animate-pulse" />
      </div>
    )
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      whileHover={{ y: -4 }}
      className="group relative overflow-hidden rounded-2xl bg-white dark:bg-slate-900 border border-gray-200/70 dark:border-slate-800/80 p-6 shadow-sm hover:shadow-md transition-all duration-300"
    >
      <div className="relative z-10">
        <div className="flex items-center justify-between mb-4">
          <motion.div
            whileHover={{ scale: 1.08 }}
            transition={{ type: 'spring', stiffness: 400, damping: 10 }}
            className={`w-12 h-12 rounded-xl ${config.bg} flex items-center justify-center shadow-lg`}
          >
            <Icon size={22} />
          </motion.div>
          {trend !== undefined && trend !== null && (
            <span
              className={`text-xs font-bold px-2.5 py-1 rounded-full border ${
                trend >= 0
                  ? 'text-emerald-700 bg-emerald-50 border-emerald-200/60 dark:text-emerald-300 dark:bg-emerald-950/40 dark:border-emerald-800/60'
                  : 'text-rose-700 bg-rose-50 border-rose-200/60 dark:text-rose-300 dark:bg-rose-950/40 dark:border-rose-800/60'
              }`}
            >
              {trend >= 0 ? '+' : ''}{trend}%
              {trendLabel ? ` ${trendLabel}` : ''}
            </span>
          )}
        </div>

        <p className="text-3xl font-extrabold text-gray-900 dark:text-white tracking-tight tabular-nums">
          <AnimatedCounter value={value} />
        </p>
        <p className="text-sm font-medium text-gray-600 dark:text-gray-300 mt-1">{title}</p>
        {subtitle && (
          <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">
            {subtitle}
          </p>
        )}
      </div>

      {/* Decorative gradient bar on bottom */}
      <div className={`absolute bottom-0 left-0 right-0 h-1 bg-gradient-to-r ${config.indicator} opacity-80 group-hover:opacity-100 transition-opacity`} />
    </motion.div>
  )
}
