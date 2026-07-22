import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import './AppSidebar.css'

const SIDEBAR_LOGO =
  'https://api.builder.io/api/v1/image/assets/TEMP/291ee75dd65f23fff26b793957d2652f34f5673f?width=492'

export type SidebarActiveItem = 'dashboard' | 'agentes' | 'administracao'
export type AdminSidebarSection = 'usuarios' | 'financeiro'

type AppSidebarProps = {
  active: SidebarActiveItem
  adminSection?: AdminSidebarSection
}

export default function AppSidebar({ active, adminSection }: AppSidebarProps) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const isAdmin = user?.role === 'Admin'

  function goToAdminSection(section: AdminSidebarSection) {
    if (section === 'financeiro') {
      navigate('/administracao/financeiro')
    } else {
      navigate('/administracao')
    }
  }

  return (
    <aside className="dashboard-sidebar">
      <img src={SIDEBAR_LOGO} alt="Luxtia" className="dashboard-brand" />
      <nav className="dashboard-menu">
        <button
          type="button"
          className={`dashboard-menu-item ${active === 'dashboard' ? 'dashboard-menu-item-active' : ''}`}
          onClick={() => navigate('/dashboard')}
        >
          Dashboard
        </button>
        <button
          type="button"
          className={`dashboard-menu-item ${active === 'agentes' ? 'dashboard-menu-item-active' : ''}`}
          onClick={() => navigate('/agentes')}
        >
          Agentes
        </button>
        {isAdmin && (
          <>
            <button
              type="button"
              className={`dashboard-menu-item ${active === 'administracao' ? 'dashboard-menu-item-active' : ''}`}
              onClick={() => navigate('/administracao')}
            >
              Administração
            </button>
            {active === 'administracao' && (
              <div className="dashboard-sidebar-submenu" aria-label="Submenu da administração">
                <button
                  type="button"
                  className={`dashboard-sidebar-subitem ${adminSection === 'usuarios' ? 'dashboard-sidebar-subitem-active' : ''}`}
                  onClick={() => goToAdminSection('usuarios')}
                >
                  Usuário
                </button>
                <button
                  type="button"
                  className={`dashboard-sidebar-subitem ${adminSection === 'financeiro' ? 'dashboard-sidebar-subitem-active' : ''}`}
                  onClick={() => goToAdminSection('financeiro')}
                >
                  Financeiro
                </button>
              </div>
            )}
          </>
        )}
      </nav>
    </aside>
  )
}
