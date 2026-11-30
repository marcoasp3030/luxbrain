import { FormEvent, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { apiFetch, ApiErro, UsuarioApi } from '../lib/api'
import { notify } from '../lib/notifications'
import { useDialogFocus } from '../components/useDialogFocus'
import { AVAILABLE_AGENTS, AgentId } from '../lib/agents'
import { getLevelAvatarColor } from '../lib/agentLevelColors'
import AppSidebar from '../components/AppSidebar'
import AppHamburger from '../components/AppHamburger'
import AppPageHeader from '../components/AppPageHeader'
import { useResponsiveSidebar } from '../components/pageChrome'
import './Administracao.css'

type CommercialLevel = 'Assistente' | 'Analista' | 'Especialista'

type PricingConfig = {
  setup: number
  plataforma_starter: number
  plataforma_pro: number
  plataforma_max: number
  agente_assistente: number
  agente_analista: number
  agente_especialista: number
}

const DEFAULT_PRICING: PricingConfig = {
  setup: 15000, plataforma_starter: 2000, plataforma_pro: 4000, plataforma_max: 6000,
  agente_assistente: 1200, agente_analista: 2400, agente_especialista: 3600,
}

type AgentStatus = 'ativo' | 'em_desenvolvimento'

type MarketplaceAgent = {
  id: string
  agent_name: string
  webhook_url: string
  webhook_url_real: string | null
  modo_mock: boolean
  description: string
  monthly_price: number
  avatar_url: string | null
  commercial_level: CommercialLevel
  category: string
  status: AgentStatus
}

type ContractedAgent = {
  id: string
  agent_id: string
  agent_name: string
  webhook_url: string
  modo_mock: boolean
  description: string
  monthly_price: number
  avatar_url: string | null
}

type AgentForm = {
  agent_name: string
  description: string
  webhook_url: string
  avatar_url: string
  commercial_level: CommercialLevel
  category: string
  status: AgentStatus
}

const EMPTY_AGENT_FORM: AgentForm = {
  agent_name: '',
  description: '',
  webhook_url: '',
  avatar_url: '',
  commercial_level: 'Assistente',
  category: 'Geral',
  status: 'ativo',
}

const CATEGORIAS_AGENTE = [
  'Geral',
  'Vendas',
  'Financeiro',
  'Estoque',
  'Atendimento',
  'Operações',
  'RH',
  'Outros',
] as const

const AGENTES_ADMIN_POR_PAGINA = 8

function paginasVisiveis(atual: number, total: number): (number | 'ellipsis')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const paginas = new Set([1, 2, total - 1, total, atual - 1, atual, atual + 1])
  const ordenadas = Array.from(paginas)
    .filter((p) => p >= 1 && p <= total)
    .sort((a, b) => a - b)
  const resultado: (number | 'ellipsis')[] = []
  let anterior = 0
  for (const p of ordenadas) {
    if (anterior && p - anterior > 1) resultado.push('ellipsis')
    resultado.push(p)
    anterior = p
  }
  return resultado
}

function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value)
}

function getAvatarInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const first = parts[0]
  if (!first) return '?'
  if (parts.length === 1) return first.charAt(0).toUpperCase()
  const last = parts[parts.length - 1] ?? first
  return (first.charAt(0) + last.charAt(0)).toUpperCase()
}


const ADMIN_EDIT_ICON =
  'https://api.builder.io/api/v1/image/assets/TEMP/9d49858b276ade65627820a40a07241b8a45f430?width=32'

type AdminRole = 'Admin' | 'Colaborador'
type AdminStatus = 'Ativo' | 'Inativo'
type AdminSection = 'usuarios' | 'financeiro' | 'agentes'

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

function mapUsuarioApiToAdminUser(row: UsuarioApi): AdminUser {
  return {
    id: row.id,
    name: row.nome_completo || row.email.split('@')[0] || 'Usuário',
    email: row.email ?? '',
    role: (row.papel as AdminRole) ?? 'Colaborador',
    status: (row.status as AdminStatus) ?? 'Ativo',
    avatar: row.avatar_url ?? DEFAULT_AVATAR,
    agents: [],
  }
}

const EMPTY_FORM: UserForm = {
  name: '',
  email: '',
  role: 'Colaborador',
  status: 'Ativo',
  avatar: DEFAULT_AVATAR,
  agents: [],
  password: '',
}

