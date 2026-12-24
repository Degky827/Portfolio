import { useState, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Globe, Monitor, Smartphone, Tablet, Search, Server, Link,
  Clock, ChevronDown, ChevronRight, Download, Filter,
  MapPin, Eye, MousePointerClick, ShieldCheck, UserCheck
} from 'lucide-react'

function getDeviceIcon(deviceType = '') {
  const lower = deviceType.toLowerCase()
  if (lower.includes('mobile') || lower.includes('phone')) return Smartphone
  if (lower.includes('tablet') || lower.includes('ipad')) return Tablet
  return Monitor
}

function getReferrerColor(referrer = '') {
  if (referrer.includes('LinkedIn')) return 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border-blue-200/50 dark:border-blue-800/50'
  if (referrer.includes('GitHub')) return 'bg-gray-100 text-gray-800 dark:bg-slate-800 dark:text-gray-200 border-gray-300/50 dark:border-slate-700/50'
  if (referrer.includes('Google')) return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200/50 dark:border-emerald-800/50'
  if (referrer.includes('QR')) return 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border-blue-200/50 dark:border-blue-800/50'
  return 'bg-gray-50 text-gray-600 dark:bg-slate-800/80 dark:text-gray-400 border-gray-200/60 dark:border-slate-700/60'
}

function getInteractionBadge(interaction = '') {
  if (interaction === 'Downloaded CV') {
    return 'bg-blue-50 text-[#0284c7] dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200/50'
  }
  if (interaction === 'Submitted Contact Form') {
    return 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200/50'
  }
  if (interaction.includes('Project')) {
    return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200/50'
  }
  return 'bg-gray-100 text-gray-500 dark:bg-slate-800 dark:text-gray-400'
}

