import { useState, useEffect, useCallback } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Home, User, Briefcase, Code2, FolderKanban, Mail } from 'lucide-react'

const BOTTOM_NAV_ITEMS = [
  { id: 'home', label: 'Home', path: '/', icon: Home },
  { id: 'about', label: 'About', path: '/about', icon: User },
  { id: 'experience', label: 'Experience', path: '/experience', icon: Briefcase },
  { id: 'skills', label: 'Skills', path: '/skills', icon: Code2 },
  { id: 'projects', label: 'Work', path: '/projects', icon: FolderKanban },
  { id: 'contact', label: 'Contact', path: '/contact', icon: Mail },
]

export default function MobileBottomNav() {
  const navigate = useNavigate()
  const location = useLocation()
  const [activeSection, setActiveSection] = useState('home')

  useEffect(() => {
    const isRoot = location.pathname === '/' || location.pathname === '/home' || location.pathname === ''
    if (!isRoot) {
      const rawPath = location.pathname.replace(/^\//, '').split('/')[0].toLowerCase()
      setActiveSection(rawPath || 'home')
      return
    }

    const handleScroll = () => {
      const scrollY = window.scrollY
      if (scrollY < 160) {
        setActiveSection('home')
        return
      }
      const threshold = window.innerHeight * 0.45
      let currentId = 'home'
      let bestTop = -Infinity

      for (const item of BOTTOM_NAV_ITEMS) {
        if (item.id === 'home') continue
        const el = document.getElementById(item.id) || document.querySelector(`[data-section="${item.id}"]`)
        if (el) {
          const rect = el.getBoundingClientRect()
          if (rect.top <= threshold && rect.top > bestTop) {
            bestTop = rect.top
            currentId = item.id
          }
        }
      }
      setActiveSection(currentId)
    }

    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [location.pathname])

  const handleTap = useCallback(
    (item) => {
      const isRoot = location.pathname === '/' || location.pathname === '/home'
      setActiveSection(item.id)

      if (item.id === 'home') {
        if (isRoot) {
          window.scrollTo({ top: 0, behavior: 'smooth' })
        } else {
          navigate('/')
        }
        return
      }

      if (isRoot) {
        const el = document.getElementById(item.id) || document.querySelector(`[data-section="${item.id}"]`)
        if (el) {
          const navHeight = 72
          const top = el.getBoundingClientRect().top + window.scrollY - navHeight
          window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
          return
        }
      }

      navigate(item.path)
    },
    [location.pathname, navigate],
  )

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="md:hidden print:hidden fixed bottom-0 inset-x-0 z-[998] px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 pointer-events-none"
    >
      <div className="pointer-events-auto mx-auto max-w-md rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl shadow-[0_8px_30px_rgba(15,23,42,0.14)] dark:shadow-[0_8px_30px_rgba(0,0,0,0.45)] px-1.5 py-1.5">
        <ul className="grid grid-cols-6 items-center gap-0.5">
          {BOTTOM_NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const isActive =
              activeSection === item.id ||
              (item.id === 'home' && (location.pathname === '/' || location.pathname === '/home') && activeSection === 'home')

            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => handleTap(item)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative w-full flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition-colors cursor-pointer select-none ${
                    isActive
                      ? 'text-[#0284c7] dark:text-sky-400'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="mobileBottomNavIndicator"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-sky-500/10 dark:bg-sky-400/15 border border-sky-500/20 dark:border-sky-400/20"
                    />
                  )}
                  <Icon
                    size={19}
                    strokeWidth={isActive ? 2.4 : 1.9}
                    className="relative z-10 transition-transform duration-200"
                  />
                  <span className={`relative z-10 text-[9px] sm:text-[10px] leading-tight tracking-tighter truncate max-w-full px-0.5 ${isActive ? 'font-bold' : 'font-medium'}`}>
                    {item.label}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </nav>
  )
}
