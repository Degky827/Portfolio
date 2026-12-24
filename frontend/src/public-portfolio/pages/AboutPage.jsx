import { useEffect, useState, useCallback } from 'react'
import About from './sections/About'
import CertificateGallery from '../components/about/CertificateGallery'
import GuillocheWaves from '../components/ui/GuillocheWaves'
import SectionDepth from '../shared/SectionDepth'
import { getAboutContent } from '../../shared/services/aboutService'
import { getHomeContent } from '../../shared/services/homeContentService'
import { useSocketRefresh } from '../../shared/hooks/useSocketRefresh'

export default function AboutPage() {
  const [aboutContent, setAboutContent] = useState(null)
  const [homeContent, setHomeContent] = useState(null)

  const fetchContent = useCallback(() => {
    getAboutContent()
      .then((res) => setAboutContent(res.content))
      .catch(() => {})
    getHomeContent()
      .then((res) => setHomeContent(res.content))
      .catch(() => {})
  }, [])

  useEffect(() => {
    fetchContent()
  }, [fetchContent])

  useSocketRefresh('content:updated', fetchContent, { type: 'about' })
  useSocketRefresh('content:updated', fetchContent, { type: 'homepage' })
  useSocketRefresh('about:updated', fetchContent)
  useSocketRefresh('about:draft-updated', fetchContent)
  useSocketRefresh('home-content:updated', fetchContent)
  useSocketRefresh('home-content:draft-updated', fetchContent)

  return (
    <>
      <SectionDepth sectionId="about" className="py-4 sm:py-8">
        <About
          content={homeContent?.about}
          hero={homeContent?.hero}
          aboutContent={aboutContent}
          showCertificates={false}
        />
      </SectionDepth>
      <SectionDepth sectionId="certificates" className="py-4 sm:py-8">
        <section className="relative py-16 sm:py-24 bg-white dark:bg-[#1a1a2e] overflow-hidden">
          <GuillocheWaves className="absolute inset-0 z-0 opacity-45 dark:opacity-35 pointer-events-none" />
          <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-7xl relative z-10">
            <CertificateGallery />
          </div>
        </section>
      </SectionDepth>
    </>
  )
}
