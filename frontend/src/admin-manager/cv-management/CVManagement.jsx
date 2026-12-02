import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Save, RefreshCw, Edit2, X, Plus, Trash2, ChevronDown, ChevronUp,
  User, FileText, Code2, Briefcase, FolderKanban,
  GraduationCap, Award, Trophy, Globe, ExternalLink,
  Sparkles, CheckCircle2,
} from 'lucide-react'
import Toast from '../shared/Toast'
import ImageUpload from '../shared/ImageUpload'
import { getCVContent, updateCVContent, aiSyncCV } from '../../shared/services/cvService'
import { useSocket } from '../../shared/context/SocketContext'
import defaultCVData from '../../shared/data/cvData'
import CVSidebar from '../../public-portfolio/pages/cv/CVSidebar'
import CVMain from '../../public-portfolio/pages/cv/CVMain'

const TABS = [
  { id: 'personal', label: 'Personal', icon: User },
  { id: 'summary', label: 'Summary', icon: FileText },
  { id: 'skills', label: 'Skills', icon: Code2 },
  { id: 'experience', label: 'Experience', icon: Briefcase },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'education', label: 'Education', icon: GraduationCap },
  { id: 'certifications', label: 'Certs', icon: Award },
  { id: 'achievements', label: 'Awards', icon: Trophy },
  { id: 'languages', label: 'Languages', icon: Globe },
]

function FieldInput({ label, value, onChange, placeholder, type = 'text' }) {
  return (
    <div>
      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
        {label}
      </label>
      <input
        type={type}
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-400"
      />
    </div>
  )
}

function FieldTextarea({ label, value, onChange, placeholder, rows = 4 }) {
  return (
    <div>
      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
        {label}
      </label>
      <textarea
        rows={rows}
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-400 resize-none"
      />
    </div>
  )
}

