import { Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import AdminRoute from './components/AdminRoute'
import Login from './pages/Login'
import EsqueciSenha from './pages/EsqueciSenha'
import RedefinirSenha from './pages/RedefinirSenha'
import Dashboard from './pages/Dashboard'
import Agentes from './pages/Agentes'
import AgenteChat from './pages/AgenteChat'
import Administracao from './pages/Administracao'

function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/esqueci-senha" element={<EsqueciSenha />} />
        <Route path="/redefinir-senha" element={<RedefinirSenha />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/agentes"
          element={
            <ProtectedRoute>
              <Agentes />
            </ProtectedRoute>
          }
        />
        <Route
          path="/agente/:nome"
          element={
            <ProtectedRoute>
              <AgenteChat />
            </ProtectedRoute>
          }
        />
        <Route
          path="/administracao"
          element={
            <ProtectedRoute>
              <AdminRoute>
                <Administracao />
              </AdminRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/administracao/financeiro"
          element={
            <ProtectedRoute>
              <AdminRoute>
                <Administracao />
              </AdminRoute>
            </ProtectedRoute>
          }
        />
      </Routes>
    </AuthProvider>
  )
}

export default App
