import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../authentication/AuthContext'

export default function ProtectedRoute({ children }) {
  const { isAuthenticated, user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-slate-900">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-500 border-t-transparent" />
      </div>
    )
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  }

  if (user.passwordChangeRequired && location.pathname !== '/admin/profile') {
    return <Navigate to="/admin/profile" replace />
  }

  if (user.twoFactorSetupRequired && location.pathname !== '/admin/security') {
    return <Navigate to="/admin/security" state={{ tab: '2fa' }} replace />
  }

  return children
}
