import { useEffect, useState, useCallback, lazy, Suspense, memo } from 'react'
import Hero from './sections/Hero'
import About from './sections/About'
import Experience from './sections/Experience'
import Skills from './sections/Skills'
import CertificateGallery from '../components/about/CertificateGallery'
import GuillocheWaves from '../components/ui/GuillocheWaves'
import SectionDepth from '../shared/SectionDepth'
import { useOptionalIntro } from '../intro/IntroContext'
import { getHomeContent } from '../../shared/services/homeContentService'
import { getAboutContent } from '../../shared/services/aboutService'
import { useSocketRefresh } from '../../shared/hooks/useSocketRefresh'

const Projects = lazy(() => import('./sections/Projects'))
const Testimonials = lazy(() => import('./sections/Testimonials'))
const Contact = lazy(() => import('./sections/Contact'))

const spinner = (
  <div className="h-64 flex items-center justify-center">
    <div className="w-10 h-10 border-4 border-sky-600/30 border-t-sky-600 rounded-full animate-spin" />
  </div>
)

function HomePage() {
  const intro = useOptionalIntro()
  const introComplete = intro ? intro.introComplete : true
  const [sectionsReady, setSectionsReady] = useState(() => Boolean(introComplete))
  const [content, setContent] = useState(null)
  const [aboutContent, setAboutContent] = useState(null)

  useEffect(() => {
    if (!introComplete) {
      setSectionsReady(false)
      return undefined
    }
    const timer = setTimeout(() => {
      setSectionsReady(true)
    }, 450)
    return () => clearTimeout(timer)
  }, [introComplete])

  const fetchHomeContent = useCallback(() => {
    getHomeContent()
      .then((res) => setContent(res.content))
      .catch(() => {})
  }, [])

  const fetchAboutContent = useCallback(() => {
    getAboutContent()
      .then((res) => setAboutContent(res.content))
      .catch(() => {})
  }, [])

  useEffect(() => {
    fetchHomeContent()
    fetchAboutContent()
  }, [fetchHomeContent, fetchAboutContent])

  useSocketRefresh('content:updated', fetchHomeContent, { type: 'homepage' })
  useSocketRefresh('content:updated', fetchAboutContent, { type: 'about' })
  useSocketRefresh('home-content:updated', fetchHomeContent)
  useSocketRefresh('about:updated', fetchAboutContent)
  useSocketRefresh('home-content:draft-updated', fetchHomeContent)
  useSocketRefresh('about:draft-updated', fetchAboutContent)

  // Apply appearance CSS variables
  useEffect(() => {
    const ap = content?.appearance
    if (!ap) return
    const root = document.documentElement
    if (ap.textColor) root.style.setProperty('--text-primary', ap.textColor)
    if (ap.backgroundColor) root.style.setProperty('--bg-primary', ap.backgroundColor)
    if (ap.surfaceColor) root.style.setProperty('--surface', ap.surfaceColor)
    if (ap.mutedTextColor) root.style.setProperty('--text-secondary', ap.mutedTextColor)
    if (ap.backgroundImage) {
      root.style.setProperty('--bg-image', `url(${ap.backgroundImage})`)
      root.style.setProperty('--bg-position', ap.backgroundPosition || 'center')
    }
    if (ap.backgroundOverlay) root.style.setProperty('--bg-overlay', ap.backgroundOverlay)
    if (ap.backgroundOpacity != null) root.style.setProperty('--bg-opacity', ap.backgroundOpacity)
    return () => {
      ;['--text-primary', '--bg-primary', '--surface', '--text-secondary', '--bg-image', '--bg-position', '--bg-overlay', '--bg-opacity'].forEach((v) => root.style.removeProperty(v))
    }
  }, [content?.appearance])

  if (!introComplete) {
    return (
      <div
        className="min-h-screen w-full"
        style={{ background: 'radial-gradient(circle at 50% 42%, #0d1d3a 0%, #071024 58%, #030712 100%)' }}
        aria-hidden="true"
      />
    )
  }

  return (
    <>
      <SectionDepth sectionId="hero">
        <Hero
          content={content}
          contactButtonText={content?.contactButtonText}
          contactButtonLink={content?.contactButtonLink}
        />
      </SectionDepth>
      {sectionsReady && (
        <>
          {aboutContent?.status !== 'inactive' && (
            <>
              <SectionDepth sectionId="about">
                <About content={content?.about} hero={content?.hero} aboutContent={aboutContent} showCertificates={false} />
              </SectionDepth>
              <SectionDepth sectionId="certificates">
                <section className="relative py-16 sm:py-24 bg-white dark:bg-[#1a1a2e] overflow-hidden">
                  <GuillocheWaves className="absolute inset-0 z-0 opacity-45 dark:opacity-35 pointer-events-none" />
                  <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-7xl relative z-10">
                    <CertificateGallery />
                  </div>
                </section>
              </SectionDepth>
            </>
          )}
          <SectionDepth sectionId="experience">
            <Experience showTestimonials={false} />
          </SectionDepth>
          <Suspense fallback={spinner}>
            <SectionDepth sectionId="testimonials">
              <Testimonials />
            </SectionDepth>
          </Suspense>
          <SectionDepth sectionId="skills">
            <Skills />
          </SectionDepth>
          <Suspense fallback={spinner}>
            <SectionDepth sectionId="projects">
              <Projects />
            </SectionDepth>
          </Suspense>
          <Suspense fallback={spinner}>
            <SectionDepth sectionId="contact">
              <Contact />
            </SectionDepth>
          </Suspense>
        </>
      )}
    </>
  )
}

export default memo(HomePage)
