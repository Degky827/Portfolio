import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import defaultCVData from '../../../shared/data/cvData'
import CVSidebar from './CVSidebar'
import CVMain from './CVMain'
import CVDownloadButton from './components/CVDownloadButton'
import { getCVContent } from '../../../shared/services/cvService'
import { getNavbarSettings } from '../../../shared/services/navigationService'
import { usePublicSocket } from '../../../shared/context/PublicSocketContext'
import { useSiteSettings } from '../../../shared/context/SiteSettingsContext'

export default function CVPage({ data }) {
  const { settings: siteSettings } = useSiteSettings()
  const [cvData, setCvData] = useState(data || defaultCVData)
  const [cvSettings, setCvSettings] = useState({ cvDownloadEnabled: true, cvPrintEnabled: true })
  const { personal } = cvData
  const cvRef = useRef(null)
  const { on, off } = usePublicSocket()

  const applyCvContent = (content) => {
    if (!content) return
    setCvData({
      ...content,
      personal: {
        ...defaultCVData.personal,
        ...(content.personal || {}),
        photo: content.personal?.photo || siteSettings?.logoImage || defaultCVData.personal.photo,
      },
    })
  }

  useEffect(() => {
    if (!data) {
      getCVContent()
        .then(res => {
          if (res.content && (res.content.personal?.name || res.content.summary)) {
            applyCvContent(res.content)
          }
        })
        .catch(() => {})
    }
    getNavbarSettings()
      .then(res => {
        const s = res.settings || res
        setCvSettings({
          cvDownloadEnabled: s.cvDownloadEnabled !== false,
          cvPrintEnabled: s.cvPrintEnabled !== false,
        })
      })
      .catch(() => {})
  }, [data])

  useEffect(() => {
    const handler = (payload) => {
      if (payload?.type === 'navbar') {
        getNavbarSettings()
          .then(res => {
            const s = res.settings || res
            setCvSettings({
              cvDownloadEnabled: s.cvDownloadEnabled !== false,
              cvPrintEnabled: s.cvPrintEnabled !== false,
            })
          })
          .catch(() => {})
        return
      }
      getCVContent()
        .then(res => {
          if (res.content && (res.content.personal?.name || res.content.summary)) {
            applyCvContent(res.content)
          }
        })
        .catch(() => {})
    }
    on('content:updated', handler)
    on('cv:updated', handler)
    on('socket:sync', handler)
    return () => {
      off('content:updated', handler)
      off('cv:updated', handler)
      off('socket:sync', handler)
    }
  }, [on, off])

  useEffect(() => {
    document.title = `${personal.name} | ${personal.title} CV`
    const meta = document.querySelector('meta[name="description"]')
    if (meta) {
      meta.setAttribute(
        'content',
        `Professional CV/Resume of ${personal.name}, ${personal.title}. View experience, skills, projects, and education.`
      )
    }
  }, [personal.name, personal.title])

  const showActions = cvSettings.cvDownloadEnabled || cvSettings.cvPrintEnabled

  return (
    <motion.main
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
      className="cv-page"
      aria-label={`${personal.name} — Curriculum Vitae`}
    >
      {showActions && (
        <CVDownloadButton
          targetRef={cvRef}
          name={personal.name}
          showDownload={cvSettings.cvDownloadEnabled}
          showPrint={cvSettings.cvPrintEnabled}
        />
      )}

      <div className="cv-container" ref={cvRef}>
        <CVSidebar data={cvData} />
        <CVMain data={cvData} />
      </div>
    </motion.main>
  )
}
