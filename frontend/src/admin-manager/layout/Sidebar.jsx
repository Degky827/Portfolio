import { useState, useCallback, useMemo, useRef, useEffect, forwardRef } from 'react'
import { createPortal } from 'react-dom'
import { NavLink, useLocation } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  LayoutDashboard, BarChart3, FolderKanban, Code2,
  Home, UserCircle, FileText, X, ChevronLeft, ChevronRight,
  Image, HardDrive, Activity, Download, Wrench,
  HeartPulse, Palette, User, ChevronDown, Search, MessageSquare,
  Shield, LogOut, Eye, Menu, Globe, Lock, BadgeCheck, Briefcase,
  ScrollText, Award, Archive,
} from 'lucide-react'
import { useAdmin } from '../context/AdminContext'
import { useAuth } from '../authentication/AuthContext'
import useUnreadMessages from '../../shared/hooks/useUnreadMessages'
import { getMediaUrl } from '../../shared/services/api'

function UserAvatar({ user, size = 'md', className = '' }) {
  const sizeMap = { sm: 'w-7 h-7 text-[8px]', md: 'w-10 h-10 text-sm', lg: 'w-16 h-16 text-xl' }
  const dim = sizeMap[size] || sizeMap.md
  const initials = (user?.displayName || user?.name || 'D').charAt(0).toUpperCase()
  const avatarUrl = getMediaUrl(user?.avatar) || user?.avatar

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt=""
        className={`${dim} rounded-lg object-cover shrink-0 shadow-md ${className}`}
      />
    )
  }

  return (
    <div className={`${dim} rounded-lg bg-sky-600 text-white font-black flex items-center justify-center shrink-0 ${className}`}>
      {initials}
    </div>
  )
}

function getUserInitials(user) {
  if (user?.displayName) return user.displayName.charAt(0).toUpperCase()
  if (user?.name) return user.name.charAt(0).toUpperCase()
  return 'D'
}

