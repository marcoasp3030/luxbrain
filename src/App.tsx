import { Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import AdminRoute from './components/AdminRoute'
import Login from './pages/Login'
import EsqueciSenha from './pages/EsqueciSenha'
import RedefinirSenha from './pages/RedefinirSenha'
import AceitarPolitica from './pages/AceitarPolitica'
import Dashboard from './pages/Dashboard'
import Agentes from './pages/Agentes'
import AgenteChat from './pages/AgenteChat'
import Administracao from './pages/Administracao'
import Configuracoes from './pages/Configuracoes'
import Governanca from './pages/Governanca'
import Store from './pages/Store'
import Empresas from './pages/Empresas'
import Armazenamento from './pages/Armazenamento'
import Perfil from './pages/Perfil'
import NotFound from './pages/NotFound'
import PlatformAdminRoute from './components/PlatformAdminRoute'
import AppNotifications from './components/AppNotifications'

function App() {
  return (
    <AuthProvider>
      <AppNotifications />
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/esqueci-senha" element={<EsqueciSenha />} />
        <Route path="/redefinir-senha" element={<RedefinirSenha />} />
        <Route
          path="/aceitar-politica"
          element={
            <ProtectedRoute>
              <AceitarPolitica />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/store"
          element={
            <ProtectedRoute>
              <Store />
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
          path="/perfil"
          element={
            <ProtectedRoute>
              <Perfil />
            </ProtectedRoute>
          }
        />
        <Route
          path="/governanca"
          element={
            <ProtectedRoute>
              <AdminRoute>
                <Governanca />
              </AdminRoute>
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
        <Route
          path="/administracao/agentes"
          element={
            <ProtectedRoute>
              <PlatformAdminRoute>
                <Administracao />
              </PlatformAdminRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/administracao/empresas"
          element={<ProtectedRoute><PlatformAdminRoute><Empresas /></PlatformAdminRoute></ProtectedRoute>}
        />
        <Route
          path="/administracao/armazenamento"
          element={<ProtectedRoute><PlatformAdminRoute><Armazenamento /></PlatformAdminRoute></ProtectedRoute>}
        />
        <Route
          path="/configuracoes"
          element={
            <ProtectedRoute>
              <PlatformAdminRoute>
                <Configuracoes />
              </PlatformAdminRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/configuracoes/politicas-uso"
          element={
            <ProtectedRoute>
              <PlatformAdminRoute>
                <Configuracoes />
              </PlatformAdminRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/configuracoes/regras-liberacao"
          element={
            <ProtectedRoute>
              <PlatformAdminRoute>
                <Configuracoes />
              </PlatformAdminRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/configuracoes/email-smtp"
          element={
            <ProtectedRoute>
              <PlatformAdminRoute>
                <Configuracoes />
              </PlatformAdminRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/configuracoes/recaptcha"
          element={
            <ProtectedRoute>
              <PlatformAdminRoute>
                <Configuracoes />
              </PlatformAdminRoute>
            </ProtectedRoute>
          }
        />
        <Route
          path="/configuracoes/redes-sociais"
          element={
            <ProtectedRoute><PlatformAdminRoute><Configuracoes /></PlatformAdminRoute></ProtectedRoute>
          }
        />
        <Route
          path="/configuracoes/token"
          element={
            <ProtectedRoute><PlatformAdminRoute><Configuracoes /></PlatformAdminRoute></ProtectedRoute>
          }
        />
        <Route
          path="/configuracoes/documentacao"
          element={
            <ProtectedRoute><PlatformAdminRoute><Configuracoes /></PlatformAdminRoute></ProtectedRoute>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </AuthProvider>
  )
}

export default App
