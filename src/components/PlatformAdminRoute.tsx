import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function PlatformAdminRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  if (loading) return <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}>Carregando...</div>
  if (!user?.platformAdmin) return <Navigate to="/dashboard" replace />
  return <>{children}</>
}