export default function VisitorLogTable({ visits, loading, totalCount }) {
  const [expandedRow, setExpandedRow] = useState(null)
  const [searchTerm, setSearchTerm] = useState('')

  // Filter client-side search across IP, country, city, browser, page
  const filteredVisits = useMemo(() => {
    if (!visits) return []
    if (!searchTerm.trim()) return visits
    const q = searchTerm.toLowerCase()
    return visits.filter((v) => {
      const country = (v.location?.country || '').toLowerCase()
      const city = (v.location?.city || '').toLowerCase()
      const ip = (v.ipAddress || '').toLowerCase()
      const page = (v.page || '').toLowerCase()
      const browser = (v.deviceInfo?.browser || '').toLowerCase()
      const os = (v.deviceInfo?.os || '').toLowerCase()
      const ref = (v.referrer || '').toLowerCase()
      return (
        country.includes(q) ||
        city.includes(q) ||
        ip.includes(q) ||
        page.includes(q) ||
        browser.includes(q) ||
        os.includes(q) ||
        ref.includes(q)
      )
    })
  }, [visits, searchTerm])

  // Export CSV function
  const handleExportCSV = () => {
    if (!visits || visits.length === 0) return
    const headers = ['Timestamp,IP Address,Country,Region,City,Device,OS,Browser,Landing Page,Pages Explored,Referrer,Interaction']
    const rows = visits.map((v) => {
      const d = new Date(v.timestamp).toISOString()
      const ip = v.ipAddress || ''
      const country = v.location?.country || ''
      const region = v.location?.region || ''
      const city = v.location?.city || ''
      const device = v.deviceInfo?.deviceType || 'Desktop'
      const os = v.deviceInfo?.os || ''
      const browser = v.deviceInfo?.browser || ''
      const page = v.page || '/'
      const pages = (v.pagesViewed || []).join('; ')
      const ref = v.referrer || 'Direct'
      const interaction = v.interaction || 'Page View'
      return `"${d}","${ip}","${country}","${region}","${city}","${device}","${os}","${browser}","${page}","${pages}","${ref}","${interaction}"`
    })
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers, ...rows].join('\n')
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `portfolio_visitors_${new Date().toISOString().slice(0, 10)}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl border border-gray-200/80 dark:border-slate-800/80 overflow-hidden shadow-sm">
      {/* Table Header & Controls */}
      <div className="px-6 py-4.5 border-b border-gray-200/80 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-gray-900 dark:text-white">
              Real-Time Visitor Stream
            </h2>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/60">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live
            </span>
          </div>
          <p className="text-xs text-gray-400 mt-0.5">
            Exact geolocation, device telemetry, and page journey of real visitors
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search IP, city, page..."
              className="pl-8 pr-3 py-1.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50/70 dark:bg-slate-800/70 text-xs text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0284c7]/30 w-44 sm:w-56"
            />
          </div>

          <button
            onClick={handleExportCSV}
            disabled={!visits || visits.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-300 border border-gray-200/80 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-40"
            title="Download CSV report"
          >
            <Download size={13} />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Table Container */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-gray-100 dark:border-slate-800/80 bg-gray-50/50 dark:bg-slate-800/30 text-[11px] font-bold text-gray-400 uppercase tracking-wider">
              <th className="px-5 py-3">Timestamp</th>
              <th className="px-5 py-3">Exact Location</th>
              <th className="px-5 py-3">Device & Browser</th>
              <th className="px-5 py-3">Page Seen</th>
              <th className="px-5 py-3">Discovery Channel</th>
              <th className="px-5 py-3">Event / Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-slate-800/60 text-xs">
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="animate-pulse">
                  <td className="px-5 py-4"><div className="h-4 w-24 bg-gray-100 dark:bg-slate-800 rounded" /></td>
                  <td className="px-5 py-4"><div className="h-4 w-32 bg-gray-100 dark:bg-slate-800 rounded" /></td>
                  <td className="px-5 py-4"><div className="h-4 w-28 bg-gray-100 dark:bg-slate-800 rounded" /></td>
                  <td className="px-5 py-4"><div className="h-4 w-20 bg-gray-100 dark:bg-slate-800 rounded" /></td>
                  <td className="px-5 py-4"><div className="h-4 w-24 bg-gray-100 dark:bg-slate-800 rounded" /></td>
                  <td className="px-5 py-4"><div className="h-4 w-16 bg-gray-100 dark:bg-slate-800 rounded" /></td>
                </tr>
              ))
            ) : filteredVisits.length > 0 ? (
              filteredVisits.map((v, idx) => {
                const DeviceIcon = getDeviceIcon(v.deviceInfo?.deviceType)
                const isExpanded = expandedRow === v._id
                const pagesViewed = v.pagesViewed || []
                const locationText = [v.location?.city, v.location?.region, v.location?.country]
                  .filter(Boolean)
                  .join(', ') || 'Unknown Location'

                return (
                  <tr
                    key={v._id || idx}
                    className="hover:bg-gray-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    {/* Timestamp */}
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <div className="flex flex-col">
                        <span className="font-semibold text-gray-900 dark:text-white">
                          {new Date(v.timestamp).toLocaleDateString('en-US', {
                            month: 'short', day: 'numeric'
                          })}
                        </span>
                        <span className="text-[11px] text-gray-400 flex items-center gap-1 mt-0.5">
                          <Clock size={11} />
                          {new Date(v.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    </td>

                    {/* Exact Location */}
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <div className="flex items-start gap-2">
                        <MapPin size={14} className="text-[#0284c7] shrink-0 mt-0.5" />
                        <div>
                          <div className="flex items-center gap-1.5">
                            <p className="font-semibold text-gray-900 dark:text-white">
                              {locationText}
                            </p>
                            {v.visitorName && v.visitorName !== 'Anonymous' && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 text-[10px] font-semibold">
                                {v.visitorName}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            {v.ipAddress && (
                              <span className="font-mono text-[10px] text-gray-400">
                                {v.ipAddress}
                              </span>
                            )}
                            {v.visitorType && (
                              <span className="text-[10px] text-gray-400 capitalize">
                                · {v.visitorType}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Device & Browser */}
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-gray-100 dark:bg-slate-800 flex items-center justify-center text-gray-600 dark:text-gray-300">
                          <DeviceIcon size={14} />
                        </div>
                        <div>
                          <p className="font-semibold text-gray-800 dark:text-gray-200">
                            {v.deviceInfo?.browser || 'Browser'}
                          </p>
                          <p className="text-[10px] text-gray-400">
                            {v.deviceInfo?.os || 'OS'} · {(v.deviceInfo?.deviceType || 'Desktop')}
                          </p>
                        </div>
                      </div>
                    </td>

                    {/* Page Seen & Flow */}
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-mono font-medium bg-[#0284c7]/10 text-[#0284c7] dark:text-blue-300 border border-[#0284c7]/20">
                          <Eye size={12} />
                          {v.page || '/'}
                        </span>
                        {pagesViewed.length > 1 && (
                          <button
                            onClick={() => setExpandedRow(isExpanded ? null : v._id)}
                            className="text-[11px] font-semibold text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 ml-1 inline-flex items-center"
                            title="View all pages in session"
                          >
                            +{pagesViewed.length - 1} more
                            <ChevronDown size={11} className={`ml-0.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                          </button>
                        )}
                      </div>

                      {/* Expanded pages drop */}
                      {isExpanded && pagesViewed.length > 1 && (
                        <div className="mt-2 p-2 rounded-lg bg-gray-50 dark:bg-slate-800 border border-gray-200/60 dark:border-slate-700/60 space-y-1">
                          <p className="text-[10px] font-bold text-gray-400 uppercase">Visited Pages Flow:</p>
                          <div className="flex flex-wrap gap-1">
                            {pagesViewed.map((p, pIdx) => (
                              <span key={pIdx} className="px-2 py-0.5 rounded text-[10px] bg-white dark:bg-slate-900 font-mono text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-slate-700">
                                {p}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </td>

                    {/* Discovery Channel */}
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span className={`inline-block px-2.5 py-1 rounded-lg text-[11px] font-medium border ${getReferrerColor(v.referrer)}`}>
                        {v.referrer || 'Direct Link / Bookmarks'}
                      </span>
                    </td>

                    {/* Interaction */}
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${getInteractionBadge(v.interaction)}`}>
                        <MousePointerClick size={11} />
                        {v.interaction || 'Page View'}
                      </span>
                    </td>
                  </tr>
                )
              })
            ) : (
              <tr>
                <td colSpan={6} className="text-center py-12">
                  <Globe size={32} className="mx-auto text-gray-300 dark:text-slate-700 mb-2" />
                  <p className="font-semibold text-gray-700 dark:text-gray-300">No visitors recorded yet</p>
                  <p className="text-xs text-gray-400 mt-0.5">
                    Visits from public users browsing your portfolio will appear here in real-time.
                  </p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