export default function Administracao() {
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [isSidebarOpen, setIsSidebarOpen] = useResponsiveSidebar()
  const isAdmin = user?.role === 'Admin'
  const isPlatformAdmin = Boolean(user?.platformAdmin)

  const [users, setUsers] = useState<AdminUser[]>([])
  const [usersLoading, setUsersLoading] = useState(true)
  const [usersError, setUsersError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [roleFilter, setRoleFilter] = useState<'Todos' | AdminRole>('Todos')
  const [statusFilter, setStatusFilter] = useState<'Todos' | AdminStatus>('Todos')
  const [isUserModalOpen, setIsUserModalOpen] = useState(false)
  const [editingUserId, setEditingUserId] = useState<string | null>(null)
  const [userForm, setUserForm] = useState<UserForm>(EMPTY_FORM)

  const activeSection: AdminSection = location.pathname.startsWith('/administracao/financeiro')
    ? 'financeiro'
    : location.pathname.startsWith('/administracao/agentes')
      ? 'agentes'
      : 'usuarios'

  const sidebarActive =
    activeSection === 'financeiro'
      ? 'financeiro'
      : activeSection === 'agentes'
        ? 'publicar-agentes'
        : 'usuarios'

  const [marketplaceAgents, setMarketplaceAgents] = useState<MarketplaceAgent[]>([])
  const [contractedAgents, setContractedAgents] = useState<ContractedAgent[]>([])
  const [agentsLoading, setAgentsLoading] = useState(true)
  const [agentsError, setAgentsError] = useState<string | null>(null)
  const [pricing, setPricing] = useState<PricingConfig>(DEFAULT_PRICING)
  const [savingPricing, setSavingPricing] = useState(false)
  const [cancellingAgentId, setCancellingAgentId] = useState<string | null>(null)
  const [pendingCancelAgent, setPendingCancelAgent] = useState<ContractedAgent | null>(null)
  const [cancelAgentError, setCancelAgentError] = useState<string | null>(null)

  const [isAddAgentModalOpen, setIsAddAgentModalOpen] = useState(false)
  const [agentForm, setAgentForm] = useState<AgentForm>(EMPTY_AGENT_FORM)
  const [agentFormError, setAgentFormError] = useState<string | null>(null)
  const [isSavingAgent, setIsSavingAgent] = useState(false)
  const [editingAgentId, setEditingAgentId] = useState<string | null>(null)
  const [testingWebhookId, setTestingWebhookId] = useState<string | null>(null)
  const [togglingMockId, setTogglingMockId] = useState<string | null>(null)
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false)
  const [managingAvatarId, setManagingAvatarId] = useState<string | null>(null)
  const [publishImmediately, setPublishImmediately] = useState(true)
  const [publishingCatalogId, setPublishingCatalogId] = useState<string | null>(null)
  const [visiveisPagina, setVisiveisPagina] = useState(1)
  const [catalogoPagina, setCatalogoPagina] = useState(1)
  const addAgentDialogRef = useDialogFocus<HTMLDivElement>(isAddAgentModalOpen, closeAddAgentModal)
  const cancelAgentDialogRef = useDialogFocus<HTMLDivElement>(Boolean(pendingCancelAgent), closeCancelAgentModal)
  const userDialogRef = useDialogFocus<HTMLDivElement>(isUserModalOpen, closeUserModal)

  useEffect(() => {
    let cancelled = false
    setUsersLoading(true)
    setUsersError(null)

    async function loadUsers() {
      try {
        const data = await apiFetch<UsuarioApi[]>('/api/usuarios')
        if (cancelled) return
        setUsers((data ?? []).map(mapUsuarioApiToAdminUser))
      } catch (err) {
        if (cancelled) return
        const message = err instanceof ApiErro || err instanceof Error ? err.message : 'Erro ao carregar usuários'
        setUsersError(message)
        setUsers([])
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

    try {
      // Admins de tenant não têm acesso ao catálogo administrativo (expõe URLs de
      // webhook e permite editar dados globais) — usam o endpoint seguro da AI Store,
      // que só devolve o necessário para navegar e contratar.
      type ConexaoApi = {
        id: string
        nome_agente: string
        descricao: string
        url_webhook?: string
        url_webhook_real?: string | null
        modo_mock?: boolean
        preco_mensal: number
        nivel_comercial: CommercialLevel
        categoria: string
        avatar_url: string | null
        status?: AgentStatus
      }
      type ContratadoApi = {
        id: string
        agente_id: string
        nome_agente: string
        descricao: string
        preco_mensal: number | string
        avatar_url: string | null
      }

      const marketplaceEndpoint = isPlatformAdmin ? '/api/conexoes-agentes' : '/api/store/catalogo'
      const [marketplace, contracts] = await Promise.all([
        apiFetch<ConexaoApi[]>(marketplaceEndpoint),
        apiFetch<ContratadoApi[]>('/api/agentes-contratados'),
      ])

      const catalogo = (marketplace ?? []).map((item) => ({
        id: String(item.id),
        agent_name: String(item.nome_agente ?? ''),
        webhook_url: String(item.url_webhook ?? ''),
        webhook_url_real: item.url_webhook_real ?? null,
        modo_mock: Boolean(item.modo_mock),
        description: String(item.descricao ?? ''),
        monthly_price: Number(item.preco_mensal ?? 0),
        commercial_level: item.nivel_comercial || 'Assistente',
        category: String(item.categoria || 'Geral'),
        avatar_url: item.avatar_url || null,
        status: (item.status === 'em_desenvolvimento' ? 'em_desenvolvimento' : 'ativo') as AgentStatus,
      }))
      const webhookPorAgente = new Map(catalogo.map((item) => [item.id, item.webhook_url]))
      const mockPorAgente = new Map(catalogo.map((item) => [item.id, item.modo_mock]))

      setMarketplaceAgents(catalogo)

      setContractedAgents(
        (contracts ?? []).map((item) => {
          const agenteId = String(item.agente_id ?? '')
          return {
            id: String(item.id),
            agent_id: agenteId,
            agent_name: String(item.nome_agente ?? ''),
            webhook_url: webhookPorAgente.get(agenteId) ?? '',
            modo_mock: mockPorAgente.get(agenteId) ?? false,
            description: String(item.descricao ?? ''),
            monthly_price: Number(item.preco_mensal ?? 0),
            avatar_url: item.avatar_url || null,
          }
        }),
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro ao carregar agentes'
      setAgentsError(message)
      setMarketplaceAgents([])
      setContractedAgents([])
    } finally {
      setAgentsLoading(false)
    }
  }

  useEffect(() => {
    void apiFetch<PricingConfig>('/api/configuracoes/precos')
      .then(setPricing)
      .catch(() => setPricing(DEFAULT_PRICING))
  }, [])

  async function savePricing() {
    setSavingPricing(true)
    try {
      const saved = await apiFetch<PricingConfig>('/api/configuracoes/precos', { method: 'PUT', body: pricing })
      setPricing(saved)
      notify('Tabela de preços atualizada com sucesso.')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao atualizar preços')
    } finally {
      setSavingPricing(false)
    }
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
    return users.filter((item) => {
      if (roleFilter !== 'Todos' && item.role !== roleFilter) return false
      if (statusFilter !== 'Todos' && item.status !== statusFilter) return false
      if (!term) return true
      return item.name.toLowerCase().includes(term) || item.email.toLowerCase().includes(term)
    })
  }, [roleFilter, searchTerm, statusFilter, users])

  const contractedAgentIds = useMemo(
    () => new Set(contractedAgents.map((item) => item.agent_id)),
    [contractedAgents],
  )

  const totalPaginasVisiveis = Math.max(1, Math.ceil(contractedAgents.length / AGENTES_ADMIN_POR_PAGINA))
  const contractedAgentsPagina = useMemo(
    () => contractedAgents.slice(
      (visiveisPagina - 1) * AGENTES_ADMIN_POR_PAGINA,
      visiveisPagina * AGENTES_ADMIN_POR_PAGINA,
    ),
    [contractedAgents, visiveisPagina],
  )

  const totalPaginasCatalogo = Math.max(1, Math.ceil(marketplaceAgents.length / AGENTES_ADMIN_POR_PAGINA))
  const marketplaceAgentsPagina = useMemo(
    () => marketplaceAgents.slice(
      (catalogoPagina - 1) * AGENTES_ADMIN_POR_PAGINA,
      catalogoPagina * AGENTES_ADMIN_POR_PAGINA,
    ),
    [marketplaceAgents, catalogoPagina],
  )

  useEffect(() => {
    setVisiveisPagina((atual) => Math.min(atual, totalPaginasVisiveis))
  }, [totalPaginasVisiveis])

  useEffect(() => {
    setCatalogoPagina((atual) => Math.min(atual, totalPaginasCatalogo))
  }, [totalPaginasCatalogo])

  const activeUsersCount = useMemo(() => users.filter((item) => item.status === 'Ativo').length, [users])
  const adminCount = useMemo(() => users.filter((item) => item.role === 'Admin').length, [users])
  const colaboradorCount = useMemo(() => users.filter((item) => item.role === 'Colaborador').length, [users])
  const inactiveUsersCount = users.length - activeUsersCount
  const totalContractedValue = useMemo(
    () => contractedAgents.reduce((sum, agent) => sum + (Number.isFinite(agent.monthly_price) ? agent.monthly_price : 0), 0),
    [contractedAgents],
  )
  const financeMonthlyValue = useMemo(() => formatCurrencyBRL(totalContractedValue), [totalContractedValue])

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

    if (editingUserId) {
      const novaSenha = userForm.password.trim()
      if (novaSenha) {
        const hasLetter = /[a-zA-Z]/.test(novaSenha)
        const hasNumber = /\d/.test(novaSenha)
        if (novaSenha.length < 8 || !hasLetter || !hasNumber) {
          notify('A senha deve ter no mínimo 8 caracteres, com pelo menos 1 letra e 1 número.')
          return
        }
      }

      try {
        await apiFetch<UsuarioApi>(`/api/usuarios/${editingUserId}`, {
          method: 'PUT',
          body: {
            email: userForm.email.trim(),
            nome_completo: userForm.name.trim(),
            papel: userForm.role,
            status: userForm.status,
            avatar_url: userForm.avatar || null,
            senha: novaSenha || null,
          },
        })

        const usersData = await apiFetch<UsuarioApi[]>('/api/usuarios')
        setUsers((usersData ?? []).map(mapUsuarioApiToAdminUser))
        notify('Usuário atualizado com sucesso!')
        closeUserModal()
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Erro ao atualizar usuário'
        notify(`Erro ao atualizar usuário: ${errorMessage}`)
      }
      return
    }

    // Criar novo usuário
    const hasLetter = /[a-zA-Z]/.test(userForm.password)
    const hasNumber = /\d/.test(userForm.password)
    if (!userForm.password || userForm.password.length < 8 || !hasLetter || !hasNumber) {
      notify('A senha deve ter no mínimo 8 caracteres, com pelo menos 1 letra e 1 número.')
      return
    }

    try {
      await apiFetch<UsuarioApi>('/api/usuarios', {
        method: 'POST',
        body: {
          email: userForm.email.trim(),
          senha: userForm.password,
          nome_completo: userForm.name.trim(),
          papel: userForm.role,
          status: userForm.status,
          avatar_url: userForm.avatar || null,
        },
      })

      const usersData = await apiFetch<UsuarioApi[]>('/api/usuarios')
      setUsers((usersData ?? []).map(mapUsuarioApiToAdminUser))

      notify('Usuário criado com sucesso!')
      closeUserModal()
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Erro ao criar usuário'
      console.error('Erro ao criar usuário:', err)
      notify(`Erro ao criar usuário: ${errorMessage}`)
    }
  }

  function openAddAgentModal() {
    if (!isPlatformAdmin) return
    setEditingAgentId(null)
    setAgentForm(EMPTY_AGENT_FORM)
    setAgentFormError(null)
    setPublishImmediately(true)
    setIsAddAgentModalOpen(true)
  }

  function openEditAgentModal(agent: MarketplaceAgent) {
    if (!isPlatformAdmin) return
    setEditingAgentId(agent.id)
    setAgentForm({
      agent_name: agent.agent_name,
      description: agent.description,
      webhook_url: agent.webhook_url,
      avatar_url: agent.avatar_url || '',
      commercial_level: agent.commercial_level,
      category: agent.category || 'Geral',
      status: agent.status,
    })
    setAgentFormError(null)
    setIsAddAgentModalOpen(true)
  }

  async function testAgentWebhook(agent: MarketplaceAgent) {
    setTestingWebhookId(agent.id)
    try {
      const result = await apiFetch<{ status_http: number; duracao_ms: number; resposta: string }>(
        `/api/conexoes-agentes/${agent.id}/testar-webhook`, { method: 'POST' },
      )
      notify(`Webhook funcionando: HTTP ${result.status_http} em ${result.duracao_ms} ms. ${result.resposta.slice(0, 140)}`)
    } catch (err) {
      notify(`Falha no teste: ${err instanceof Error ? err.message : 'erro desconhecido'}`)
    } finally {
      setTestingWebhookId(null)
    }
  }

  async function toggleAgentMockMode(agent: MarketplaceAgent) {
    if (!isPlatformAdmin) return
    setTogglingMockId(agent.id)
    try {
      const result = await apiFetch<{ modo_mock: boolean; nome_agente: string }>(
        `/api/conexoes-agentes/${agent.id}/modo-mock`,
        { method: 'PATCH', body: { modo_mock: !agent.modo_mock } },
      )
      await refreshFinanceAgents()
      notify(
        result.modo_mock
          ? `${result.nome_agente}: dados mockados ativados.`
          : `${result.nome_agente}: webhook real restaurado.`,
      )
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao alternar modo mock')
    } finally {
      setTogglingMockId(null)
    }
  }

  function closeAddAgentModal() {
    setIsAddAgentModalOpen(false)
    setEditingAgentId(null)
    setAgentForm(EMPTY_AGENT_FORM)
    setAgentFormError(null)
  }

  async function handleAgentAvatar(file: File | undefined) {
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setAgentFormError('Use uma imagem PNG, JPEG ou WebP.')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      setAgentFormError('O avatar deve ter no máximo 2 MB.')
      return
    }
    setIsUploadingAvatar(true)
    setAgentFormError(null)
    try {
      const body = new FormData()
      body.append('arquivo', file)
      const result = await apiFetch<{ avatar_url: string }>('/api/agentes/avatar', { method: 'POST', body })
      setAgentForm((prev) => ({ ...prev, avatar_url: result.avatar_url }))
    } catch (err) {
      setAgentFormError(err instanceof Error ? err.message : 'Erro ao enviar avatar')
    } finally {
      setIsUploadingAvatar(false)
    }
  }

  async function updateExistingAgentAvatar(agent: MarketplaceAgent, file?: File) {
    setManagingAvatarId(agent.id)
    try {
      let avatarUrl: string | null = null
      if (file) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Use uma imagem PNG, JPEG ou WebP.')
        if (file.size > 2 * 1024 * 1024) throw new Error('O avatar deve ter no máximo 2 MB.')
        const body = new FormData()
        body.append('arquivo', file)
        const uploaded = await apiFetch<{ avatar_url: string }>('/api/agentes/avatar', { method: 'POST', body })
        avatarUrl = uploaded.avatar_url
      }
      await apiFetch(`/api/conexoes-agentes/${agent.id}/avatar`, { method: 'PUT', body: { avatar_url: avatarUrl } })
      setMarketplaceAgents((prev) => prev.map((item) => item.id === agent.id ? { ...item, avatar_url: avatarUrl } : item))
      setContractedAgents((prev) => prev.map((item) => item.agent_id === agent.id ? { ...item, avatar_url: avatarUrl } : item))
      notify(file ? 'Avatar atualizado com sucesso.' : 'Avatar removido com sucesso.')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao atualizar avatar')
    } finally {
      setManagingAvatarId(null)
    }
  }

  async function submitAddAgent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!isPlatformAdmin) {
      setAgentFormError('Apenas o administrador da plataforma pode gerenciar o catálogo de agentes.')
      return
    }

    const cleanName = agentForm.agent_name.trim()
    const cleanDescription = agentForm.description.trim()
    const cleanWebhookUrl = agentForm.webhook_url.trim()
    if (!cleanName || !cleanDescription || !cleanWebhookUrl) {
      setAgentFormError('Preencha todos os campos para adicionar o agente.')
      return
    }
    setIsSavingAgent(true)
    setAgentFormError(null)

    try {
      if (editingAgentId) {
        await apiFetch(`/api/conexoes-agentes/${editingAgentId}`, {
          method: 'PUT',
          body: {
            nome_agente: cleanName,
            descricao: cleanDescription,
            url_webhook: cleanWebhookUrl,
            nivel_comercial: agentForm.commercial_level,
            avatar_url: agentForm.avatar_url || null,
            categoria: agentForm.category || 'Geral',
            status: agentForm.status,
          },
        })
        await refreshFinanceAgents()
        notify('Agente e instalações publicadas atualizados com sucesso.')
        closeAddAgentModal()
        return
      }
      if (activeSection === 'agentes') {
        await apiFetch<{
          publicado: boolean
          agente_contratado: { id: string } | null
        }>('/api/agentes/publicar', {
          method: 'POST',
          body: {
            nome_agente: cleanName,
            descricao: cleanDescription,
            url_webhook: cleanWebhookUrl,
            nivel_comercial: agentForm.commercial_level,
            avatar_url: agentForm.avatar_url || null,
            categoria: agentForm.category || 'Geral',
            publicar_agora: publishImmediately,
          },
        })
        await refreshFinanceAgents()
        closeAddAgentModal()
        return
      }

      const data = await apiFetch<{
        id: string
        nome_agente: string
        descricao: string
        url_webhook: string
        preco_mensal: number
      }>('/api/conexoes-agentes', {
        method: 'POST',
        body: {
          nome_agente: cleanName,
          descricao: cleanDescription,
          url_webhook: cleanWebhookUrl,
          nivel_comercial: agentForm.commercial_level,
          avatar_url: agentForm.avatar_url || null,
          categoria: agentForm.category || 'Geral',
        },
      })

      const created: MarketplaceAgent = {
        id: String(data.id),
        agent_name: String(data.nome_agente ?? cleanName),
        description: String(data.descricao ?? cleanDescription),
        webhook_url: String(data.url_webhook ?? cleanWebhookUrl),
        webhook_url_real: null,
        modo_mock: false,
        monthly_price: Number(data.preco_mensal ?? 0),
        commercial_level: agentForm.commercial_level,
        category: agentForm.category || 'Geral',
        avatar_url: agentForm.avatar_url || null,
        status: 'ativo',
      }

      setMarketplaceAgents((prev) =>
        [...prev, created].sort((a, b) => a.agent_name.localeCompare(b.agent_name)),
      )
      closeAddAgentModal()
    } catch (err) {
      setAgentFormError(err instanceof Error ? err.message : 'Erro ao adicionar agente')
    } finally {
      setIsSavingAgent(false)
    }
  }

  async function handlePublishFromCatalog(agent: MarketplaceAgent) {
    if (!isAdmin) {
      notify('Apenas administradores podem publicar agentes.')
      return
    }
    if (contractedAgentIds.has(agent.id)) return

    setPublishingCatalogId(agent.id)
    try {
      await apiFetch('/api/agentes-contratados', {
        method: 'POST',
        body: { agente_id: agent.id },
      })
      await refreshFinanceAgents()
    } catch (err) {
      notify(`Não foi possível publicar: ${err instanceof Error ? err.message : 'erro'}`)
    } finally {
      setPublishingCatalogId(null)
    }
  }

  function requestCancelAgent(agent: ContractedAgent) {
    if (!isAdmin) {
      notify('Apenas administradores podem cancelar agentes.')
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

    try {
      await apiFetch<void>(`/api/agentes-contratados/${pendingCancelAgent.id}`, {
        method: 'DELETE',
      })
      setContractedAgents((prev) => prev.filter((item) => item.id !== pendingCancelAgent.id))
      setPendingCancelAgent(null)
      setCancelAgentError(null)
    } catch (err) {
      setCancelAgentError(err instanceof Error ? err.message : 'Erro ao cancelar agente')
    } finally {
      setCancellingAgentId(null)
    }
  }

  return (
    <main className={`dashboard-page admin-mode ${isSidebarOpen ? '' : 'sidebar-hidden'}`}>
      <div className="dashboard-overlay" />

      <AppSidebar active={sidebarActive} />

      <section className="dashboard-content">
        <AppHamburger
          isSidebarOpen={isSidebarOpen}
          onToggle={() => setIsSidebarOpen((prev) => !prev)}
        />
        <AppPageHeader
          breadcrumb={
            activeSection === 'financeiro'
              ? 'Gestão / Financeiro'
              : activeSection === 'agentes'
                ? 'Gestão / Publicar agentes'
                : 'Gestão / Usuários'
          }
          title={
            activeSection === 'financeiro'
              ? 'Financeiro'
              : activeSection === 'agentes'
                ? 'Publicar agentes'
                : 'Usuários'
          }
        />

        <section className="admin-view">
          {activeSection === 'usuarios' ? (
            <>
              <section className="admin-users-summary" aria-label="Resumo de usuários">
                <article className="admin-users-summary-card"><span>Total de usuários</span><strong>{users.length}</strong><small>Cadastros da empresa</small></article>
                <article className="admin-users-summary-card admin-users-summary-card--active"><span>Usuários ativos</span><strong>{activeUsersCount}</strong><small>Com acesso liberado</small></article>
                <article className="admin-users-summary-card"><span>Administradores</span><strong>{adminCount}</strong><small>Acesso de gestão</small></article>
                <article className="admin-users-summary-card"><span>Colaboradores</span><strong>{colaboradorCount}</strong><small>{inactiveUsersCount} inativo(s)</small></article>
              </section>

              <section className="admin-users-card">
                <header className="admin-users-header">
                  <div>
                    <p className="admin-users-eyebrow">Diretório da empresa</p>
                    <h2>Usuários cadastrados</h2>
                    <p className="admin-users-subtitle">Gerencie acessos, perfis e disponibilidade da equipe.</p>
                  </div>
                  <button className="admin-new-user-btn" onClick={openCreateUserModal}>+ Novo usuário</button>
                </header>
                <div className="admin-users-toolbar">
                  <label className="admin-search-wrap"><span aria-hidden="true">⌕</span><input type="search" className="admin-search-input" placeholder="Buscar por nome ou e-mail" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} /></label>
                  <label className="admin-filter-field"><span>Perfil</span><select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value as 'Todos' | AdminRole)}><option>Todos</option><option>Admin</option><option>Colaborador</option></select></label>
                  <label className="admin-filter-field"><span>Status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'Todos' | AdminStatus)}><option>Todos</option><option>Ativo</option><option>Inativo</option></select></label>
                  <span className="admin-users-result-count">{filteredUsers.length} {filteredUsers.length === 1 ? 'resultado' : 'resultados'}</span>
                </div>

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
                                <span className="admin-user-monogram" aria-hidden="true">{getAvatarInitials(item.name)}</span>
                                <span className="admin-user-identity"><strong>{item.name}</strong><small>{item.status === 'Ativo' ? 'Acesso disponível' : 'Acesso suspenso'}</small></span>
                              </div>
                            </td>
                            <td>{item.email}</td>
                            <td><span className={`admin-role-badge admin-role-badge--${item.role.toLowerCase()}`}>{item.role}</span></td>
                            <td><span className={`admin-status-badge admin-status-badge--${item.status.toLowerCase()}`}><i />{item.status}</span></td>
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
          ) : activeSection === 'agentes' ? (
            <section className="publish-agents-view">
              <section className="publish-agents-kpis">
                <div className="publish-agents-kpi">
                  <span className="publish-agents-kpi-label">Publicados</span>
                  <strong className="publish-agents-kpi-value">{contractedAgents.length}</strong>
                </div>
                <div className="publish-agents-kpi">
                  <span className="publish-agents-kpi-label">No catálogo</span>
                  <strong className="publish-agents-kpi-value">{marketplaceAgents.length}</strong>
                </div>
                <div className="publish-agents-kpi">
                  <span className="publish-agents-kpi-label">Aguardando publicação</span>
                  <strong className="publish-agents-kpi-value">
                    {marketplaceAgents.filter((a) => !contractedAgentIds.has(a.id)).length}
                  </strong>
                </div>
              </section>

              <header className="publish-agents-toolbar">
                <div className="publish-agents-toolbar-text">
                  <h2>Publicação na página Agentes</h2>
                  <p>
                    Gerencie o que aparece em <strong>/agentes</strong>. Cadastre no catálogo e
                    publique quando estiver pronto para os usuários.
                  </p>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    className="publish-agents-new-btn"
                    onClick={openAddAgentModal}
                  >
                    + Publicar novo agente
                  </button>
                )}
              </header>

              <div className="publish-agents-grid">
                <section className="publish-agents-card">
                  <header className="finance-card-header">
                    <div>
                      <h2>Visíveis em /agentes</h2>
                      <p className="finance-card-subtitle">
                        Estes agentes já aparecem para os usuários logados
                      </p>
                    </div>
                  </header>

                  {agentsLoading && <p className="finance-agents-status">Carregando...</p>}
                  {agentsError && (
                    <p className="finance-agents-status finance-agents-status-error">{agentsError}</p>
                  )}
                  {!agentsLoading && !agentsError && contractedAgents.length === 0 && (
                    <div className="finance-agents-empty">
                      Nenhum agente publicado. Use <strong>+ Publicar novo agente</strong> ou
                      publique um item do catálogo ao lado.
                    </div>
                  )}

                  {!agentsLoading && !agentsError && contractedAgents.length > 0 && (
                    <ul className="publish-agents-list">
                      {contractedAgentsPagina.map((agent) => {
                        const catalogAgent = marketplaceAgents.find((item) => item.id === agent.agent_id)
                        return (
                        <li key={agent.id} className="publish-agents-row">
                          <span
                            className="finance-contracted-avatar"
                            style={{ background: getLevelAvatarColor(catalogAgent?.commercial_level) }}
                            aria-hidden="true"
                          >
                            {agent.avatar_url ? <img src={agent.avatar_url} alt="" /> : getAvatarInitials(agent.agent_name)}
                          </span>
                          <div className="publish-agents-row-info">
                            <strong>{agent.agent_name}</strong>
                            <span>{agent.description || 'Sem descrição.'}</span>
                            <span className="publish-agents-webhook" title={agent.webhook_url || undefined}>
                              Webhook: {agent.webhook_url || 'não informado'}
                            </span>
                          </div>
                          <div className="publish-agents-status">
                            <span className="publish-agents-pill publish-agents-pill-on">Publicado</span>
                            {agent.modo_mock && (
                              <span className="publish-agents-pill publish-agents-pill-mock">Dados mockados</span>
                            )}
                          </div>
                          {isAdmin && catalogAgent && (
                            <div className="publish-agent-management">
                              <button type="button" className="publish-agents-secondary-btn" onClick={() => openEditAgentModal(catalogAgent)}>Editar</button>
                              <button type="button" className="publish-agents-secondary-btn" onClick={() => void testAgentWebhook(catalogAgent)} disabled={testingWebhookId === agent.agent_id}>{testingWebhookId === agent.agent_id ? 'Testando...' : 'Testar webhook'}</button>
                              {isPlatformAdmin && (
                                <button
                                  type="button"
                                  className="publish-agents-secondary-btn publish-agents-mock-btn"
                                  onClick={() => void toggleAgentMockMode(catalogAgent)}
                                  disabled={togglingMockId === catalogAgent.id}
                                >
                                  {togglingMockId === catalogAgent.id
                                    ? 'Salvando...'
                                    : catalogAgent.modo_mock
                                      ? 'Desativar dados mockados'
                                      : 'Ativar dados mockados'}
                                </button>
                              )}
                              <button type="button" className="finance-agent-cancel" onClick={() => requestCancelAgent(agent)} disabled={cancellingAgentId === agent.id}>
                                {cancellingAgentId === agent.id ? 'Removendo...' : 'Despublicar'}
                              </button>
                            </div>
                          )}
                        </li>
                        )
                      })}
                    </ul>
                  )}

                  {!agentsLoading && !agentsError && totalPaginasVisiveis > 1 && (
                    <nav className="publish-agents-pagination" aria-label="Paginação de agentes visíveis">
                      <button
                        type="button"
                        className="publish-agents-pagination-nav"
                        disabled={visiveisPagina === 1}
                        onClick={() => setVisiveisPagina((p) => Math.max(1, p - 1))}
                      >
                        <span aria-hidden="true">←</span> Anterior
                      </button>
                      <div className="publish-agents-pagination-pages">
                        {paginasVisiveis(visiveisPagina, totalPaginasVisiveis).map((p, i) =>
                          p === 'ellipsis' ? (
                            <span key={`visiveis-ellipsis-${i}`} className="publish-agents-pagination-ellipsis" aria-hidden="true">…</span>
                          ) : (
                            <button
                              key={p}
                              type="button"
                              className={p === visiveisPagina ? 'is-active' : ''}
                              aria-current={p === visiveisPagina ? 'page' : undefined}
                              onClick={() => setVisiveisPagina(p)}
                            >
                              {p}
                            </button>
                          ),
                        )}
                      </div>
                      <button
                        type="button"
                        className="publish-agents-pagination-nav"
                        disabled={visiveisPagina === totalPaginasVisiveis}
                        onClick={() => setVisiveisPagina((p) => Math.min(totalPaginasVisiveis, p + 1))}
                      >
                        Próxima <span aria-hidden="true">→</span>
                      </button>
                    </nav>
                  )}
                </section>

                <section className="publish-agents-card">
                  <header className="finance-card-header">
                    <div>
                      <h2>Catálogo</h2>
                      <p className="finance-card-subtitle">
                        Agentes cadastrados — publique para liberar na página Agentes
                      </p>
                    </div>
                  </header>

                  {agentsLoading && <p className="finance-agents-status">Carregando...</p>}
                  {!agentsLoading && marketplaceAgents.length === 0 && (
                    <div className="finance-agents-empty">Catálogo vazio.</div>
                  )}

                  {!agentsLoading && marketplaceAgents.length > 0 && (
                    <ul className="publish-agents-list">
                      {marketplaceAgentsPagina.map((agent) => {
                        const isPublished = contractedAgentIds.has(agent.id)
                        const emDesenvolvimento = agent.status === 'em_desenvolvimento'
                        return (
                          <li key={agent.id} className="publish-agents-row">
                            <span
                              className="finance-contracted-avatar"
                              style={{ background: getLevelAvatarColor(agent.commercial_level) }}
                              aria-hidden="true"
                            >
                              {agent.avatar_url ? <img src={agent.avatar_url} alt="" /> : getAvatarInitials(agent.agent_name)}
                            </span>
                            <div className="publish-agents-row-info">
                              <strong>{agent.agent_name}</strong>
                              <span>{agent.description || 'Sem descrição.'}</span>
                              <span className="publish-agents-webhook" title={agent.webhook_url || undefined}>
                                Webhook: {agent.webhook_url || 'não informado'}
                              </span>
                              <span className="publish-agents-meta">
                                {formatCurrencyBRL(agent.monthly_price)}/mês
                              </span>
                              {isAdmin && (
                                <span className="publish-agent-avatar-actions">
                                  <label className="publish-agent-avatar-btn">
                                    {managingAvatarId === agent.id ? 'Enviando...' : agent.avatar_url ? 'Trocar avatar' : 'Adicionar avatar'}
                                    <input type="file" accept="image/png,image/jpeg,image/webp" disabled={managingAvatarId === agent.id} onChange={(event) => void updateExistingAgentAvatar(agent, event.target.files?.[0])} />
                                  </label>
                                  {agent.avatar_url && <button type="button" onClick={() => void updateExistingAgentAvatar(agent)}>Remover</button>}
                                </span>
                              )}
                            </div>
                            <div className="publish-agents-status">
                              {emDesenvolvimento && (
                                <span className="publish-agents-pill publish-agents-pill-dev">Em desenvolvimento</span>
                              )}
                              {agent.modo_mock && (
                                <span className="publish-agents-pill publish-agents-pill-mock">Dados mockados</span>
                              )}
                              <span className={`publish-agents-pill ${isPublished ? 'publish-agents-pill-on' : 'publish-agents-pill-off'}`}>
                                {isPublished ? 'Já publicado' : 'Rascunho'}
                              </span>
                            </div>
                            {isAdmin && (
                              <div className="publish-agent-management">
                                <button type="button" className="publish-agents-secondary-btn" onClick={() => openEditAgentModal(agent)}>Editar</button>
                                <button type="button" className="publish-agents-secondary-btn" onClick={() => void testAgentWebhook(agent)} disabled={testingWebhookId === agent.id}>
                                  {testingWebhookId === agent.id ? 'Testando...' : 'Testar webhook'}
                                </button>
                                {isPlatformAdmin && (
                                  <button
                                    type="button"
                                    className="publish-agents-secondary-btn publish-agents-mock-btn"
                                    onClick={() => void toggleAgentMockMode(agent)}
                                    disabled={togglingMockId === agent.id}
                                  >
                                    {togglingMockId === agent.id
                                      ? 'Salvando...'
                                      : agent.modo_mock
                                        ? 'Desativar dados mockados'
                                        : 'Ativar dados mockados'}
                                  </button>
                                )}
                                {!isPublished && (
                                  emDesenvolvimento ? (
                                    <button type="button" className="publish-agents-secondary-btn" disabled title="Marque 'Disponível para instalação' em Editar antes de publicar">
                                      Em desenvolvimento
                                    </button>
                                  ) : (
                                    <button type="button" className="publish-agents-btn" onClick={() => void handlePublishFromCatalog(agent)} disabled={publishingCatalogId === agent.id}>
                                      {publishingCatalogId === agent.id ? 'Publicando...' : 'Publicar'}
                                    </button>
                                  )
                                )}
                              </div>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  )}

                  {!agentsLoading && totalPaginasCatalogo > 1 && (
                    <nav className="publish-agents-pagination" aria-label="Paginação do catálogo">
                      <button
                        type="button"
                        className="publish-agents-pagination-nav"
                        disabled={catalogoPagina === 1}
                        onClick={() => setCatalogoPagina((p) => Math.max(1, p - 1))}
                      >
                        <span aria-hidden="true">←</span> Anterior
                      </button>
                      <div className="publish-agents-pagination-pages">
                        {paginasVisiveis(catalogoPagina, totalPaginasCatalogo).map((p, i) =>
                          p === 'ellipsis' ? (
                            <span key={`catalogo-ellipsis-${i}`} className="publish-agents-pagination-ellipsis" aria-hidden="true">…</span>
                          ) : (
                            <button
                              key={p}
                              type="button"
                              className={p === catalogoPagina ? 'is-active' : ''}
                              aria-current={p === catalogoPagina ? 'page' : undefined}
                              onClick={() => setCatalogoPagina(p)}
                            >
                              {p}
                            </button>
                          ),
                        )}
                      </div>
                      <button
                        type="button"
                        className="publish-agents-pagination-nav"
                        disabled={catalogoPagina === totalPaginasCatalogo}
                        onClick={() => setCatalogoPagina((p) => Math.min(totalPaginasCatalogo, p + 1))}
                      >
                        Próxima <span aria-hidden="true">→</span>
                      </button>
                    </nav>
                  )}
                </section>
              </div>
            </section>
          ) : (
            <section className="finance-view">
              <section className="finance-pricing" aria-labelledby="finance-pricing-title">
                <header className="finance-pricing-header">
                  <div>
                    <span className="finance-pricing-eyebrow">Modelo modular</span>
                    <h2 id="finance-pricing-title">Setup + plataforma + agentes</h2>
                    <p>Monte a estrutura ideal para sua operação combinando implantação, plano e agentes da AI Store.</p>
                  </div>
                  <div className="finance-pricing-actions"><span className="finance-pricing-user-note">Sem cobrança por usuário</span>{isPlatformAdmin && <button type="button" className="finance-pricing-save" onClick={() => void savePricing()} disabled={savingPricing}>{savingPricing ? 'Salvando...' : 'Salvar valores'}</button>}</div>
                </header>

                <div className="finance-pricing-setup">
                  <div className="finance-pricing-setup-price">
                    <span>Setup</span>
                    <input aria-label="Valor do setup" type="number" min="0" step="100" value={pricing.setup} onChange={(e) => setPricing((p) => ({ ...p, setup: Number(e.target.value) }))} disabled={!isPlatformAdmin} />
                    <small>investimento único</small>
                  </div>
                  <div className="finance-pricing-setup-content">
                    <h3>Implantação da plataforma</h3>
                    <ul>
                      <li>Investimento único de implantação</li>
                      <li>Para clientes com Skyone Studio já implantado</li>
                      <li>Configuração da plataforma</li>
                      <li>Conexão de dados e processos</li>
                    </ul>
                  </div>
                </div>

                <div className="finance-pricing-groups">
                  <section className="finance-pricing-group" aria-labelledby="finance-platform-title">
                    <header>
                      <span className="finance-pricing-step">02</span>
                      <div><h3 id="finance-platform-title">Plataforma</h3><p>Escolha o plano mensal da operação</p></div>
                    </header>
                    <div className="finance-pricing-options">
                      <article><span>Starter</span><input aria-label="Valor mensal Starter" type="number" min="0" step="100" value={pricing.plataforma_starter} onChange={(e) => setPricing((p) => ({ ...p, plataforma_starter: Number(e.target.value) }))} disabled={!isPlatformAdmin} /><small>por mês</small></article>
                      <article><span>Pro</span><input aria-label="Valor mensal Pro" type="number" min="0" step="100" value={pricing.plataforma_pro} onChange={(e) => setPricing((p) => ({ ...p, plataforma_pro: Number(e.target.value) }))} disabled={!isPlatformAdmin} /><small>por mês</small></article>
                      <article><span>Max</span><input aria-label="Valor mensal Max" type="number" min="0" step="100" value={pricing.plataforma_max} onChange={(e) => setPricing((p) => ({ ...p, plataforma_max: Number(e.target.value) }))} disabled={!isPlatformAdmin} /><small>por mês</small></article>
                    </div>
                  </section>

                  <section className="finance-pricing-group" aria-labelledby="finance-agents-title">
                    <header>
                      <span className="finance-pricing-step">03</span>
                      <div><h3 id="finance-agents-title">Agentes — AI Store</h3><p>Adicione agentes conforme a necessidade</p></div>
                    </header>
                    <div className="finance-pricing-options">
                      <article><span>Assistente</span><input aria-label="Valor mensal Assistente" type="number" min="0" step="100" value={pricing.agente_assistente} onChange={(e) => setPricing((p) => ({ ...p, agente_assistente: Number(e.target.value) }))} disabled={!isPlatformAdmin} /><small>por mês</small></article>
                      <article><span>Analista</span><input aria-label="Valor mensal Analista" type="number" min="0" step="100" value={pricing.agente_analista} onChange={(e) => setPricing((p) => ({ ...p, agente_analista: Number(e.target.value) }))} disabled={!isPlatformAdmin} /><small>por mês</small></article>
                      <article><span>Especialista</span><input aria-label="Valor mensal Especialista" type="number" min="0" step="100" value={pricing.agente_especialista} onChange={(e) => setPricing((p) => ({ ...p, agente_especialista: Number(e.target.value) }))} disabled={!isPlatformAdmin} /><small>por mês</small></article>
                    </div>
                  </section>
                </div>
              </section>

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
                  {/* Não existe ciclo de faturamento real ainda — não inventa data
                      (a fixa que existia antes já tinha ficado no passado). */}
                  <div className="finance-kpi-value finance-kpi-value-muted">A definir</div>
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
                      Nenhum agente contratado ainda. Contrate agentes na{' '}
                      <button type="button" className="finance-agents-empty-link" onClick={() => navigate('/store')}>
                        AI Store
                      </button>
                      .
                    </div>
                  )}

                  {!agentsLoading && !agentsError && contractedAgents.length > 0 && (
                    <ul className="finance-contracted-list">
                      {contractedAgents.map((agent) => (
                        <li key={agent.id} className="finance-contracted-row">
                          <span
                            className="finance-contracted-avatar"
                            style={{ background: getLevelAvatarColor(marketplaceAgents.find((item) => item.id === agent.agent_id)?.commercial_level) }}
                            aria-hidden="true"
                          >
                            {agent.avatar_url ? <img src={agent.avatar_url} alt="" /> : getAvatarInitials(agent.agent_name)}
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
                  {/* Ainda não existe faturamento automático — nada aqui até
                      existir uma fatura de verdade emitida pra esta empresa. */}
                  <div className="finance-agents-empty">
                    Nenhuma fatura emitida ainda. Assim que o faturamento estiver disponível, as
                    cobranças desta empresa aparecerão aqui.
                  </div>
                </section>
              </section>
            </section>
          )}

          {(activeSection === 'financeiro' || activeSection === 'agentes') && isAddAgentModalOpen && (
            <div className="admin-modal-overlay" onClick={closeAddAgentModal}>
              <div
                className="admin-modal-card admin-modal-card--white"
                ref={addAgentDialogRef}
                role="dialog"
                aria-modal="true"
                tabIndex={-1}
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
                <h3 className="admin-modal-title">
                  {editingAgentId ? 'Gerenciar agente' : activeSection === 'agentes' ? 'Publicar agente' : 'Adicionar agente'}
                </h3>
                <p className="admin-modal-subtitle">
                  {editingAgentId
                    ? 'Edite os dados e a URL do webhook. As instalações publicadas serão sincronizadas.'
                    : activeSection === 'agentes'
                    ? 'Cadastre o agente e escolha se ele já aparece na página Agentes.'
                    : 'O agente será adicionado ao catálogo. A contratação é feita pelo botão "Contratar".'}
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
                    <span className="admin-form-label">Avatar do agente</span>
                    <label className="admin-agent-avatar-upload">
                      <span className="admin-agent-avatar-preview" style={{ background: getLevelAvatarColor(agentForm.commercial_level) }}>
                        {agentForm.avatar_url ? <img src={agentForm.avatar_url} alt="Prévia do avatar" /> : getAvatarInitials(agentForm.agent_name || 'AI')}
                      </span>
                      <span><strong>{isUploadingAvatar ? 'Enviando imagem...' : 'Selecionar imagem'}</strong><small>PNG, JPEG ou WebP · máximo 2 MB</small></span>
                      <input type="file" accept="image/png,image/jpeg,image/webp" disabled={isUploadingAvatar} onChange={(event) => void handleAgentAvatar(event.target.files?.[0])} />
                    </label>
                    {agentForm.avatar_url && <button type="button" className="admin-agent-avatar-remove" onClick={() => setAgentForm((prev) => ({ ...prev, avatar_url: '' }))}>Remover avatar</button>}
                  </div>

                  <div className="admin-form-field">
                    <span className="admin-form-label">categoria</span>
                    <div className="admin-form-select-wrap">
                      <select
                        className="admin-form-input admin-form-select"
                        value={agentForm.category}
                        onChange={(event) =>
                          setAgentForm((prev) => ({ ...prev, category: event.target.value }))
                        }
                      >
                        {CATEGORIAS_AGENTE.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="admin-form-field">
                    <span className="admin-form-label">URL do webhook</span>
                    <input
                      type="url"
                      className="admin-form-input"
                      placeholder="https://... ou interno://chat-agente-custos"
                      value={agentForm.webhook_url}
                      onChange={(event) =>
                        setAgentForm((prev) => ({ ...prev, webhook_url: event.target.value }))
                      }
                      required
                    />
                  </div>

                  <div className="admin-form-field">
                    <span className="admin-form-label">Nível comercial</span>
                    <select
                      className="admin-form-input admin-form-select"
                      value={agentForm.commercial_level}
                      onChange={(event) => setAgentForm((prev) => ({ ...prev, commercial_level: event.target.value as CommercialLevel }))}
                    >
                      <option value="Assistente">Assistente — {formatCurrencyBRL(pricing.agente_assistente)}/mês</option>
                      <option value="Analista">Analista — {formatCurrencyBRL(pricing.agente_analista)}/mês</option>
                      <option value="Especialista">Especialista — {formatCurrencyBRL(pricing.agente_especialista)}/mês</option>
                    </select>
                    <small className="admin-form-help">O preço é definido pela tabela financeira e será exibido ao cliente.</small>
                  </div>

                  {activeSection === 'agentes' && !editingAgentId && (
                    <label className="publish-agents-check">
                      <input
                        type="checkbox"
                        checked={publishImmediately}
                        onChange={(event) => setPublishImmediately(event.target.checked)}
                      />
                      <span>Publicar agora na página Agentes</span>
                    </label>
                  )}

                  {activeSection === 'agentes' && editingAgentId && (
                    <label className="publish-agents-check">
                      <input
                        type="checkbox"
                        checked={agentForm.status === 'ativo'}
                        onChange={(event) =>
                          setAgentForm((prev) => ({ ...prev, status: event.target.checked ? 'ativo' : 'em_desenvolvimento' }))
                        }
                      />
                      <span>Disponível para instalação (desmarque para manter como "em desenvolvimento" na AI Store)</span>
                    </label>
                  )}

                  {agentFormError && <p className="admin-form-error">{agentFormError}</p>}

                  <div className="admin-modal-actions">
                    <button type="button" className="admin-modal-cancel-btn" onClick={closeAddAgentModal}>
                      Cancelar
                    </button>
                    <button type="submit" className="admin-modal-submit-btn" disabled={isSavingAgent}>
                      {isSavingAgent
                        ? 'Salvando...'
                        : editingAgentId
                          ? 'Salvar alterações'
                        : activeSection === 'agentes'
                          ? publishImmediately
                            ? 'Cadastrar e publicar'
                            : 'Salvar no catálogo'
                          : 'Adicionar'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {(activeSection === 'financeiro' || activeSection === 'agentes') && pendingCancelAgent && (
            <div className="admin-modal-overlay" onClick={closeCancelAgentModal}>
              <div
                className="admin-modal-card admin-modal-card--white"
                ref={cancelAgentDialogRef}
                role="dialog"
                aria-modal="true"
                tabIndex={-1}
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
                <h3 className="admin-modal-title">
                  {activeSection === 'agentes' ? 'Despublicar agente' : 'Cancelar contratação'}
                </h3>
                <p className="admin-modal-subtitle">
                  {activeSection === 'agentes' ? (
                    <>
                      Remover <strong>{pendingCancelAgent.agent_name}</strong> da página Agentes?
                      O cadastro permanece no catálogo.
                    </>
                  ) : (
                    <>
                      Tem certeza que deseja cancelar a contratação do agente{' '}
                      <strong>{pendingCancelAgent.agent_name}</strong>?
                    </>
                  )}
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
                    {cancellingAgentId
                      ? 'Processando...'
                      : activeSection === 'agentes'
                        ? 'Confirmar despublicação'
                        : 'Confirmar cancelamento'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeSection === 'usuarios' && isUserModalOpen && (
            <div className="admin-modal-overlay" onClick={closeUserModal}>
              <div ref={userDialogRef} className="admin-modal-card admin-modal-card--white" role="dialog" aria-modal="true" tabIndex={-1} onClick={(event) => event.stopPropagation()}>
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
                        <option value="Colaborador">Colaborador</option>
                      </select>
                    </div>
                    <p className="admin-form-hint">
                      {userForm.role === 'Admin'
                        ? 'Admin: acesso total — usuários, agentes, financeiro e configurações. Só Admin pode contratar ou cancelar agentes na AI Store.'
                        : 'Colaborador: usa os agentes já contratados pela empresa (chat, dashboard), mas não pode contratar nem cancelar agentes na AI Store — só solicitar a um Admin.'}
                    </p>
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
                      minLength={editingUserId ? undefined : 8}
                      required={!editingUserId}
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
