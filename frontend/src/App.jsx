import { Suspense, useCallback, useState, useEffect, lazy } from 'react'
import { Routes, Route, useLocation, Outlet } from 'react-router-dom'
import { useDarkMode, usePageTracking } from './shared/hooks'
import ErrorBoundary, { PageErrorBoundary } from './shared/components/ErrorBoundary'
import ScrollProgressBar from './public-portfolio/shared/ScrollProgressBar'
import ScrollDrivenEffects from './public-portfolio/shared/ScrollDrivenEffects'
import PageFlipTransition from './public-portfolio/shared/PageFlipTransition'
import IntroSystem from './public-portfolio/intro/IntroSystem'
import CursorSystem from './components/cursor/CursorSystem'
import { ScrollProvider } from './shared/context/ScrollContext'

import Navbar from './public-portfolio/layout/Navbar'
import Footer from './public-portfolio/layout/Footer'
import MobileBottomNav from './public-portfolio/layout/MobileBottomNav'
import SectionDepth from './public-portfolio/shared/SectionDepth'
import FloatingCubesBackdrop from './public-portfolio/components/ui/Floating3DCubes'
import GuillocheWaves from './public-portfolio/components/ui/GuillocheWaves'
import HomePage from './public-portfolio/pages/HomePage'
const AboutPage = lazy(() => import('./public-portfolio/pages/AboutPage'))
const SkillsPage = lazy(() => import('./public-portfolio/pages/SkillsPage'))
const ProjectsPage = lazy(() => import('./public-portfolio/pages/ProjectsPage'))
const ExperiencePage = lazy(() => import('./public-portfolio/pages/ExperiencePage'))
const ContactPage = lazy(() => import('./public-portfolio/pages/ContactPage'))
const RecommendationsPage = lazy(() => import('./public-portfolio/pages/RecommendationsPage'))
const CertificationsPage = lazy(() => import('./public-portfolio/pages/CertificationsPage'))
const CVPage = lazy(() => import('./public-portfolio/pages/cv/CVPage'))
const DynamicCustomPage = lazy(() => import('./public-portfolio/pages/DynamicCustomPage'))
const AIButton = lazy(() => import('./ai/components/AIButton'))
const ChatWindow = lazy(() => import('./ai/components/ChatWindow'))
const LoginPage = lazy(() => import('./admin-manager/authentication/LoginPage'))
const AdminRoutes = lazy(() => import('./admin-manager/routes/AdminRoutes'))
const WorkspaceScene = lazy(() => import('./public-portfolio/components/3d/WorkspaceScene'))

const pageElement = (pageName, element) => (
  <PageErrorBoundary pageName={pageName}>
    {element}
  </PageErrorBoundary>
)

const layoutSpinner = (
  <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
    <div className="w-10 h-10 border-4 rounded-full animate-spin" style={{ borderColor: 'rgba(2, 132, 199, 0.3)', borderTopColor: 'var(--input-focus-border)' }} />
  </div>
)

const sectionSpinner = (
  <div className="h-64 flex items-center justify-center">
    <div className="w-10 h-10 border-4 rounded-full animate-spin" style={{ borderColor: 'rgba(2, 132, 199, 0.3)', borderTopColor: 'var(--input-focus-border)' }} />
  </div>
)

