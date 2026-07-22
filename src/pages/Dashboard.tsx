import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import AppSidebar from '../components/AppSidebar'
import AppHamburger from '../components/AppHamburger'
import AppPageHeader from '../components/AppPageHeader'
import './Dashboard.css'

const WELCOME_AVATAR_1 =
  'https://api.builder.io/api/v1/image/assets/TEMP/fc9d72ea60c5dbfb30fdacb7d43d941b8d81a38e?width=94'
const WELCOME_AVATAR_2 =
  'https://api.builder.io/api/v1/image/assets/TEMP/187553d041344e1ba79225a190a844f6a654dfc3?width=94'
const WELCOME_AVATAR_3 =
  'https://api.builder.io/api/v1/image/assets/TEMP/061d17138c0c33537dd77f8ba8f5f704622ed8c8?width=94'

const ACTIVITY_AVATAR_1 =
  'https://api.builder.io/api/v1/image/assets/TEMP/710abe275271ee682320a5064bcef59c22bc7682?width=120'
const ACTIVITY_AVATAR_2 =
  'https://api.builder.io/api/v1/image/assets/TEMP/97e5b8072a4d016b60c3dcebc2de9e201b957f36?width=104'

type WeekdayPoint = { day: string; realizadas: number; geradas: number }

const weekdaySeries: WeekdayPoint[] = [
  { day: 'Seg', realizadas: 30, geradas: 22 },
  { day: 'Ter', realizadas: 28, geradas: 22 },
  { day: 'Qua', realizadas: 38, geradas: 32 },
  { day: 'Qui', realizadas: 48, geradas: 38 },
  { day: 'Sex', realizadas: 38, geradas: 35 },
  { day: 'Sáb', realizadas: 22, geradas: 15 },
  { day: 'Dom', realizadas: 18, geradas: 12 },
]

const activities = [
  {
    id: '1',
    avatar: ACTIVITY_AVATAR_1,
    text: 'Assistente de vendas gerou proposta para Cliente X.',
    time: '12 min',
  },
  {
    id: '2',
    avatar: ACTIVITY_AVATAR_2,
    text: 'Assistente de vendas gerou resumo do cliente.',
    time: '20 min',
  },
  {
    id: '3',
    avatar: ACTIVITY_AVATAR_1,
    text: 'Consultor financeiro realizou análise de risco.',
    time: '35 min',
  },
  {
    id: '4',
    avatar: ACTIVITY_AVATAR_2,
    text: 'Oportunidade priorizada automaticamente.',
    time: '1 h',
  },
]

type Segment = { name: string; percent: number; color: string }

const agentUsage: Segment[] = [
  { name: 'Assistente de Vendas', percent: 80, color: '#5B2DCA' },
  { name: 'Consultor Financeiro', percent: 10, color: '#F08741' },
  { name: 'Ag. de Operações', percent: 10, color: '#0EA579' },
  { name: 'Outras', percent: 0, color: '#D7CFE9' },
]

const categoryUsage: Segment[] = [
  { name: 'Categoria 1', percent: 70, color: '#5B2DCA' },
  { name: 'Categoria 2', percent: 15, color: '#3FDEBF' },
  { name: 'Categoria 3', percent: 10, color: '#0E64C7' },
  { name: 'Outras', percent: 5, color: '#D7CFE9' },
]

const attentionPoints = [
  'Respostas inconsistentes fora do contexto da conversa.',
  'O agente enviou mensagens repetidas para o mesmo cliente.',
  'Uso de linguagem excessivamente informal em atendimentos.',
]

type TelemetryItem = {
  label: string
  fillPercent: number
  display: string
  color: string
}

const telemetry: TelemetryItem[] = [
  { label: 'SLA de resposta', fillPercent: 91, display: '91%', color: '#5B2DCA' },
  { label: 'Taxa de erro', fillPercent: 4, display: '2,4%', color: '#D77F28' },
  { label: 'Forecast accuracy', fillPercent: 87, display: '87%', color: '#3FDEBF' },
  { label: 'Lead time médio', fillPercent: 20, display: '2,3h', color: '#5B2DCA' },
  { label: 'Capacidade utilizada', fillPercent: 73, display: '73%', color: '#5B2DCA' },
]

type BottomMetric = {
  label: string
  value: string
  delta: string
  tone: 'green' | 'orange' | 'info'
}

const bottomMetrics: BottomMetric[] = [
  { label: 'Receita influenciada', value: 'R$ 312k', delta: '↑ 16% vs mês anterior', tone: 'green' },
  { label: 'Taxa de conversão', value: '34,2%', delta: '↑ 1,4pp vs mês anterior', tone: 'green' },
  { label: 'Ticket médio', value: 'R$ 7.430', delta: '↑ 9% vs mês anterior', tone: 'green' },
  { label: 'NPS', value: '72', delta: '↑ 5 pts vs mês anterior', tone: 'green' },
  { label: 'Churn', value: '3,1%', delta: '↓ 0,6pp — meta: <1%', tone: 'orange' },
  { label: 'CAC', value: 'R$ 890', delta: '↓ 12% — eficiência ↑', tone: 'green' },
  { label: 'ROI dos agentes', value: '4,7x', delta: 'R$ 128k economizados', tone: 'info' },
  { label: 'LTV médio', value: 'R$ 42k', delta: '↑ 11% — retenção ↑', tone: 'green' },
]

