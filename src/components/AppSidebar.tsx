import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { isHomologacaoBuild } from '../lib/ambiente'
import './AppSidebar.css'

/** Item ativo no menu — um por rota de topo (sem submenus expansíveis). */
export type SidebarActiveItem =
  | 'dashboard'
  | 'store'
  | 'agentes'
  | 'governanca'
  | 'usuarios'
  | 'publicar-agentes'
  | 'financeiro'
  | 'empresas'
  | 'armazenamento'
  | 'configuracoes'
  | 'perfil'

/** Painel administrativo externo — por enquanto só no menu da homologação. */
const URL_AREA_ADMINISTRATIVA = 'https://painel.luxbrain.com.br/'

type AppSidebarProps = {
  active: SidebarActiveItem
}

function MenuIcon({ name }: { name: SidebarActiveItem }) {
  const props = { className: 'dashboard-menu-icon', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
  switch (name) {
    case 'dashboard': return <svg {...props}><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
    case 'store': return <svg {...props}><path d="M4 9.5 5 4h14l1 5.5"/><path d="M4 9.5a2.3 2.3 0 0 0 4.6.3 2.3 2.3 0 0 0 4.6 0 2.3 2.3 0 0 0 4.6 0 2.3 2.3 0 0 0 4.6-.3"/><path d="M5.5 10.3V20h13v-9.7"/><path d="M10 20v-5.5h4V20"/></svg>
    case 'agentes': return <svg {...props}><rect x="5" y="8" width="14" height="11" rx="3"/><circle cx="9.6" cy="13.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="14.4" cy="13.5" r="1.1" fill="currentColor" stroke="none"/><path d="M12 8V4.2"/><circle cx="12" cy="3.2" r="1" fill="currentColor" stroke="none"/></svg>
    case 'governanca': return <svg {...props}><path d="M12 3l7 3v6c0 5-3.5 7.5-7 9-3.5-1.5-7-4-7-9V6l7-3z"/></svg>
    case 'usuarios': return <svg {...props}><circle cx="9" cy="8" r="3"/><path d="M3.5 20v-2a5.5 5.5 0 0 1 11 0v2"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5a4.5 4.5 0 0 1 4.5 4.5v1"/></svg>
    case 'publicar-agentes': return <svg {...props}><rect x="4" y="8" width="12" height="10" rx="2.5"/><circle cx="8" cy="13" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="13" r="1" fill="currentColor" stroke="none"/><path d="M10 8V5M18 7v6M15 10h6"/></svg>
    case 'financeiro': return <svg {...props}><path d="M5 19v-7M12 19V7M19 19v-5M3 19h18"/></svg>
    case 'configuracoes': return <svg {...props}><circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.14-1.38l2-1.55-2-3.46-2.47 1A7 7 0 0 0 14 5.24L13.65 3h-4l-.35 2.24a7 7 0 0 0-2.39 1.38l-2.47-1-2 3.46 2 1.55a7 7 0 0 0 0 2.76l-2 1.55 2 3.46 2.47-1a7 7 0 0 0 2.39 1.38l.35 2.24h4l.35-2.24a7 7 0 0 0 2.39-1.38l2.47 1 2-3.46-2-1.55A7 7 0 0 0 19 12z"/></svg>
    case 'empresas': return <svg {...props}><path d="M4 21V5h10v16M14 9h6v12M7 9h1M11 9h1M7 13h1M11 13h1M7 17h1M11 17h1M17 13h1M17 17h1M2 21h20"/></svg>
    case 'armazenamento': return <svg {...props}><ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.66 3.58 3 8 3s8-1.34 8-3V6"/><path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/></svg>
  }
}

export default function AppSidebar({ active }: AppSidebarProps) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const isAdmin = user?.role === 'Admin'

  function go(path: string) {
    navigate(path)
    window.dispatchEvent(new Event('luxbrain:sidebar-close'))
  }

  return (
    <aside className="dashboard-sidebar" id="luxbrain-main-menu">
      <div className="dashboard-brand-lockup" aria-label="LuxBrain — uma plataforma Luxtia">
        <img className="dashboard-brand-mark" src="/images/luxbrain-mark.png" alt="" aria-hidden="true" />
        <span className="dashboard-brand-copy">
          <strong className="dashboard-brand-name">LuxBrain</strong>
          <small className="dashboard-brand-endorsement">Uma plataforma Luxtia</small>
        </span>
      </div>
      <nav className="dashboard-menu" aria-label="Menu principal">
        <p className="dashboard-menu-group-label">Operação</p>
        <button
          type="button"
          className={`dashboard-menu-item ${active === 'dashboard' ? 'dashboard-menu-item-active' : ''}`}
          onClick={() => go('/dashboard')}
        >
          <MenuIcon name="dashboard" /> Dashboard
        </button>
        <button
          type="button"
          className={`dashboard-menu-item ${active === 'store' ? 'dashboard-menu-item-active' : ''}`}
          onClick={() => go('/store')}
        >
          <MenuIcon name="store" /> AI Store
        </button>
        <button
          type="button"
          className={`dashboard-menu-item ${active === 'agentes' ? 'dashboard-menu-item-active' : ''}`}
          onClick={() => go('/agentes')}
        >
          <MenuIcon name="agentes" /> Meus agentes
        </button>

        {isAdmin && (
          <>
            <p className="dashboard-menu-group-label">Gestão</p>
            <button
              type="button"
              className={`dashboard-menu-item ${active === 'governanca' ? 'dashboard-menu-item-active' : ''}`}
              onClick={() => go('/governanca')}
            >
              <MenuIcon name="governanca" /> Governança
            </button>
            <button
              type="button"
              className={`dashboard-menu-item ${active === 'usuarios' ? 'dashboard-menu-item-active' : ''}`}
              onClick={() => go('/administracao')}
            >
              <MenuIcon name="usuarios" /> Usuários
            </button>
            <button
              type="button"
              className={`dashboard-menu-item ${active === 'financeiro' ? 'dashboard-menu-item-active' : ''}`}
              onClick={() => go('/administracao/financeiro')}
            >
              <MenuIcon name="financeiro" /> Financeiro
            </button>
            {isHomologacaoBuild && (
              <a
                className="dashboard-menu-item dashboard-menu-item-external"
                href={URL_AREA_ADMINISTRATIVA}
                target="_blank"
                rel="noopener noreferrer"
                title="Abre o painel administrativo em uma nova aba"
                onClick={() => window.dispatchEvent(new Event('luxbrain:sidebar-close'))}
              >
                <svg className="dashboard-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="14" rx="2" />
                  <path d="M3 9h18M8 21h8M12 18v3" />
                </svg>
                Área administrativa
                <svg className="dashboard-menu-external" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
                </svg>
                <span className="sr-only"> (abre em nova aba)</span>
              </a>
            )}
            {user?.platformAdmin && (
              <>
                <button
                  type="button"
                  className={`dashboard-menu-item ${active === 'publicar-agentes' ? 'dashboard-menu-item-active' : ''}`}
                  onClick={() => go('/administracao/agentes')}
                >
                  <MenuIcon name="publicar-agentes" /> Publicar agentes
                </button>
                <button
                  type="button"
                  className={`dashboard-menu-item ${active === 'configuracoes' ? 'dashboard-menu-item-active' : ''}`}
                  onClick={() => go('/configuracoes')}
                >
                  <MenuIcon name="configuracoes" /> Configurações
                </button>
                <button type="button" className={`dashboard-menu-item ${active === 'empresas' ? 'dashboard-menu-item-active' : ''}`} onClick={() => go('/administracao/empresas')}>
                  <MenuIcon name="empresas" /> Empresas
                </button>
                <button type="button" className={`dashboard-menu-item ${active === 'armazenamento' ? 'dashboard-menu-item-active' : ''}`} onClick={() => go('/administracao/armazenamento')}>
                  <MenuIcon name="armazenamento" /> Armazenamento
                </button>
              </>
            )}
          </>
        )}
      </nav>
      <div className="dashboard-sidebar-foot">
        <span>LUXTIA</span> · Curadoria estratégica de tecnologia
      </div>
    </aside>
  )
}
