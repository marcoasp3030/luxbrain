import { useState, useEffect, useRef } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { getAgentReply } from '../lib/ai-service'
import AppSidebar from '../components/AppSidebar'
import AppHamburger from '../components/AppHamburger'
import AppPageHeader from '../components/AppPageHeader'
import './AgenteChat.css'

const AGENT_AVATAR =
  'https://api.builder.io/api/v1/image/assets/TEMP/393c2dd7df3171bde24a81768101aec86bdb3725?width=148'

interface PredefinedQuestion {
  id: string
  label: string
  question: string
}

type DefaultPredefinedQuestion = Omit<PredefinedQuestion, 'id'>

const COST_PREDEFINED_QUESTIONS: DefaultPredefinedQuestion[] = [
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

interface Message {
  id: string
  text: string
  sender: 'user' | 'agent'
}

interface ContractedAgent {
  id: string
  agent_name: string
  webhook_url: string
}

interface AgenteChatLocationState {
  contractedAgentId?: string
}

function toAgentSlug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function getDefaultPredefinedQuestions(agentSlug: string, agentName?: string): DefaultPredefinedQuestion[] {
  const normalizedName = (agentName || '').toLowerCase()
  const isCostAgent =
    agentSlug === 'especialista-custos-precos' ||
    normalizedName.includes('custo') ||
    normalizedName.includes('preco') ||
    normalizedName.includes('preço')

  // Evita compartilhar perguntas de custos em outros agentes.
  if (!isCostAgent) return []

  return COST_PREDEFINED_QUESTIONS
}

export default function AgenteChat() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { nome } = useParams<{ nome: string }>()
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  const [inputText, setInputText] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [loadingMessages, setLoadingMessages] = useState(true)
  const [sending, setSending] = useState(false)
  const [contractedAgent, setContractedAgent] = useState<ContractedAgent | null>(null)
  const [loadingContractedAgent, setLoadingContractedAgent] = useState(true)
  const [predefinedQuestions, setPredefinedQuestions] = useState<PredefinedQuestion[]>([])
  const [isQuestionModalOpen, setIsQuestionModalOpen] = useState(false)
  const [newQuestionLabel, setNewQuestionLabel] = useState('')
  const [newQuestionText, setNewQuestionText] = useState('')
  const [shouldRefocusInput, setShouldRefocusInput] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const chatInputRef = useRef<HTMLTextAreaElement>(null)

  const agentKey = (nome?.trim() || 'especialista-custos-precos').toLowerCase()
  const agent = AGENTS[agentKey] ?? DEFAULT_AGENT_PROFILE
  const routeAgentSlug = (nome?.trim() || '').toLowerCase()
  const locationState = (location.state as AgenteChatLocationState | null) ?? null
  const contractedAgentIdFromState = locationState?.contractedAgentId?.trim() || null
  const contractedAgentIdFromSession = sessionStorage.getItem('selected_contracted_agent_id')?.trim() || null
  const displayAgentName = contractedAgent?.agent_name?.trim() || agent.name
  const userName = user?.name?.trim() || 'Usuário'
  const personalizedGreeting = agent.greeting.replace('{userName}', userName)

  // Carregar perguntas pré-definidas do banco (escopo: usuário + agente contratado)
  useEffect(() => {
    let cancelled = false

    async function loadPredefinedQuestions() {
      if (!user?.id || !contractedAgent?.id) {
        setPredefinedQuestions([])
        return
      }

      const { data, error } = await supabase
        .from('agent_predefined_questions')
        .select('id, label, question')
        .eq('user_id', user.id)
        .eq('contracted_agent_id', contractedAgent.id)
        .order('created_at', { ascending: true })

      if (cancelled) return

      if (error) {
        console.error('Erro ao carregar perguntas pré-definidas:', error)
        setPredefinedQuestions([])
        return
      }

      const rows = (data ?? []) as Array<{ id: string; label: string; question: string }>
      if (rows.length > 0) {
        setPredefinedQuestions(
          rows.map((row) => ({
            id: String(row.id ?? crypto.randomUUID()),
            label: String(row.label ?? ''),
            question: String(row.question ?? ''),
          })),
        )
        return
      }

      const defaults = getDefaultPredefinedQuestions(routeAgentSlug, contractedAgent.agent_name)
      if (defaults.length === 0) {
        setPredefinedQuestions([])
        return
      }

      const payload = defaults.map((item) => ({
        user_id: user.id,
        contracted_agent_id: contractedAgent.id,
        label: item.label,
        question: item.question,
      }))
      const { data: inserted, error: insertError } = await supabase
        .from('agent_predefined_questions')
        .insert(payload)
        .select('id, label, question')

      if (cancelled) return

      if (insertError) {
        console.error('Erro ao inicializar perguntas padrão:', insertError)
        const { data: fallbackRows } = await supabase
          .from('agent_predefined_questions')
          .select('id, label, question')
          .eq('user_id', user.id)
          .eq('contracted_agent_id', contractedAgent.id)
          .order('created_at', { ascending: true })

        if (cancelled) return
        setPredefinedQuestions(
          ((fallbackRows ?? []) as Array<{ id: string; label: string; question: string }>).map((row) => ({
            id: String(row.id ?? crypto.randomUUID()),
            label: String(row.label ?? ''),
            question: String(row.question ?? ''),
          })),
        )
        return
      }

      const insertedRows = (inserted ?? []) as Array<{ id: string; label: string; question: string }>
      setPredefinedQuestions(
        insertedRows.map((row) => ({
          id: String(row.id ?? crypto.randomUUID()),
          label: String(row.label ?? ''),
          question: String(row.question ?? ''),
        })),
      )
    }

    void loadPredefinedQuestions()

    return () => {
      cancelled = true
    }
  }, [user?.id, contractedAgent?.id, contractedAgent?.agent_name, routeAgentSlug])

  useEffect(() => {
    let cancelled = false

    async function loadContractedAgent() {
      setLoadingContractedAgent(true)
      if (contractedAgentIdFromState) {
        sessionStorage.setItem('selected_contracted_agent_id', contractedAgentIdFromState)
      }

      let data: { id: string; agent_name: string; webhook_url: string } | null = null
      let error: { message: string } | null = null

      if (contractedAgentIdFromState) {
        const result = await supabase
          .from('contracted_agents')
          .select('id, agent_name, webhook_url')
          .eq('id', contractedAgentIdFromState)
          .maybeSingle()
        data = result.data
        error = result.error
      } else if (routeAgentSlug) {
        const result = await supabase
          .from('contracted_agents')
          .select('id, agent_name, webhook_url')
          .order('created_at', { ascending: true })
        if (result.error) {
          error = result.error
        } else {
          const agents = (result.data ?? []) as Array<{ id: string; agent_name: string; webhook_url: string }>
          data = agents.find((item) => toAgentSlug(item.agent_name) === routeAgentSlug) ?? null
        }
      } else if (contractedAgentIdFromSession) {
        const result = await supabase
          .from('contracted_agents')
          .select('id, agent_name, webhook_url')
          .eq('id', contractedAgentIdFromSession)
          .maybeSingle()
        data = result.data
        error = result.error
      } else {
        const result = await supabase
          .from('contracted_agents')
          .select('id, agent_name, webhook_url')
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle()
        data = result.data
        error = result.error
      }

      if (cancelled) return

      if (error || !data) {
        setContractedAgent(null)
        setLoadingContractedAgent(false)
        return
      }

      setContractedAgent({
        id: String(data.id ?? ''),
        agent_name: String(data.agent_name ?? ''),
        webhook_url: String(data.webhook_url ?? ''),
      })
      sessionStorage.setItem('selected_contracted_agent_id', String(data.id ?? ''))
      setLoadingContractedAgent(false)
    }

    void loadContractedAgent()

    return () => {
      cancelled = true
    }
  }, [contractedAgentIdFromState, contractedAgentIdFromSession, routeAgentSlug])

  useEffect(() => {
    if (!user?.id) return
    async function loadMessages() {
      const { data, error } = await supabase
        .from('chat_messages')
        .select('id, text, sender')
        .eq('user_id', user!.id)
        .eq('agent_id', agentKey)
        .order('created_at', { ascending: true })
      if (!error && data) {
        setMessages(data.map((m) => ({ id: m.id, text: m.text, sender: m.sender as 'user' | 'agent' })))
      }
      setLoadingMessages(false)
    }
    loadMessages()
  }, [user?.id, agentKey])

  // Scroll automático quando novas mensagens são adicionadas ou quando o carregamento termina
  useEffect(() => {
    if (!loadingMessages && messagesEndRef.current) {
      // Pequeno delay para garantir que o DOM foi atualizado
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
      }, 100)
    }
  }, [messages, loadingMessages, sending])

  useEffect(() => {
    if (!sending && shouldRefocusInput) {
      chatInputRef.current?.focus()
      setShouldRefocusInput(false)
    }
  }, [sending, shouldRefocusInput])

  async function handleSend(messageText?: string) {
    const text = messageText || inputText.trim()
    if (!text || !user?.id || sending) return
    if (loadingContractedAgent) return

    const webhookUrl = contractedAgent?.webhook_url?.trim()
    if (!webhookUrl) {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          sender: 'agent',
          text: 'Webhook do agente não encontrado. Verifique o cadastro em contracted_agents.',
        },
      ])
      return
    }
    
    // Verificar e renovar sessão se necessário
    let { data: { session } } = await supabase.auth.getSession()
    if (!session) {
      // Tentar renovar a sessão
      const { data: refreshData } = await supabase.auth.refreshSession()
      if (refreshData.session) {
        session = refreshData.session
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            sender: 'agent',
            text: 'Sessão expirada. Por favor, faça login novamente.',
          },
        ])
        // Redirecionar para login após um breve delay
        setTimeout(() => navigate('/login'), 2000)
        return
      }
    }
    
    if (!messageText) {
      setInputText('')
      // Focar o input imediatamente após limpar
      setTimeout(() => {
        chatInputRef.current?.focus()
      }, 0)
    }
    setSending(true)
    const tempId = crypto.randomUUID()
    setMessages((prev) => [...prev, { id: tempId, text, sender: 'user' }])
    const { error: saveUserError } = await supabase.from('chat_messages').insert({
      user_id: user.id,
      agent_id: agentKey,
      text,
      sender: 'user',
    })
    if (saveUserError) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId))
      console.error('Erro ao salvar mensagem:', saveUserError)
      setSending(false)
      // Focar o input mesmo em caso de erro
      setTimeout(() => {
        chatInputRef.current?.focus()
      }, 0)
      return
    }

    const { answer, error: aiError } = await getAgentReply({
      message: text,
      webhookUrl,
      accessToken: session?.access_token,
    })

    if (aiError || !answer) {
      const errorMessage = aiError
        ? aiError
        : 'Não consegui processar a resposta agora. Tente novamente em alguns segundos.'
      
      // Se o erro menciona logout/login, oferecer ação rápida
      const needsReauth = aiError?.toLowerCase().includes('logout') || 
                          aiError?.toLowerCase().includes('login') ||
                          aiError?.toLowerCase().includes('sessão expirada')
      
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          sender: 'agent',
          text: errorMessage,
        },
      ])
      
      console.error('Erro ao obter resposta do agente:', aiError)
      
      // Se precisar reautenticar, redirecionar após um delay
      if (needsReauth) {
        setTimeout(() => {
          if (window.confirm('Sua sessão expirou. Deseja fazer login novamente?')) {
            navigate('/login')
          }
        }, 2000)
      }
      
      setSending(false)
      // Focar o input após erro
      setTimeout(() => {
        chatInputRef.current?.focus()
      }, 0)
      return
    }

    const agentMessage: Message = {
      id: crypto.randomUUID(),
      text: answer,
      sender: 'agent',
    }
    setMessages((prev) => [...prev, agentMessage])

    const { error: saveAgentError } = await supabase.from('chat_messages').insert({
      user_id: user.id,
      agent_id: agentKey,
      text: answer,
      sender: 'agent',
    })

    if (saveAgentError) {
      console.error('Erro ao salvar resposta do agente:', saveAgentError)
    }

    setSending(false)
    // Focar o input após receber a resposta do agente
    setTimeout(() => {
      chatInputRef.current?.focus()
    }, 100)
  }

  function handlePredefinedQuestionClick(question: PredefinedQuestion) {
    handleSend(question.question)
  }

  function handleAddQuestion() {
    if (!newQuestionLabel.trim() || !newQuestionText.trim()) return

    if (!user?.id) {
      alert('Sessão inválida. Faça login novamente para salvar a pergunta.')
      return
    }
    if (!contractedAgent?.id) {
      alert('Agente não encontrado. Reabra o chat do agente e tente novamente.')
      return
    }

    void (async () => {
      const { data, error } = await supabase
        .from('agent_predefined_questions')
        .insert({
          user_id: user.id,
          contracted_agent_id: contractedAgent.id,
          label: newQuestionLabel.trim(),
          question: newQuestionText.trim(),
        })
        .select('id, label, question')
        .maybeSingle()

      if (error || !data) {
        console.error('Erro ao adicionar pergunta pré-definida:', error)
        alert(`Não foi possível adicionar a pergunta: ${error?.message ?? 'erro desconhecido'}`)
        return
      }

      const newQuestion: PredefinedQuestion = {
        id: String(data.id ?? crypto.randomUUID()),
        label: String(data.label ?? newQuestionLabel.trim()),
        question: String(data.question ?? newQuestionText.trim()),
      }

      setPredefinedQuestions((prev) => [...prev, newQuestion])
      setNewQuestionLabel('')
      setNewQuestionText('')
      setIsQuestionModalOpen(false)
    })()
  }

  function handleDeleteQuestion(questionId: string) {
    if (!user?.id || !contractedAgent?.id) {
      alert('Não foi possível remover a pergunta nesta sessão.')
      return
    }

    void (async () => {
      const { error } = await supabase
        .from('agent_predefined_questions')
        .delete()
        .eq('id', questionId)
        .eq('user_id', user.id)
        .eq('contracted_agent_id', contractedAgent.id)

      if (error) {
        console.error('Erro ao remover pergunta pré-definida:', error)
        alert(`Não foi possível remover a pergunta: ${error.message}`)
        return
      }

      setPredefinedQuestions((prev) => prev.filter((q) => q.id !== questionId))
    })()
  }

  function openQuestionModal() {
    setNewQuestionLabel('')
    setNewQuestionText('')
    setIsQuestionModalOpen(true)
  }

  function closeQuestionModal() {
    setIsQuestionModalOpen(false)
    setNewQuestionLabel('')
    setNewQuestionText('')
  }

  async function handleClear() {
    if (!user?.id) {
      setInputText('')
      setMessages([])
      return
    }

    try {
      // Deletar mensagens do banco de dados primeiro
      const { error } = await supabase
        .from('chat_messages')
        .delete()
        .eq('user_id', user.id)
        .eq('agent_id', agentKey)

      if (error) {
        console.error('Erro ao limpar mensagens:', error)
        alert('Erro ao limpar mensagens. Tente novamente.')
        return
      }

      // Limpar estado local apenas após sucesso na deleção
      setInputText('')
      setMessages([])
    } catch (err) {
      console.error('Erro ao limpar mensagens:', err)
      alert('Erro ao limpar mensagens. Tente novamente.')
    }
  }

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
            <img src={AGENT_AVATAR} alt={displayAgentName} className="chat-agent-avatar" />
            <div className="chat-agent-info">
              <span className="chat-agent-name">{displayAgentName}</span>
              <span className="chat-agent-status">
                <span className="chat-agent-dot" aria-hidden="true" />
                Online
              </span>
            </div>
          </header>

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

          {(loadingMessages || messages.length > 0 || sending) && (
            <div className="chat-messages">
              {loadingMessages ? (
                <span className="chat-messages-loading">Carregando mensagens...</span>
              ) : (
                <>
                  {messages.map((msg) => (
                    <div key={msg.id} className={`chat-msg chat-msg-${msg.sender}`}>
                      {msg.text}
                    </div>
                  ))}
                  {sending && (
                    <div className="chat-msg chat-msg-agent chat-msg-thinking" aria-live="polite">
                      <span>Pensando</span>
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
          )}

          <footer className="chat-input-row">
            <textarea
              ref={chatInputRef}
              className="chat-input"
              placeholder={
                loadingContractedAgent
                  ? 'Carregando webhook do agente...'
                  : sending
                    ? 'Processando...'
                    : 'Digite sua mensagem....'
              }
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || (e.nativeEvent as KeyboardEvent).isComposing) return
                if (e.shiftKey) return
                e.preventDefault()
                handleSend()
              }}
              disabled={sending || loadingContractedAgent}
              rows={1}
            />
            <button
              type="button"
              className="chat-clear-btn"
              onClick={handleClear}
              disabled={sending || loadingContractedAgent}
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
              disabled={sending || loadingContractedAgent}
              aria-label="Enviar mensagem"
            >
              <svg width="22" height="22" viewBox="0 0 26 26" fill="none">
                <path
                  d="M3.25 21.6667V4.33337L23.8333 13L3.25 21.6667ZM5.41667 18.4167L18.2542 13L5.41667 7.58337V11.375L11.9167 13L5.41667 14.625V18.4167Z"
                  fill="#160436"
                  fillOpacity="0.9"
                />
              </svg>
            </button>
          </footer>
        </article>

        {isQuestionModalOpen && (
          <div className="chat-modal-overlay" onClick={closeQuestionModal}>
            <div className="chat-modal-card" onClick={(e) => e.stopPropagation()}>
              <button className="chat-modal-close" type="button" onClick={closeQuestionModal} aria-label="Fechar">
                ×
              </button>
              <h3 className="chat-modal-title">Adicionar Pergunta Pré-definida</h3>
              <div className="chat-modal-form">
                <div className="chat-form-field">
                  <label className="chat-form-label">Título da Pergunta</label>
                  <input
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
      </section>
    </main>
  )
}
