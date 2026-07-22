import { FormEvent, useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { AVAILABLE_AGENTS, AgentId } from '../lib/agents'
import AppSidebar from '../components/AppSidebar'
import AppHamburger from '../components/AppHamburger'
import AppPageHeader from '../components/AppPageHeader'
import './Administracao.css'

type MarketplaceAgent = {
  id: string
  agent_name: string
  webhook_url: string
  description: string
  monthly_price: number
}

type ContractedAgent = {
  id: string
  agent_id: string
  agent_name: string
  webhook_url: string
  description: string
  monthly_price: number
}

type AgentForm = {
  agent_name: string
  description: string
  webhook_url: string
  monthly_price: string
}

const EMPTY_AGENT_FORM: AgentForm = {
  agent_name: '',
  description: '',
  webhook_url: '',
  monthly_price: '',
}

const FINANCE_NEXT_BILLING = '01/05/2026'

type InvoiceStatus = 'Paga' | 'Pendente' | 'Atrasada'

type InvoiceHistory = {
  id: string
  competence: string
  dueDate: string
  amount: number
  status: InvoiceStatus
}

function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value)
}

function randomInvoiceAmount(min: number, max: number): number {
  const value = Math.random() * (max - min) + min
  return Math.round(value * 100) / 100
}

function getAvatarInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const first = parts[0]
  if (!first) return '?'
  if (parts.length === 1) return first.charAt(0).toUpperCase()
  const last = parts[parts.length - 1] ?? first
  return (first.charAt(0) + last.charAt(0)).toUpperCase()
}

const AGENT_GRADIENTS: string[] = [
  'linear-gradient(135deg, #3FDEBF 0%, #227867 100%)',
  'linear-gradient(135deg, #F5B056 0%, #D77F28 100%)',
  'linear-gradient(135deg, #4A9CE2 0%, #0E64C7 100%)',
  'linear-gradient(135deg, #C04AB1 0%, #571247 100%)',
  'linear-gradient(135deg, #8B5CF6 0%, #4C1D95 100%)',
  'linear-gradient(135deg, #F472B6 0%, #9D174D 100%)',
  'linear-gradient(135deg, #34D399 0%, #047857 100%)',
  'linear-gradient(135deg, #FBBF24 0%, #B45309 100%)',
]

function getAvatarGradient(seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  }
  const fallback = AGENT_GRADIENTS[0] ?? 'linear-gradient(135deg, #BD289B, #571247)'
  return AGENT_GRADIENTS[hash % AGENT_GRADIENTS.length] ?? fallback
}

const ADMIN_EDIT_ICON =
  'https://api.builder.io/api/v1/image/assets/TEMP/9d49858b276ade65627820a40a07241b8a45f430?width=32'

type AdminRole = 'Admin' | 'Operacional'
type AdminStatus = 'Ativo' | 'Inativo'
type AdminSection = 'usuarios' | 'financeiro'

type AdminUser = {
  id: string
  name: string
  email: string
  role: AdminRole
  status: AdminStatus
  avatar: string
  agents: AgentId[]
}

type UserForm = Omit<AdminUser, 'id'> & { password: string }

const DEFAULT_AVATAR =
  'https://api.builder.io/api/v1/image/assets/TEMP/ad1283b6652f314853381842182034217b747a5f?width=74'

function mapProfileToAdminUser(row: {
  id: string
  full_name: string | null
  email: string | null
  role: string | null
  status: string | null
  avatar_url: string | null
}): AdminUser {
  return {
    id: row.id,
    name: row.full_name ?? row.email?.split('@')[0] ?? 'Usuário',
    email: row.email ?? '',
    role: (row.role as AdminRole) ?? 'Operacional',
    status: (row.status as AdminStatus) ?? 'Ativo',
    avatar: row.avatar_url ?? DEFAULT_AVATAR,
    agents: [],
  }
}

const EMPTY_FORM: UserForm = {
  name: '',
  email: '',
  role: 'Operacional',
  status: 'Ativo',
  avatar: DEFAULT_AVATAR,
  agents: [],
  password: '',
}

async function extractFunctionErrorMessage(err: unknown): Promise<string> {
  const fallbackMessage = err instanceof Error ? err.message : 'Erro ao criar usuário'

  if (!err || typeof err !== 'object') return fallbackMessage

  const maybeContext = (err as { context?: unknown }).context as {
    json?: () => Promise<unknown>
  } | null

  if (!maybeContext?.json) return fallbackMessage

  try {
    const payload = await maybeContext.json()
    if (
      payload &&
      typeof payload === 'object' &&
      'error' in payload &&
      typeof (payload as { error?: unknown }).error === 'string'
    ) {
      return (payload as { error: string }).error
    }
  } catch {
    // Mantém fallback quando não há payload JSON parseável.
  }

  return fallbackMessage
}

