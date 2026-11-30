import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { apiFetch, ApiErro } from '../lib/api'
import AppSidebar from '../components/AppSidebar'
import AppHamburger from '../components/AppHamburger'
import AppPageHeader from '../components/AppPageHeader'
import { useResponsiveSidebar } from '../components/pageChrome'
import { BotaoReverAbertura } from '../components/homologacao/ExperienciaHomologacao'
import './Dashboard.css'

const CORES_USO = [
  'var(--purple-500)',
  'var(--gold-700)',
  'var(--success)',
  'var(--info)',
  'var(--purple-300)',
]

type WeekdayPoint = { day: string; realizadas: number; geradas: number }
type Segment = { id: string; name: string; percent: number; color: string; agentId?: string | null; total?: number }

type DashboardKpis = {
  status_api: string
  banco_conectado: boolean
  agentes_ativos: number
  agentes_catalogo: number
  mensagens_hoje: number
  mensagens_7_dias: number
  conversas_total: number
  conversas_ativas_7_dias: number
  solicitacoes_7_dias: number
  respostas_sucesso_7_dias: number
  mensagens_falhas_7_dias: number
  mensagens_processando: number
  taxa_sucesso_7_dias: number | null
  tempo_medio_resposta_ms: number | null
  investimento_mensal: number
  serie_semana: Array<{
    dia: string
    mensagens_usuario: number
    mensagens_agente: number
  }>
  uso_por_agente: Array<{
    agente_id: string | null
    nome: string
    percentual: number
    total_mensagens: number
  }>
  atividades_recentes: Array<{
    id: string
    texto: string
    tempo_relativo: string
    remetente: string
  }>
  pontos_atencao: string[]
}

function getInitials(value: string): string {
  const words = value.trim().split(' ').filter(Boolean)
  if (words.length === 0) return 'AI'
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase()
  return (words[0]!.charAt(0) + words[words.length - 1]!.charAt(0)).toUpperCase()
}

function toAgentSlug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(value)
}

function formatDuration(value: number | null | undefined): string {
  if (value == null) return 'Sem dados'
  if (value < 1000) return `${value} ms`
  return `${(value / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s`
}

function BarChart({ data }: { data: WeekdayPoint[] }) {
  const width = data.length > 7 ? 1240 : 720
  const height = 260
  const padding = { top: 18, right: 12, bottom: 32, left: 36 }
  const innerW = width - padding.left - padding.right
  const innerH = height - padding.top - padding.bottom
  const rawMax = Math.max(5, ...data.flatMap((item) => [item.realizadas, item.geradas]))
  const max = Math.ceil(rawMax / 5) * 5 || 5
  const ticks = Array.from({ length: 6 }, (_, index) => Math.round((max / 5) * index))
  const groupW = innerW / Math.max(data.length, 1)
  const barW = 14
  const barGap = 4
  const [hovered, setHovered] = useState<number | null>(null)

  const tooltipW = 168
  const tooltipH = 66

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="dash-bar-chart" role="img" aria-label="Mensagens processadas por dia">
      {ticks.map((tick) => {
        const y = padding.top + innerH - (tick / max) * innerH
        return (
          <g key={tick}>
            <line x1={padding.left} x2={padding.left + innerW} y1={y} y2={y} stroke="var(--base-200)" strokeDasharray="3 4" />
            <text x={padding.left - 10} y={y + 4} textAnchor="end" fontSize="13" fill="var(--ink-500)">{tick}</text>
          </g>
        )
      })}
      {data.map((item, index) => {
        const center = padding.left + index * groupW + groupW / 2
        const baseY = padding.top + innerH
        const realizadasH = (item.realizadas / max) * innerH
        const geradasH = (item.geradas / max) * innerH
        const isHovered = hovered === index
        const isDimmed = hovered !== null && !isHovered
        return (
          <g
            key={`${item.day}-${index}`}
            className={`dash-bar-group${isHovered ? ' is-hovered' : ''}${isDimmed ? ' is-dimmed' : ''}`}
            tabIndex={0}
            role="button"
            aria-label={`${item.day}: ${item.realizadas} respostas do agente, ${item.geradas} mensagens do usuário`}
            onMouseEnter={() => setHovered(index)}
            onMouseLeave={() => setHovered((current) => (current === index ? null : current))}
            onFocus={() => setHovered(index)}
            onBlur={() => setHovered((current) => (current === index ? null : current))}
          >
            <rect x={padding.left + index * groupW} y={padding.top} width={groupW} height={innerH} fill="transparent" />
            <rect x={center - barW - barGap / 2} y={baseY - realizadasH} width={barW} height={realizadasH} rx={3} fill="var(--purple-500)" />
            <rect x={center + barGap / 2} y={baseY - geradasH} width={barW} height={geradasH} rx={3} fill="var(--success)" />
            <text x={center} y={baseY + 18} textAnchor="middle" fontSize="13" fill="var(--ink-500)">{item.day}</text>
          </g>
        )
      })}
      {hovered !== null && data[hovered] && (() => {
        const item = data[hovered]!
        const center = padding.left + hovered * groupW + groupW / 2
        const tallestH = Math.max((item.realizadas / max) * innerH, (item.geradas / max) * innerH)
        const baseY = padding.top + innerH
        let tx = center - tooltipW / 2
        tx = Math.max(padding.left, Math.min(tx, width - padding.right - tooltipW))
        let ty = baseY - tallestH - tooltipH - 12
        ty = Math.max(2, ty)
        return (
          <foreignObject x={tx} y={ty} width={tooltipW} height={tooltipH} className="dash-chart-tooltip-layer">
            <div className="dash-chart-tooltip">
              <strong>{item.day}</strong>
              <span><span className="legend-dot is-purple" />Agente: {item.realizadas}</span>
              <span><span className="legend-dot is-green" />Usuário: {item.geradas}</span>
            </div>
          </foreignObject>
        )
      })()}
    </svg>
  )
}