function BarChart({ data }: { data: WeekdayPoint[] }) {
  const width = 720
  const height = 260
  const padding = { top: 18, right: 12, bottom: 32, left: 36 }
  const innerW = width - padding.left - padding.right
  const innerH = height - padding.top - padding.bottom
  const max = 50
  const ticks = [0, 10, 20, 30, 40, 50]
  const groupW = innerW / data.length
  const barW = 14
  const barGap = 4

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="dash-bar-chart"
      role="img"
      aria-label="Performance dos agentes por dia da semana"
      preserveAspectRatio="xMidYMid meet"
    >
      {ticks.map((tick) => {
        const y = padding.top + innerH - (tick / max) * innerH
        return (
          <g key={tick}>
            <line
              x1={padding.left}
              x2={padding.left + innerW}
              y1={y}
              y2={y}
              stroke="#ECEAF4"
              strokeDasharray="3 4"
            />
            <text x={padding.left - 10} y={y + 4} textAnchor="end" fontSize="11" fill="#8B8298">
              {tick}
            </text>
          </g>
        )
      })}
      {data.map((d, i) => {
        const groupCenter = padding.left + i * groupW + groupW / 2
        const hR = (d.realizadas / max) * innerH
        const hG = (d.geradas / max) * innerH
        const baseY = padding.top + innerH
        const xR = groupCenter - barW - barGap / 2
        const xG = groupCenter + barGap / 2
        return (
          <g key={d.day}>
            <rect x={xR} y={baseY - hR} width={barW} height={hR} rx={3} fill="#5B2DCA" />
            <rect x={xG} y={baseY - hG} width={barW} height={hG} rx={3} fill="#3FDEBF" />
            <text x={groupCenter} y={baseY + 18} textAnchor="middle" fontSize="12" fill="#5C5470">
              {d.day}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function Donut({ segments }: { segments: Segment[] }) {
  const size = 140
  const stroke = 22
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const total = segments.reduce((s, x) => s + x.percent, 0) || 1
  let offset = 0
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="dash-donut"
      role="img"
      aria-label="Distribuição"
      preserveAspectRatio="xMidYMid meet"
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="#F1EEF8"
        strokeWidth={stroke}
      />
      {segments.map((seg, idx) => {
        const len = (seg.percent / total) * c
        const dash = `${len} ${c - len}`
        const dashOffset = -((offset / total) * c)
        offset += seg.percent
        return (
          <circle
            key={idx}
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={seg.color}
            strokeWidth={stroke}
            strokeDasharray={dash}
            strokeDashoffset={dashOffset}
            strokeLinecap="butt"
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )
      })}
    </svg>
  )
}

function ChevronDown({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3 4.5L6 7.5L9 4.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function WarningIcon() {
  return (
    <svg
      className="dash-attention-icon"
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M9 2L16.5 15.5H1.5L9 2Z"
        stroke="#D77F28"
        strokeWidth="1.3"
        strokeLinejoin="round"
        fill="rgba(215, 127, 40, 0.08)"
      />
      <path d="M9 7V10.5" stroke="#D77F28" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="9" cy="12.8" r="0.8" fill="#D77F28" />
    </svg>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)

  const fullName = user?.name ?? 'Karoline Nascimento'
  const firstName = fullName.split(' ')[0] || 'Karoline'

  return (
    <main className={`dashboard-page ${isSidebarOpen ? '' : 'sidebar-hidden'}`}>
      <AppSidebar active="dashboard" />

      <section className="dashboard-content">
        <AppHamburger
          isSidebarOpen={isSidebarOpen}
          onToggle={() => setIsSidebarOpen((prev) => !prev)}
        />
        <AppPageHeader breadcrumb="Dashboard" title="Dashboard" />

        <div className="dashboard-grid">
          {/* ROW 1 — Welcome + KPIs */}
          <section className="dash-welcome">
            <div className="dash-welcome-text">
              <h2 className="dash-welcome-title">Olá, {firstName}!</h2>
              <p className="dash-welcome-sub">
                Bem-vinda ao seu painel! Aqui está uma rápida visão dos seus agentes.
              </p>
              <div className="dash-welcome-avatars">
                <img src={WELCOME_AVATAR_1} alt="" />
                <img src={WELCOME_AVATAR_2} alt="" />
                <img src={WELCOME_AVATAR_3} alt="" />
              </div>
            </div>
            <button type="button" className="dash-welcome-more">
              Ver mais
            </button>
          </section>

          <section className="dash-kpi-grid" aria-label="Indicadores principais">
            <div className="dash-kpi dash-kpi-teal">
              <span className="dash-kpi-label">Impacto Estimado</span>
              <span className="dash-kpi-value">R$ 128.000</span>
            </div>
            <div className="dash-kpi dash-kpi-orange">
              <span className="dash-kpi-label">Tempo economizado</span>
              <span className="dash-kpi-value">128h</span>
            </div>
            <div className="dash-kpi dash-kpi-blue">
              <span className="dash-kpi-label">Agentes Ativos</span>
              <span className="dash-kpi-value">3</span>
            </div>
            <div className="dash-kpi dash-kpi-pink">
              <span className="dash-kpi-label">Ações realizadas hoje</span>
              <span className="dash-kpi-value">42</span>
            </div>
          </section>

          {/* ROW 2 — Performance + Atividades */}
          <section className="dash-card dash-perf">
            <header className="dash-card-head">
              <div className="dash-card-head-left">
                <h3 className="dash-card-title">Performance dos Agentes</h3>
                <div className="dash-perf-legend">
                  <span className="legend-dot" style={{ background: '#5B2DCA' }} />
                  <span>Ações realizadas</span>
                  <span className="legend-dot" style={{ background: '#3FDEBF' }} />
                  <span>Ações geradas</span>
                </div>
              </div>
              <div className="dash-perf-meta">
                <div className="dash-perf-total">
                  <span className="dash-perf-total-label">Total de ações</span>
                  <span className="dash-perf-total-value">348</span>
                </div>
                <button type="button" className="dash-perf-period">
                  últimos 7 dias <ChevronDown />
                </button>
              </div>
            </header>
            <BarChart data={weekdaySeries} />
          </section>

          <section className="dash-card dash-activities">
            <header className="dash-card-head">
              <h3 className="dash-card-title">Atividades Recentes</h3>
              <button type="button" className="dash-link">
                Ver mais
              </button>
            </header>
            <ul className="dash-activity-list">
              {activities.map((a) => (
                <li key={a.id}>
                  <img src={a.avatar} alt="" />
                  <span className="dash-activity-text">{a.text}</span>
                  <span className="dash-activity-time">{a.time}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* ROW 3 — 2 Donuts + Pontos de atenção */}
          <section className="dash-card dash-usage dash-usage-agents">
            <h3 className="dash-card-title">Agentes mais utilizados</h3>
            <div className="dash-donut-wrap">
              <Donut segments={agentUsage} />
              <ul className="dash-legend">
                {agentUsage.map((s) => (
                  <li key={s.name}>
                    <span className="legend-dot" style={{ background: s.color }} />
                    <span className="legend-name">{s.name}</span>
                    <span className="legend-val">{s.percent}%</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="dash-card dash-usage dash-usage-categories">
            <h3 className="dash-card-title">Categorias mais utilizadas</h3>
            <div className="dash-donut-wrap">
              <Donut segments={categoryUsage} />
              <ul className="dash-legend">
                {categoryUsage.map((s) => (
                  <li key={s.name}>
                    <span className="legend-dot" style={{ background: s.color }} />
                    <span className="legend-name">{s.name}</span>
                    <span className="legend-val">{s.percent}%</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="dash-card dash-attention">
            <header className="dash-card-head">
              <h3 className="dash-card-title">Pontos de atenção</h3>
              <button type="button" className="dash-link">
                Ver mais
              </button>
            </header>
            <ul className="dash-attention-list">
              {attentionPoints.map((p) => (
                <li key={p}>
                  <WarningIcon />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* ROW 4 — Telemetria */}
          <section className="dash-card dash-telemetry">
            <header className="dash-card-head">
              <h3 className="dash-card-title">
                Telemetria dos agentes <span className="dash-card-sub">— últimos 7 dias</span>
              </h3>
            </header>
            <ul className="dash-telemetry-list">
              {telemetry.map((t) => (
                <li key={t.label}>
                  <span className="dash-tm-label">{t.label}</span>
                  <span className="dash-tm-track">
                    <span
                      className="dash-tm-fill"
                      style={{
                        width: `${Math.min(100, t.fillPercent)}%`,
                        background: t.color,
                      }}
                    />
                  </span>
                  <span className="dash-tm-value">{t.display}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* ROW 5/6 — Bottom metrics 4x2 */}
          <section className="dash-bottom-grid" aria-label="Métricas de negócio">
            {bottomMetrics.map((m) => (
              <div key={m.label} className="dash-bm-card">
                <span className="dash-bm-label">{m.label}</span>
                <span className="dash-bm-value">{m.value}</span>
                <span className={`dash-bm-delta dash-bm-delta-${m.tone}`}>{m.delta}</span>
              </div>
            ))}
          </section>
        </div>
      </section>
    </main>
  )
}
