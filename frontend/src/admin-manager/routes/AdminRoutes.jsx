import { Suspense, lazy } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { PageErrorBoundary } from '../../shared/components/ErrorBoundary'
import ProtectedRoute from '../authentication/ProtectedRoute'
import AdminLayout from '../layout/AdminLayout'

const Dashboard = lazy(() => import('../dashboard/Dashboard'))
const Analytics = lazy(() => import('../analytics-management/Analytics'))
const ActivityLogs = lazy(() => import('../activity-management/ActivityLogs'))
const Projects = lazy(() => import('../projects-management/ProjectsList'))
const ProjectStorage = lazy(() => import('../projects-management/ProjectStorage'))
const ProjectForm = lazy(() => import('../projects-management/ProjectForm'))
const Skills = lazy(() => import('../skills-management/SkillsList'))
const SkillForm = lazy(() => import('../skills-management/SkillForm'))
const HomeContent = lazy(() => import('../homepage-management/HomeContent'))
const NavigationManagement = lazy(() => import('../navigation-management/NavigationManagement'))
const AboutContent = lazy(() => import('../about-management/AboutContent'))
const ContactContent = lazy(() => import('../contact-management/ContactContent'))
const MessageCenter = lazy(() => import('../contact-management/MessageCenter'))
const FooterContent = lazy(() => import('../footer-management/FooterContent'))
const MediaLibrary = lazy(() => import('../media-management/MediaLibrary'))
const ImportExport = lazy(() => import('../import-export/ImportExport'))
const Maintenance = lazy(() => import('../maintenance/Maintenance'))
const UserManagement = lazy(() => import('../user-management/UserManagement'))
const Profile = lazy(() => import('../profile-management/Profile'))
const ThemeSettings = lazy(() => import('../settings-management/ThemeSettings'))
const SystemConfig = lazy(() => import('../system-config/SystemConfig'))
const Backup = lazy(() => import('../backup-management/Backup'))
const Security = lazy(() => import('../security-management/Security'))
const CustomPagesList = lazy(() => import('../custom-pages-management/CustomPagesList'))
const CustomPageForm = lazy(() => import('../custom-pages-management/CustomPageForm'))
const TestimonialsList = lazy(() => import('../testimonials-management/TestimonialsList'))
const ExperienceList = lazy(() => import('../experience-management/ExperienceList'))
const CVManagement = lazy(() => import('../cv-management/CVManagement'))
const CertificatesManagement = lazy(() => import('../certificates-management/CertificatesManagement'))

const adminPage = (pageName, element) => (
  <PageErrorBoundary pageName={pageName}>
    {element}
  </PageErrorBoundary>
)

export default function AdminRoutes() {
  return (
    <ProtectedRoute>
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900"><div className="w-10 h-10 border-4 border-primary/30 border-t-primary rounded-full animate-spin" /></div>}>
        <Routes>
          <Route element={<AdminLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={adminPage('Dashboard', <Dashboard />)} />
          <Route path="analytics" element={adminPage('Analytics', <Analytics />)} />
          <Route path="activity-logs" element={adminPage('Activity logs', <ActivityLogs />)} />
          <Route path="messages" element={adminPage('Messages', <MessageCenter />)} />
          <Route path="projects" element={adminPage('Projects', <Projects />)} />
          <Route path="projects/storage" element={adminPage('Project storage', <ProjectStorage />)} />
          <Route path="projects/new" element={adminPage('Project editor', <ProjectForm />)} />
          <Route path="projects/:id" element={adminPage('Project editor', <ProjectForm />)} />
          <Route path="custom-pages" element={adminPage('Custom pages', <CustomPagesList />)} />
          <Route path="custom-pages/new" element={adminPage('Custom page editor', <CustomPageForm />)} />
          <Route path="custom-pages/:id" element={adminPage('Custom page editor', <CustomPageForm />)} />
          <Route path="media" element={adminPage('Media library', <MediaLibrary />)} />
          <Route path="import-export" element={adminPage('Import and export', <ImportExport />)} />
          <Route path="maintenance" element={adminPage('Maintenance', <Maintenance />)} />
          <Route path="skills" element={adminPage('Skills', <Skills />)} />
          <Route path="skills/new" element={adminPage('Skill editor', <SkillForm />)} />
          <Route path="skills/:id" element={adminPage('Skill editor', <SkillForm />)} />
          <Route path="certificates" element={adminPage('Certificates', <CertificatesManagement />)} />
          <Route path="home" element={adminPage('Home content', <HomeContent />)} />
          <Route path="navigation" element={adminPage('Navigation', <NavigationManagement />)} />
          <Route path="about" element={adminPage('About content', <AboutContent />)} />
          <Route path="contact" element={adminPage('Contact content', <ContactContent />)} />
          <Route path="footer" element={adminPage('Footer content', <FooterContent />)} />
          <Route path="users" element={adminPage('User management', <UserManagement />)} />
          <Route path="profile" element={adminPage('Profile', <Profile />)} />
          <Route path="theme" element={adminPage('Theme settings', <ThemeSettings />)} />
          <Route path="system-config" element={adminPage('System configuration', <SystemConfig />)} />
          <Route path="backup" element={adminPage('Backup', <Backup />)} />
          <Route path="security" element={adminPage('Security', <Security />)} />
          <Route path="testimonials" element={adminPage('Testimonials', <TestimonialsList />)} />
          <Route path="experience" element={adminPage('Experience', <ExperienceList />)} />
          <Route path="cv" element={adminPage('CV management', <CVManagement />)} />
        </Route>
      </Routes>
      </Suspense>
    </ProtectedRoute>
  )
}