function Donut({ segments, hoveredId, onHover }: { segments: Segment[]; hoveredId?: string | null; onHover?: (id: string | null) => void }) {
  const size = 140
  const stroke = 22
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const total = segments.reduce((sum, item) => sum + item.percent, 0) || 1
  let offset = 0
  const hoveredSegment = segments.find((item) => item.id === hoveredId) ?? null

  return (
    <div className="dash-donut-hoverzone">
      <svg viewBox={`0 0 ${size} ${size}`} className="dash-donut" role="img" aria-label="Distribuição percentual">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--purple-50)" strokeWidth={stroke} />
        {segments.map((segment) => {
          const length = (segment.percent / total) * circumference
          const dashOffset = -((offset / total) * circumference)
          offset += segment.percent
          const isHovered = hoveredId === segment.id
          const isDimmed = Boolean(hoveredId) && !isHovered
          return (
            <circle
              key={segment.id}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={segment.color}
              strokeWidth={isHovered ? stroke + 4 : stroke}
              strokeOpacity={isDimmed ? 0.35 : 1}
              strokeDasharray={`${length} ${circumference - length}`}
              strokeDashoffset={dashOffset}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
              className="dash-donut-arc"
              onMouseEnter={() => onHover?.(segment.id)}
              onMouseLeave={() => onHover?.(null)}
            />
          )
        })}
      </svg>
      {hoveredSegment && (
        <div className="dash-chart-tooltip dash-donut-tooltip">
          <strong>{hoveredSegment.name}</strong>
          <span>{hoveredSegment.percent}% do período{hoveredSegment.total != null ? ` · ${hoveredSegment.total} msgs` : ''}</span>
        </div>
      )}
    </div>
  )
}

function WarningIcon() {
  return (
    <svg className="dash-attention-icon" width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path d="M9 2L16.5 15.5H1.5L9 2Z" stroke="var(--warning-text)" strokeWidth="1.3" strokeLinejoin="round" fill="var(--base-100)" />
      <path d="M9 7V10.5" stroke="var(--warning-text)" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="9" cy="12.8" r="0.8" fill="var(--warning-text)" />
    </svg>
  )
}

