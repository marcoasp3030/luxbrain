import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiFetch, ApiErro, UsuarioApi } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import AppSidebar from '../components/AppSidebar'
import AppHamburger from '../components/AppHamburger'
import AppPageHeader from '../components/AppPageHeader'
import { useResponsiveSidebar } from '../components/pageChrome'
import './Governanca.css'

type StatusApi = {
  status: string
  ambiente: string
  fuso_horario: string
  banco_conectado: boolean
  mensagem: string
}

type AgenteApi = {
  id: string
  nome_agente: string
  descricao: string
}

type DashboardKpis = {
  agentes_ativos: number
  agentes_catalogo: number
  mensagens_hoje: number
  mensagens_7_dias: number
  status_api: string
  banco_conectado: boolean
}

type RegrasLiberacao = {
  bloquear_usuarios_inativos: boolean
  exigir_aprovacao_admin: boolean
  bloquear_acesso_fora_horario: boolean
  dias_uteis_apenas: boolean
  horario_inicio: string
  horario_fim: string
  mensagem_bloqueio: string
}

export default function Governanca() {
  const navigate = useNavigate()
  const { user } = useAuth()
  // "Publicar agentes", "Regras de bloqueio", "Políticas de uso" e "Perfis"
  // são telas exclusivas do admin da plataforma (PlatformAdminRoute em
  // App.tsx) — e regras de liberação/preços são configuração global, não por
  // empresa (ver CLAUDE.md item #3). Pra um Admin de empresa-cliente, esses
  // atalhos só levam a telas bloqueadas ou mostram regras que não são "da
  // empresa dele" — por isso ficam escondidos aqui, não só desabilitados.
  const isPlatformAdmin = Boolean(user?.platformAdmin)
  const [isSidebarOpen, setIsSidebarOpen] = useResponsiveSidebar()
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)

  const [status, setStatus] = useState<StatusApi | null>(null)
  const [usuarios, setUsuarios] = useState<UsuarioApi[]>([])
  const [agentes, setAgentes] = useState<AgenteApi[]>([])
  const [kpis, setKpis] = useState<DashboardKpis | null>(null)
  const [regras, setRegras] = useState<RegrasLiberacao | null>(null)

  useEffect(() => {
    let cancelado = false

    async function carregar() {
      setCarregando(true)
      setErro(null)
      try {
        // Regras de liberação são configuração global da plataforma, não da
        // empresa — só o admin da plataforma tem uma tela pra editá-las, então
        // só ele precisa desse fetch (ver isPlatformAdmin acima).
        const [statusRes, usuariosRes, agentesRes, kpisRes, regrasRes] = await Promise.all([
          apiFetch<StatusApi>('/api/status', { autenticado: false }),
          apiFetch<UsuarioApi[]>('/api/usuarios'),
          apiFetch<AgenteApi[]>('/api/agentes-contratados'),
          apiFetch<DashboardKpis>('/api/dashboard/kpis'),
          isPlatformAdmin ? apiFetch<RegrasLiberacao>('/api/configuracoes/regras-liberacao') : Promise.resolve(null),
        ])
        if (cancelado) return
        setStatus(statusRes)
        setUsuarios(usuariosRes ?? [])
        setAgentes(agentesRes ?? [])
        setKpis(kpisRes)
        setRegras(regrasRes ?? null)
      } catch (err) {
        if (cancelado) return
        setErro(err instanceof ApiErro || err instanceof Error ? err.message : 'Erro ao carregar')
      } finally {
        if (!cancelado) setCarregando(false)
      }
    }

    void carregar()
    return () => {
      cancelado = true
    }
  }, [isPlatformAdmin])

  const resumoUsuarios = useMemo(() => {
    const ativos = usuarios.filter((u) => u.status === 'Ativo').length
    const admins = usuarios.filter((u) => u.papel === 'Admin').length
    const colaboradores = usuarios.filter((u) => u.papel === 'Colaborador').length
    const inativos = usuarios.filter((u) => u.status === 'Inativo').length
    return { total: usuarios.length, ativos, admins, colaboradores, inativos }
  }, [usuarios])

  const regrasAtivas = useMemo(() => {
    if (!regras) return []
    const itens: string[] = []
    if (regras.bloquear_usuarios_inativos) itens.push('Bloqueia usuários inativos')
    if (regras.exigir_aprovacao_admin) itens.push('Exige aprovação do Admin')
    if (regras.bloquear_acesso_fora_horario) {
      itens.push(`Horário ${regras.horario_inicio}–${regras.horario_fim}`)
    }
    if (regras.dias_uteis_apenas) itens.push('Somente dias úteis')
    return itens
  }, [regras])

  return (
    <main className={`dashboard-page admin-mode ${isSidebarOpen ? '' : 'sidebar-hidden'}`}>
      <div className="dashboard-overlay" />
      <AppSidebar active="governanca" />

      <section className="dashboard-content">
        <AppHamburger
          isSidebarOpen={isSidebarOpen}
          onToggle={() => setIsSidebarOpen((prev) => !prev)}
        />
        <AppPageHeader
          breadcrumb="Gestão / Governança"
          title="Governança"
        />

        <section className="admin-view governanca-view">
          <p className="governanca-lead">
            Controle do ecossistema de IA: usuários, saúde dos sistemas, agentes publicados e
            regras de acesso.
          </p>

          {carregando && <p className="governanca-status">Carregando visão de governança...</p>}
          {erro && <p className="governanca-status governanca-status-error">{erro}</p>}

          {!carregando && !erro && (
            <>
              <section className="governanca-kpis" aria-label="Resumo">
                <article className="governanca-kpi">
                  <span className="governanca-kpi-label">Usuários ativos</span>
                  <strong className="governanca-kpi-value">{resumoUsuarios.ativos}</strong>
                  <span className="governanca-kpi-meta">
                    {resumoUsuarios.admins} admin · {resumoUsuarios.colaboradores} colaborador(es)
                  </span>
                </article>
                <article className="governanca-kpi">
                  <span className="governanca-kpi-label">Agentes publicados</span>
                  <strong className="governanca-kpi-value">{kpis?.agentes_ativos ?? agentes.length}</strong>
                  <span className="governanca-kpi-meta">
                    {kpis?.agentes_catalogo ?? '—'} no catálogo
                  </span>
                </article>
                <article className="governanca-kpi">
                  <span className="governanca-kpi-label">Mensagens (7 dias)</span>
                  <strong className="governanca-kpi-value">{kpis?.mensagens_7_dias ?? 0}</strong>
                  <span className="governanca-kpi-meta">{kpis?.mensagens_hoje ?? 0} hoje</span>
                </article>
                <article className="governanca-kpi">
                  <span className="governanca-kpi-label">Status sistemas</span>
                  <strong
                    className={`governanca-kpi-value ${status?.banco_conectado ? 'is-ok' : 'is-bad'}`}
                  >
                    {(status?.status ?? '—').toUpperCase()}
                  </strong>
                  <span className="governanca-kpi-meta">
                    {status?.banco_conectado ? 'Banco conectado' : 'Banco indisponível'}
                  </span>
                </article>
              </section>

              <section className="governanca-grid">
                <article className="governanca-card">
                  <header className="governanca-card-head">
                    <div>
                      <h2>Usuários e perfis</h2>
                      <p>Quem acessa a plataforma e com qual papel.</p>
                    </div>
                    <button
                      type="button"
                      className="governanca-btn"
                      onClick={() => navigate('/administracao')}
                    >
                      Gerenciar usuários
                    </button>
                  </header>
                  <ul className="governanca-stat-list">
                    <li>
                      <span>Total</span>
                      <strong>{resumoUsuarios.total}</strong>
                    </li>
                    <li>
                      <span>Ativos</span>
                      <strong>{resumoUsuarios.ativos}</strong>
                    </li>
                    <li>
                      <span>Inativos</span>
                      <strong>{resumoUsuarios.inativos}</strong>
                    </li>
                    <li>
                      <span>Admin</span>
                      <strong>{resumoUsuarios.admins}</strong>
                    </li>
                  </ul>
                  <ul className="governanca-user-preview">
                    {usuarios.slice(0, 5).map((u) => (
                      <li key={u.id}>
                        <span className="governanca-user-name">{u.nome_completo}</span>
                        <span className="governanca-user-meta">
                          {u.papel} · {u.status}
                        </span>
                      </li>
                    ))}
                    {usuarios.length === 0 && <li>Nenhum usuário cadastrado.</li>}
                  </ul>
                </article>

                <article className="governanca-card">
                  <header className="governanca-card-head">
                    <div>
                      <h2>Status de sistemas e APIs</h2>
                      <p>Saúde da API e do banco (America/Sao_Paulo).</p>
                    </div>
                    <button
                      type="button"
                      className="governanca-btn governanca-btn-secondary"
                      onClick={() => navigate('/dashboard')}
                    >
                      Ver dashboard
                    </button>
                  </header>
                  <dl className="governanca-dl">
                    <div>
                      <dt>API</dt>
                      <dd className={status?.status === 'ok' ? 'is-ok' : 'is-bad'}>
                        {status?.status ?? '—'}
                      </dd>
                    </div>
                    <div>
                      <dt>Banco</dt>
                      <dd className={status?.banco_conectado ? 'is-ok' : 'is-bad'}>
                        {status?.banco_conectado ? 'conectado' : 'indisponível'}
                      </dd>
                    </div>
                    <div>
                      <dt>Ambiente</dt>
                      <dd>{status?.ambiente ?? '—'}</dd>
                    </div>
                    <div>
                      <dt>Fuso</dt>
                      <dd>{status?.fuso_horario ?? '—'}</dd>
                    </div>
                  </dl>
                  <p className="governanca-note">{status?.mensagem}</p>
                </article>

                <article className="governanca-card">
                  <header className="governanca-card-head">
                    <div>
                      <h2>Agentes publicados</h2>
                      <p>Visíveis na página Agentes para os usuários.</p>
                    </div>
                    {isPlatformAdmin && (
                      <button
                        type="button"
                        className="governanca-btn"
                        onClick={() => navigate('/administracao/agentes')}
                      >
                        Publicar agentes
                      </button>
                    )}
                  </header>
                  {agentes.length === 0 ? (
                    <p className="governanca-empty">
                      {isPlatformAdmin
                        ? 'Nenhum agente publicado. Use o atalho para cadastrar e liberar.'
                        : 'Nenhum agente publicado ainda. Fale com o administrador da plataforma.'}
                    </p>
                  ) : (
                    <ul className="governanca-agent-list">
                      {agentes.map((a) => (
                        <li key={a.id}>
                          <strong>{a.nome_agente}</strong>
                          <span>{a.descricao || 'Sem descrição.'}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </article>

                {isPlatformAdmin && (
                  <article className="governanca-card">
                    <header className="governanca-card-head">
                      <div>
                        <h2>Regras de liberação e bloqueio</h2>
                        <p>Políticas de acesso atualmente configuradas.</p>
                      </div>
                      <button
                        type="button"
                        className="governanca-btn"
                        onClick={() => navigate('/configuracoes/regras-liberacao')}
                      >
                        Editar regras
                      </button>
                    </header>
                    {regrasAtivas.length === 0 ? (
                      <p className="governanca-empty">Nenhuma regra ativa no momento.</p>
                    ) : (
                      <ul className="governanca-rules">
                        {regrasAtivas.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    )}
                    {regras?.mensagem_bloqueio && (
                      <p className="governanca-note">
                        Mensagem de bloqueio: “{regras.mensagem_bloqueio}”
                      </p>
                    )}
                  </article>
                )}
              </section>

              {/* Atalhos pra telas exclusivas do admin da plataforma (ver
                  comentário em isPlatformAdmin) — sem sentido pro Admin de
                  uma empresa-cliente, que só bateria em tela bloqueada. */}
              {isPlatformAdmin && (
                <section className="governanca-actions" aria-label="Atalhos">
                  <h2>Atalhos de governança</h2>
                  <div className="governanca-actions-grid">
                    <button type="button" onClick={() => navigate('/administracao')}>
                      Usuários
                    </button>
                    <button type="button" onClick={() => navigate('/administracao/agentes')}>
                      Publicar agentes
                    </button>
                    <button type="button" onClick={() => navigate('/configuracoes/regras-liberacao')}>
                      Regras de bloqueio
                    </button>
                    <button type="button" onClick={() => navigate('/configuracoes/politicas-uso')}>
                      Políticas de uso
                    </button>
                    <button type="button" onClick={() => navigate('/configuracoes')}>
                      Perfis
                    </button>
                    <button type="button" onClick={() => navigate('/dashboard')}>
                      Dashboard
                    </button>
                  </div>
                </section>
              )}
            </>
          )}
        </section>
      </section>
    </main>
  )
}
