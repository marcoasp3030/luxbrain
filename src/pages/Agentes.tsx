import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import AppSidebar from '../components/AppSidebar'
import AppHamburger from '../components/AppHamburger'
import AppPageHeader from '../components/AppPageHeader'
import './Agentes.css'
const AVATAR_A =
  'https://api.builder.io/api/v1/image/assets/TEMP/6bebe950ebec003d3dd0f4e05f2115cfa8594324?width=186'

type ContractedAgent = {
  id: string
  agent_id: string
  agent_name: string
  webhook_url: string
  description: string
}

function toAgentSlug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export default function Agentes() {
  const navigate = useNavigate()
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  const [agents, setAgents] = useState<ContractedAgent[]>([])
  const [agentsLoading, setAgentsLoading] = useState(true)
  const [agentsError, setAgentsError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function loadAgents() {
      setAgentsLoading(true)
      setAgentsError(null)

      const { data, error } = await supabase
        .from('contracted_agents')
        .select('id, agent_id, agent_name, webhook_url, description')
        .order('created_at', { ascending: true })

      if (cancelled) return

      if (error) {
        setAgentsError(error.message)
        setAgents([])
        setAgentsLoading(false)
        return
      }

      const normalizedAgents = ((data ?? []) as Array<Record<string, unknown>>).map((item) => ({
        id: String(item.id ?? crypto.randomUUID()),
        agent_id: String(item.agent_id ?? ''),
        agent_name: String(item.agent_name ?? ''),
        webhook_url: String(item.webhook_url ?? ''),
        description: String(item.description ?? ''),
      }))
      setAgents(normalizedAgents)
      setAgentsLoading(false)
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
        <AppPageHeader breadcrumb="Agentes" title="Agentes" />

        <div className="agentes-grid">
          {agentsLoading && <p className="agentes-status">Carregando agentes...</p>}
          {agentsError && <p className="agentes-status agentes-status-error">{agentsError}</p>}
          {!agentsLoading && !agentsError && agents.length === 0 && (
            <p className="agentes-status">Nenhum agente contratado ainda.</p>
          )}

          {!agentsLoading &&
            !agentsError &&
            agents.map((agent, index) => {
            const cardVariant = ['agentes-card-a', 'agentes-card-b', 'agentes-card-c'][index % 3]

            return (
              <section
                key={agent.id}
                className={`agentes-card ${cardVariant}`}
              >
                <img src={AVATAR_A} alt="" className="agentes-card-avatar" />
                <h2 className="agentes-card-title">{agent.agent_name}</h2>
                <p className="agentes-card-text">{agent.description}</p>
                <button
                  className='agentes-card-button'
                  type="button"
                  onClick={() => {
                    const agentRouteSlug = toAgentSlug(agent.agent_name) || `agente-${agent.id}`
                    sessionStorage.setItem('selected_contracted_agent_id', agent.id)
                    navigate(`/agente/${agentRouteSlug}`, {
                      state: { contractedAgentId: agent.id },
                    })
                  }}
                >
                  Usar agente
                </button>
              </section>
            )
          })}
        </div>
      </section>
    </main>
  )
}
