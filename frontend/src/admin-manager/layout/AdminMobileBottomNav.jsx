import { useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { LayoutDashboard, FolderKanban, Archive, MessageSquare, Menu } from 'lucide-react'
import { useAdmin } from '../context/AdminContext'
import useUnreadMessages from '../../shared/hooks/useUnreadMessages'

const ADMIN_BOTTOM_ITEMS = [
  { id: 'dashboard', label: 'Overview', path: '/admin/dashboard', icon: LayoutDashboard },
  { id: 'projects', label: 'Projects', path: '/admin/projects', icon: FolderKanban },
  { id: 'storage', label: 'Storage', path: '/admin/projects/storage', icon: Archive },
  { id: 'messages', label: 'Messages', path: '/admin/messages', icon: MessageSquare },
]

export default function AdminMobileBottomNav() {
  const location = useLocation()
  const navigate = useNavigate()
  const { mobileOpen, toggleMobile } = useAdmin()
  const { count: unreadMessages } = useUnreadMessages()

  const activeId = useMemo(() => {
    const p = location.pathname
    if (p.startsWith('/admin/projects/storage')) return 'storage'
    if (p.startsWith('/admin/projects')) return 'projects'
    if (p.startsWith('/admin/messages')) return 'messages'
    if (p === '/admin/dashboard' || p === '/admin') return 'dashboard'
    return null
  }, [location.pathname])

  return (
    <nav
      aria-label="Admin mobile bottom navigation"
      className="lg:hidden print:hidden fixed bottom-0 inset-x-0 z-[38] px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 pointer-events-none"
    >
      <div className="pointer-events-auto mx-auto max-w-lg rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl shadow-[0_8px_30px_rgba(15,23,42,0.14)] dark:shadow-[0_8px_30px_rgba(0,0,0,0.45)] px-1.5 py-1.5">
        <ul className="grid grid-cols-5 items-center gap-0.5">
          {ADMIN_BOTTOM_ITEMS.map((item) => {
            const Icon = item.icon
            const isActive = activeId === item.id
            const showBadge = item.id === 'messages' && unreadMessages > 0

            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => navigate(item.path)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative w-full flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition-colors cursor-pointer select-none ${
                    isActive
                      ? 'text-sky-600 dark:text-sky-400'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="adminMobileBottomNavIndicator"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-sky-500/10 dark:bg-sky-400/15 border border-sky-500/20 dark:border-sky-400/20"
                    />
                  )}
                  <div className="relative z-10">
                    <Icon size={19} strokeWidth={isActive ? 2.4 : 1.9} />
                    {showBadge && (
                      <span className="absolute -top-1 -right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center">
                        {unreadMessages > 9 ? '9+' : unreadMessages}
                      </span>
                    )}
                  </div>
                  <span className={`relative z-10 text-[10px] leading-tight tracking-tight truncate max-w-full px-0.5 ${isActive ? 'font-bold' : 'font-medium'}`}>
                    {item.label}
                  </span>
                </button>
              </li>
            )
          })}

          <li>
            <button
              type="button"
              onClick={toggleMobile}
              aria-expanded={mobileOpen}
              aria-label="Open full admin menu"
              className={`relative w-full flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition-colors cursor-pointer select-none ${
                mobileOpen
                  ? 'text-sky-600 dark:text-sky-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Menu size={19} strokeWidth={1.9} className="relative z-10" />
              <span className="relative z-10 text-[10px] leading-tight tracking-tight font-medium">
                Menu
              </span>
            </button>
          </li>
        </ul>
      </div>
    </nav>
  )
}
