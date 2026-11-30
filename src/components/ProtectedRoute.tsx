import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import ExperienciaHomologacao from './homologacao/ExperienciaHomologacao'

export default function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading, precisaAceitarPolitica } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' }}>
        Carregando...
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  if (precisaAceitarPolitica && location.pathname !== '/aceitar-politica') {
    return <Navigate to="/aceitar-politica" replace />
  }

  return (
    <>
      {children}
      <ExperienciaHomologacao />
    </>
  )
}