const navGroups = [
  {
    id: 'dashboard',
    label: 'DASHBOARD',
    icon: LayoutDashboard,
    collapsible: false,
    section: true,
    items: [
      { path: '/admin/dashboard', label: 'Overview', icon: Eye },
      { path: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
    ],
  },
  {
    id: 'cms',
    label: 'PORTFOLIO CMS',
    icon: FolderKanban,
    section: true,
    collapsible: true,
    items: [
      { path: '/admin/navigation', label: 'Navigation', icon: Menu },
      { path: '/admin/home', label: 'Home', icon: Home },
      { path: '/admin/about', label: 'About', icon: UserCircle },
      { path: '/admin/skills', label: 'Skills', icon: Code2 },
      { path: '/admin/certificates', label: 'Certificates', icon: Award },
      { path: '/admin/projects', label: 'Projects', icon: FolderKanban },
      { path: '/admin/projects/storage', label: 'Project Storage', icon: Archive },
      { path: '/admin/media', label: 'Media Library', icon: Image },
      { path: '/admin/footer', label: 'Footer & Contact', icon: FileText },
      { path: '/admin/messages', label: 'Messages', icon: MessageSquare },
      { path: '/admin/custom-pages', label: 'Custom Pages', icon: Globe },
      { path: '/admin/testimonials', label: 'Testimonials', icon: BadgeCheck },
      { path: '/admin/experience', label: 'Experience', icon: Briefcase },
      { path: '/admin/cv', label: 'CV / Resume', icon: ScrollText },
    ],
  },
  {
    id: 'system',
    label: 'SYSTEM',
    icon: Shield,
    section: true,
    collapsible: true,
    items: [
      { path: '/admin/backup', label: 'Backup & Restore', icon: HardDrive },
      { path: '/admin/import-export', label: 'Import / Export', icon: Download },
      { path: '/admin/maintenance', label: 'Maintenance', icon: HeartPulse },
      { path: '/admin/activity-logs', label: 'Activity Logs', icon: Activity },
      { path: '/admin/security', label: 'Security', icon: Lock },
    ],
  },
  {
    id: 'account',
    label: 'ACCOUNT',
    icon: User,
    section: true,
    collapsible: false,
    items: [
      { path: '/admin/profile', label: 'Profile', icon: User },
      { path: '/admin/theme', label: 'Appearance & Portfolio', icon: Palette },
    ],
  },
]

const allNavItems = navGroups.flatMap((g) => g.items)

const itemVariants = {
  hover: { x: 4 },
  tap: { scale: 0.97 },
}

const sidebarVariants = {
  open: { width: 280, transition: { type: 'spring', stiffness: 260, damping: 26 } },
  collapsed: { width: 80, transition: { type: 'spring', stiffness: 260, damping: 26 } },
}

const mobileSidebarVariants = {
  hidden: { x: '-100%' },
  visible: { x: 0, transition: { type: 'spring', stiffness: 300, damping: 30 } },
}

const navItemVariants = {
  hidden: { opacity: 0, x: -16 },
  visible: (i) => ({
    opacity: 1, x: 0,
    transition: { delay: i * 0.03, type: 'spring', stiffness: 300, damping: 24 },
  }),
}

export default function Sidebar() {
  const { mobileOpen, closeMobile, collapsed, toggleCollapsed } = useAdmin()
  const { user, logout } = useAuth()
  const location = useLocation()
  const [openMenus, setOpenMenus] = useState({ cms: true, system: false })
  const [searchQuery, setSearchQuery] = useState('')
  const { count: unreadMessages } = useUnreadMessages()

  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => { document.body.style.overflow = '' }
  }, [mobileOpen])

  useEffect(() => {
    setSearchQuery('')
  }, [location.pathname])

  const toggleMenu = useCallback((menuId) => {
    setOpenMenus((prev) => {
      const next = { cms: false, system: false }
      next[menuId] = !prev[menuId]
      return next
    })
  }, [])

  const isSearching = searchQuery.trim().length > 0

  const filteredGroups = useMemo(() => {
    if (!isSearching) {
      return navGroups
    }
    const q = searchQuery.toLowerCase()
    return navGroups
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (item) => item.label.toLowerCase().includes(q),
        ),
      }))
      .filter((g) => g.items.length > 0)
  }, [searchQuery, isSearching])

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <DesktopHeader collapsed={collapsed} onToggle={toggleCollapsed} user={user} />

      {!collapsed && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="px-3 pt-3 pb-1"
        >
          <SearchBar value={searchQuery} onChange={setSearchQuery} />
        </motion.div>
      )}

      <nav
        className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-2 space-y-1 admin-sidebar-nav"
        role="navigation"
        aria-label="Sidebar navigation"
      >
        {filteredGroups.length === 0 && isSearching && (
          <div className="px-3 py-8 text-center text-sm text-gray-500">
            No results found
          </div>
        )}
        {filteredGroups.map((group) => (
          <NavGroup
            key={group.id}
            group={group}
            collapsed={collapsed}
            isOpen={isSearching || openMenus[group.id]}
            onToggle={() => toggleMenu(group.id)}
            onItemClick={closeMobile}
            unreadMessages={unreadMessages}
          />
        ))}
      </nav>

      <ProfileFooter collapsed={collapsed} user={user} onLogout={logout} />
    </div>
  )

  return (
    <>
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.5 }}
              exit={{ opacity: 0 }}
              onClick={closeMobile}
              className="fixed inset-0 z-40 bg-black lg:hidden"
              aria-hidden="true"
            />
            <motion.aside
              variants={mobileSidebarVariants}
              initial="hidden"
              animate="visible"
              exit="hidden"
              className="glass-sidebar fixed inset-y-0 left-0 z-50 w-72 lg:hidden flex flex-col shadow-2xl"
              role="dialog"
              aria-modal="true"
              aria-label="Mobile navigation"
            >
              <div className="flex items-center justify-between h-16 px-4 border-b border-white/10 shrink-0">
                <div className="flex flex-col min-w-0">
                  <span className="font-extrabold text-white text-base tracking-wider uppercase leading-tight select-none">
                    Portfolio
                  </span>
                  <span className="text-[10px] font-bold text-sky-400 tracking-widest uppercase select-none">
                    Admin Console
                  </span>
                </div>
                <button
                  onClick={closeMobile}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  aria-label="Close menu"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="px-3 pt-3 pb-1">
                <SearchBar value={searchQuery} onChange={setSearchQuery} />
              </div>
              <nav
                className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-2 space-y-1 admin-sidebar-nav"
                role="navigation"
                aria-label="Mobile navigation"
              >
                {filteredGroups.length === 0 && isSearching && (
                  <div className="px-3 py-8 text-center text-sm text-gray-400 dark:text-gray-500">
                    No results found
                  </div>
                )}
                {filteredGroups.map((group) => (
                  <NavGroup
                    key={group.id}
                    group={group}
                    collapsed={false}
                    isOpen={isSearching || openMenus[group.id]}
                    onToggle={() => toggleMenu(group.id)}
                    onItemClick={closeMobile}
                    unreadMessages={unreadMessages}
                  />
                ))}
              </nav>
              <ProfileFooter collapsed={false} user={user} onLogout={logout} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <motion.aside
        animate={{ width: collapsed ? 80 : 280 }}
        variants={sidebarVariants}
        className="glass-sidebar fixed inset-y-0 left-0 z-30 hidden lg:flex flex-col overflow-hidden shadow-premium-lg dark:shadow-premium-lg-dark"
        role="navigation"
        aria-label="Sidebar"
      >
        {sidebarContent}
      </motion.aside>
    </>
  )
}