export default function Administracao() {
  const { user } = useAuth()
  const location = useLocation()
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  const isAdmin = user?.role === 'Admin'

  const [users, setUsers] = useState<AdminUser[]>([])
  const [usersLoading, setUsersLoading] = useState(true)
  const [usersError, setUsersError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [isUserModalOpen, setIsUserModalOpen] = useState(false)
  const [editingUserId, setEditingUserId] = useState<string | null>(null)
  const [userForm, setUserForm] = useState<UserForm>(EMPTY_FORM)

  const activeSection: AdminSection = location.pathname.startsWith('/administracao/financeiro')
    ? 'financeiro'
    : 'usuarios'

  const [marketplaceAgents, setMarketplaceAgents] = useState<MarketplaceAgent[]>([])
  const [contractedAgents, setContractedAgents] = useState<ContractedAgent[]>([])
  const [agentsLoading, setAgentsLoading] = useState(true)
  const [agentsError, setAgentsError] = useState<string | null>(null)
  const [cancellingAgentId, setCancellingAgentId] = useState<string | null>(null)
  const [contractingAgentId, setContractingAgentId] = useState<string | null>(null)
  const [pendingCancelAgent, setPendingCancelAgent] = useState<ContractedAgent | null>(null)
  const [cancelAgentError, setCancelAgentError] = useState<string | null>(null)

  const [isAddAgentModalOpen, setIsAddAgentModalOpen] = useState(false)
  const [agentForm, setAgentForm] = useState<AgentForm>(EMPTY_AGENT_FORM)
  const [agentFormError, setAgentFormError] = useState<string | null>(null)
  const [isSavingAgent, setIsSavingAgent] = useState(false)

  useEffect(() => {
    let cancelled = false
    setUsersLoading(true)
    setUsersError(null)

    async function loadUsers() {
      try {
        const { data, error } = await supabase.rpc('get_admin_users_with_email')
        if (cancelled) return

        if (error) {
          setUsersError(error.message)
          setUsers([])
          return
        }

        setUsers((data ?? []).map(mapProfileToAdminUser))
      } finally {
        if (!cancelled) setUsersLoading(false)
      }
    }

    void loadUsers()

    return () => {
      cancelled = true
    }
  }, [])

  async function refreshFinanceAgents() {
    setAgentsLoading(true)
    setAgentsError(null)

    const [marketplaceResult, contractsResult] = await Promise.all([
      supabase
        .from('agents_connection')
        .select('id, agent_name, webhook_url, Description, monthly_price')
        .order('agent_name', { ascending: true }),
      supabase
        .from('contracted_agents')
        .select('id, agent_id, agent_name, webhook_url, description, monthly_price')
        .order('created_at', { ascending: true }),
    ])

    if (marketplaceResult.error || contractsResult.error) {
      setAgentsError(marketplaceResult.error?.message ?? contractsResult.error?.message ?? 'Erro ao carregar agentes')
      setMarketplaceAgents([])
      setContractedAgents([])
      setAgentsLoading(false)
      return
    }

    const normalizedMarketplace = ((marketplaceResult.data ?? []) as Array<Record<string, unknown>>).map(
      (item) => ({
        id: String(item.id ?? crypto.randomUUID()),
        agent_name: String(item.agent_name ?? ''),
        webhook_url: String(item.webhook_url ?? ''),
        description: String(item.Description ?? ''),
        monthly_price: Number(item.monthly_price ?? 0),
      }),
    )

    const normalizedContracts = ((contractsResult.data ?? []) as Array<Record<string, unknown>>).map(
      (item) => ({
        id: String(item.id ?? crypto.randomUUID()),
        agent_id: String(item.agent_id ?? ''),
        agent_name: String(item.agent_name ?? ''),
        webhook_url: String(item.webhook_url ?? ''),
        description: String(item.description ?? ''),
        monthly_price: Number(item.monthly_price ?? 0),
      }),
    )

    setMarketplaceAgents(normalizedMarketplace)
    setContractedAgents(normalizedContracts)
    setAgentsLoading(false)
  }

  useEffect(() => {
    let cancelled = false

    async function loadFinanceAgents() {
      await refreshFinanceAgents()
      if (cancelled) return
    }

    void loadFinanceAgents()

    return () => {
      cancelled = true
    }
  }, [])

  const filteredUsers = useMemo(() => {
    const term = searchTerm.trim().toLowerCase()
    if (!term) return users
    return users.filter(
      (item) => item.name.toLowerCase().includes(term) || item.email.toLowerCase().includes(term),
    )
  }, [searchTerm, users])

  const contractedAgentIds = useMemo(
    () => new Set(contractedAgents.map((item) => item.agent_id)),
    [contractedAgents],
  )


  const activeUsersCount = useMemo(() => users.filter((item) => item.status === 'Ativo').length, [users])
  const adminCount = useMemo(() => users.filter((item) => item.role === 'Admin').length, [users])
  const operacionalCount = useMemo(() => users.filter((item) => item.role === 'Operacional').length, [users])
  const totalContractedValue = useMemo(
    () => contractedAgents.reduce((sum, agent) => sum + (Number.isFinite(agent.monthly_price) ? agent.monthly_price : 0), 0),
    [contractedAgents],
  )
  const financeMonthlyValue = useMemo(() => formatCurrencyBRL(totalContractedValue), [totalContractedValue])
  const invoiceHistory = useMemo<InvoiceHistory[]>(
    () => [
      { id: 'f1', competence: 'Mai/2026', dueDate: '01/05/2026', amount: randomInvoiceAmount(2400, 4200), status: 'Paga' },
      { id: 'f2', competence: 'Abr/2026', dueDate: '01/04/2026', amount: randomInvoiceAmount(2400, 4200), status: 'Paga' },
      { id: 'f3', competence: 'Mar/2026', dueDate: '01/03/2026', amount: randomInvoiceAmount(2400, 4200), status: 'Paga' },
    ],
    [],
  )

  function resetUserForm() {
    setUserForm(EMPTY_FORM)
    setEditingUserId(null)
  }

  function openCreateUserModal() {
    resetUserForm()
    setIsUserModalOpen(true)
  }

  function openEditUserModal(target: AdminUser) {
    setEditingUserId(target.id)
    setUserForm({
      name: target.name,
      email: target.email,
      role: target.role,
      status: target.status,
      avatar: target.avatar,
      agents: [...target.agents],
      password: '',
    })
    setIsUserModalOpen(true)
  }

  function closeUserModal() {
    setIsUserModalOpen(false)
    resetUserForm()
  }

  function toggleAgent(agentId: AgentId) {
    setUserForm((prev) => ({
      ...prev,
      agents: prev.agents.includes(agentId) ? prev.agents.filter((a) => a !== agentId) : [...prev.agents, agentId],
    }))
  }

  async function submitUserForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!userForm.name.trim() || !userForm.email.trim()) return

    // Se está editando, apenas atualiza o estado local (funcionalidade de edição ainda não implementada no backend)
    if (editingUserId) {
      setUsers((prev) =>
        prev.map((item) =>
          item.id === editingUserId
            ? { ...item, name: userForm.name.trim(), email: userForm.email.trim(), role: userForm.role, status: userForm.status, avatar: userForm.avatar, agents: userForm.agents }
            : item,
        ),
      )
      closeUserModal()
      return
    }

    // Criar novo usuário
    const hasLetter = /[a-zA-Z]/.test(userForm.password)
    const hasNumber = /\d/.test(userForm.password)
    if (!userForm.password || userForm.password.length < 8 || !hasLetter || !hasNumber) {
      alert('A senha deve ter no mínimo 8 caracteres, com pelo menos 1 letra e 1 número.')
      return
    }

    try {
      // Obter token de autenticação
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        alert('Sessão expirada. Por favor, faça login novamente.')
        return
      }

      // Chamar Edge Function para criar usuário
      const { data, error } = await supabase.functions.invoke('create-user', {
        body: {
          email: userForm.email.trim(),
          password: userForm.password,
          name: userForm.name.trim(),
          role: userForm.role,
          status: userForm.status,
          avatar_url: userForm.avatar || null,
        },
      })

      if (error) {
        throw error
      }

      if (data?.error) {
        throw new Error(data.error)
      }

      // Recarregar lista de usuários
      const { data: usersData, error: usersError } = await supabase.rpc('get_admin_users_with_email')
      if (!usersError && usersData) {
        setUsers(usersData.map(mapProfileToAdminUser))
      }

      alert('Usuário criado com sucesso!')
      closeUserModal()
    } catch (err) {
      const errorMessage = await extractFunctionErrorMessage(err)
      console.error('Erro ao criar usuário:', err)
      alert(`Erro ao criar usuário: ${errorMessage}`)
    }
  }

  function openAddAgentModal() {
    if (!isAdmin) return
    setAgentForm(EMPTY_AGENT_FORM)
    setAgentFormError(null)
    setIsAddAgentModalOpen(true)
  }

  function closeAddAgentModal() {
    setIsAddAgentModalOpen(false)
    setAgentForm(EMPTY_AGENT_FORM)
    setAgentFormError(null)
  }

  async function submitAddAgent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!isAdmin) {
      setAgentFormError('Apenas administradores podem adicionar agentes.')
      return
    }

    const cleanName = agentForm.agent_name.trim()
    const cleanDescription = agentForm.description.trim()
    const cleanWebhookUrl = agentForm.webhook_url.trim()
    const monthlyPrice = Number(agentForm.monthly_price.replace(',', '.'))
    if (!cleanName || !cleanDescription || !cleanWebhookUrl || !agentForm.monthly_price.trim()) {
      setAgentFormError('Preencha todos os campos para adicionar o agente.')
      return
    }
    if (Number.isNaN(monthlyPrice) || monthlyPrice < 0) {
      setAgentFormError('Informe um valor mensal válido.')
      return
    }

    setIsSavingAgent(true)
    setAgentFormError(null)

    const { data, error } = await supabase
      .from('agents_connection')
      .insert({
        agent_name: cleanName,
        Description: cleanDescription,
        webhook_url: cleanWebhookUrl,
        monthly_price: monthlyPrice,
      })
      .select('id, agent_name, webhook_url, Description, monthly_price')
      .maybeSingle()

    setIsSavingAgent(false)

    if (error) {
      setAgentFormError(error.message)
      return
    }

    const created: MarketplaceAgent = {
      id: String(data?.id ?? crypto.randomUUID()),
      agent_name: String(data?.agent_name ?? cleanName),
      description: String(data?.Description ?? cleanDescription),
      webhook_url: String(data?.webhook_url ?? cleanWebhookUrl),
      monthly_price: Number(data?.monthly_price ?? monthlyPrice),
    }

    setMarketplaceAgents((prev) =>
      [...prev, created].sort((a, b) => a.agent_name.localeCompare(b.agent_name)),
    )
    closeAddAgentModal()
  }

  async function handleHireAgent(agent: MarketplaceAgent) {
    if (!isAdmin) {
      alert('Apenas administradores podem contratar agentes.')
      return
    }

    if (contractedAgentIds.has(agent.id)) return

    setContractingAgentId(agent.id)
    const { data, error } = await supabase
      .from('contracted_agents')
      .insert({
        agent_id: String(agent.id),
        agent_name: agent.agent_name,
        webhook_url: agent.webhook_url,
        description: agent.description,
        monthly_price: agent.monthly_price,
      })
      .select('id, agent_id, agent_name, webhook_url, description, monthly_price')
      .maybeSingle()
    setContractingAgentId(null)

    if (error) {
      alert(`Não foi possível contratar o agente: ${error.message}`)
      return
    }

    const created: ContractedAgent = {
      id: String(data?.id ?? crypto.randomUUID()),
      agent_id: String(data?.agent_id ?? agent.id),
      agent_name: String(data?.agent_name ?? agent.agent_name),
      webhook_url: String(data?.webhook_url ?? agent.webhook_url),
      description: String(data?.description ?? agent.description),
      monthly_price: Number(data?.monthly_price ?? agent.monthly_price),
    }

    setContractedAgents((prev) => [...prev, created])
  }

  function requestCancelAgent(agent: ContractedAgent) {
    if (!isAdmin) {
      alert('Apenas administradores podem cancelar agentes.')
      return
    }
    setCancelAgentError(null)
    setPendingCancelAgent(agent)
  }

  function closeCancelAgentModal() {
    if (cancellingAgentId) return
    setPendingCancelAgent(null)
    setCancelAgentError(null)
  }

  async function confirmCancelAgent() {
    if (!pendingCancelAgent) return

    setCancellingAgentId(pendingCancelAgent.id)
    setCancelAgentError(null)

    const { error } = await supabase
      .from('contracted_agents')
      .delete()
      .eq('id', pendingCancelAgent.id)
    setCancellingAgentId(null)

    if (error) {
      setCancelAgentError(error.message)
      return
    }

    setContractedAgents((prev) => prev.filter((item) => item.id !== pendingCancelAgent.id))
    setPendingCancelAgent(null)
    setCancelAgentError(null)
  }

  return (
    <main className={`dashboard-page admin-mode ${isSidebarOpen ? '' : 'sidebar-hidden'}`}>
      <div className="dashboard-overlay" />

      <AppSidebar active="administracao" adminSection={activeSection} />

      <section className="dashboard-content">
        <AppHamburger
          isSidebarOpen={isSidebarOpen}
          onToggle={() => setIsSidebarOpen((prev) => !prev)}
        />
        <AppPageHeader
          breadcrumb={
            activeSection === 'financeiro' ? 'Administração / Financeiro' : 'Administração'
          }
          title={activeSection === 'financeiro' ? 'Meu Plano & Agentes' : 'Administração'}
        />

        <section className="admin-view">
          {activeSection === 'usuarios' ? (
            <>
              <section className="admin-kpi-grid">
                <div className="admin-kpi-card admin-kpi-teal">
                  <div className="admin-kpi-label">Usuários ativos</div>
                  <div className="admin-kpi-value">{activeUsersCount}</div>
                </div>
                <div className="admin-kpi-card admin-kpi-orange">
                  <div className="admin-kpi-label">Admin</div>
                  <div className="admin-kpi-value">{adminCount}</div>
                </div>
                <div className="admin-kpi-card admin-kpi-pink">
                  <div className="admin-kpi-label">Operacional</div>
                  <div className="admin-kpi-value">{operacionalCount}</div>
                </div>
              </section>

              <section className="admin-users-card">
                <header className="admin-users-header">
                  <h2>Usuário cadastrados</h2>
                  <div className="admin-users-actions">
                    <input
                      type="text"
                      className="admin-search-input"
                      placeholder="Buscar usuário...."
                      value={searchTerm}
                      onChange={(event) => setSearchTerm(event.target.value)}
                    />
                    <button className="admin-new-user-btn" onClick={openCreateUserModal}>
                      Novo usuário
                    </button>
                  </div>
                </header>

                <div className="admin-users-table-wrap">
                  <table className="admin-users-table">
                    <thead>
                      <tr>
                        <th>Usuário</th>
                        <th>E-mail</th>
                        <th>Perfil</th>
                        <th>Status</th>
                        <th aria-label="Ações" />
                      </tr>
                    </thead>
                    <tbody>
                      {usersLoading ? (
                        <tr>
                          <td colSpan={5} className="admin-users-loading">
                            Carregando usuários...
                          </td>
                        </tr>
                      ) : usersError ? (
                        <tr>
                          <td colSpan={5} className="admin-users-error">
                            {usersError}
                          </td>
                        </tr>
                      ) : filteredUsers.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="admin-users-empty">
                            Nenhum usuário encontrado.
                          </td>
                        </tr>
                      ) : (
                        filteredUsers.map((item) => (
                          <tr key={item.id}>
                            <td>
                              <div className="admin-user-cell">
                                <img src={item.avatar} alt={item.name} />
                                <span>{item.name}</span>
                              </div>
                            </td>
                            <td>{item.email}</td>
                            <td>{item.role}</td>
                            <td>{item.status}</td>
                            <td>
                              <button
                                className="admin-edit-btn"
                                aria-label={`Editar usuário ${item.name}`}
                                title={`Editar usuário ${item.name}`}
                                onClick={() => openEditUserModal(item)}
                              >
                                <img src={ADMIN_EDIT_ICON} alt="" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ) : (
            <section className="finance-view">
              <section className="finance-kpis">
                <div className="finance-kpi finance-kpi-teal">
                  <div className="finance-kpi-label">Mensalidade atual</div>
                  <div className="finance-kpi-value">{financeMonthlyValue}</div>
                </div>
                <div className="finance-kpi finance-kpi-orange">
                  <div className="finance-kpi-label">Agentes ativos</div>
                  <div className="finance-kpi-value">{contractedAgents.length}</div>
                </div>
                <div className="finance-kpi finance-kpi-blue">
                  <div className="finance-kpi-label">Próxima cobrança</div>
                  <div className="finance-kpi-value">{FINANCE_NEXT_BILLING}</div>
                </div>
              </section>

              <section className="finance-tables-grid">
                <section className="finance-table-card">
                  <header className="finance-card-header">
                    <div>
                      <h2>Agentes contratados</h2>
                      <p className="finance-card-subtitle">
                        {contractedAgents.length}{' '}
                        {contractedAgents.length === 1 ? 'agente ativo' : 'agentes ativos'} no plano atual
                      </p>
                    </div>
                  </header>

                  {agentsLoading && (
                    <p className="finance-agents-status">Carregando agentes...</p>
                  )}
                  {agentsError && (
                    <p className="finance-agents-status finance-agents-status-error">
                      {agentsError}
                    </p>
                  )}
                  {!agentsLoading && !agentsError && contractedAgents.length === 0 && (
                    <div className="finance-agents-empty">
                      Nenhum agente contratado ainda. Adicione um pelo botão
                      <strong> “+ Adicionar agente”</strong> no marketplace abaixo.
                    </div>
                  )}

                  {!agentsLoading && !agentsError && contractedAgents.length > 0 && (
                    <ul className="finance-contracted-list">
                      {contractedAgents.map((agent) => (
                        <li key={agent.id} className="finance-contracted-row">
                          <span
                            className="finance-contracted-avatar"
                            style={{ background: getAvatarGradient(agent.id || agent.agent_name) }}
                            aria-hidden="true"
                          >
                            {getAvatarInitials(agent.agent_name)}
                          </span>
                          <div className="finance-contracted-info">
                            <strong className="finance-contracted-name">{agent.agent_name}</strong>
                            <span className="finance-contracted-desc">
                              {agent.description || 'Sem descrição cadastrada.'}
                            </span>
                          </div>
                          <div className="finance-contracted-actions">
                            <div className="finance-contracted-pricing">
                              <span className="finance-contracted-price">
                                {formatCurrencyBRL(agent.monthly_price)}/mês
                              </span>
                              <span className="finance-agent-status-pill">Ativo</span>
                            </div>
                            {isAdmin && (
                              <button
                                type="button"
                                className="finance-agent-cancel"
                                onClick={() => requestCancelAgent(agent)}
                                disabled={cancellingAgentId === agent.id}
                              >
                                {cancellingAgentId === agent.id ? 'Cancelando...' : 'Cancelar'}
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="finance-table-card">
                  <header className="finance-card-header">
                    <div>
                      <h2>Histórico de faturas</h2>
                      <p className="finance-card-subtitle">Últimas cobranças do plano atual</p>
                    </div>
                  </header>
                  <div className="finance-table-wrap">
                    <table className="finance-table">
                      <thead>
                        <tr>
                          <th>Competência</th>
                          <th>Vencimento</th>
                          <th>Valor</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {invoiceHistory.map((invoice) => (
                          <tr key={invoice.id}>
                            <td>{invoice.competence}</td>
                            <td>{invoice.dueDate}</td>
                            <td>{formatCurrencyBRL(invoice.amount)}</td>
                            <td>
                              <span
                                className={`finance-invoice-status finance-invoice-status-${invoice.status.toLowerCase()}`}
                              >
                                {invoice.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </section>

              <section className="finance-marketplace-card">
                <header className="finance-card-header">
                  <div>
                    <h2>Marketplace de agentes</h2>
                    <p className="finance-card-subtitle">
                      Explore os agentes disponíveis no seu plano e contrate novos para acelerar seu negócio.
                    </p>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      className="finance-contract-btn"
                      onClick={openAddAgentModal}
                    >
                      + Adicionar agente
                    </button>
                  )}
                </header>

                {agentsLoading && (
                  <p className="finance-agents-status">Carregando agentes...</p>
                )}
                {agentsError && (
                  <p className="finance-agents-status finance-agents-status-error">
                    {agentsError}
                  </p>
                )}
                {!agentsLoading && !agentsError && marketplaceAgents.length === 0 && (
                  <div className="finance-agents-empty">
                    Nenhum agente cadastrado ainda. Clique em
                    <strong> “+ Adicionar agente”</strong> para começar.
                  </div>
                )}

                {!agentsLoading && !agentsError && marketplaceAgents.length > 0 && (
                  <div className="finance-marketplace-grid">
                    {marketplaceAgents.map((agent) => {
                      const contract = contractedAgents.find((item) => item.agent_id === agent.id) ?? null
                      const isContracted = contract !== null
                      const isBusy = contractingAgentId === agent.id
                      return (
                        <article
                          key={agent.id}
                          className="finance-marketplace-card-item"
                        >
                          <span
                            className="finance-marketplace-avatar"
                            style={{ background: getAvatarGradient(agent.id || agent.agent_name) }}
                            aria-hidden="true"
                          >
                            {getAvatarInitials(agent.agent_name)}
                          </span>
                          <h3 className="finance-marketplace-name">{agent.agent_name}</h3>
                          <p className="finance-marketplace-desc">
                            {agent.description || 'Sem descrição cadastrada.'}
                          </p>
                          <span className="finance-marketplace-price">
                            {formatCurrencyBRL(agent.monthly_price)}
                          </span>
                          {isContracted ? (
                            <button
                              type="button"
                              className="finance-marketplace-hire-btn finance-marketplace-hire-btn-contracted"
                              disabled
                            >
                              Já contratado
                            </button>
                          ) : (
                            isAdmin && (
                              <button
                                type="button"
                                className="finance-marketplace-hire-btn"
                                onClick={() => void handleHireAgent(agent)}
                                disabled={isBusy}
                              >
                                {isBusy ? 'Contratando...' : 'Contratar'}
                              </button>
                            )
                          )}
                        </article>
                      )
                    })}
                  </div>
                )}
              </section>
            </section>
          )}

          {activeSection === 'financeiro' && isAddAgentModalOpen && (
            <div className="admin-modal-overlay" onClick={closeAddAgentModal}>
              <div
                className="admin-modal-card admin-modal-card--white"
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  className="admin-modal-close"
                  type="button"
                  onClick={closeAddAgentModal}
                  aria-label="Fechar"
                >
                  ×
                </button>
                <h3 className="admin-modal-title">Adicionar agente</h3>
                <p className="admin-modal-subtitle">
                  O agente será adicionado ao catálogo. A contratação é feita pelo botão "Contratar".
                </p>

                <form
                  onSubmit={submitAddAgent}
                  className="admin-user-form admin-user-form--white"
                >
                  <div className="admin-form-field">
                    <span className="admin-form-label">nome do agente</span>
                    <input
                      type="text"
                      className="admin-form-input"
                      value={agentForm.agent_name}
                      onChange={(event) =>
                        setAgentForm((prev) => ({ ...prev, agent_name: event.target.value }))
                      }
                      required
                    />
                  </div>

                  <div className="admin-form-field">
                    <span className="admin-form-label">descrição</span>
                    <textarea
                      className="admin-form-input admin-form-textarea"
                      value={agentForm.description}
                      onChange={(event) =>
                        setAgentForm((prev) => ({ ...prev, description: event.target.value }))
                      }
                      required
                    />
                  </div>

                  <div className="admin-form-field">
                    <span className="admin-form-label">URL do webhook</span>
                    <input
                      type="url"
                      className="admin-form-input"
                      value={agentForm.webhook_url}
                      onChange={(event) =>
                        setAgentForm((prev) => ({ ...prev, webhook_url: event.target.value }))
                      }
                      required
                    />
                  </div>

                  <div className="admin-form-field">
                    <span className="admin-form-label">Valor mensal</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="admin-form-input"
                      value={agentForm.monthly_price}
                      onChange={(event) =>
                        setAgentForm((prev) => ({ ...prev, monthly_price: event.target.value }))
                      }
                      required
                    />
                  </div>

                  {agentFormError && (
                    <p className="admin-finance-form-error">{agentFormError}</p>
                  )}

                  <button
                    type="submit"
                    className="admin-modal-submit-btn"
                    disabled={isSavingAgent}
                  >
                    {isSavingAgent ? 'Adicionando...' : 'Adicionar agente'}
                  </button>
                </form>
              </div>
            </div>
          )}

          {activeSection === 'financeiro' && pendingCancelAgent && (
            <div className="admin-modal-overlay" onClick={closeCancelAgentModal}>
              <div
                className="admin-modal-card admin-modal-card--white"
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  className="admin-modal-close"
                  type="button"
                  onClick={closeCancelAgentModal}
                  aria-label="Fechar"
                >
                  ×
                </button>
                <h3 className="admin-modal-title">Cancelar contratação</h3>
                <p className="admin-modal-subtitle">
                  Tem certeza que deseja cancelar a contratação do agente{' '}
                  <strong>{pendingCancelAgent.agent_name}</strong>?
                </p>

                {cancelAgentError && (
                  <p className="admin-finance-form-error">{cancelAgentError}</p>
                )}

                <div className="admin-modal-actions">
                  <button
                    type="button"
                    className="admin-modal-cancel-btn"
                    onClick={closeCancelAgentModal}
                    disabled={Boolean(cancellingAgentId)}
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    className="admin-modal-submit-btn"
                    onClick={() => void confirmCancelAgent()}
                    disabled={Boolean(cancellingAgentId)}
                  >
                    {cancellingAgentId ? 'Cancelando...' : 'Confirmar cancelamento'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeSection === 'usuarios' && isUserModalOpen && (
            <div className="admin-modal-overlay" onClick={closeUserModal}>
              <div className="admin-modal-card admin-modal-card--white" onClick={(event) => event.stopPropagation()}>
                <button className="admin-modal-close" type="button" onClick={closeUserModal} aria-label="Fechar">
                  ×
                </button>
                <h3 className="admin-modal-title">
                  {editingUserId ? 'Atualizar usuário' : 'Novo usuário'}
                </h3>

                <form onSubmit={submitUserForm} className="admin-user-form admin-user-form--white">
                  <div className="admin-form-field">
                    <span className="admin-form-label">nome</span>
                    <input
                      type="text"
                      className="admin-form-input"
                      value={userForm.name}
                      onChange={(event) => setUserForm((prev) => ({ ...prev, name: event.target.value }))}
                      required
                    />
                  </div>

                  <div className="admin-form-field">
                    <span className="admin-form-label">e-mail</span>
                    <input
                      type="email"
                      className="admin-form-input"
                      value={userForm.email}
                      onChange={(event) => setUserForm((prev) => ({ ...prev, email: event.target.value }))}
                      required
                    />
                  </div>

                  <div className="admin-form-field">
                    <span className="admin-form-label">perfil</span>
                    <div className="admin-form-select-wrap">
                      <select
                        className="admin-form-input admin-form-select"
                        value={userForm.role}
                        onChange={(event) =>
                          setUserForm((prev) => ({ ...prev, role: event.target.value as AdminRole }))
                        }
                      >
                        <option value="Admin">Admin</option>
                        <option value="Operacional">Operacional</option>
                      </select>
                    </div>
                  </div>

                  <div className="admin-form-field">
                    <span className="admin-form-label">agentes</span>
                    <div className="admin-form-input admin-agents-field">
                      {editingUserId
                        ? /* EDIT: chips com × para remover */
                          AVAILABLE_AGENTS.map((agent) =>
                            userForm.agents.includes(agent.id) ? (
                              <span key={agent.id} className="admin-agent-chip admin-agent-chip--active">
                                {agent.name}
                                <button
                                  type="button"
                                  className="admin-agent-chip-remove"
                                  onClick={() => toggleAgent(agent.id)}
                                  aria-label={`Remover ${agent.name}`}
                                >
                                  ×
                                </button>
                              </span>
                            ) : (
                              <span
                                key={agent.id}
                                className="admin-agent-chip admin-agent-chip--add"
                                onClick={() => toggleAgent(agent.id)}
                              >
                                + {agent.name}
                              </span>
                            ),
                          )
                        : /* CREATE: chips com checkbox quadrado */
                          AVAILABLE_AGENTS.map((agent) => {
                            const checked = userForm.agents.includes(agent.id)
                            return (
                              <label key={agent.id} className={`admin-agent-checkbox ${checked ? 'admin-agent-checkbox--checked' : ''}`}>
                                <span className="admin-agent-checkbox-label">{agent.name}</span>
                                <span className="admin-agent-checkbox-box" aria-hidden="true">
                                  {checked && <span className="admin-agent-checkbox-tick">✓</span>}
                                </span>
                                <input
                                  type="checkbox"
                                  className="admin-agent-checkbox-input"
                                  checked={checked}
                                  onChange={() => toggleAgent(agent.id)}
                                />
                              </label>
                            )
                          })}
                    </div>
                  </div>

                  <div className="admin-form-field">
                    <span className="admin-form-label">status</span>
                    <div className="admin-form-select-wrap">
                      <select
                        className="admin-form-input admin-form-select"
                        value={userForm.status}
                        onChange={(event) =>
                          setUserForm((prev) => ({ ...prev, status: event.target.value as AdminStatus }))
                        }
                      >
                        <option value="Ativo">Ativo</option>
                        <option value="Inativo">Inativo</option>
                      </select>
                    </div>
                  </div>

                  <div className="admin-form-field">
                    <span className="admin-form-label">senha</span>
                    <input
                      type="password"
                      className="admin-form-input"
                      value={userForm.password}
                      onChange={(event) => setUserForm((prev) => ({ ...prev, password: event.target.value }))}
                      minLength={8}
                      placeholder={editingUserId ? 'Deixe em branco para manter' : ''}
                    />
                  </div>

                  <button type="submit" className="admin-modal-submit-btn">
                    {editingUserId ? 'Atualizar' : 'Salvar'}
                  </button>
                </form>
              </div>
            </div>
          )}
        </section>
      </section>
    </main>
  )
}