function ScrollToTop() {
  const { pathname, hash } = useLocation()

  useEffect(() => {
    if (typeof window === 'undefined') return

    // If there is a target hash (e.g. #about, #projects, #experience, #skills, #contact)
    if (hash) {
      const targetId = hash.replace(/^#/, '').toLowerCase()
      if (targetId === 'home' || targetId === 'hero') {
        window.scrollTo({ top: 0, behavior: 'smooth' })
        return
      }

      let attempts = 0
      const maxAttempts = 20 // try up to 2 seconds as components mount
      const interval = setInterval(() => {
        attempts++
        const el = document.getElementById(targetId) ||
          (targetId === 'home' ? document.getElementById('hero') : null) ||
          document.querySelector(`[data-section="${targetId}"]`)

        if (el) {
          clearInterval(interval)
          const navHeight = 75
          const top = el.getBoundingClientRect().top + window.scrollY - navHeight
          window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
        } else if (attempts >= maxAttempts) {
          clearInterval(interval)
        }
      }, 100)

      return () => clearInterval(interval)
    }

    // Normal page navigation without hash: scroll to top
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname, hash])

  return null
}

function PublicLayout() {
  const [darkMode, toggleDarkMode] = useDarkMode()
  const [chatOpen, setChatOpen] = useState(false)

  const handleChatToggle = useCallback(() => setChatOpen((prev) => !prev), [])
  const handleChatClose = useCallback(() => setChatOpen(false), [])

  return (
    <div
      className="min-h-screen transition-colors duration-300 overflow-x-clip"
      style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
    >
      <ScrollProgressBar />
      <GuillocheWaves className="fixed inset-0 z-0 opacity-40 dark:opacity-30 pointer-events-none" />
      <FloatingCubesBackdrop />
      <PageErrorBoundary pageName="Navigation">
        <Suspense fallback={null}>
          <Navbar darkMode={darkMode} onToggleDark={toggleDarkMode} />
        </Suspense>
      </PageErrorBoundary>
      <ScrollDrivenEffects>
        <main className="pt-16 sm:pt-20 pb-20 md:pb-0 relative">
          <PageFlipTransition />
        </main>
      </ScrollDrivenEffects>
      <PageErrorBoundary pageName="Footer">
        <Suspense fallback={null}>
          <SectionDepth sectionId="footer">
            <Footer />
          </SectionDepth>
        </Suspense>
      </PageErrorBoundary>
      <PageErrorBoundary pageName="Mobile Navigation">
        <MobileBottomNav />
      </PageErrorBoundary>
      <PageErrorBoundary pageName="Chat">
        <Suspense fallback={null}>
          <AIButton isOpen={chatOpen} onClick={handleChatToggle} />
          <ChatWindow isOpen={chatOpen} onClose={handleChatClose} />
        </Suspense>
      </PageErrorBoundary>
    </div>
  )
}

function App() {
  usePageTracking()

  useEffect(() => {
    // Preload below-the-fold sections while splash is showing
    void import('./public-portfolio/pages/sections/Projects')
    void import('./public-portfolio/pages/sections/Contact')
  }, [])

  return (
    <ErrorBoundary>
      <ScrollProvider>
        <ScrollToTop />
        <IntroSystem />
        <Suspense fallback={layoutSpinner}>
          <Routes>
            <Route path="/login" element={pageElement('Login', <LoginPage />)} />
            <Route path="/reset-password" element={pageElement('Reset Password', <LoginPage />)} />
            <Route path="/admin/*" element={pageElement('Administration', <AdminRoutes />)} />
            <Route element={<PublicLayout />}>
              <Route path="/" element={pageElement('Home', <HomePage />)} />
              <Route path="/about" element={pageElement('About', (
                <Suspense fallback={sectionSpinner}>
                  <AboutPage />
                </Suspense>
              ))} />
              <Route path="/skills" element={pageElement('Skills', (
                <Suspense fallback={sectionSpinner}>
                  <SkillsPage />
                </Suspense>
              ))} />
              <Route path="/projects" element={pageElement('Projects', (
                <Suspense fallback={sectionSpinner}>
                  <ProjectsPage />
                </Suspense>
              ))} />
              <Route path="/experience" element={pageElement('Experience', (
                <Suspense fallback={sectionSpinner}>
                  <ExperiencePage />
                </Suspense>
              ))} />
              <Route path="/contact" element={pageElement('Contact', (
                <Suspense fallback={sectionSpinner}>
                  <ContactPage />
                </Suspense>
              ))} />
              <Route path="/recommendations" element={pageElement('Recommendations', (
                <Suspense fallback={sectionSpinner}>
                  <RecommendationsPage />
                </Suspense>
              ))} />
              <Route path="/testimonials" element={pageElement('Testimonials', (
                <Suspense fallback={sectionSpinner}>
                  <RecommendationsPage />
                </Suspense>
              ))} />
              <Route path="/certifications" element={pageElement('Certifications', (
                <Suspense fallback={sectionSpinner}>
                  <CertificationsPage />
                </Suspense>
              ))} />
              <Route path="/cv" element={pageElement('CV', (
                <Suspense fallback={sectionSpinner}>
                  <CVPage />
                </Suspense>
              ))} />
              <Route path="/:customSlug" element={pageElement('Custom page', <DynamicCustomPage />)} />
            </Route>
            <Route path="/workspace" element={pageElement('Workspace', (
              <Suspense fallback={<div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: '#1a1a2e' }}><div className="w-10 h-10 border-4 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" /></div>}>
                <WorkspaceScene />
              </Suspense>
            ))} />
            <Route path="/workspace/:section" element={pageElement('Workspace', (
              <Suspense fallback={<div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: '#1a1a2e' }}><div className="w-10 h-10 border-4 border-blue-500/30 border-t-blue-500 rounded-full animate-spin" /></div>}>
                <WorkspaceScene />
              </Suspense>
            ))} />
          </Routes>
        </Suspense>
      </ScrollProvider>
    </ErrorBoundary>
  )
}

export default App
