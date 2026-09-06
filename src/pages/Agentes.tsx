import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiFetch, ApiErro } from '../lib/api'
import AppSidebar from '../components/AppSidebar'
import AppHamburger from '../components/AppHamburger'
import AppPageHeader from '../components/AppPageHeader'
import { useResponsiveSidebar } from '../components/pageChrome'
import './Agentes.css'

type ContractedAgent = {
  id: string
  agent_id: string
  agent_name: string
  description: string
  avatar_url: string | null
}

type AgenteApi = {
  id: string
  agente_id: string
  nome_agente: string
  descricao: string
  avatar_url: string | null
}

function toAgentSlug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function getAgentInitials(name: string): string {
  const words = name.trim().split(" ").filter(Boolean)
  if (words.length === 0) return "AI"
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase()
  return (words[0]!.charAt(0) + words[words.length - 1]!.charAt(0)).toUpperCase()
}

function getAgentLevel(name: string): 'Assistente' | 'Analista' | 'Especialista' {
  const normalizedName = name.toLowerCase()
  if (normalizedName.includes('especialista')) return 'Especialista'
  if (normalizedName.includes('analista')) return 'Analista'
  return 'Assistente'
}

export default function Agentes() {
  const navigate = useNavigate()
  const [isSidebarOpen, setIsSidebarOpen] = useResponsiveSidebar()
  const [agents, setAgents] = useState<ContractedAgent[]>([])
  const [agentsLoading, setAgentsLoading] = useState(true)
  const [agentsError, setAgentsError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function loadAgents() {
      setAgentsLoading(true)
      setAgentsError(null)

      try {
        const data = await apiFetch<AgenteApi[]>('/api/agentes-contratados')
        if (cancelled) return

        setAgents(
          (data ?? []).map((item) => ({
            id: String(item.id),
            agent_id: String(item.agente_id ?? ''),
            agent_name: String(item.nome_agente ?? ''),
            description: String(item.descricao ?? ''),
            avatar_url: item.avatar_url || null,
          })),
        )
      } catch (err) {
        if (cancelled) return
        const message =
          err instanceof ApiErro
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Erro ao carregar agentes'
        setAgentsError(message)
        setAgents([])
      } finally {
        if (!cancelled) setAgentsLoading(false)
      }
    }

    void loadAgents()

    return () => {
      cancelled = true
    }
  }, [])

  return (
    <main className={`agentes-page ${isSidebarOpen ? '' : 'sidebar-hidden'}`}>
      <AppSidebar active="agentes" />

      <section className="agentes-content">
        <AppHamburger
          isSidebarOpen={isSidebarOpen}
          onToggle={() => setIsSidebarOpen((prev) => !prev)}
        />
        <AppPageHeader breadcrumb="Meus agentes" title="Meus agentes" />

        <div className="agentes-intro">
          <div>
            <p className="agentes-intro-label">EQUIPE DE IA</p>
            <h2>Agentes prontos para trabalhar com você</h2>
            <p>Acesse seus agentes contratados e continue suas conversas em um só lugar.</p>
          </div>
          <button type="button" className="agentes-store-button" onClick={() => navigate('/store')}>
            Explorar AI Store
          </button>
        </div>

        {!agentsLoading && !agentsError && agents.length > 0 && (
          <div className="agentes-section-head">
            <h2>Agentes contratados</h2>
            <span>{agents.length} {agents.length === 1 ? 'agente ativo' : 'agentes ativos'}</span>
          </div>
        )}

        <div className="agentes-grid">
          {agentsLoading && <p className="agentes-status">Carregando agentes...</p>}
          {agentsError && <p className="agentes-status agentes-status-error">{agentsError}</p>}
          {!agentsLoading && !agentsError && agents.length === 0 && (
            <p className="agentes-status">
              Nenhum agente instalado ainda. Explore a{' '}
              <button
                type="button"
                className="agentes-inline-link"
                onClick={() => navigate('/store')}
              >
                AI Store
              </button>
              .
            </p>
          )}

          {!agentsLoading &&
            !agentsError &&
            agents.map((agent, index) => {
              const cardVariant = ['agentes-card-a', 'agentes-card-b', 'agentes-card-c'][index % 3]
              const level = getAgentLevel(agent.agent_name)

              return (
                <section key={agent.id} className={`agentes-card ${cardVariant}`}>
                  <div className="agentes-card-top">
                    <span className="agentes-card-avatar" aria-hidden="true">{agent.avatar_url ? <img src={agent.avatar_url} alt="" /> : getAgentInitials(agent.agent_name)}</span>
                    <div className="agentes-card-identity">
                      <h2 className="agentes-card-title">{agent.agent_name}</h2>
                      <span className={`agentes-level agentes-level-${level.toLowerCase()}`}>{level}</span>
                    </div>
                    <span className="agentes-active-badge">Ativo</span>
                  </div>
                  <p className="agentes-card-text">{agent.description}</p>
                  <button
                    className="agentes-card-button"
                    type="button"
                    onClick={() => {
                      const agentRouteSlug = toAgentSlug(agent.agent_name) || `agente-${agent.id}`
                      sessionStorage.setItem('selected_contracted_agent_id', agent.id)
                      navigate(`/agente/${agentRouteSlug}`, {
                        state: { contractedAgentId: agent.id },
                      })
                    }}
                  >
                    Abrir conversa
                  </button>
                </section>
              )
            })}
        </div>
      </section>
    </main>
  )
}