function ExpandableCard({ title, subtitle, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
      >
        <div className="text-left">
          <span className="text-sm font-medium text-slate-900 dark:text-white">{title || 'Untitled'}</span>
          {subtitle && <span className="text-xs text-slate-400 dark:text-slate-500 ml-2">{subtitle}</span>}
        </div>
        {open ? <ChevronUp size={16} className="text-slate-400 shrink-0" /> : <ChevronDown size={16} className="text-slate-400 shrink-0" />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0 }}
            animate={{ height: 'auto' }}
            exit={{ height: 0 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 pt-3 space-y-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/30">
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function TagChips({ label, items = [], onAdd, onRemove }) {
  const [input, setInput] = useState('')
  const handleAdd = () => {
    if (input.trim()) { onAdd(input.trim()); setInput('') }
  }
  return (
    <div>
      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">{label}</label>
      <div className="flex gap-2 mb-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAdd() } }}
          placeholder={`Add ${label.toLowerCase()}, press Enter`}
          className="flex-1 px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
        />
        <button type="button" onClick={handleAdd} className="px-3 py-2 text-sm rounded-xl bg-sky-600 text-white hover:bg-sky-700">Add</button>
      </div>
      {items.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {items.map((t, i) => (
            <span key={i} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-full bg-sky-100 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300 font-medium">
              {t}
              <button onClick={() => onRemove(i)} className="hover:text-red-500 ml-0.5"><X size={11} /></button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

export default function CVManagement() {
  const { on } = useSocket()
  const [cv, setCV] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [aiSyncing, setAiSyncing] = useState(false)
  const [toast, setToast] = useState(null)
  const [editing, setEditing] = useState(false)
  const [activeTab, setActiveTab] = useState('personal')

  useEffect(() => { fetchData() }, [])

  useEffect(() => {
    const cleanContent = on('content:updated', (payload) => {
      if (payload?.type === 'cv' && !editing) fetchData()
    })
    const cleanCv = on('cv:updated', () => {
      if (!editing) fetchData()
    })
    return () => {
      cleanContent?.()
      cleanCv?.()
    }
  }, [on, editing])

  async function fetchData() {
    try {
      const data = await getCVContent()
      setCV(data.content && data.content.personal?.name ? data.content : defaultCVData)
    } catch {
      setCV(defaultCVData)
    } finally {
      setLoading(false)
    }
  }

  async function handleAiSync() {
    setAiSyncing(true)
    try {
      const data = await aiSyncCV()
      if (data.content) setCV(data.content)
      setToast({
        message: data.message || 'AI analyzed your portfolio and updated your CV!',
        type: 'success',
      })
    } catch (err) {
      setToast({ message: err.response?.data?.message || 'Failed to analyze portfolio for CV', type: 'error' })
    } finally {
      setAiSyncing(false)
    }
  }

  function updateField(path, value) {
    setCV(prev => {
      const keys = path.split('.')
      const next = { ...prev }
      let obj = next
      for (let i = 0; i < keys.length - 1; i++) {
        if (Array.isArray(obj[keys[i]])) obj[keys[i]] = [...obj[keys[i]]]
        else obj[keys[i]] = { ...obj[keys[i]] }
        obj = obj[keys[i]]
      }
      obj[keys[keys.length - 1]] = value
      return next
    })
  }

  function updateArrayItem(section, index, field, value) {
    setCV(prev => {
      const arr = [...(prev[section] || [])]
      arr[index] = { ...arr[index], [field]: value }
      return { ...prev, [section]: arr }
    })
  }

  function addArrayItem(section, item) {
    setCV(prev => ({ ...prev, [section]: [...(prev[section] || []), item] }))
  }

  function removeArrayItem(section, index) {
    setCV(prev => ({ ...prev, [section]: (prev[section] || []).filter((_, i) => i !== index) }))
  }

  function updateSkillCategory(category, skills) {
    setCV(prev => ({ ...prev, skills: { ...(prev.skills || {}), [category]: skills } }))
  }

  async function handleSave() {
    setSaving(true)
    try {
      await updateCVContent(cv)
      setToast({ message: 'CV saved successfully!', type: 'success' })
      setEditing(false)
    } catch (err) {
      setToast({ message: err.response?.data?.message || 'Failed to save CV', type: 'error' })
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-10 h-10 border-4 border-sky-200 border-t-sky-600 rounded-full animate-spin" />
      </div>
    )
  }

  if (!cv) return null

  const aiMeta = cv.aiMetadata || {}

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">CV / Resume</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Automatically synced by AI from your portfolio projects, skills, and activities
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAiSync}
            disabled={aiSyncing || saving}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 text-sm font-semibold hover:bg-sky-100 dark:hover:bg-sky-900/50 transition-colors disabled:opacity-50 cursor-pointer"
          >
            {aiSyncing ? <RefreshCw size={15} className="animate-spin" /> : <Sparkles size={15} />}
            {aiSyncing ? 'Analyzing Portfolio...' : 'AI Analyze & Update CV'}
          </button>
          <a
            href="/cv"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-sm hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <ExternalLink size={15} />
            View Public CV
          </a>
          {editing ? (
            <>
              <button
                onClick={() => { setEditing(false); fetchData() }}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-sm hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <X size={15} />
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium transition-colors disabled:opacity-50"
              >
                {saving ? (
                  <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving...</>
                ) : (
                  <><Save size={15} /> Save CV</>
                )}
              </button>
            </>
          ) : (
            <button
              onClick={() => setEditing(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium transition-colors"
            >
              <Edit2 size={15} />
              Edit CV
            </button>
          )}
        </div>
      </div>

      {/* AI Auto-Sync & Recommendations Status Card */}
      <div className="rounded-2xl border border-sky-200/80 dark:border-sky-800/50 bg-sky-50/60 dark:bg-slate-900/90 p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-sky-600 text-white">
              <Sparkles size={12} />
              AI Portfolio Auto-Sync Active
            </span>
            {aiMeta.source && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                {aiMeta.source === 'gemini' ? 'Gemini AI' : 'Smart Analyzer'}
              </span>
            )}
          </div>
          {aiMeta.lastAnalyzedAt && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Last analyzed: {new Date(aiMeta.lastAnalyzedAt).toLocaleString()}
            </span>
          )}
        </div>
        <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">
          {aiMeta.summaryNote || 'Whenever you add or update projects, skills, experience, or certificates, AI automatically updates your CV projects, activity highlights, and skills in recommended format.'}
        </p>
        {Array.isArray(aiMeta.recommendations) && aiMeta.recommendations.length > 0 && (
          <ul className="space-y-1 pt-1 border-t border-sky-200/60 dark:border-slate-800">
            {aiMeta.recommendations.map((rec, idx) => (
              <li key={idx} className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                <CheckCircle2 size={13} className="text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <span>{rec}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {!editing ? (
        /* ── Preview Mode ── */
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 overflow-hidden p-4 shadow-xs">
          <div className="bg-white rounded-2xl shadow-xl overflow-hidden max-w-5xl mx-auto" style={{ transform: 'scale(0.9)', transformOrigin: 'top center', marginBottom: '-10%' }}>
            <div className="cv-container flex">
              <CVSidebar data={cv} />
              <CVMain data={cv} />
            </div>
          </div>
        </div>
      ) : (
        /* ── Edit Mode ── */
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden"
        >
          {/* Tab Bar */}
          <div className="flex overflow-x-auto border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-2 pt-2 gap-1 no-scrollbar">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-t-lg whitespace-nowrap transition-colors border-b-2 ${
                  activeTab === id
                    ? 'border-sky-600 text-sky-600 dark:text-sky-400 bg-white dark:bg-slate-900'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'
                }`}
              >
                <Icon size={13} />
                {label}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <div className="p-6">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.15 }}
              >
                {activeTab === 'personal' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <FieldInput label="Full Name" value={cv.personal?.name} onChange={(v) => updateField('personal.name', v)} placeholder="Your full name" />
                      <FieldInput label="Job Title" value={cv.personal?.title} onChange={(v) => updateField('personal.title', v)} placeholder="e.g. Full Stack Developer" />
                      <FieldInput label="Email" type="email" value={cv.personal?.email} onChange={(v) => updateField('personal.email', v)} placeholder="email@example.com" />
                      <FieldInput label="Phone" value={cv.personal?.phone} onChange={(v) => updateField('personal.phone', v)} placeholder="+1 (555) 000-0000" />
                      <FieldInput label="Location" value={cv.personal?.location} onChange={(v) => updateField('personal.location', v)} placeholder="City, Country" />
                      <FieldInput label="Website" value={cv.personal?.portfolio} onChange={(v) => updateField('personal.portfolio', v)} placeholder="https://yoursite.com" />
                      <FieldInput label="LinkedIn" value={cv.personal?.linkedin} onChange={(v) => updateField('personal.linkedin', v)} placeholder="linkedin.com/in/username" />
                      <FieldInput label="GitHub" value={cv.personal?.github} onChange={(v) => updateField('personal.github', v)} placeholder="github.com/username" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">Profile Photo</label>
                      <ImageUpload value={cv.personal?.photo} onChange={(v) => updateField('personal.photo', v)} />
                    </div>
                  </div>
                )}

                {activeTab === 'summary' && (
                  <FieldTextarea
                    label="Professional Summary"
                    value={cv.summary}
                    onChange={(v) => updateField('summary', v)}
                    placeholder="Write a compelling professional summary..."
                    rows={8}
                  />
                )}

                {activeTab === 'skills' && (
                  <div className="space-y-5">
                    {['frontend', 'backend', 'mobile', 'databases', 'devops'].map((cat) => (
                      <TagChips
                        key={cat}
                        label={cat.charAt(0).toUpperCase() + cat.slice(1) + ' Skills'}
                        items={cv.skills?.[cat] || []}
                        onAdd={(v) => updateSkillCategory(cat, [...(cv.skills?.[cat] || []), v])}
                        onRemove={(i) => updateSkillCategory(cat, (cv.skills?.[cat] || []).filter((_, j) => j !== i))}
                      />
                    ))}
                  </div>
                )}

                {activeTab === 'experience' && (
                  <div className="space-y-3">
                    {(cv.experience || []).map((exp, i) => (
                      <ExpandableCard key={i} title={exp.title || 'New Role'} subtitle={exp.company}>
                        <div className="grid grid-cols-2 gap-3">
                          <FieldInput label="Role / Title" value={exp.title} onChange={(v) => updateArrayItem('experience', i, 'title', v)} placeholder="Software Engineer" />
                          <FieldInput label="Company" value={exp.company} onChange={(v) => updateArrayItem('experience', i, 'company', v)} placeholder="Acme Corp" />
                          <FieldInput label="Start Date" value={exp.startDate} onChange={(v) => updateArrayItem('experience', i, 'startDate', v)} placeholder="2023-01" />
                          <FieldInput label="End Date" value={exp.current ? 'Present' : exp.endDate} onChange={(v) => updateArrayItem('experience', i, 'endDate', v)} placeholder="2025-12" />
                          <div className="col-span-2">
                            <FieldInput label="Location" value={exp.location} onChange={(v) => updateArrayItem('experience', i, 'location', v)} placeholder="City, Country" />
                          </div>
                          <label className="col-span-2 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                            <input
                              type="checkbox"
                              checked={exp.current === true}
                              onChange={(event) => {
                                const current = event.target.checked
                                updateArrayItem('experience', i, 'current', current)
                                updateArrayItem('experience', i, 'endDate', current ? null : '')
                              }}
                              className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                            />
                            I currently work here
                          </label>
                          <div className="col-span-2">
                            <TagChips
                              label="Highlights"
                              items={exp.bullets || []}
                              onAdd={(v) => updateArrayItem('experience', i, 'bullets', [...(exp.bullets || []), v])}
                              onRemove={(j) => updateArrayItem('experience', i, 'bullets', (exp.bullets || []).filter((_, k) => k !== j))}
                            />
                          </div>
                        </div>
                        <button onClick={() => removeArrayItem('experience', i)} className="flex items-center gap-1.5 text-xs text-red-500 hover:text-red-700 mt-2">
                          <Trash2 size={13} /> Remove
                        </button>
                      </ExpandableCard>
                    ))}
                    <button
                      onClick={() => addArrayItem('experience', { title: '', company: '', startDate: '', endDate: null, current: false, location: '', bullets: [] })}
                      className="flex items-center gap-2 px-4 py-2.5 text-sm rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:border-sky-300 dark:hover:border-sky-700 w-full justify-center transition-colors"
                    >
                      <Plus size={15} /> Add Experience
                    </button>
                  </div>
                )}

                {activeTab === 'projects' && (
                  <div className="space-y-3">
                    {(cv.projects || []).map((proj, i) => (
                      <ExpandableCard key={i} title={proj.name || 'New Project'}>
                        <div className="grid grid-cols-2 gap-3">
                          <FieldInput label="Project Name" value={proj.name} onChange={(v) => updateArrayItem('projects', i, 'name', v)} placeholder="My Portfolio" />
                          <FieldInput label="Live URL" value={proj.url} onChange={(v) => updateArrayItem('projects', i, 'url', v)} placeholder="https://..." />
                          <div className="col-span-2">
                            <FieldInput label="GitHub URL" value={proj.github} onChange={(v) => updateArrayItem('projects', i, 'github', v)} placeholder="https://github.com/..." />
                          </div>
                          <div className="col-span-2">
                            <FieldTextarea label="Description" value={proj.description} onChange={(v) => updateArrayItem('projects', i, 'description', v)} placeholder="What does this project do?" rows={2} />
                          </div>
                          <div className="col-span-2">
                            <TagChips
                              label="Activities / Highlights"
                              items={proj.highlights || []}
                              onAdd={(v) => { const u = [...(cv.projects || [])]; u[i] = { ...u[i], highlights: [...(u[i].highlights || []), v] }; setCV(p => ({ ...p, projects: u })) }}
                              onRemove={(j) => { const u = [...(cv.projects || [])]; u[i] = { ...u[i], highlights: (u[i].highlights || []).filter((_, k) => k !== j) }; setCV(p => ({ ...p, projects: u })) }}
                            />
                          </div>
                          <div className="col-span-2">
                            <TagChips
                              label="Technologies"
                              items={proj.technologies || []}
                              onAdd={(v) => { const u = [...(cv.projects || [])]; u[i] = { ...u[i], technologies: [...(u[i].technologies || []), v] }; setCV(p => ({ ...p, projects: u })) }}
                              onRemove={(j) => { const u = [...(cv.projects || [])]; u[i] = { ...u[i], technologies: (u[i].technologies || []).filter((_, k) => k !== j) }; setCV(p => ({ ...p, projects: u })) }}
                            />
                          </div>
                        </div>
                        <button onClick={() => removeArrayItem('projects', i)} className="flex items-center gap-1.5 text-xs text-red-500 hover:text-red-700 mt-2"><Trash2 size={13} /> Remove</button>
                      </ExpandableCard>
                    ))}
                    <button onClick={() => addArrayItem('projects', { name: '', description: '', url: '', github: '', highlights: [], technologies: [] })} className="flex items-center gap-2 px-4 py-2.5 text-sm rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:border-sky-300 dark:hover:border-sky-700 w-full justify-center transition-colors">
                      <Plus size={15} /> Add Project
                    </button>
                  </div>
                )}

                {activeTab === 'education' && (
                  <div className="space-y-3">
                    {(cv.education || []).map((edu, i) => (
                      <ExpandableCard key={i} title={edu.degree || 'New Degree'} subtitle={edu.institution}>
                        <div className="grid grid-cols-2 gap-3">
                          <FieldInput label="Degree / Certificate" value={edu.degree} onChange={(v) => updateArrayItem('education', i, 'degree', v)} placeholder="B.Sc. Computer Science" />
                          <FieldInput label="Institution" value={edu.institution} onChange={(v) => updateArrayItem('education', i, 'institution', v)} placeholder="University Name" />
                          <FieldInput label="Start Year" value={edu.startDate} onChange={(v) => updateArrayItem('education', i, 'startDate', v)} placeholder="2018" />
                          <FieldInput label="End Year" value={edu.endDate} onChange={(v) => updateArrayItem('education', i, 'endDate', v)} placeholder="2022" />
                          <div className="col-span-2">
                            <FieldInput label="Location" value={edu.location} onChange={(v) => updateArrayItem('education', i, 'location', v)} placeholder="City, Country" />
                          </div>
                          <label className="col-span-2 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                            <input
                              type="checkbox"
                              checked={edu.expected === true}
                              onChange={(event) => updateArrayItem('education', i, 'expected', event.target.checked)}
                              className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                            />
                            Expected graduation
                          </label>
                        </div>
                        <button onClick={() => removeArrayItem('education', i)} className="flex items-center gap-1.5 text-xs text-red-500 hover:text-red-700 mt-2"><Trash2 size={13} /> Remove</button>
                      </ExpandableCard>
                    ))}
                    <button onClick={() => addArrayItem('education', { degree: '', institution: '', startDate: '', endDate: '', expected: false, location: '' })} className="flex items-center gap-2 px-4 py-2.5 text-sm rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:border-sky-300 dark:hover:border-sky-700 w-full justify-center transition-colors">
                      <Plus size={15} /> Add Education
                    </button>
                  </div>
                )}

                {activeTab === 'certifications' && (
                  <div className="space-y-3">
                    {(cv.certifications || []).map((cert, i) => (
                      <ExpandableCard key={i} title={cert.name || 'New Certification'} subtitle={cert.organization}>
                        <div className="grid grid-cols-2 gap-3">
                          <FieldInput label="Certificate Name" value={cert.name} onChange={(v) => updateArrayItem('certifications', i, 'name', v)} placeholder="AWS Certified Developer" />
                          <FieldInput label="Issuing Organization" value={cert.organization} onChange={(v) => updateArrayItem('certifications', i, 'organization', v)} placeholder="Amazon Web Services" />
                          <FieldInput label="Issue Date" value={cert.date} onChange={(v) => updateArrayItem('certifications', i, 'date', v)} placeholder="2023" />
                          <FieldInput label="Credential URL" value={cert.url} onChange={(v) => updateArrayItem('certifications', i, 'url', v)} placeholder="https://..." />
                          <div className="col-span-2">
                            <FieldInput label="Track / Detail" value={cert.track} onChange={(v) => updateArrayItem('certifications', i, 'track', v)} placeholder="Development & Emerging Technologies" />
                          </div>
                        </div>
                        <button onClick={() => removeArrayItem('certifications', i)} className="flex items-center gap-1.5 text-xs text-red-500 hover:text-red-700 mt-2"><Trash2 size={13} /> Remove</button>
                      </ExpandableCard>
                    ))}
                    <button onClick={() => addArrayItem('certifications', { name: '', organization: '', track: '', date: '', url: '' })} className="flex items-center gap-2 px-4 py-2.5 text-sm rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:border-sky-300 dark:hover:border-sky-700 w-full justify-center transition-colors">
                      <Plus size={15} /> Add Certification
                    </button>
                  </div>
                )}

                {activeTab === 'achievements' && (
                  <div className="space-y-3">
                    {(cv.achievements || []).map((ach, i) => (
                      <ExpandableCard key={i} title={ach.title || 'New Achievement'}>
                        <div className="grid grid-cols-1 gap-3">
                          <FieldInput label="Title" value={ach.title} onChange={(v) => updateArrayItem('achievements', i, 'title', v)} placeholder="Best Innovator Award" />
                          <div>
                            <FieldTextarea label="Description" value={ach.description} onChange={(v) => updateArrayItem('achievements', i, 'description', v)} placeholder="Describe the achievement..." rows={2} />
                          </div>
                        </div>
                        <button onClick={() => removeArrayItem('achievements', i)} className="flex items-center gap-1.5 text-xs text-red-500 hover:text-red-700 mt-2"><Trash2 size={13} /> Remove</button>
                      </ExpandableCard>
                    ))}
                    <button onClick={() => addArrayItem('achievements', { title: '', description: '' })} className="flex items-center gap-2 px-4 py-2.5 text-sm rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:border-sky-300 dark:hover:border-sky-700 w-full justify-center transition-colors">
                      <Plus size={15} /> Add Achievement
                    </button>
                  </div>
                )}

                {activeTab === 'languages' && (
                  <div className="space-y-3">
                    {(cv.languages || []).map((lang, i) => (
                      <div key={i} className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                        <div className="flex-1">
                          <FieldInput label="Language" value={lang.language} onChange={(v) => updateArrayItem('languages', i, 'language', v)} placeholder="English" />
                        </div>
                        <div className="flex-1">
                          <FieldInput label="Proficiency" value={lang.proficiency} onChange={(v) => updateArrayItem('languages', i, 'proficiency', v)} placeholder="Native / Fluent / Intermediate" />
                        </div>
                        <button onClick={() => removeArrayItem('languages', i)} className="mt-5 p-2 text-red-400 hover:text-red-600 rounded-lg hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                    <button onClick={() => addArrayItem('languages', { language: '', proficiency: '' })} className="flex items-center gap-2 px-4 py-2.5 text-sm rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:border-sky-300 dark:hover:border-sky-700 w-full justify-center transition-colors">
                      <Plus size={15} /> Add Language
                    </button>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Sticky Save Footer */}
          <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex justify-end gap-3">
            <button
              onClick={() => { setEditing(false); fetchData() }}
              className="px-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 transition-colors font-medium"
            >
              {saving ? (
                <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving...</>
              ) : (
                <><Save size={15} /> Save CV</>
              )}
            </button>
          </div>
        </motion.div>
      )}

      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </div>
  )
}
