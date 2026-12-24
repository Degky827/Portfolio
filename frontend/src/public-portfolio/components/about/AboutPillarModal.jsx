import { memo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, CheckCircle2, ArrowRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import FormattedText from '../../../shared/components/FormattedText'

function AboutPillarModal({
  isOpen,
  onClose,
  pillar,
  number,
  title,
  description,
  icon,
  details = [],
  targetUrl,
  targetLabel,
}) {
  const navigate = useNavigate()
  const resolvedNumber = number ?? pillar?.number ?? ''
  const resolvedTitle = title ?? pillar?.title ?? ''
  const resolvedDescription = description ?? pillar?.description ?? ''
  const Icon = icon ?? pillar?.icon
  const resolvedDetails = (details && details.length > 0) ? details : (pillar?.details || [])
  const resolvedTargetUrl = targetUrl ?? pillar?.targetUrl
  const resolvedTargetLabel = targetLabel ?? pillar?.targetLabel

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-hidden">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm"
          />

          {/* Modal Container (Solid Background, No Gradients) */}
          <motion.div
            initial={{ scale: 0.9, opacity: 0, y: 30 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.9, opacity: 0, y: 30 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="relative w-full max-w-lg max-h-[85vh] flex flex-col bg-white dark:bg-[#111728] border border-slate-300 dark:border-slate-700 rounded-3xl p-6 sm:p-8 shadow-2xl z-10 overflow-hidden"
          >
            {/* Top Solid Decorative Bar */}
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-slate-700 dark:bg-slate-600" />

            {/* Header */}
            <div className="flex items-start justify-between gap-4 mb-4 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-slate-800 dark:bg-slate-700 border border-slate-600 flex items-center justify-center text-white shadow-sm">
                  {Icon && <Icon size={24} />}
                </div>
                <div>
                  <span className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    // Pillar {resolvedNumber}
                  </span>
                  <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                    {resolvedTitle}
                  </h3>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close dialog"
                className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Scrollable Reading Content Body */}
            <div className="overflow-y-auto pr-2 custom-scrollbar flex-1 my-2">
              {/* Main Description with Formatted Text */}
              <FormattedText
                text={resolvedDescription}
                as="p"
                className="text-sm sm:text-base text-slate-800 dark:text-slate-200 leading-relaxed mb-5 font-normal block"
              />

              {/* Key Highlights */}
              {resolvedDetails.length > 0 && (
                <div className="space-y-3 mb-4 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-700">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-2">
                    Key Focus & Core Competencies
                  </h4>
                  {resolvedDetails.map((item, idx) => (
                    <div key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200">
                      <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Actions (Solid Buttons, No Gradients) */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Close
              </button>

              {resolvedTargetUrl && (
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    navigate(resolvedTargetUrl)
                    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' })
                  }}
                  className="px-5 py-2.5 rounded-xl text-sm font-bold bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white flex items-center gap-2 transition-all shadow-md cursor-pointer"
                >
                  <span>{resolvedTargetLabel || 'Explore More'}</span>
                  <ArrowRight size={15} />
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

export default memo(AboutPillarModal)
