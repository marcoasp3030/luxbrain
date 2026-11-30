import { Fragment, useState, useEffect, useLayoutEffect, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { apiFetch } from '../lib/api'
import { notify } from '../lib/notifications'
import { useDialogFocus } from '../components/useDialogFocus'
import AppSidebar from '../components/AppSidebar'
import AppHamburger from '../components/AppHamburger'
import AppPageHeader from '../components/AppPageHeader'
import { useResponsiveSidebar } from '../components/pageChrome'
import { getLevelAvatarColor } from '../lib/agentLevelColors'
import './AgenteChat.css'

interface PredefinedQuestion {
  id: string
  label: string
  question: string
}

const COST_PREDEFINED_QUESTIONS: PredefinedQuestion[] = [
  {
    id: '1',
    label: 'Auditar preços e custos',
    question: 'Audite todos os preços e custos. Verifique a cobertura de custo e margem atual de todos os produtos.',
  },
  {
    id: '2',
    label: 'Detectar prejuízos',
    question: 'Liste todos os produtos que estão em prejuízo, vendendo abaixo do custo.',
  },
  {
    id: '3',
    label: 'Analisar categorias',
    question: 'Analise todas as categorias e mostre a margem média e oportunidades por categoria.',
  },
  {
    id: '4',
    label: 'Sugerir ações',
    question: 'Sugira ações para melhorar a margem. Mostre o preço de equilíbrio e metas de margem de 10% e 15% para produtos com margem baixa.',
  },
]

interface AgentProfile {
  name: string
  greeting: string
  section1Title: string
  actions: { label: string; desc: string }[]
  insightsTitle: string
  insightItems: string[]
}

const AGENTS: Record<string, AgentProfile> = {
  'especialista-custos-precos': {
    name: 'Especialista em Custos e Preços',
    greeting: 'Oi, {userName}!\nComo posso te ajudar hoje?',
    section1Title: 'O que posso analisar para você?',
    actions: [
      { label: 'Auditar preços e custos', desc: 'Verifico cobertura de custo e margem atual' },
      { label: 'Detectar prejuízos', desc: 'Lista rápida dos produtos críticos' },
      { label: 'Analisar categorias', desc: 'Margem média e oportunidade por categoria' },
      { label: 'Sugerir ações', desc: 'Preço de equilíbrio e metas de 10% / 15%' },
    ],
    insightsTitle: 'Perguntas rápidas',
    insightItems: [
      'Consultar um produto específico',
      'Listar produtos em prejuízo',
      'Calcular margem por item ou categoria',
    ],
  },
  'assistente-de-atendimento': {
    name: 'Assistente de Atendimento',
    greeting: 'Oi, {userName}!\nComo está a fila hoje — quer o panorama ou um chamado específico?',
    section1Title: 'Por onde começamos?',
    actions: [
      { label: 'Fila de chamados', desc: 'O que está aberto agora' },
      { label: 'SLA do mês', desc: 'Quanto estamos batendo o prazo' },
      { label: 'Cliente ACME', desc: 'Status do T-1042' },
      { label: 'Prioridade do dia', desc: 'O que precisa de ação agora' },
    ],
    insightsTitle: 'Perguntas rápidas',
    insightItems: ['Chamados abertos', 'SLA', 'ACME'],
  },
  'analista-financeiro': {
    name: 'Analista Financeiro',
    greeting: 'Oi, {userName}!\nQuer o fechamento do mês, as despesas ou a carteira em atraso?',
    section1Title: 'O que você precisa ver?',
    actions: [
      { label: 'Resultado do mês', desc: 'Receita, despesa e margem' },
      { label: 'Despesas', desc: 'Folha, fornecedores e o restante' },
      { label: 'Inadimplência', desc: 'Quem está em atraso' },
      { label: 'Margem', desc: 'Como fechou setembro' },
    ],
    insightsTitle: 'Perguntas rápidas',
    insightItems: ['Resultado do mês', 'Inadimplência', 'Despesas'],
  },
  'assistente-de-rh': {
    name: 'Assistente de RH',
    greeting: 'Oi, {userName}!\nPosso te atualizar do quadro, das vagas ou das férias.',
    section1Title: 'Como posso te ajudar?',
    actions: [
      { label: 'Quadro atual', desc: 'Headcount e turnover' },
      { label: 'Vagas abertas', desc: 'O que ainda não fechou' },
      { label: 'Próximas férias', desc: 'Quem sai nas próximas semanas' },
      { label: 'Prioridade de contratação', desc: 'Onde o time está mais apertado' },
    ],
    insightsTitle: 'Perguntas rápidas',
    insightItems: ['Vagas', 'Férias', 'Quadro'],
  },
  'especialista-em-vendas': {
    name: 'Especialista em Vendas',
    greeting: 'Oi, {userName}!\nQuer o funil, a conversão ou a conta da Indústria Gama?',
    section1Title: 'O que há no comercial?',
    actions: [
      { label: 'Pipeline', desc: 'Funil e valores por fase' },
      { label: 'Conversão', desc: 'Taxa e ticket do trimestre' },
      { label: 'Indústria Gama', desc: 'Proposta de R$ 340 mil' },
      { label: 'Próximo passo', desc: 'Onde vale insistir esta semana' },
    ],
    insightsTitle: 'Perguntas rápidas',
    insightItems: ['Funil', 'Conversão', 'Indústria Gama'],
  },
  'assistente-de-advocacia': {
    name: 'Assistente de Advocacia',
    greeting: 'Oi, {userName}!\nPosso consultar clientes, processos, prazos ou a carteira por advogado.',
    section1Title: 'Por onde começamos?',
    actions: [
      { label: 'Clientes', desc: 'Carteira e contatos ativos' },
      { label: 'Processos', desc: 'Andamento recente' },
      { label: 'Prazos', desc: 'Audiências e vencimentos' },
      { label: 'Carteira por advogado', desc: 'Distribuição de casos' },
    ],
    insightsTitle: 'Perguntas rápidas',
    insightItems: ['Clientes', 'Processos', 'Prazos'],
  },
  'assistente-de-pedidos': {
    name: 'Assistente de Pedidos',
    greeting: 'Oi, {userName}!\nQuer o panorama do dia, entregas atrasadas ou rastrear um pedido?',
    section1Title: 'O que você precisa?',
    actions: [
      { label: 'Pedidos do dia', desc: 'Fila e status atual' },
      { label: 'Atrasados', desc: 'Pendências críticas' },
      { label: 'Separação', desc: 'Expedição em andamento' },
      { label: 'Rastrear', desc: 'Consulta por número PED-' },
    ],
    insightsTitle: 'Perguntas rápidas',
    insightItems: ['Pedidos do dia', 'Atrasados', 'Rastrear PED-8841'],
  },
  'assistente-de-vendas-varejo': {
    name: 'Assistente de Vendas Varejo',
    greeting: 'Oi, {userName}!\nConsulto catálogo, monto orçamentos e acompanho oportunidades no funil.',
    section1Title: 'Como posso ajudar nas vendas?',
    actions: [
      { label: 'Catálogo', desc: 'Produtos e disponibilidade' },
      { label: 'Orçamento', desc: 'Montar proposta rápida' },
      { label: 'Condições', desc: 'Prazo, desconto e frete' },
      { label: 'Oportunidades', desc: 'Funil do varejo' },
    ],
    insightsTitle: 'Perguntas rápidas',
    insightItems: ['Catálogo', 'Orçamento', 'Oportunidades'],
  },
  'analista-de-ti': {
    name: 'Analista de TI',
    greeting: 'Oi, {userName}!\nOs serviços estão estáveis. Quer incidentes, backup ou a VPN da filial?',
    section1Title: 'O que posso consultar?',
    actions: [
      { label: 'Disponibilidade', desc: 'Uptime do mês' },
      { label: 'Incidentes', desc: 'O que ainda está aberto' },
      { label: 'Backup', desc: 'Última janela da madrugada' },
      { label: 'VPN da filial', desc: 'INC-331 em andamento' },
    ],
    insightsTitle: 'Perguntas rápidas',
    insightItems: ['Incidentes', 'Backup', 'Uptime'],
  },
}

const DEFAULT_AGENT_PROFILE: AgentProfile = {
  name: 'Agente',
  greeting: 'Oi, {userName}!\nComo posso te ajudar hoje?',
  section1Title: 'Como posso te ajudar?',
  actions: [
    { label: 'Analisar dados', desc: 'Investigo os principais indicadores' },
    { label: 'Sugerir melhorias', desc: 'Trago acoes praticas para o negocio' },
    { label: 'Responder pergunta', desc: 'Respondo com base no contexto informado' },
    { label: 'Montar plano', desc: 'Estruturo proximos passos objetivos' },
  ],
  insightsTitle: 'Perguntas rápidas',
  insightItems: ['Consultar cenário atual', 'Comparar períodos', 'Sugerir próximos passos'],
}

interface MessageAttachment {
  name: string
  url: string
  type: string
  size: number | null
}

interface Message {
  id: string
  text: string
  sender: 'user' | 'agent'
  createdAt?: string
  processingStatus?: 'processando' | 'concluida' | 'falhou'
  processingError?: string | null
  attempts?: number
  /** false = nunca chegou a existir no backend (falha de rede/envio); o retry
   *  precisa reenviar do zero em vez de chamar /mensagens/{id}/retry. */
  persisted?: boolean
  attachment?: MessageAttachment | null
}

const CHAT_INPUT_MIN_HEIGHT = 50
const CHAT_INPUT_MAX_HEIGHT = 168
const CHAT_NEAR_BOTTOM_THRESHOLD = 120
const CHAT_THINKING_LONG_DELAY_MS = 9000

// Mesma lista aceita pelo backend (ANEXO_TYPES em app/routers/chat.py) — a
// validação real é sempre do servidor, isso é só feedback imediato ao usuário.
const ANEXO_MIME_TO_LABEL: Record<string, string> = {
  'application/pdf': 'PDF',
  'text/plain': 'TXT',
  'text/csv': 'CSV',
  'application/vnd.ms-excel': 'XLS',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'XLSX',
  'application/msword': 'DOC',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
  'image/png': 'PNG',
  'image/jpeg': 'JPG',
}
const ANEXO_ACCEPT = '.pdf,.txt,.csv,.xls,.xlsx,.doc,.docx,.png,.jpg,.jpeg'
const MAX_ANEXO_BYTES = 20 * 1024 * 1024

function formatFileSize(bytes: number | null): string {
  if (bytes == null) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function getFileExtensionLabel(nameOrType: string): string {
  const byMime = ANEXO_MIME_TO_LABEL[nameOrType]
  if (byMime) return byMime
  const match = /\.([a-z0-9]+)$/i.exec(nameOrType)
  return match ? match[1]!.toUpperCase() : 'ARQ'
}

interface ContractedAgent {
  id: string
  agent_name: string
  avatar_url: string | null
  commercial_level: 'Assistente' | 'Analista' | 'Especialista'
}

interface AgenteApi {
  id: string
  agente_id: string
  nome_agente: string
  descricao: string
  avatar_url: string | null
  nivel_comercial: 'Assistente' | 'Analista' | 'Especialista'
}

interface MensagemApi {
  id: string
  texto: string
  remetente: 'usuario' | 'agente'
  agente_id: string
  status_processamento: 'processando' | 'concluida' | 'falhou'
  erro_processamento: string | null
  tentativas: number
  mensagem_origem_id: string | null
  anexo_nome?: string | null
  anexo_url?: string | null
  anexo_tipo?: string | null
  anexo_tamanho?: number | null
  criado_em: string
}

interface ConversaApi {
  id: string
  titulo: string
  agente_id: string
  agente_contratado_id: string | null
  criado_em: string
  atualizado_em: string
  total_mensagens: number
}

interface EnviarMensagemResposta {
  conversa: ConversaApi
  mensagem_usuario: MensagemApi
  mensagem_agente: MensagemApi | null
  erro: string | null
}

interface AgenteChatLocationState {
  contractedAgentId?: string
}

interface AudioPreview {
  blob: Blob
  url: string
  duration: number
}

interface AttachmentPreview {
  file: File
  label: string
}

function toAgentSlug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

const PERGUNTAS_AGENTES_INTERNOS: Record<string, PredefinedQuestion[]> = {
  'assistente-de-atendimento': [
    { id: 'd-at-1', label: 'Fila de chamados', question: 'Quais chamados estão abertos agora?' },
    { id: 'd-at-2', label: 'SLA do mês', question: 'Como está o SLA deste mês?' },
    { id: 'd-at-3', label: 'Cliente ACME', question: 'Qual o status do chamado T-1042 da ACME?' },
  ],
  'analista-financeiro': [
    { id: 'd-fi-1', label: 'Resultado', question: 'Como fechou a receita, a despesa e o resultado do mês?' },
    { id: 'd-fi-2', label: 'Despesas', question: 'Pode detalhar as despesas do mês?' },
    { id: 'd-fi-3', label: 'Inadimplência', question: 'Como está a inadimplência da carteira?' },
  ],
  'assistente-de-rh': [
    { id: 'd-rh-1', label: 'Quadro', question: 'Qual o quadro atual de pessoas?' },
    { id: 'd-rh-2', label: 'Vagas', question: 'Quais vagas estão abertas?' },
    { id: 'd-rh-3', label: 'Férias', question: 'Quem sai de férias nas próximas semanas?' },
  ],
  'especialista-em-vendas': [
    { id: 'd-ve-1', label: 'Pipeline', question: 'Como está o funil de vendas?' },
    { id: 'd-ve-2', label: 'Conversão', question: 'Qual a taxa de conversão do trimestre?' },
    { id: 'd-ve-3', label: 'Indústria Gama', question: 'Como está a oportunidade da Indústria Gama?' },
  ],
  'analista-de-ti': [
    { id: 'd-ti-1', label: 'Incidentes', question: 'Quais incidentes de TI estão abertos?' },
    { id: 'd-ti-2', label: 'Backup', question: 'O backup da madrugada rodou?' },
    { id: 'd-ti-3', label: 'Uptime', question: 'Qual o uptime do mês?' },
  ],
}

const SLUG_AGENTE_INTERNO: Record<string, string> = {
  'demo-atendimento': 'assistente-de-atendimento',
  'demo-financeiro': 'analista-financeiro',
  'demo-rh': 'assistente-de-rh',
  'demo-vendas': 'especialista-em-vendas',
  'demo-ti': 'analista-de-ti',
  'demo-advocacia': 'assistente-de-advocacia',
  'demo-pedidos': 'assistente-de-pedidos',
  'demo-vendas-varejo': 'assistente-de-vendas-varejo',
}

function slugAgenteInterno(value: string): string {
  const normalizado = value.trim().toLowerCase()
  return SLUG_AGENTE_INTERNO[normalizado] ?? normalizado
}

function getDefaultPredefinedQuestions(agentSlug: string, agentName?: string): PredefinedQuestion[] {
  const slug = slugAgenteInterno(agentSlug)
  if (PERGUNTAS_AGENTES_INTERNOS[slug]) {
    return PERGUNTAS_AGENTES_INTERNOS[slug]
  }
  const normalizedName = (agentName || '').toLowerCase()
  const isCostAgent =
    agentSlug === 'especialista-custos-precos' ||
    normalizedName.includes('custo') ||
    normalizedName.includes('preco') ||
    normalizedName.includes('preço')
  if (!isCostAgent) return []
  return COST_PREDEFINED_QUESTIONS
}

function getAudioUrl(text: string): string | null {
  return text.startsWith("[[audio:") && text.endsWith("]]" ) ? text.slice(8, -2) : null
}

function getAgentInitials(name: string): string {
  const words = name.trim().split(" ").filter(Boolean)
  if (words.length === 0) return "AI"
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase()
  return (words[0]!.charAt(0) + words[words.length - 1]!.charAt(0)).toUpperCase()
}

function formatMessageTime(value?: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(date)
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

function isSameDay(a?: string, b?: string): boolean {
  if (!a || !b) return false
  const dateA = new Date(a)
  const dateB = new Date(b)
  if (Number.isNaN(dateA.getTime()) || Number.isNaN(dateB.getTime())) return false
  return startOfDay(dateA) === startOfDay(dateB)
}

function formatDayLabel(value?: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const today = new Date()
  const diffDays = Math.round((startOfDay(today) - startOfDay(date)) / 86_400_000)
  if (diffDays === 0) return 'Hoje'
  if (diffDays === 1) return 'Ontem'
  const sameYear = date.getFullYear() === today.getFullYear()
  return new Intl.DateTimeFormat('pt-BR', sameYear ? { day: '2-digit', month: 'long' } : { day: '2-digit', month: 'long', year: 'numeric' }).format(date)
}

function mapMensagemApi(message: MensagemApi): Message {
  return {
    id: message.id,
    text: message.texto,
    sender: message.remetente === 'agente' ? 'agent' : 'user',
    createdAt: message.criado_em,
    processingStatus: message.status_processamento,
    processingError: message.erro_processamento,
    attempts: message.tentativas,
    attachment: message.anexo_url && message.anexo_nome
      ? { name: message.anexo_nome, url: message.anexo_url, type: message.anexo_tipo || '', size: message.anexo_tamanho ?? null }
      : null,
  }
}
function normalizeAgentMarkdown(value: string): string {
  if (!value.trim()) return value
  let normalized = value.replace(/\r\n?/g, '\n').trim()

  // Alguns fluxos devolvem listas numeradas em uma única linha. As quebras são
  // apenas de apresentação; a mensagem original permanece intacta no banco.
  normalized = normalized.replace(/[ \t]+(?=(?:\d{1,2})\.\s+)/g, '\n')
  normalized = normalized.replace(/([^\n])\n(1\.\s+)/g, '$1\n\n$2')

  // Se uma pergunta conclusiva vier colada ao último item, cria um novo bloco.
  normalized = normalized.replace(
    /[ \t]+(?=(?:Qual(?:\s| desses| dessas)|O que|Você gostaria|Gostaria|Deseja|Quer|Posso)\b)/g,
    '\n\n',
  )
  return normalized
}

export default function AgenteChat() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { nome } = useParams<{ nome: string }>()
  const [isSidebarOpen, setIsSidebarOpen] = useResponsiveSidebar()
  const [inputText, setInputText] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [conversations, setConversations] = useState<ConversaApi[]>([])
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null)
  const [loadingConversations, setLoadingConversations] = useState(true)
  const [hasMoreConversations, setHasMoreConversations] = useState(false)
  const [loadingMoreConversations, setLoadingMoreConversations] = useState(false)
  const [deleteScope, setDeleteScope] = useState<"one" | "all">("one")
  const [conversationToDeleteId, setConversationToDeleteId] = useState<string | null>(null)
  const [loadingMessages, setLoadingMessages] = useState(true)
  const [hasMoreMessages, setHasMoreMessages] = useState(false)
  const [loadingMoreMessages, setLoadingMoreMessages] = useState(false)
  const [sending, setSending] = useState(false)
  const [retryingMessageId, setRetryingMessageId] = useState<string | null>(null)
  const [isRecording, setIsRecording] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [audioPreview, setAudioPreview] = useState<AudioPreview | null>(null)
  const [attachmentPreview, setAttachmentPreview] = useState<AttachmentPreview | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [isClearModalOpen, setIsClearModalOpen] = useState(false)
  const [isClearing, setIsClearing] = useState(false)
  const [contractedAgent, setContractedAgent] = useState<ContractedAgent | null>(null)
  const [loadingContractedAgent, setLoadingContractedAgent] = useState(true)
  const [predefinedQuestions, setPredefinedQuestions] = useState<PredefinedQuestion[]>([])
  const [isQuestionModalOpen, setIsQuestionModalOpen] = useState(false)
  const [newQuestionLabel, setNewQuestionLabel] = useState('')
  const [newQuestionText, setNewQuestionText] = useState('')
  const [shouldRefocusInput, setShouldRefocusInput] = useState(false)
  const [showNewMessagesChip, setShowNewMessagesChip] = useState(false)
  const [thinkingLong, setThinkingLong] = useState(false)
  const [avatarBroken, setAvatarBroken] = useState(false)
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null)
  const [isQuickSuggestionsOpen, setIsQuickSuggestionsOpen] = useState(false)
  const quickSuggestionsPanelRef = useRef<HTMLDivElement>(null)
  const quickSuggestionsButtonRef = useRef<HTMLButtonElement>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const isNearBottomRef = useRef(true)
  const pendingScrollRestoreRef = useRef<number | null>(null)
  const messagesRef = useRef<Message[]>([])
  const activeConversationIdRef = useRef<string | null>(null)
  const thinkingTimeoutRef = useRef<number | null>(null)
  const chatInputRef = useRef<HTMLTextAreaElement>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const audioChunksRef = useRef<Blob[]>([])
  const recordingTimerRef = useRef<number | null>(null)
  const recordingSecondsRef = useRef(0)
  const questionDialogRef = useDialogFocus<HTMLDivElement>(isQuestionModalOpen, closeQuestionModal)
  const clearDialogRef = useDialogFocus<HTMLDivElement>(isClearModalOpen, closeClearModal)

  const agentKey = slugAgenteInterno(nome?.trim() || 'especialista-custos-precos')
  const agent = AGENTS[agentKey] ?? DEFAULT_AGENT_PROFILE
  const routeAgentSlug = (nome?.trim() || '').toLowerCase()
  const locationState = (location.state as AgenteChatLocationState | null) ?? null
  const contractedAgentIdFromState = locationState?.contractedAgentId?.trim() || null
  const contractedAgentIdFromSession = sessionStorage.getItem('selected_contracted_agent_id')?.trim() || null
  const displayAgentName = contractedAgent?.agent_name?.trim() || agent.name
  const userName = user?.name?.trim() || 'Usuário'
  const personalizedGreeting = agent.greeting.replace('{userName}', userName)

  useEffect(() => {
    if (!contractedAgent?.id) {
      setPredefinedQuestions([])
      return
    }
    setPredefinedQuestions(getDefaultPredefinedQuestions(routeAgentSlug, contractedAgent.agent_name))
  }, [contractedAgent?.id, contractedAgent?.agent_name, routeAgentSlug])

  useEffect(() => {
    let cancelled = false

    async function loadContractedAgent() {
      setLoadingContractedAgent(true)
      if (contractedAgentIdFromState) {
        sessionStorage.setItem('selected_contracted_agent_id', contractedAgentIdFromState)
      }

      try {
        const agents = await apiFetch<AgenteApi[]>('/api/agentes-contratados')
        if (cancelled) return

        let selected: AgenteApi | null = null
        if (contractedAgentIdFromState) {
          selected = agents.find((a) => a.id === contractedAgentIdFromState) ?? null
        } else if (routeAgentSlug) {
          selected = agents.find((a) => toAgentSlug(a.nome_agente) === routeAgentSlug) ?? null
        } else if (contractedAgentIdFromSession) {
          selected = agents.find((a) => a.id === contractedAgentIdFromSession) ?? null
        } else {
          selected = agents[0] ?? null
        }

        if (!selected) {
          setContractedAgent(null)
          return
        }

        setContractedAgent({
          id: String(selected.id),
          agent_name: String(selected.nome_agente ?? ''),
          avatar_url: selected.avatar_url || null,
          commercial_level: selected.nivel_comercial || 'Assistente',
        })
        sessionStorage.setItem('selected_contracted_agent_id', String(selected.id))
      } catch (err) {
        console.error('Erro ao carregar agente contratado:', err)
        if (!cancelled) setContractedAgent(null)
      } finally {
        if (!cancelled) setLoadingContractedAgent(false)
      }
    }

    void loadContractedAgent()
    return () => {
      cancelled = true
    }
  }, [contractedAgentIdFromState, contractedAgentIdFromSession, routeAgentSlug])

  useEffect(() => {
    if (!user?.id || loadingContractedAgent) return
    if (!contractedAgent?.id) {
      setConversations([])
      setActiveConversationId(null)
      setLoadingConversations(false)
      return
    }
    const userId = user.id
    const contractedAgentId = contractedAgent.id
    let cancelled = false
    async function loadConversations() {
      setLoadingConversations(true)
      try {
        const params = new URLSearchParams({
          agente_contratado_id: contractedAgentId,
          agente_chave_legada: agentKey,
          limit: '30',
        })
        const data = await apiFetch<ConversaApi[]>(`/api/chat/conversas?${params.toString()}`)
        if (cancelled) return
        setConversations(data)
        setHasMoreConversations(data.length === 30)
        const storageKey = `luxbrain:conversation:${userId}:${contractedAgentId}`
        const savedId = localStorage.getItem(storageKey)
        setActiveConversationId(data.some((item) => item.id === savedId) ? savedId : data[0]?.id || null)
      } catch (err) {
        console.error('Erro ao carregar conversas:', err)
        if (!cancelled) notify('Não foi possível carregar seu histórico de conversas.')
      } finally {
        if (!cancelled) setLoadingConversations(false)
      }
    }
    void loadConversations()
    return () => { cancelled = true }
  }, [user?.id, agentKey, contractedAgent?.id, loadingContractedAgent])

  useEffect(() => {
    if (!user?.id || loadingConversations) return
    // Nova conversa selecionada: assume que o usuário quer ver o fim dela,
    // então zera o rastreamento de "perto do fim" e some com o chip antigo.
    isNearBottomRef.current = true
    setShowNewMessagesChip(false)
    if (!activeConversationId) {
      setMessages([])
      setLoadingMessages(false)
      return
    }
    let cancelled = false
    async function loadMessages() {
      setLoadingMessages(true)
      try {
        const data = await apiFetch<MensagemApi[]>(
          `/api/chat/mensagens?conversa_id=${encodeURIComponent(activeConversationId!)}&limit=50`,
        )
        if (!cancelled) {
          setMessages(data.map(mapMensagemApi))
          setHasMoreMessages(data.length === 50)
        }
      } catch (err) {
        console.error('Erro ao carregar mensagens:', err)
        if (!cancelled) notify('Não foi possível carregar esta conversa.')
      } finally {
        if (!cancelled) setLoadingMessages(false)
      }
    }
    if (contractedAgent?.id) {
      localStorage.setItem(`luxbrain:conversation:${user.id}:${contractedAgent.id}`, activeConversationId)
    }
    void loadMessages()
    return () => { cancelled = true }
  }, [user?.id, contractedAgent?.id, activeConversationId, loadingConversations])

  // O envio agora responde na hora (o webhook do agente roda em segundo
  // plano no backend) — "pensando" e o polling abaixo passam a depender de
  // existir mensagem com status "processando", não mais do fetch em si.
  const hasPendingMessage = messages.some((message) => message.processingStatus === 'processando')

  useEffect(() => {
    messagesRef.current = messages
  }, [messages])

  useEffect(() => {
    activeConversationIdRef.current = activeConversationId
  }, [activeConversationId])

  // Enquanto houver mensagem "processando" na conversa aberta, pergunta ao
  // backend a cada poucos segundos se ela já terminou (o backend não avisa
  // sozinho — sem WebSocket/SSE nesta fase). Preserva mensagens mais antigas
  // já carregadas via "carregar mensagens anteriores" (só funde por id).
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      const conversaId = activeConversationId
      if (!conversaId) return
      if (!messagesRef.current.some((message) => message.processingStatus === 'processando')) return
      void (async () => {
        let data: MensagemApi[]
        try {
          data = await apiFetch<MensagemApi[]>(
            `/api/chat/mensagens?conversa_id=${encodeURIComponent(conversaId)}&limit=50`,
          )
        } catch {
          return // tenta de novo no próximo tick
        }
        if (activeConversationIdRef.current !== conversaId) return // trocou de conversa nesse meio-tempo
        const mapped = data.map(mapMensagemApi)
        const novasRespostas = mapped.filter(
          (message) => message.sender === 'agent' && !messagesRef.current.some((existing) => existing.id === message.id),
        ).length
        setMessages((prev) => {
          const byId = new Map(prev.map((message) => [message.id, message]))
          for (const message of mapped) byId.set(message.id, message)
          return Array.from(byId.values()).sort((a, b) => {
            const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0
            const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0
            return timeA !== timeB ? timeA - timeB : a.id.localeCompare(b.id)
          })
        })
        if (novasRespostas > 0) {
          setConversations((prev) => {
            const existing = prev.find((item) => item.id === conversaId)
            if (!existing) return prev
            const updated = { ...existing, total_mensagens: existing.total_mensagens + novasRespostas, atualizado_em: new Date().toISOString() }
            return [updated, ...prev.filter((item) => item.id !== conversaId)]
          })
        }
      })()
    }, 2500)
    return () => window.clearInterval(intervalId)
  }, [activeConversationId])

  // Auto-scroll "inteligente": só desce sozinho se o usuário já estava perto
  // do fim (ou é o próprio envio dele). Se ele rolou para cima para reler o
  // histórico, mensagens novas não o interrompem — só acende o chip abaixo.
  useEffect(() => {
    if (loadingMessages || pendingScrollRestoreRef.current != null) return
    if (isNearBottomRef.current) {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
      }, 100)
      setShowNewMessagesChip(false)
    } else {
      setShowNewMessagesChip(true)
    }
  }, [messages, loadingMessages, hasPendingMessage])

  // Restaura a posição de leitura depois de carregar mensagens mais antigas
  // (loadOlderMessages guarda a distância até o fim antes do prepend).
  useLayoutEffect(() => {
    const container = messagesContainerRef.current
    if (pendingScrollRestoreRef.current != null && container) {
      container.scrollTop = container.scrollHeight - pendingScrollRestoreRef.current
      pendingScrollRestoreRef.current = null
    }
  }, [messages])

  useEffect(() => {
    if (hasPendingMessage) {
      thinkingTimeoutRef.current = window.setTimeout(() => setThinkingLong(true), CHAT_THINKING_LONG_DELAY_MS)
    } else {
      if (thinkingTimeoutRef.current) window.clearTimeout(thinkingTimeoutRef.current)
      thinkingTimeoutRef.current = null
      setThinkingLong(false)
    }
    return () => {
      if (thinkingTimeoutRef.current) window.clearTimeout(thinkingTimeoutRef.current)
    }
  }, [hasPendingMessage])

  useEffect(() => {
    const el = chatInputRef.current
    if (!el) return
    el.style.height = 'auto'
    const next = Math.min(Math.max(el.scrollHeight, CHAT_INPUT_MIN_HEIGHT), CHAT_INPUT_MAX_HEIGHT)
    el.style.height = `${next}px`
    el.style.overflowY = el.scrollHeight > CHAT_INPUT_MAX_HEIGHT ? 'auto' : 'hidden'
  }, [inputText])

  function handleMessagesScroll() {
    const container = messagesContainerRef.current
    if (!container) return
    const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight
    const nearBottom = distanceFromBottom < CHAT_NEAR_BOTTOM_THRESHOLD
    isNearBottomRef.current = nearBottom
    if (nearBottom) setShowNewMessagesChip(false)
  }

  function scrollToBottomNow() {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    isNearBottomRef.current = true
    setShowNewMessagesChip(false)
  }

  useEffect(() => {
    if (!sending && shouldRefocusInput) {
      chatInputRef.current?.focus()
      setShouldRefocusInput(false)
    }
  }, [sending, shouldRefocusInput])

  useEffect(() => {
    return () => {
      if (audioPreview?.url) URL.revokeObjectURL(audioPreview.url)
    }
  }, [audioPreview])

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) window.clearInterval(recordingTimerRef.current)
      if (mediaRecorderRef.current?.state === "recording") mediaRecorderRef.current.stop()
      mediaRecorderRef.current?.stream.getTracks().forEach((track) => track.stop())
    }
  }, [])

  // Se o avatar falhar ao carregar (URL quebrada, S3 fora do ar), cai para as
  // iniciais em vez do ícone de imagem quebrada do navegador.
  useEffect(() => {
    setAvatarBroken(false)
  }, [contractedAgent?.avatar_url])

  // Popover de perguntas rápidas (aberto pelo botão perto do input): fecha ao
  // clicar fora, ao apertar Esc, ou quando a conversa volta a ficar vazia
  // (o bloco de sugestões embutido reaparece e o popover fica redundante).
  useEffect(() => {
    if (!isQuickSuggestionsOpen) return
    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node
      if (quickSuggestionsPanelRef.current?.contains(target)) return
      if (quickSuggestionsButtonRef.current?.contains(target)) return
      setIsQuickSuggestionsOpen(false)
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsQuickSuggestionsOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isQuickSuggestionsOpen])

  async function handleCopyMessage(msg: Message) {
    try {
      await navigator.clipboard.writeText(msg.text)
      setCopiedMessageId(msg.id)
      window.setTimeout(() => setCopiedMessageId((current) => (current === msg.id ? null : current)), 1500)
    } catch {
      notify('Não foi possível copiar. Selecione o texto manualmente.')
    }
  }

  async function loadMoreConversations() {
    if (!contractedAgent?.id || loadingMoreConversations || !hasMoreConversations) return
    setLoadingMoreConversations(true)
    try {
      const params = new URLSearchParams({
        agente_contratado_id: contractedAgent.id,
        limit: '30',
        offset: String(conversations.length),
      })
      const data = await apiFetch<ConversaApi[]>(`/api/chat/conversas?${params.toString()}`)
      setConversations((previous) => [
        ...previous,
        ...data.filter((item) => !previous.some((existing) => existing.id === item.id)),
      ])
      setHasMoreConversations(data.length === 30)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Não foi possível carregar mais conversas')
    } finally {
      setLoadingMoreConversations(false)
    }
  }

  async function loadOlderMessages() {
    const oldest = messages[0]?.createdAt
    const oldestId = messages[0]?.id
    if (!activeConversationId || !oldest || !oldestId || loadingMoreMessages || !hasMoreMessages) return
    setLoadingMoreMessages(true)
    const container = messagesContainerRef.current
    pendingScrollRestoreRef.current = container ? container.scrollHeight - container.scrollTop : null
    try {
      const params = new URLSearchParams({
        conversa_id: activeConversationId,
        limit: '50',
        antes_de: oldest,
        antes_de_id: oldestId,
      })
      const data = await apiFetch<MensagemApi[]>(`/api/chat/mensagens?${params.toString()}`)
      const older = data.map(mapMensagemApi)
      setMessages((previous) => [
        ...older.filter((item) => !previous.some((existing) => existing.id === item.id)),
        ...previous,
      ])
      setHasMoreMessages(data.length === 50)
    } catch (err) {
      pendingScrollRestoreRef.current = null
      notify(err instanceof Error ? err.message : 'Não foi possível carregar mensagens anteriores')
    } finally {
      setLoadingMoreMessages(false)
    }
  }

  function rememberConversation(conversation: ConversaApi, addedMessages: number) {
    setActiveConversationId(conversation.id)
    setConversations((previous) => {
      const existing = previous.find((item) => item.id === conversation.id)
      const updated = { ...conversation, total_mensagens: (existing?.total_mensagens || 0) + addedMessages, atualizado_em: new Date().toISOString() }
      return [updated, ...previous.filter((item) => item.id !== conversation.id)]
    })
  }

  function startNewConversation() {
    if (sending || isClearing) return
    setActiveConversationId(null)
    setMessages([])
    setInputText('')
    setLoadingMessages(false)
    window.setTimeout(() => chatInputRef.current?.focus(), 0)
  }

  function selectConversation(id: string) {
    if (sending || id === activeConversationId) return
    setActiveConversationId(id)
  }

  async function sendRecordedAudio() {
    const preview = audioPreview
    if (!preview || !contractedAgent?.id || sending) return
    setSending(true)
    try {
      const body = new FormData()
      body.append("agente_contratado_id", contractedAgent.id)
      body.append("agente_chave", agentKey)
      if (activeConversationId) body.append("conversa_id", activeConversationId)
      body.append("arquivo", preview.blob, "audio.webm")
      const result = await apiFetch<EnviarMensagemResposta>("/api/chat/audio", { method: "POST", body })
      setMessages((prev) => {
        const next: Message[] = [...prev, mapMensagemApi(result.mensagem_usuario)]
        if (result.mensagem_agente) next.push(mapMensagemApi(result.mensagem_agente))
        return next
      })
      rememberConversation(result.conversa, result.mensagem_agente ? 2 : 1)
      setAudioPreview(null)
    } catch (err) { notify(err instanceof Error ? err.message : "Erro ao enviar áudio") }
    finally { setSending(false) }
  }

  function handleFileSelected(file: File | undefined) {
    if (!file) return
    if (!ANEXO_MIME_TO_LABEL[file.type]) {
      notify('Tipo de arquivo não suportado. Envie PDF, TXT, CSV, DOC(X), XLS(X), PNG ou JPG.')
      return
    }
    if (file.size > MAX_ANEXO_BYTES) {
      notify('O arquivo deve ter no máximo 20 MB.')
      return
    }
    setAttachmentPreview({ file, label: getFileExtensionLabel(file.type) })
  }

  function discardAttachmentPreview() {
    setAttachmentPreview(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  async function sendSelectedAttachment() {
    const preview = attachmentPreview
    if (!preview || !contractedAgent?.id || sending) return
    setSending(true)
    try {
      const body = new FormData()
      body.append('agente_contratado_id', contractedAgent.id)
      if (activeConversationId) body.append('conversa_id', activeConversationId)
      body.append('arquivo', preview.file, preview.file.name)
      const result = await apiFetch<EnviarMensagemResposta>('/api/chat/anexos', { method: 'POST', body })
      setMessages((prev) => {
        const next: Message[] = [...prev, mapMensagemApi(result.mensagem_usuario)]
        if (result.mensagem_agente) next.push(mapMensagemApi(result.mensagem_agente))
        return next
      })
      rememberConversation(result.conversa, result.mensagem_agente ? 2 : 1)
      discardAttachmentPreview()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao enviar arquivo')
    } finally {
      setSending(false)
    }
  }

  async function startRecording() {
    if (isRecording || sending || loadingContractedAgent) return
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { notify("Seu navegador não suporta gravação de áudio."); return }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm"
      const recorder = new MediaRecorder(stream, { mimeType })
      audioChunksRef.current = []
      recorder.ondataavailable = (event) => { if (event.data.size) audioChunksRef.current.push(event.data) }
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop())
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" })
        if (blob.size) {
          setAudioPreview({ blob, url: URL.createObjectURL(blob), duration: Math.max(1, recordingSecondsRef.current) })
        }
      }
      recorder.start()
      mediaRecorderRef.current = recorder
      setRecordingSeconds(0)
      recordingSecondsRef.current = 0
      setIsRecording(true)
      recordingTimerRef.current = window.setInterval(() => setRecordingSeconds((value) => {
        if (value >= 119) { window.setTimeout(stopRecording, 0); return 120 }
        recordingSecondsRef.current = value + 1
        return recordingSecondsRef.current
      }), 1000)
    } catch { notify("Não foi possível acessar o microfone. Verifique a permissão do navegador.") }
  }

  function stopRecording() {
    if (mediaRecorderRef.current?.state === "recording") mediaRecorderRef.current.stop()
    if (recordingTimerRef.current) window.clearInterval(recordingTimerRef.current)
    recordingTimerRef.current = null
    setIsRecording(false)
  }

  function discardAudioPreview() {
    setAudioPreview(null)
  }

  function recordAgain() {
    discardAudioPreview()
    void startRecording()
  }

  async function handleSend(messageText?: string) {
    const text = messageText || inputText.trim()
    if (!text || !user?.id || sending) return
    if (loadingContractedAgent) return
    if (!contractedAgent?.id) {
      // Falha de configuração (agente removido, sessão inconsistente etc.),
      // não uma resposta do agente — vira aviso do sistema, não uma "fala" dele.
      notify('Agente não encontrado. Volte em Agentes e selecione novamente.')
      return
    }

    if (!messageText) {
      setInputText('')
      setTimeout(() => chatInputRef.current?.focus(), 0)
    }
    setSending(true)
    const tempId = crypto.randomUUID()
    setMessages((prev) => [
      ...prev,
      { id: tempId, text, sender: 'user', createdAt: new Date().toISOString(), persisted: false },
    ])

    try {
      const result = await apiFetch<EnviarMensagemResposta>('/api/chat/mensagens', {
        method: 'POST',
        body: {
          agente_contratado_id: contractedAgent.id,
          conversa_id: activeConversationId,
          texto: text,
          agente_chave: agentKey,
        },
      })

      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m.id !== tempId)
        const next: Message[] = [...withoutTemp, mapMensagemApi(result.mensagem_usuario)]
        if (result.mensagem_agente) next.push(mapMensagemApi(result.mensagem_agente))
        return next
      })
      rememberConversation(result.conversa, result.mensagem_agente ? 2 : 1)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro ao enviar mensagem'
      // A mensagem nunca chegou a existir no backend: mantém a bolha do
      // usuário e mostra a mesma UI de falha usada para erros persistidos
      // (ícone + "Tentar novamente"), em vez de simular uma fala do agente.
      setMessages((prev) => prev.map((m) => (
        m.id === tempId
          ? { ...m, processingStatus: 'falhou' as const, processingError: message }
          : m
      )))
      if (message.toLowerCase().includes('não autenticado') || message.toLowerCase().includes('token')) {
        setTimeout(() => navigate('/login'), 1500)
      }
    } finally {
      setSending(false)
      setShouldRefocusInput(true)
    }
  }

  /** Reenvia uma mensagem que falhou antes de existir no backend (persisted:false). */
  async function handleResendFailedMessage(msg: Message) {
    if (sending || retryingMessageId) return
    setMessages((prev) => prev.filter((m) => m.id !== msg.id))
    await handleSend(msg.text)
  }

  async function handleRetry(messageId: string) {
    if (sending || retryingMessageId) return
    setRetryingMessageId(messageId)
    setMessages((prev) => prev.map((message) => (
      message.id === messageId
        ? { ...message, processingStatus: 'processando', processingError: null }
        : message
    )))
    try {
      const result = await apiFetch<EnviarMensagemResposta>(
        `/api/chat/mensagens/${encodeURIComponent(messageId)}/retry`,
        { method: 'POST' },
      )
      setMessages((prev) => {
        const updated = prev.map((message) => (
          message.id === messageId ? mapMensagemApi(result.mensagem_usuario) : message
        ))
        if (result.mensagem_agente && !updated.some((message) => message.id === result.mensagem_agente!.id)) {
          updated.push(mapMensagemApi(result.mensagem_agente))
        }
        return updated
      })
      rememberConversation(result.conversa, result.mensagem_agente ? 1 : 0)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Não foi possível tentar novamente')
      if (activeConversationId) {
        const data = await apiFetch<MensagemApi[]>(
          `/api/chat/mensagens?conversa_id=${encodeURIComponent(activeConversationId)}`,
        ).catch(() => null)
        // Mescla por id (como o polling) em vez de substituir o array inteiro:
        // a resposta só traz as últimas 50 mensagens, e sobrescrever tudo
        // descartaria mensagens mais antigas já carregadas via "carregar
        // mensagens anteriores".
        if (data) {
          const recarregadas = data.map(mapMensagemApi)
          setMessages((prev) => {
            const byId = new Map(prev.map((message) => [message.id, message]))
            for (const message of recarregadas) byId.set(message.id, message)
            return Array.from(byId.values()).sort((a, b) => {
              const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0
              const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0
              return timeA !== timeB ? timeA - timeB : a.id.localeCompare(b.id)
            })
          })
        }
      }
    } finally {
      setRetryingMessageId(null)
    }
  }
  function handlePredefinedQuestionClick(question: PredefinedQuestion) {
    setIsQuickSuggestionsOpen(false)
    void handleSend(question.question)
  }

  function openQuestionModal() {
    setNewQuestionLabel('')
    setNewQuestionText('')
    setIsQuestionModalOpen(true)
  }

  function closeQuestionModal() {
    setIsQuestionModalOpen(false)
  }

  function handleAddQuestion() {
    const label = newQuestionLabel.trim()
    const question = newQuestionText.trim()
    if (!label || !question) return
    setPredefinedQuestions((prev) => [
      ...prev,
      { id: crypto.randomUUID(), label, question },
    ])
    closeQuestionModal()
  }

  function handleDeleteQuestion(id: string) {
    setPredefinedQuestions((prev) => prev.filter((q) => q.id !== id))
  }

  function openClearModal(scope: "one" | "all" = "one", conversationId?: string) {
    const targetId = conversationId || activeConversationId
    if (!user?.id || sending || isClearing || (scope === "one" && !targetId)) return
    setDeleteScope(scope)
    setConversationToDeleteId(scope === "one" ? targetId : null)
    setIsClearModalOpen(true)
  }

  function closeClearModal() {
    if (!isClearing) setIsClearModalOpen(false)
  }

  async function handleClear() {
    if (!user?.id || sending || (deleteScope === "one" && !conversationToDeleteId)) return
    setIsClearing(true)
    try {
      if (deleteScope === "all") {
        await apiFetch<void>(`/api/chat/conversas?agente_contratado_id=${encodeURIComponent(contractedAgent!.id)}`, { method: 'DELETE' })
        setConversations([])
        setActiveConversationId(null)
        setMessages([])
      } else {
        const deletedId = conversationToDeleteId!
        await apiFetch<void>(`/api/chat/conversas/${encodeURIComponent(deletedId)}`, { method: 'DELETE' })
        const remaining = conversations.filter((item) => item.id !== deletedId)
        setConversations(remaining)
        if (deletedId === activeConversationId) {
          setActiveConversationId(remaining[0]?.id || null)
          setMessages([])
        }
      }
      if (contractedAgent?.id) localStorage.removeItem(`luxbrain:conversation:${user.id}:${contractedAgent.id}`)
      setInputText('')
      setIsClearModalOpen(false)
      notify(deleteScope === "all" ? 'Todas as conversas foram apagadas.' : 'Conversa apagada.')
    } catch (err) {
      console.error('Erro ao apagar conversa:', err)
      notify('Erro ao apagar a conversa. Tente novamente.')
    } finally {
      setIsClearing(false)
    }
  }

  // Reflete no cabeçalho quando o último envio falhou, em vez de sempre
  // anunciar "online" mesmo com o webhook do agente instável.
  const lastMessage = messages[messages.length - 1]
  const hasRecentFailure = lastMessage?.sender === 'user' && lastMessage.processingStatus === 'falhou'

  // Saudação + cartões de sugestão só fazem sentido numa conversa em branco;
  // com histórico, esse espaço volta inteiro para as mensagens (o popover de
  // sugestões perto do input cobre o mesmo caso de uso sem competir por altura).
  const isConversationEmpty = !loadingMessages && messages.length === 0 && !sending

  useEffect(() => {
    if (isConversationEmpty) setIsQuickSuggestionsOpen(false)
  }, [isConversationEmpty])

  return (
    <main className={`chat-page ${isSidebarOpen ? '' : 'sidebar-hidden'}`}>
      <AppSidebar active="agentes" />

      <section className="chat-content">
        <AppHamburger
          isSidebarOpen={isSidebarOpen}
          onToggle={() => setIsSidebarOpen((p) => !p)}
        />
        <AppPageHeader
          breadcrumb={`Agentes / ${displayAgentName}`}
          title={displayAgentName}
          titleTruncate
        />

        <article className="chat-card">
          <header className="chat-agent-row">
            <span className="chat-agent-avatar" style={{ background: getLevelAvatarColor(contractedAgent?.commercial_level) }} aria-hidden="true">
              {contractedAgent?.avatar_url && !avatarBroken ? (
                <img src={contractedAgent.avatar_url} alt="" onError={() => setAvatarBroken(true)} />
              ) : getAgentInitials(displayAgentName)}
            </span>
            <div className="chat-agent-info">
              <span className="chat-agent-name">{displayAgentName}</span>
              <span className={`chat-agent-status${hasRecentFailure ? ' is-degraded' : ''}`}>
                <span className="chat-agent-dot" aria-hidden="true" />
                {hasRecentFailure ? 'Instabilidade recente — pode demorar para responder' : 'Online e pronto para ajudar'}
              </span>
              <span className="chat-agent-capability">Respostas com base nos dados autorizados da sua empresa</span>
            </div>
          </header>

          <div className="chat-workspace">
            <aside className="chat-history" aria-label="Histórico de conversas">
              <div className="chat-history-header">
                <strong>Conversas</strong>
                <button type="button" className="chat-new-btn" onClick={startNewConversation} disabled={sending}>+ Nova</button>
              </div>
              <div className="chat-history-list">
                {loadingConversations ? (
                  <span className="chat-history-empty">Carregando histórico...</span>
                ) : conversations.length === 0 ? (
                  <span className="chat-history-empty">Nenhuma conversa ainda.</span>
                ) : conversations.map((conversation) => (
                  <div key={conversation.id} className={`chat-history-item ${conversation.id === activeConversationId ? 'is-active' : ''}`}>
                    <button type="button" className="chat-history-select" onClick={() => selectConversation(conversation.id)} disabled={sending} aria-current={conversation.id === activeConversationId ? 'page' : undefined}>
                      <span>{conversation.titulo}</span>
                      <small>{conversation.total_mensagens} {conversation.total_mensagens === 1 ? 'mensagem' : 'mensagens'}</small>
                    </button>
                    <button type="button" className="chat-history-delete" onClick={() => openClearModal('one', conversation.id)} disabled={sending || isClearing} title="Apagar esta conversa" aria-label={`Apagar conversa ${conversation.titulo}`}>×</button>
                  </div>
                ))}
                {!loadingConversations && hasMoreConversations && (
                  <button type="button" className="chat-load-more" onClick={() => void loadMoreConversations()} disabled={loadingMoreConversations}>
                    {loadingMoreConversations ? 'Carregando...' : 'Carregar mais conversas'}
                  </button>
                )}
              </div>
              {conversations.length > 0 && <button type="button" className="chat-delete-all" onClick={() => openClearModal('all')} disabled={sending || isClearing}>Apagar todas</button>}
            </aside>
            <div className="chat-conversation">
              <div className="chat-body">
            {isConversationEmpty && (
              <>
                <p className="chat-greeting">{personalizedGreeting}</p>

                <section className="chat-quick">
                  <h3 className="chat-quick-title">{agent.section1Title}</h3>
                  <div className="chat-quick-grid">
                    {predefinedQuestions.slice(0, 4).map((question, index) => (
                      <button
                        key={question.id}
                        type="button"
                        className={`chat-quick-card chat-quick-card-${index + 1}`}
                        onClick={() => handlePredefinedQuestionClick(question)}
                        disabled={sending}
                        title={question.question}
                      >
                        <span className="chat-quick-label">{question.label}</span>
                        <span className="chat-quick-desc">
                          {agent.actions[index]?.desc || 'Clique para executar'}
                        </span>
                      </button>
                    ))}
                    <button
                      type="button"
                      className="chat-quick-add"
                      onClick={openQuestionModal}
                      title="Adicionar nova pergunta pré-definida"
                    >
                      + Adicionar pergunta
                    </button>
                  </div>

                  {predefinedQuestions.length > 4 && (
                    <div className="chat-quick-extras">
                      {predefinedQuestions.slice(4).map((question) => (
                        <button
                          key={question.id}
                          type="button"
                          className="chat-quick-card chat-quick-extra"
                          onClick={() => handlePredefinedQuestionClick(question)}
                          disabled={sending}
                          title={question.question}
                        >
                          <span className="chat-quick-label">{question.label}</span>
                          <span
                            role="button"
                            tabIndex={0}
                            className="chat-quick-delete"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleDeleteQuestion(question.id)
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault()
                                e.stopPropagation()
                                handleDeleteQuestion(question.id)
                              }
                            }}
                            aria-label="Remover pergunta"
                            title="Remover pergunta"
                          >
                            ×
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                <section className="chat-empty" aria-label="Conversa ainda não iniciada">
                  <span className="chat-empty-icon" aria-hidden="true">✦</span>
                  <div><h3>Comece uma nova análise</h3><p>Escolha uma sugestão acima ou escreva sua pergunta. Quanto mais contexto você fornecer, mais precisa será a resposta.</p></div>
                </section>
              </>
            )}

            {(loadingMessages || messages.length > 0 || sending) && (
              <div className="chat-messages-wrap">
              <div className="chat-messages" ref={messagesContainerRef} onScroll={handleMessagesScroll}>
                {loadingMessages ? (
                  <span className="chat-messages-loading">Carregando mensagens...</span>
                ) : (
                  <>
                    {hasMoreMessages && (
                      <button type="button" className="chat-load-older" onClick={() => void loadOlderMessages()} disabled={loadingMoreMessages}>
                        {loadingMoreMessages ? 'Carregando...' : 'Carregar mensagens anteriores'}
                      </button>
                    )}
                    {messages.map((msg, index) => {
                      const previous = messages[index - 1]
                      const showDateDivider = Boolean(msg.createdAt) && !isSameDay(previous?.createdAt, msg.createdAt)
                      const isCopyableAgentMessage = msg.sender === 'agent' && !getAudioUrl(msg.text) && Boolean(msg.text.trim())
                      return (
                        <Fragment key={msg.id}>
                          {showDateDivider && (
                            <div className="chat-date-divider" role="separator" aria-label={formatDayLabel(msg.createdAt)}>
                              <span>{formatDayLabel(msg.createdAt)}</span>
                            </div>
                          )}
                          <div className={`chat-msg chat-msg-${msg.sender}${getAudioUrl(msg.text) ? ' chat-msg-audio' : ''}${msg.attachment ? ' chat-msg-attachment' : ''}`}>
                            {msg.sender === 'agent' && <span className="chat-msg-author">{displayAgentName}</span>}
                            {msg.attachment ? (
                              <>
                                {/* Anexo do USUÁRIO nunca traz texto além do próprio nome do
                                    arquivo (redundante com o card abaixo) — só a resposta do
                                    AGENTE pode vir com uma mensagem de verdade acompanhando o
                                    anexo (ex.: "Aqui está o gráfico solicitado."), então só
                                    mostra a legenda nesse caso. */}
                                {msg.sender === 'agent' && msg.text.trim() && (
                                  <div className="chat-msg-text chat-msg-markdown chat-attachment-caption">
                                    <ReactMarkdown
                                      remarkPlugins={[remarkGfm]}
                                      components={{
                                        a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
                                      }}
                                    >
                                      {normalizeAgentMarkdown(msg.text)}
                                    </ReactMarkdown>
                                  </div>
                                )}
                                {msg.attachment.type.startsWith('image/') ? (
                                  <a href={msg.attachment.url} target="_blank" rel="noopener noreferrer" className="chat-attachment-image-link" title={msg.attachment.name}>
                                    <img src={msg.attachment.url} alt={msg.attachment.name} className="chat-attachment-image" />
                                  </a>
                                ) : (
                                  <a href={msg.attachment.url} target="_blank" rel="noopener noreferrer" className="chat-attachment-card" title={`Baixar ${msg.attachment.name}`}>
                                    <span className="chat-attachment-icon" aria-hidden="true">{getFileExtensionLabel(msg.attachment.type || msg.attachment.name)}</span>
                                    <span className="chat-attachment-info">
                                      <span className="chat-attachment-name">{msg.attachment.name}</span>
                                      <span className="chat-attachment-meta">{formatFileSize(msg.attachment.size)} · Baixar</span>
                                    </span>
                                  </a>
                                )}
                              </>
                            ) : getAudioUrl(msg.text) ? (
                              <audio className="chat-audio-player" controls preload="metadata" src={getAudioUrl(msg.text) || undefined}>Seu navegador não suporta áudio.</audio>
                            ) : msg.sender === 'agent' ? (
                              <div className="chat-msg-text chat-msg-markdown">
                                <ReactMarkdown
                                  remarkPlugins={[remarkGfm]}
                                  components={{
                                    a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
                                  }}
                                >
                                  {normalizeAgentMarkdown(msg.text)}
                                </ReactMarkdown>
                              </div>
                            ) : <span className="chat-msg-text">{msg.text}</span>}
                            {isCopyableAgentMessage && (
                              <button
                                type="button"
                                className={`chat-msg-copy${copiedMessageId === msg.id ? ' is-copied' : ''}`}
                                onClick={() => void handleCopyMessage(msg)}
                                aria-label={copiedMessageId === msg.id ? 'Resposta copiada' : 'Copiar resposta'}
                                title={copiedMessageId === msg.id ? 'Copiado!' : 'Copiar resposta'}
                              >
                                {copiedMessageId === msg.id ? (
                                  <svg width="14" height="14" viewBox="0 0 20 20" fill="none"><path d="M4 10.5L8 14.5L16 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                                ) : (
                                  <svg width="14" height="14" viewBox="0 0 20 20" fill="none"><rect x="7" y="7" width="10" height="10" rx="2" stroke="currentColor" strokeWidth="1.6" /><path d="M4.5 12.5H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h7.5a1 1 0 0 1 1 1v.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                                )}
                              </button>
                            )}
                            {formatMessageTime(msg.createdAt) && <span className="chat-msg-time">{formatMessageTime(msg.createdAt)}</span>}
                            {msg.sender === 'user' && msg.processingStatus === 'processando' && (
                              <span className="chat-msg-processing" role="status">Processando resposta...</span>
                            )}
                            {msg.sender === 'user' && msg.processingStatus === 'falhou' && (
                              <div className="chat-msg-failure" role="status">
                                <span>{msg.processingError || 'Não foi possível obter a resposta do agente.'}</span>
                                <button
                                  type="button"
                                  onClick={() => void (msg.persisted === false ? handleResendFailedMessage(msg) : handleRetry(msg.id))}
                                  disabled={sending || Boolean(retryingMessageId)}
                                >
                                  {retryingMessageId === msg.id ? 'Tentando...' : 'Tentar novamente'}
                                </button>
                              </div>
                            )}
                          </div>
                        </Fragment>
                      )
                    })}
                    {hasPendingMessage && (
                      <div className="chat-msg chat-msg-agent chat-msg-thinking" aria-live="polite">
                        <span>{thinkingLong ? 'Ainda processando, pode levar até 1 minuto...' : 'Pensando'}</span>
                        <span className="chat-thinking-dots" aria-hidden="true">
                          <span />
                          <span />
                          <span />
                        </span>
                      </div>
                    )}
                    <div ref={messagesEndRef} />
                  </>
                )}
              </div>
              {showNewMessagesChip && (
                <button type="button" className="chat-new-messages-chip" onClick={scrollToBottomNow}>
                  Novas mensagens ↓
                </button>
              )}
              </div>
            )}
          </div>

          <footer className="chat-input-row">
            {!isConversationEmpty && (
              <button
                type="button"
                ref={quickSuggestionsButtonRef}
                className={`chat-suggestions-btn${isQuickSuggestionsOpen ? ' is-active' : ''}`}
                onClick={() => setIsQuickSuggestionsOpen((open) => !open)}
                disabled={sending || loadingContractedAgent}
                title="Perguntas rápidas"
                aria-label="Perguntas rápidas"
                aria-expanded={isQuickSuggestionsOpen}
                aria-haspopup="menu"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                  <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.4 10.94c.5.36.9.86.9 1.46V16h5v-.6c0-.6.4-1.1.9-1.46A6 6 0 0 0 12 3Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            )}
            {isQuickSuggestionsOpen && (
              <div className="chat-quick-popover" ref={quickSuggestionsPanelRef} role="menu" aria-label="Perguntas rápidas">
                <div className="chat-quick-popover-header">
                  <strong>{agent.section1Title}</strong>
                  <button type="button" className="chat-quick-popover-close" onClick={() => setIsQuickSuggestionsOpen(false)} aria-label="Fechar">×</button>
                </div>
                {predefinedQuestions.length === 0 ? (
                  <p className="chat-quick-popover-empty">Nenhuma pergunta rápida cadastrada ainda.</p>
                ) : (
                  <ul className="chat-quick-popover-list">
                    {predefinedQuestions.map((question) => (
                      <li key={question.id}>
                        <button
                          type="button"
                          onClick={() => handlePredefinedQuestionClick(question)}
                          disabled={sending}
                          title={question.question}
                        >
                          {question.label}
                        </button>
                        <span
                          role="button"
                          tabIndex={0}
                          className="chat-quick-delete"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleDeleteQuestion(question.id)
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              e.stopPropagation()
                              handleDeleteQuestion(question.id)
                            }
                          }}
                          aria-label="Remover pergunta"
                          title="Remover pergunta"
                        >
                          ×
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  className="chat-quick-popover-add"
                  onClick={() => {
                    setIsQuickSuggestionsOpen(false)
                    openQuestionModal()
                  }}
                >
                  + Adicionar pergunta
                </button>
              </div>
            )}
            {audioPreview && (
              <div className="chat-audio-preview" aria-label="Pré-visualização do áudio gravado">
                <div className="chat-audio-preview-info">
                  <span className="chat-audio-preview-icon" aria-hidden="true">♪</span>
                  <div>
                    <strong>Áudio pronto para enviar</strong>
                    <span>{String(Math.floor(audioPreview.duration / 60)).padStart(2, "0")}:{String(audioPreview.duration % 60).padStart(2, "0")}</span>
                  </div>
                </div>
                <audio className="chat-audio-preview-player" controls preload="metadata" src={audioPreview.url}>Seu navegador não suporta áudio.</audio>
                <div className="chat-audio-preview-actions">
                  <button type="button" className="chat-preview-btn chat-preview-btn-cancel" onClick={discardAudioPreview} disabled={sending}>Cancelar</button>
                  <button type="button" className="chat-preview-btn chat-preview-btn-again" onClick={recordAgain} disabled={sending}>Gravar novamente</button>
                  <button type="button" className="chat-preview-btn chat-preview-btn-send" onClick={() => void sendRecordedAudio()} disabled={sending}>{sending ? "Enviando..." : "Enviar"}</button>
                </div>
              </div>
            )}
            {attachmentPreview && (
              <div className="chat-audio-preview" aria-label="Pré-visualização do arquivo selecionado">
                <div className="chat-audio-preview-info">
                  <span className="chat-audio-preview-icon chat-attachment-preview-icon" aria-hidden="true">{attachmentPreview.label}</span>
                  <div>
                    <strong>{attachmentPreview.file.name}</strong>
                    <span>{formatFileSize(attachmentPreview.file.size)}</span>
                  </div>
                </div>
                <div className="chat-audio-preview-actions">
                  <button type="button" className="chat-preview-btn chat-preview-btn-cancel" onClick={discardAttachmentPreview} disabled={sending}>Cancelar</button>
                  <button type="button" className="chat-preview-btn chat-preview-btn-send" onClick={() => void sendSelectedAttachment()} disabled={sending}>{sending ? "Enviando..." : "Enviar"}</button>
                </div>
              </div>
            )}
            <textarea
              ref={chatInputRef}
              className="chat-input"
              placeholder={
                loadingContractedAgent
                  ? 'Carregando agente...'
                  : sending
                    ? 'Processando...'
                    : 'Escreva sua pergunta ou descreva o que deseja analisar...'
              }
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || (e.nativeEvent as KeyboardEvent).isComposing) return
                if (e.shiftKey) return
                e.preventDefault()
                handleSend()
              }}
              disabled={sending || loadingContractedAgent || isRecording || Boolean(audioPreview) || Boolean(attachmentPreview)}
              rows={1}
            />
            {isRecording && <span className="chat-recording-status"><i /> Gravando {String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:{String(recordingSeconds % 60).padStart(2, '0')}</span>}
            <input
              ref={fileInputRef}
              type="file"
              accept={ANEXO_ACCEPT}
              hidden
              onChange={(e) => {
                handleFileSelected(e.target.files?.[0])
                e.target.value = ''
              }}
            />
            <button
              type="button"
              className="chat-audio-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={sending || loadingContractedAgent || isRecording || Boolean(audioPreview) || Boolean(attachmentPreview)}
              title="Anexar arquivo (PDF, TXT, planilha, imagem)"
              aria-label="Anexar arquivo"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M16.5 6.5L8.379 14.621a3 3 0 1 0 4.243 4.243l8.243-8.243a5 5 0 1 0-7.071-7.07L5.379 12.036a7 7 0 1 0 9.9 9.9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </button>
            <button type="button" className={isRecording ? 'chat-audio-btn is-recording' : 'chat-audio-btn'} onClick={isRecording ? stopRecording : () => void startRecording()} disabled={sending || loadingContractedAgent || Boolean(audioPreview) || Boolean(attachmentPreview)} title={isRecording ? 'Parar gravação' : 'Gravar áudio'} aria-label={isRecording ? 'Parar gravação' : 'Gravar áudio'}>
              {isRecording ? <span className="chat-stop-icon" /> : <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><rect x="9" y="3" width="6" height="11" rx="3" stroke="currentColor" strokeWidth="2"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>}
            </button>
            <button
              type="button"
              className="chat-clear-btn"
              onClick={() => openClearModal()}
              disabled={sending || loadingContractedAgent || isClearing || !activeConversationId}
              title="Limpar conversa"
              aria-label="Limpar conversa"
            >
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                <path
                  d="M15 5L5 15M5 5L15 15"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              type="button"
              className="chat-send-btn"
              onClick={() => handleSend()}
              disabled={sending || loadingContractedAgent || isRecording || Boolean(audioPreview) || Boolean(attachmentPreview)}
              aria-label="Enviar mensagem"
            >
              <svg width="22" height="22" viewBox="0 0 26 26" fill="none">
                <path
                  d="M3.25 21.6667V4.33337L23.8333 13L3.25 21.6667ZM5.41667 18.4167L18.2542 13L5.41667 7.58337V11.375L11.9167 13L5.41667 14.625V18.4167Z"
                  fill="currentColor"
                  fillOpacity="0.9"
                />
              </svg>
            </button>
              </footer>
            </div>
          </div>
        </article>

        {isQuestionModalOpen && (
          <div className="chat-modal-overlay" onClick={closeQuestionModal}>
            <div ref={questionDialogRef} className="chat-modal-card" role="dialog" aria-modal="true" aria-labelledby="chat-question-modal-title" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
              <button className="chat-modal-close" type="button" onClick={closeQuestionModal} aria-label="Fechar">
                ×
              </button>
              <h3 className="chat-modal-title" id="chat-question-modal-title">Adicionar Pergunta Pré-definida</h3>
              <div className="chat-modal-form">
                <div className="chat-form-field">
                  <label className="chat-form-label">Título da Pergunta</label>
                  <input
                    data-autofocus
                    type="text"
                    className="chat-form-input"
                    value={newQuestionLabel}
                    onChange={(e) => setNewQuestionLabel(e.target.value)}
                    placeholder="Ex: Consultar produtos com margem baixa"
                    maxLength={50}
                  />
                </div>
                <div className="chat-form-field">
                  <label className="chat-form-label">Pergunta Completa</label>
                  <textarea
                    className="chat-form-textarea"
                    value={newQuestionText}
                    onChange={(e) => setNewQuestionText(e.target.value)}
                    placeholder="Digite a pergunta completa que será enviada ao agente..."
                    rows={4}
                  />
                </div>
                <div className="chat-modal-actions">
                  <button className="chat-modal-btn chat-modal-btn-cancel" onClick={closeQuestionModal}>
                    Cancelar
                  </button>
                  <button
                    className="chat-modal-btn chat-modal-btn-save"
                    onClick={handleAddQuestion}
                    disabled={!newQuestionLabel.trim() || !newQuestionText.trim()}
                  >
                    Adicionar
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
        {isClearModalOpen && (
          <div className="chat-modal-overlay" onClick={closeClearModal}>
            <div ref={clearDialogRef} className="chat-modal-card chat-clear-modal" role="alertdialog" aria-modal="true" aria-labelledby="chat-clear-modal-title" aria-describedby="chat-clear-modal-description" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
              <span className="chat-clear-modal-icon" aria-hidden="true">!</span>
              <h3 className="chat-modal-title" id="chat-clear-modal-title">{deleteScope === "all" ? "Apagar todas as conversas?" : "Apagar conversa?"}</h3>
              <p className="chat-clear-modal-description" id="chat-clear-modal-description">{deleteScope === "all" ? "Todo o histórico deste agente será apagado permanentemente." : "Todas as mensagens desta conversa serão apagadas permanentemente."} Esta ação não poderá ser desfeita.</p>
              <div className="chat-modal-actions">
                <button type="button" className="chat-modal-btn chat-modal-btn-cancel" onClick={closeClearModal} disabled={isClearing}>Cancelar</button>
                <button type="button" className="chat-modal-btn chat-modal-btn-danger" onClick={() => void handleClear()} disabled={isClearing} data-autofocus>{isClearing ? "Apagando..." : deleteScope === "all" ? "Apagar todas" : "Apagar conversa"}</button>
              </div>
            </div>
          </div>
        )}
      </section>
    </main>
  )
}
