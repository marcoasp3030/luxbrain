// Lista de agentes disponíveis no sistema
export type AgentId = 'especialista-custos-precos'

export interface Agent {
  id: AgentId
  name: string
}

export const AVAILABLE_AGENTS: Agent[] = [
  {
    id: 'especialista-custos-precos',
    name: 'Especialista em Custos e Preços',
  },
]

// Função auxiliar para obter o nome do agente pelo ID
export function getAgentName(agentId: string): string {
  const agent = AVAILABLE_AGENTS.find((a) => a.id === agentId)
  return agent?.name || agentId
}