export default function Dashboard() {
  const { user, isAdmin } = useAuth()
  const navigate = useNavigate()
  const [isSidebarOpen, setIsSidebarOpen] = useResponsiveSidebar()
  const [kpis, setKpis] = useState<DashboardKpis | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [atualizando, setAtualizando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [chartDays, setChartDays] = useState<7 | 30>(7)
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null)
  const [hoveredAgentSegment, setHoveredAgentSegment] = useState<string | null>(null)
  const [hoveredSenderSegment, setHoveredSenderSegment] = useState<string | null>(null)
  const [flashKeys, setFlashKeys] = useState<Set<string>>(new Set())
  const requestSequence = useRef(0)
  const mounted = useRef(true)
  const prevKpisRef = useRef<DashboardKpis | null>(null)
  const flashTimeoutRef = useRef<number | null>(null)

  const fullName = user?.name ?? 'Usuário'
  const firstName = fullName.split(' ')[0] || 'Usuário'

  const carregar = useCallback(async (silencioso = false) => {
    const sequence = ++requestSequence.current
    silencioso ? setAtualizando(true) : setCarregando(true)
    setErro(null)
    try {
      const dados = await apiFetch<DashboardKpis>(`/api/dashboard/kpis?dias=${chartDays}`)
      if (mounted.current && sequence === requestSequence.current) {
        if (silencioso && prevKpisRef.current) {
          const anterior = prevKpisRef.current
          const alterados = new Set<string>()
          if (anterior.investimento_mensal !== dados.investimento_mensal) alterados.add('investimento')
          if (anterior.agentes_ativos !== dados.agentes_ativos) alterados.add('agentes')
          if (anterior.conversas_ativas_7_dias !== dados.conversas_ativas_7_dias) alterados.add('conversas')
          if (anterior.taxa_sucesso_7_dias !== dados.taxa_sucesso_7_dias) alterados.add('taxa')
          if (alterados.size > 0) {
            setFlashKeys(alterados)
            if (flashTimeoutRef.current) window.clearTimeout(flashTimeoutRef.current)
            flashTimeoutRef.current = window.setTimeout(() => setFlashKeys(new Set()), 1500)
          }
        }
        prevKpisRef.current = dados
        setKpis(dados)
        setAtualizadoEm(new Date())
      }
    } catch (error) {
      if (mounted.current && sequence === requestSequence.current) {
        setErro(error instanceof ApiErro || error instanceof Error ? error.message : 'Erro ao carregar dashboard')
      }
    } finally {
      if (mounted.current && sequence === requestSequence.current) {
        setCarregando(false)
        setAtualizando(false)
      }
    }
  }, [chartDays])

  useEffect(() => {
    mounted.current = true
    void carregar()
    // Só busca em segundo plano com a aba visível: mantém a sensação de "ao vivo"
    // sem gastar conexões do backend com abas esquecidas em background.
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') void carregar(true)
    }, 45_000)
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void carregar(true)
    }
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      mounted.current = false
      window.clearInterval(intervalId)
      if (flashTimeoutRef.current) window.clearTimeout(flashTimeoutRef.current)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [carregar])

  const abrirAgente = useCallback((agent: Segment) => {
    if (!agent.agentId) {
      navigate('/agentes')
      return
    }
    const slug = toAgentSlug(agent.name) || `agente-${agent.agentId}`
    sessionStorage.setItem('selected_contracted_agent_id', agent.agentId)
    navigate(`/agente/${slug}`, { state: { contractedAgentId: agent.agentId } })
  }, [navigate])

  const weekdaySeries = useMemo<WeekdayPoint[]>(
    () => (kpis?.serie_semana ?? []).map((point) => ({
      day: point.dia,
      realizadas: point.mensagens_agente,
      geradas: point.mensagens_usuario,
    })),
    [kpis],
  )

  const totalSemana = useMemo(
    () => weekdaySeries.reduce((total, item) => total + item.realizadas + item.geradas, 0),
    [weekdaySeries],
  )

  // Comparação sem depender de outra chamada ao backend: usa a própria série do
  // período selecionado, dividida ao meio, para mostrar uma tendência real.
  const tendenciaVolume = useMemo(() => {
    if (weekdaySeries.length < 4) return null
    const meio = Math.floor(weekdaySeries.length / 2)
    const somar = (pontos: WeekdayPoint[]) => pontos.reduce((total, item) => total + item.realizadas + item.geradas, 0)
    const primeiraMetade = somar(weekdaySeries.slice(0, meio))
    const segundaMetade = somar(weekdaySeries.slice(meio))
    if (primeiraMetade === 0) return segundaMetade > 0 ? { percent: null, direction: 'up' as const } : null
    const variacao = Math.round(((segundaMetade - primeiraMetade) / primeiraMetade) * 100)
    return { percent: variacao, direction: variacao >= 0 ? 'up' as const : 'down' as const }
  }, [weekdaySeries])

  const agentUsage = useMemo<Segment[]>(() => {
    const list = kpis?.uso_por_agente ?? []
    if (list.length === 0) {
      return [{ id: 'sem-uso', name: 'Sem uso no período', percent: 100, color: 'var(--purple-200)' }]
    }
    return list.map((item, index) => ({
      id: item.agente_id || `grupo-${item.nome}`,
      agentId: item.agente_id,
      name: item.nome,
      percent: item.percentual,
      total: item.total_mensagens,
      color: CORES_USO[index % CORES_USO.length] ?? 'var(--purple-500)',
    }))
  }, [kpis])

  const senderUsage = useMemo<Segment[]>(() => {
    const userMessages = (kpis?.serie_semana ?? []).reduce((sum, point) => sum + point.mensagens_usuario, 0)
    const agentMessages = (kpis?.serie_semana ?? []).reduce((sum, point) => sum + point.mensagens_agente, 0)
    const total = userMessages + agentMessages
    if (!total) return [{ id: 'sem-mensagens', name: 'Sem mensagens', percent: 100, color: 'var(--purple-200)' }]
    const userPercent = Math.round((userMessages / total) * 1000) / 10
    return [
      { id: 'usuario', name: 'Usuário', percent: userPercent, total: userMessages, color: 'var(--purple-500)' },
      { id: 'agente', name: 'Agente', percent: Math.round((100 - userPercent) * 10) / 10, total: agentMessages, color: 'var(--success)' },
    ]
  }, [kpis])

  const activities = useMemo(
    () => (kpis?.atividades_recentes ?? []).map((activity) => ({
      id: activity.id,
      initials: activity.remetente === 'usuario' ? getInitials(fullName) : 'AI',
      text: activity.texto,
      time: activity.tempo_relativo,
    })),
    [fullName, kpis],
  )

  const telemetry = useMemo(() => {
    const statusOk = kpis?.status_api === 'ok'
    return [
      { label: 'Status da API', display: statusOk ? 'Operacional' : 'Degradado' },
      { label: 'Banco de dados', display: kpis?.banco_conectado ? 'Conectado' : 'Indisponível' },
      { label: 'Solicitações hoje', display: String(kpis?.mensagens_hoje ?? 0) },
      { label: 'Pendências atuais', display: String(kpis?.mensagens_processando ?? 0) },
      { label: 'Falhas (7 dias)', display: String(kpis?.mensagens_falhas_7_dias ?? 0) },
      { label: 'Tempo médio do webhook (7 dias)', display: formatDuration(kpis?.tempo_medio_resposta_ms) },
    ]
  }, [kpis])

  return (
    <main className={`dashboard-page ${isSidebarOpen ? '' : 'sidebar-hidden'}`}>
      <AppSidebar active="dashboard" />
      <section className="dashboard-content">
        <AppHamburger isSidebarOpen={isSidebarOpen} onToggle={() => setIsSidebarOpen((open) => !open)} />
        <AppPageHeader breadcrumb="Dashboard" title="Dashboard" />

        <div className="dash-toolbar" aria-live="polite">
          <span className="dash-updated-at">
            <span className="dash-live-dot" aria-hidden="true" />
            {atualizadoEm ? `Atualizado às ${atualizadoEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Preparando indicadores'}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <BotaoReverAbertura />
            <button type="button" className="dash-refresh" onClick={() => void carregar(true)} disabled={carregando || atualizando}>
              <span className={atualizando ? 'is-spinning' : ''} aria-hidden="true">↻</span>
              {atualizando ? 'Atualizando...' : 'Atualizar dados'}
            </button>
          </div>
        </div>

        {carregando && <p className="dash-status">Carregando indicadores...</p>}
        {erro && <p className="dash-status dash-status-error">{erro}</p>}

        <div className="dashboard-grid">
          <section className="dash-welcome">
            <div className="dash-welcome-text">
              <span className="dash-welcome-eyebrow">Boas-vindas</span>
              <h2 className="dash-welcome-title">Olá, {firstName}!</h2>
              <p className="dash-welcome-sub">Acompanhe dados reais de uso, conversas e saúde operacional da plataforma.</p>
              <div className="dash-welcome-footer">
                <div className="dash-welcome-avatars" aria-label="Agentes mais utilizados">
                  {agentUsage.slice(0, 3).map((agent) => (
                    <button type="button" key={agent.id} style={{ background: agent.color }} title={`Abrir ${agent.name}`} onClick={() => abrirAgente(agent)}>
                      {getInitials(agent.name)}
                    </button>
                  ))}
                </div>
                <button type="button" className="dash-welcome-more" onClick={() => navigate('/agentes')}>Ver meus agentes →</button>
              </div>
            </div>
          </section>

          <section className="dash-kpi-grid" aria-label="Indicadores principais">
            <article className={`dash-kpi dash-kpi-teal${flashKeys.has('investimento') ? ' dash-kpi-flash' : ''}`}>
              <strong className="dash-kpi-value">{formatCurrencyBRL(kpis?.investimento_mensal ?? 0)}</strong>
              <span className="dash-kpi-label">Investimento mensal</span>
              <small className="dash-kpi-context">Custo atual dos agentes contratados</small>
              <span className="dash-kpi-comparison dash-kpi-comparison-neutral">Valor atual contratado</span>
              {isAdmin && <button type="button" className="dash-kpi-action" onClick={() => navigate('/administracao/financeiro')}>Ver financeiro →</button>}
            </article>
            <article className={`dash-kpi dash-kpi-blue${flashKeys.has('agentes') ? ' dash-kpi-flash' : ''}`}>
              <strong className="dash-kpi-value">{kpis?.agentes_ativos ?? 0}</strong>
              <span className="dash-kpi-label">Agentes contratados</span>
              <small className="dash-kpi-context">{kpis?.agentes_catalogo ?? 0} agentes publicados no catálogo global</small>
              <span className="dash-kpi-comparison dash-kpi-comparison-neutral">Posição atual da empresa</span>
              <button type="button" className="dash-kpi-action" onClick={() => navigate('/agentes')}>Gerenciar agentes →</button>
            </article>
            <article className={`dash-kpi dash-kpi-pink${flashKeys.has('conversas') ? ' dash-kpi-flash' : ''}`}>
              <strong className="dash-kpi-value">{kpis?.conversas_ativas_7_dias ?? 0}</strong>
              <span className="dash-kpi-label">Conversas ativas</span>
              <small className="dash-kpi-context">{kpis?.conversas_total ?? 0} conversas no histórico da empresa</small>
              <span className="dash-kpi-comparison dash-kpi-comparison-neutral">{kpis?.solicitacoes_7_dias ?? 0} solicitações nos últimos 7 dias</span>
              <button type="button" className="dash-kpi-action" onClick={() => navigate('/agentes')}>Abrir conversas →</button>
            </article>
            <article className={`dash-kpi dash-kpi-orange${flashKeys.has('taxa') ? ' dash-kpi-flash' : ''}`}>
              <strong className="dash-kpi-value">{kpis?.taxa_sucesso_7_dias == null ? '—' : `${kpis.taxa_sucesso_7_dias}%`}</strong>
              <span className="dash-kpi-label">Taxa de sucesso</span>
              <small className="dash-kpi-context">{kpis?.respostas_sucesso_7_dias ?? 0} respostas concluídas nos últimos 7 dias</small>
              <span className={`dash-kpi-comparison ${(kpis?.mensagens_falhas_7_dias ?? 0) > 0 ? 'dash-kpi-comparison-negative' : 'dash-kpi-comparison-positive'}`}>
                {kpis?.mensagens_falhas_7_dias ?? 0} falhas · {kpis?.mensagens_processando ?? 0} processando
              </span>
              <button type="button" className="dash-kpi-action" onClick={() => navigate('/agentes')}>Ver operação →</button>
            </article>
          </section>

          <section className="dash-card dash-perf">
            <header className="dash-card-head">
              <div><h3 className="dash-card-title">Volume do chat</h3><p className="dash-card-description">Solicitações e conclusões nos últimos {chartDays} dias</p></div>
              <div className="dash-perf-actions"><div className="dash-period-toggle" aria-label="Período do gráfico">{([7, 30] as const).map((days) => <button type="button" key={days} className={chartDays === days ? "is-active" : ""} aria-pressed={chartDays === days} onClick={() => setChartDays(days)}>{days} dias</button>)}</div><div className="dash-perf-meta"><span className="dash-perf-total-label">Total</span><strong className="dash-perf-total-value">{totalSemana}</strong>{tendenciaVolume && <span className={`dash-trend-badge ${tendenciaVolume.direction === 'up' ? 'is-up' : 'is-down'}`} title="Segunda metade do período vs. primeira metade">{tendenciaVolume.direction === 'up' ? '▲' : '▼'} {tendenciaVolume.percent == null ? 'novo' : `${Math.abs(tendenciaVolume.percent)}%`}</span>}</div></div>
            </header>
            <div className="dash-perf-legend"><span className="legend-dot is-purple" /><span>Respostas do agente</span><span className="legend-dot is-green" /><span>Mensagens do usuário</span></div>
            {totalSemana > 0 ? <div className="dash-chart-scroll"><BarChart data={weekdaySeries} /></div> : <p className="dash-empty">Sem utilização no período selecionado.</p>}
          </section>

          <section className="dash-card dash-activities">
            <header className="dash-card-head"><h3 className="dash-card-title">Atividades reais do chat</h3><button type="button" className="dash-card-action" onClick={() => navigate('/agentes')}>Abrir chats →</button></header>
            {activities.length === 0 ? <p className="dash-empty">Inicie uma conversa com um agente para visualizar a atividade aqui.</p> : (
              <ul className="dash-activity-list">
                {activities.map((activity) => (
                  <li key={activity.id}><span className="dash-activity-avatar" aria-hidden="true">{activity.initials}</span><span className="dash-activity-text">{activity.text}</span><time className="dash-activity-time">{activity.time}</time></li>
                ))}
              </ul>
            )}
          </section>

          <section className="dash-card dash-usage dash-usage-agents"><div><h3 className="dash-card-title">Agentes mais utilizados</h3><p className="dash-card-description">Selecione um agente para abrir a conversa</p></div><div className="dash-donut-wrap"><Donut segments={agentUsage} hoveredId={hoveredAgentSegment} onHover={setHoveredAgentSegment} /><ul className="dash-legend">{agentUsage.map((item) => <li key={item.id} onMouseEnter={() => setHoveredAgentSegment(item.id)} onMouseLeave={() => setHoveredAgentSegment(null)}>{item.agentId ? <button type="button" className={`dash-legend-action${hoveredAgentSegment === item.id ? ' is-hovered' : ''}`} onClick={() => abrirAgente(item)} onFocus={() => setHoveredAgentSegment(item.id)} onBlur={() => setHoveredAgentSegment(null)} title={`Abrir ${item.name}`}><span className="legend-dot" style={{ background: item.color }} /><span className="legend-name">{item.name}</span><strong className="legend-val">{item.percent}%</strong></button> : <div className={`dash-legend-static${hoveredAgentSegment === item.id ? ' is-hovered' : ''}`}><span className="legend-dot" style={{ background: item.color }} /><span className="legend-name">{item.name}</span><strong className="legend-val">{item.percent}%</strong></div>}</li>)}</ul></div></section>

          <section className="dash-card dash-usage dash-usage-categories"><div><h3 className="dash-card-title">Mensagens por remetente</h3><p className="dash-card-description">Período selecionado: {chartDays} dias</p></div><div className="dash-donut-wrap"><Donut segments={senderUsage} hoveredId={hoveredSenderSegment} onHover={setHoveredSenderSegment} /><ul className="dash-legend">{senderUsage.map((item) => <li key={item.id} className={`dash-legend-static${hoveredSenderSegment === item.id ? ' is-hovered' : ''}`} onMouseEnter={() => setHoveredSenderSegment(item.id)} onMouseLeave={() => setHoveredSenderSegment(null)}><span className="legend-dot" style={{ background: item.color }} /><span className="legend-name">{item.name}</span><strong className="legend-val">{item.percent}%</strong></li>)}</ul></div></section>

          <section className="dash-card dash-attention">
            <header className="dash-card-head"><h3 className="dash-card-title">Pontos de atenção</h3></header>
            {(kpis?.pontos_atencao ?? []).length === 0 ? <p className="dash-empty">Nenhum ponto crítico identificado.</p> : <ul className="dash-attention-list">{(kpis?.pontos_atencao ?? []).map((point) => <li key={point}><WarningIcon /><span>{point}</span></li>)}</ul>}
          </section>

          <details className="dash-operational">
            <summary><span><strong>Telemetria operacional</strong><small>Saúde da API, agentes e volume de mensagens</small></span><span className="dash-operational-chevron" aria-hidden="true">⌄</span></summary>
            <section className="dash-card dash-telemetry">
              <ul className="dash-telemetry-list">{telemetry.map((item) => <li key={item.label}><span className="dash-tm-label">{item.label}</span><strong className="dash-tm-value">{item.display}</strong></li>)}</ul>
            </section>
          </details>

        </div>
      </section>
    </main>
  )
}