const SearchBar = forwardRef(function SearchBar({ value, onChange }, ref) {
  const inputRef = useRef(null)

  useEffect(() => {
    function handleKeyDown(e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        inputRef.current?.focus()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  return (
    <div className="relative">
      <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none" />
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Quick search..."
        className="w-full h-9 pl-9 pr-3 text-sm rounded-xl border border-white/10 bg-white/5 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500/50 transition-all duration-200"
        aria-label="Search navigation"
      />
      {!value && (
        <kbd className="absolute right-3 top-1/2 -translate-y-1/2 hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-medium text-gray-500 bg-white/5 rounded border border-white/10 pointer-events-none">
          <span>⌘</span>K
        </kbd>
      )}
      {value && (
        <button
          onClick={() => onChange('')}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-gray-500 hover:text-white"
          aria-label="Clear search"
        >
          <X size={14} />
        </button>
      )}
    </div>
  )
})

function NavGroup({ group, collapsed, isOpen, onToggle, onItemClick, unreadMessages = 0 }) {
  const location = useLocation()

  const hasActiveChild = useMemo(
    () => group.items.some((item) => {
      if (item.path === '/admin/dashboard') return location.pathname === '/admin/dashboard'
      return location.pathname.startsWith(item.path) || location.pathname === item.path
    }),
    [location.pathname, group.items],
  )

  function getBadge(item) {
    if (item.path === '/admin/messages' && unreadMessages > 0) return unreadMessages
    return null
  }

  if (collapsed) {
    return (
      <div className="space-y-1">
        {group.items.map((item, i) => (
          <motion.div
            key={item.path}
            custom={i}
            variants={navItemVariants}
            initial="hidden"
            animate="visible"
          >
            <NavItem item={item} collapsed onItemClick={onItemClick} badge={getBadge(item)} />
          </motion.div>
        ))}
      </div>
    )
  }

  if (!group.collapsible) {
    return (
      <div>
        <SectionLabel label={group.label} />
        <div className="space-y-0.5">
          {group.items.map((item, i) => (
            <motion.div
              key={item.path}
              custom={i}
              variants={navItemVariants}
              initial="hidden"
              animate="visible"
            >
              <NavItem item={item} collapsed={false} onItemClick={onItemClick} badge={getBadge(item)} />
            </motion.div>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div>
      <motion.button
        onClick={onToggle}
        className={`flex items-center justify-between w-full px-3 py-2 rounded-xl text-sm font-medium transition-colors ${
          hasActiveChild
            ? 'text-sky-400'
            : 'text-gray-400 hover:text-white hover:bg-white/10'
        }`}
        aria-expanded={isOpen}
        aria-controls={`section-${group.id}`}
        whileHover={{ x: 2 }}
        transition={{ type: 'spring', stiffness: 300, damping: 24 }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <group.icon size={20} className="shrink-0" />
          <span className="truncate">{group.label}</span>
        </div>
        <motion.div
          animate={{ rotate: isOpen ? 180 : 0 }}
          transition={{ duration: 0.2 }}
          className="shrink-0"
        >
          <ChevronDown size={16} />
        </motion.div>
      </motion.button>

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            id={`section-${group.id}`}
            key={`section-${group.id}`}
            initial="closed"
            animate="open"
            exit="closed"
            variants={{
              open: { height: 'auto', opacity: 1, transition: { duration: 0.25, ease: 'easeInOut' } },
              closed: { height: 0, opacity: 0, transition: { duration: 0.2, ease: 'easeInOut' } },
            }}
            className="overflow-hidden"
          >
            <div className="pl-9 pr-1 py-0.5 space-y-0.5">
              {group.items.map((item, i) => (
                <motion.div
                  key={item.path}
                  custom={i}
                  variants={navItemVariants}
                  initial="hidden"
                  animate="visible"
                >
                  <NavItem item={item} collapsed={false} onItemClick={onItemClick} badge={getBadge(item)} />
                </motion.div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function SectionLabel({ label }) {
  if (!label) return null
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="px-3 pt-3 pb-1"
    >
      <span className="text-[10px] font-semibold uppercase tracking-widest text-gray-500">
        {label}
      </span>
    </motion.div>
  )
}

function NavItem({ item, collapsed, onItemClick, badge }) {
  const location = useLocation()
  const [tooltip, setTooltip] = useState(null)

  const isActive = useMemo(() => {
    if (item.path === '/admin/dashboard') {
      return location.pathname === '/admin/dashboard'
    }
    if (item.path === '/admin/projects') {
      return location.pathname.startsWith('/admin/projects') && !location.pathname.startsWith('/admin/projects/storage')
    }
    if (item.path === '/admin/skills' || item.path === '/admin/custom-pages') {
      return location.pathname.startsWith(item.path)
    }
    return location.pathname === item.path
  }, [location.pathname, item.path])

  function showTooltip(event) {
    const rect = event.currentTarget.getBoundingClientRect()
    setTooltip({ top: rect.top + rect.height / 2, left: rect.right + 12 })
  }

  if (collapsed) {
    const tooltipId = `nav-tooltip-${item.path.replace(/[^a-zA-Z0-9]/g, '-')}`
    return (
      <div className="relative group/nav flex items-center justify-center">
        <NavLink
          to={item.path}
          onClick={() => { setTooltip(null); onItemClick() }}
          onMouseEnter={showTooltip}
          onMouseLeave={() => setTooltip(null)}
          onFocus={showTooltip}
          onBlur={() => setTooltip(null)}
          className="block w-full"
          aria-label={item.label}
          aria-describedby={tooltip ? tooltipId : undefined}
        >
          <motion.div
            whileHover={{ scale: 1.08 }}
            whileTap={{ scale: 0.92 }}
            className={`relative flex items-center justify-center w-full h-10 rounded-xl text-sm font-medium transition-all duration-200 ${
              isActive
                ? 'bg-sky-500/25 text-sky-400 shadow-sm shadow-sky-500/20'
                : 'text-gray-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            {isActive && (
              <motion.div
                layoutId="activeIndicator"
                className="absolute left-1 top-1/2 -translate-y-1/2 w-1 h-5 rounded-full bg-sky-500"
                transition={{ type: 'spring', stiffness: 300, damping: 30 }}
              />
            )}
            <item.icon size={20} className="transition-transform duration-200 group-hover/nav:scale-110" />
            {badge != null && (
              <span
                className="absolute -top-0.5 -right-0.5 flex items-center justify-center rounded-full bg-red-500 text-white text-[8px] font-bold shadow-sm"
                style={{ minWidth: 16, height: 16 }}
              >
                {badge > 9 ? '9+' : badge}
              </span>
            )}
          </motion.div>
        </NavLink>
        {tooltip && createPortal(
          <div
            id={tooltipId}
            role="tooltip"
            style={{ top: tooltip.top, left: tooltip.left }}
            className="fixed z-[100] -translate-y-1/2 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900/95 text-white text-xs font-semibold shadow-2xl border border-white/20 whitespace-nowrap backdrop-blur-md pointer-events-none"
          >
            <span>{item.label}</span>
            {badge != null && (
              <span className="px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[9px] font-bold">
                {badge}
              </span>
            )}
          </div>,
          document.body,
        )}
      </div>
    )
  }

  return (
    <NavLink to={item.path} onClick={onItemClick} className="block group/nav" title={item.label}>
      <motion.div
        whileHover={{ x: 5 }}
        whileTap={{ scale: 0.97 }}
        className={`relative flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-all duration-200 ${
          isActive
            ? 'bg-sky-500/20 text-sky-300 font-semibold shadow-sm'
            : 'text-gray-400 hover:bg-white/10 hover:text-white'
        }`}
      >
        {isActive && (
          <motion.div
            layoutId="activeIndicatorExpanded"
            className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 rounded-full bg-sky-500"
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          />
        )}
        <motion.span
          className="shrink-0 flex items-center justify-center transition-transform duration-200 group-hover/nav:scale-110 group-hover/nav:text-sky-400"
        >
          <item.icon size={18} />
        </motion.span>
        <span className="truncate transition-all duration-200 group-hover/nav:text-white group-hover/nav:font-semibold group-hover/nav:translate-x-0.5">
          {item.label}
        </span>
        {badge != null && (
          <span
            className="ml-auto flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold px-1.5 shadow-sm"
            style={{ minWidth: 20, height: 18 }}
          >
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </motion.div>
    </NavLink>
  )
}

function DesktopHeader({ collapsed, onToggle }) {
  return (
    <motion.div
      layout
      className="flex items-center h-16 border-b border-white/10 shrink-0 overflow-hidden px-4"
    >
      {collapsed ? (
        <div className="flex items-center justify-center w-full">
          <button
            type="button"
            onClick={onToggle}
            className="w-10 h-10 rounded-xl bg-sky-600/20 border border-sky-500/30 text-sky-400 hover:bg-sky-600/30 hover:text-white flex items-center justify-center font-black text-sm tracking-widest transition-all cursor-pointer"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            P
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between w-full">
          <motion.div layout className="flex flex-col min-w-0 pr-2">
            <span className="font-extrabold text-white text-base tracking-wider uppercase leading-tight select-none">
              Portfolio
            </span>
            <span className="text-[10px] font-bold text-sky-400 tracking-widest uppercase select-none">
              Admin Console
            </span>
          </motion.div>
          <motion.button
            whileHover={{ scale: 1.05, rotate: -5 }}
            whileTap={{ scale: 0.95 }}
            onClick={onToggle}
            className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <ChevronLeft size={18} />
          </motion.button>
        </div>
      )}
      {collapsed && (
        <motion.button
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.9 }}
          onClick={onToggle}
          className="absolute -right-3 top-14 p-1 rounded-full bg-slate-800 border border-white/10 text-gray-400 hover:text-white shadow-lg cursor-pointer"
          title="Expand sidebar"
          aria-label="Expand sidebar"
        >
          <ChevronRight size={14} />
        </motion.button>
      )}
    </motion.div>
  )
}

function ProfileFooter({ collapsed, user, onLogout }) {
  const [open, setOpen] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    function handleClickOutside(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [open])

  if (collapsed) {
    return (
      <div className="border-t border-white/10 p-3 shrink-0">
        <div className="relative" ref={menuRef}>
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setOpen((prev) => !prev)}
            className="flex items-center justify-center w-full h-10 rounded-xl text-gray-400 hover:bg-white/10 hover:text-white transition-colors"
            aria-label="Account menu"
            aria-expanded={open}
          >
            <UserAvatar user={user} size="sm" />
          </motion.button>
          <AnimatePresence>
            {open && (
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.96 }}
                transition={{ duration: 0.15 }}
                className="absolute left-0 bottom-full mb-2 w-48 bg-slate-800/95 backdrop-blur-xl rounded-xl shadow-premium-lg dark:shadow-premium-lg-dark border border-white/10 overflow-hidden"
              >
                <NavLink
                  to="/admin/profile"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-300 hover:bg-white/10 hover:text-white font-medium transition-colors"
                >
                  <User size={16} />
                  Profile
                </NavLink>
                <button
                  onClick={() => { setOpen(false); onLogout() }}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-red-400 hover:bg-red-500/20 hover:text-red-300 font-medium transition-colors"
                >
                  <LogOut size={16} />
                  Sign Out
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    )
  }

  return (
    <div className="border-t border-white/10 p-3 shrink-0">
      <div className="relative" ref={menuRef}>
        <motion.button
          whileHover={{ backgroundColor: 'rgba(255,255,255,0.05)' }}
          whileTap={{ scale: 0.98 }}
          onClick={() => setOpen((prev) => !prev)}
          className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-sm font-medium text-gray-400 hover:bg-white/10 hover:text-white transition-colors"
          aria-label="Account menu"
          aria-expanded={open}
        >
          <UserAvatar user={user} size="sm" />
          <div className="flex-1 text-left min-w-0">
            <p className="text-sm font-medium text-white truncate">
              {user?.displayName || user?.name || 'Account'}
            </p>
          </div>
          <motion.div
            animate={{ rotate: open ? 180 : 0 }}
            transition={{ duration: 0.2 }}
            className="shrink-0"
          >
            <ChevronDown size={16} />
          </motion.div>
        </motion.button>
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0, y: -8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.96 }}
              transition={{ duration: 0.15 }}
              className="absolute left-0 bottom-full mb-2 w-full bg-slate-800/95 backdrop-blur-xl rounded-xl shadow-premium-lg dark:shadow-premium-lg-dark border border-white/10 overflow-hidden"
            >
              <NavLink
                to="/admin/profile"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-300 hover:bg-white/10 hover:text-white font-medium transition-colors"
              >
                <User size={16} />
                Profile
              </NavLink>
              <button
                onClick={() => { setOpen(false); onLogout() }}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-red-400 hover:bg-red-500/20 hover:text-red-300 font-medium transition-colors"
              >
                <LogOut size={16} />
                Sign Out
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
