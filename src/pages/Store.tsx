import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { apiFetch, ApiErro } from '../lib/api'
import { notify } from '../lib/notifications'
import { getLevelAvatarColor } from '../lib/agentLevelColors'
import { useDialogFocus } from '../components/useDialogFocus'
import AppSidebar from '../components/AppSidebar'
import AppHamburger from '../components/AppHamburger'
import AppPageHeader from '../components/AppPageHeader'
import { useResponsiveSidebar } from '../components/pageChrome'
import StoreDetalheAgente from './StoreDetalheAgente'
import './Store.css'

type ItemCatalogo = {
  id: string
  nome_agente: string
  descricao: string
  categoria: string
  avatar_url: string | null
  nivel_comercial: 'Assistente' | 'Analista' | 'Especialista'
  preco_mensal: number
  status: 'ativo' | 'em_desenvolvimento'
  instalado: boolean
  agente_contratado_id: string | null
}

const AGENTES_POR_PAGINA = 12
const NIVEIS_COMERCIAIS = ['Assistente', 'Analista', 'Especialista'] as const
const AVISE_ME_KEY = 'luxbrain_store_avise_me'

type FiltroStatus = 'todos' | 'disponiveis' | 'em_breve'
type Ordenacao = 'relevancia' | 'az' | 'za' | 'nivel'

function lerInteresses(): Set<string> {
  try {
    const bruto = JSON.parse(localStorage.getItem(AVISE_ME_KEY) || '[]')
    return new Set(Array.isArray(bruto) ? bruto.filter((x) => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

function renderNegrito(texto: string) {
  return texto.split(/(\*\*[^*]+\*\*)/g).map((parte, i) =>
    parte.startsWith('**') && parte.endsWith('**') ? <strong key={i}>{parte.slice(2, -2)}</strong> : parte,
  )
}

function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 2,
  }).format(value)
}

const PREPOSICOES_INICIAIS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'com', 'para', 'a', 'o', 'as', 'os'])

function iniciais(nome: string): string {
  // Ignora preposições ("de", "e"...) e pontuação (",", "&"...) para não pegar
  // a inicial errada — ex.: "Analista de Pricing" deve virar "AP", não "AD".
  const palavras = nome
    .trim()
    .split(/\s+/)
    .map((p) => p.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean)
  const significativas = palavras.filter((p) => !PREPOSICOES_INICIAIS.has(p.toLowerCase()))
  const base = significativas.length > 0 ? significativas : palavras

  if (base.length === 0) return 'AG'
  if (base.length === 1) return base[0]!.slice(0, 2).toUpperCase()
  return `${base[0]!.charAt(0)}${base[base.length - 1]!.charAt(0)}`.toUpperCase()
}

function nivelAgente(nome: string): 'Assistente' | 'Analista' | 'Especialista' {
  const normalizado = nome.toLowerCase()
  if (normalizado.includes('especialista')) return 'Especialista'
  if (normalizado.includes('analista')) return 'Analista'
  return 'Assistente'
}

function toAgentSlug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export default function Store() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const isAdmin = user?.role === 'Admin'

  const [isSidebarOpen, setIsSidebarOpen] = useResponsiveSidebar()
  const [itens, setItens] = useState<ItemCatalogo[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [instalandoId, setInstalandoId] = useState<string | null>(null)
  const [categoria, setCategoria] = useState<string>('todas')
  const [nivel, setNivel] = useState<'todos' | ItemCatalogo['nivel_comercial']>('todos')
  const [paginaAtual, setPaginaAtual] = useState(1)
  const [pendingInstall, setPendingInstall] = useState<ItemCatalogo | null>(null)
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatus>('todos')
  const [todasCategorias, setTodasCategorias] = useState(false)
  const [ordenacao, setOrdenacao] = useState<Ordenacao>('relevancia')
  const [detalhe, setDetalhe] = useState<ItemCatalogo | null>(null)
  const [interesses, setInteresses] = useState<Set<string>>(lerInteresses)
  const installDialogRef = useDialogFocus<HTMLDivElement>(Boolean(pendingInstall), () => setPendingInstall(null))

  async function carregarCatalogo() {
    setCarregando(true)
    setErro(null)
    try {
      const data = await apiFetch<ItemCatalogo[]>('/api/store/catalogo')
      setItens(
        (data ?? []).map((item) => ({
          ...item,
          categoria: item.categoria?.trim() || 'Geral',
        })),
      )
    } catch (err) {
      setErro(err instanceof ApiErro || err instanceof Error ? err.message : 'Erro ao carregar Store')
      setItens([])
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    void carregarCatalogo()
  }, [])

  const categoriasDisponiveis = useMemo(() => {
    const set = new Set<string>()
    for (const item of itens) {
      set.add(item.categoria || 'Geral')
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [itens])

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    return itens.filter((item) => {
      if (categoria !== 'todas' && (item.categoria || 'Geral') !== categoria) return false
      if (nivel !== 'todos' && (item.nivel_comercial || nivelAgente(item.nome_agente)) !== nivel) return false
      if (filtroStatus === 'disponiveis' && item.status === 'em_desenvolvimento') return false
      if (filtroStatus === 'em_breve' && item.status !== 'em_desenvolvimento') return false
      if (!termo) return true
      return (
        item.nome_agente.toLowerCase().includes(termo) ||
        item.descricao.toLowerCase().includes(termo) ||
        (item.categoria || '').toLowerCase().includes(termo)
      )
    })
  }, [itens, busca, categoria, nivel, filtroStatus])

  const instalados = filtrados.filter((item) => item.instalado)
  const disponiveis = useMemo(() => {
    const ordemNivel = { Assistente: 0, Analista: 1, Especialista: 2 } as const
    const lista = filtrados.filter((item) => !item.instalado)
    const porNome = (a: ItemCatalogo, b: ItemCatalogo) => a.nome_agente.localeCompare(b.nome_agente, 'pt-BR')
    return [...lista].sort((a, b) => {
      if (ordenacao === 'az') return porNome(a, b)
      if (ordenacao === 'za') return porNome(b, a)
      if (ordenacao === 'nivel') {
        const d = ordemNivel[a.nivel_comercial || 'Assistente'] - ordemNivel[b.nivel_comercial || 'Assistente']
        return d || porNome(a, b)
      }
      // relevância: disponíveis para contratar primeiro, depois "em breve"
      const d = Number(a.status === 'em_desenvolvimento') - Number(b.status === 'em_desenvolvimento')
      return d || porNome(a, b)
    })
  }, [filtrados, ordenacao])

  const contagemCategoria = useMemo(() => {
    const mapa = new Map<string, number>()
    for (const item of itens) mapa.set(item.categoria || 'Geral', (mapa.get(item.categoria || 'Geral') ?? 0) + 1)
    return mapa
  }, [itens])
  const CATEGORIAS_VISIVEIS = 10
  const categoriasOrdenadas = [...categoriasDisponiveis].sort(
    (a, b) => (contagemCategoria.get(b) ?? 0) - (contagemCategoria.get(a) ?? 0) || a.localeCompare(b, 'pt-BR'),
  )
  const categoriasMostradas = todasCategorias
    ? categoriasOrdenadas
    : categoriasOrdenadas
        .slice(0, CATEGORIAS_VISIVEIS)
        .concat(categoria !== 'todas' && !categoriasOrdenadas.slice(0, CATEGORIAS_VISIVEIS).includes(categoria) ? [categoria] : [])
  const categoriasOcultas = categoriasOrdenadas.length - categoriasMostradas.length
  const totalDisponiveis = itens.filter((i) => i.status !== 'em_desenvolvimento').length
  const totalEmBreve = itens.length - totalDisponiveis

  function alternarInteresse(item: ItemCatalogo) {
    setInteresses((atual) => {
      const novo = new Set(atual)
      if (novo.has(item.id)) {
        novo.delete(item.id)
        notify(`Você não será mais avisado sobre ${item.nome_agente}.`)
      } else {
        novo.add(item.id)
        notify(`Pronto! Vamos te avisar quando ${item.nome_agente} for lançado.`, 'success')
      }
      try {
        localStorage.setItem(AVISE_ME_KEY, JSON.stringify([...novo]))
      } catch {
        /* sem armazenamento: vale só nesta visita */
      }
      return novo
    })
  }

  const totalPaginas = Math.max(1, Math.ceil(disponiveis.length / AGENTES_POR_PAGINA))

  useEffect(() => {
    setPaginaAtual(1)
  }, [busca, categoria, nivel, filtroStatus, ordenacao])

  useEffect(() => {
    setPaginaAtual((atual) => Math.min(atual, totalPaginas))
  }, [totalPaginas])

  const disponiveisPagina = disponiveis.slice(
    (paginaAtual - 1) * AGENTES_POR_PAGINA,
    paginaAtual * AGENTES_POR_PAGINA,
  )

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

  function requestInstall(item: ItemCatalogo) {
    if (!isAdmin) {
      notify('Apenas administradores podem instalar agentes. Solicite ao Admin.')
      return
    }
    if (item.instalado) return
    if (item.status === 'em_desenvolvimento') {
      notify('Este agente ainda está em desenvolvimento e não pode ser instalado.')
      return
    }
    // Contratar mexe direto na fatura da empresa (soma no "Mensalidade atual"
    // do Financeiro) — não dispara a instalação num único clique, pede
    // confirmação explícita antes (modal abaixo).
    setPendingInstall(item)
  }

  async function confirmarInstalacao() {
    if (!pendingInstall) return
    const item = pendingInstall

    setInstalandoId(item.id)
    try {
      await apiFetch('/api/agentes-contratados', {
        method: 'POST',
        body: { agente_id: item.id },
      })
      await carregarCatalogo()
      setPendingInstall(null)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Não foi possível instalar o agente')
    } finally {
      setInstalandoId(null)
    }
  }

  function usarAgente(item: ItemCatalogo) {
    if (!item.agente_contratado_id) {
      navigate('/agentes')
      return
    }
    const slug = toAgentSlug(item.nome_agente) || `agente-${item.agente_contratado_id}`
    sessionStorage.setItem('selected_contracted_agent_id', item.agente_contratado_id)
    navigate(`/agente/${slug}`, {
      state: { contractedAgentId: item.agente_contratado_id },
    })
  }

  return (
    <main className={`store-page ${isSidebarOpen ? '' : 'sidebar-hidden'}`}>
      <AppSidebar active="store" />

      <section className="store-content">
        <AppHamburger
          isSidebarOpen={isSidebarOpen}
          onToggle={() => setIsSidebarOpen((prev) => !prev)}
        />
        <AppPageHeader breadcrumb="AI Store" title="AI Store" />

        <div className="store-view">
          <header className="store-hero">
            <div className="store-hero-copy">
              <span className="store-hero-eyebrow">Ecossistema de agentes</span>
              <h2>Encontre a inteligência certa para cada desafio</h2>
              <p>Agentes prontos para acelerar rotinas, análises e decisões — sem depender de um projeto de TI.</p>
              <div className="store-hero-stats" aria-label="Resumo da AI Store">
                <span><strong>{itens.length}</strong> agentes no catálogo</span>
                <span><strong>{totalDisponiveis}</strong> disponíveis agora</span>
                <span><strong>{totalEmBreve}</strong> em breve</span>
                <span><strong>{itens.filter((item) => item.instalado).length}</strong> ativos na sua empresa</span>
              </div>
            </div>
            {isAdmin && (
              <button type="button" className="store-hero-btn" onClick={() => navigate("/administracao/agentes")}>
                <span aria-hidden="true">＋</span> Publicar agente
              </button>
            )}
          </header>

          <section className="store-toolbar">
            <label className="store-search-wrap">
              <span aria-hidden="true">⌕</span>
              <input type="search" className="store-search" placeholder="Buscar agente por nome ou função..." value={busca} onChange={(e) => setBusca(e.target.value)} />
            </label>

            <div className="store-filter-group">
              <span className="store-filter-label">Categoria</span>
              <div className="store-categories" aria-label="Filtrar por categoria">
                <button type="button" className={categoria === 'todas' ? 'is-active' : ''} onClick={() => setCategoria('todas')}>Todas</button>
                {categoriasMostradas.map((cat) => (
                  <button key={cat} type="button" className={categoria === cat ? 'is-active' : ''} onClick={() => setCategoria(cat)}>
                    {cat} <span className="store-chip-count">{contagemCategoria.get(cat) ?? 0}</span>
                  </button>
                ))}
                {(categoriasOcultas > 0 || todasCategorias) && categoriasOrdenadas.length > CATEGORIAS_VISIVEIS && (
                  <button
                    type="button"
                    className="store-more-cats"
                    aria-expanded={todasCategorias}
                    onClick={() => setTodasCategorias((v) => !v)}
                  >
                    {todasCategorias ? 'Mostrar menos' : `+ ${categoriasOcultas} categorias`}
                  </button>
                )}
              </div>
            </div>

            <div className="store-filter-group">
              <span className="store-filter-label">Nível comercial</span>
              <div className="store-categories store-levels" aria-label="Filtrar por nível comercial">
                <button type="button" className={nivel === 'todos' ? 'is-active' : ''} onClick={() => setNivel('todos')}>Todos</button>
                {NIVEIS_COMERCIAIS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`store-level-btn store-level-btn-${n.toLowerCase()} ${nivel === n ? 'is-active' : ''}`}
                    onClick={() => setNivel(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="store-filter-row">
              <div className="store-filter-group">
                <span className="store-filter-label">Disponibilidade</span>
                <div className="store-segmented" role="radiogroup" aria-label="Filtrar por disponibilidade">
                  {([
                    ['todos', 'Todos', itens.length],
                    ['disponiveis', 'Disponíveis', totalDisponiveis],
                    ['em_breve', 'Em breve', totalEmBreve],
                  ] as const).map(([valor, rotulo, qtd]) => (
                    <button
                      key={valor}
                      type="button"
                      role="radio"
                      aria-checked={filtroStatus === valor}
                      className={filtroStatus === valor ? 'is-active' : ''}
                      onClick={() => setFiltroStatus(valor)}
                    >
                      {rotulo} <span className="store-chip-count">{qtd}</span>
                    </button>
                  ))}
                </div>
              </div>
              <label className="store-filter-group store-sort">
                <span className="store-filter-label">Ordenar por</span>
                <select value={ordenacao} onChange={(e) => setOrdenacao(e.target.value as Ordenacao)}>
                  <option value="relevancia">Disponíveis primeiro</option>
                  <option value="az">Nome (A–Z)</option>
                  <option value="za">Nome (Z–A)</option>
                  <option value="nivel">Nível comercial</option>
                </select>
              </label>
              {(busca || categoria !== 'todas' || nivel !== 'todos' || filtroStatus !== 'todos') && (
                <button
                  type="button"
                  className="store-clear-filters"
                  onClick={() => {
                    setBusca('')
                    setCategoria('todas')
                    setNivel('todos')
                    setFiltroStatus('todos')
                  }}
                >
                  Limpar filtros
                </button>
              )}
            </div>
          </section>

          {carregando && <p className="store-status">Carregando catálogo...</p>}
          {erro && <p className="store-status store-status-error">{erro}</p>}

          {!carregando && !erro && filtrados.length === 0 && (
            <div className="store-empty">
              {itens.length === 0 ? (
                <>
                  <p>O catálogo está vazio.</p>
                  {isAdmin ? (
                    <button type="button" onClick={() => navigate('/administracao/agentes')}>
                      Cadastrar primeiro agente
                    </button>
                  ) : (
                    <p>Peça ao administrador para publicar agentes.</p>
                  )}
                </>
              ) : (
                <p>Nenhum agente corresponde à busca/filtro.</p>
              )}
            </div>
          )}

          {!carregando && !erro && instalados.length > 0 && (
            <section className="store-section">
              <div className="store-section-head"><h2>Seus agentes</h2><span>{instalados.length} {instalados.length === 1 ? 'contratado' : 'contratados'}</span></div>
              <div className="store-grid store-grid-hired">
                {instalados.map((item) => {
                  const nivel = item.nivel_comercial || nivelAgente(item.nome_agente)
                  return (
                    <article key={item.id} className="store-agent-card">
                      <div className="store-agent-top">
                        <div className="store-avatar" style={{ background: getLevelAvatarColor(nivel) }} aria-hidden="true">{item.avatar_url ? <img src={item.avatar_url} alt="" /> : iniciais(item.nome_agente)}</div>
                        <div className="store-agent-identity">
                          <h3>{item.nome_agente}</h3>
                          <div className="store-agent-role"><span className={`store-tier store-tier-${nivel.toLowerCase()}`}>{nivel}</span>{item.categoria || 'Geral'}</div>
                        </div>
                        <span className="store-status-badge">Ativo</span>
                      </div>
                      <p className="store-agent-description">{item.descricao || 'Sem descrição.'}</p>
                      <button type="button" className="store-btn-primary store-btn-block" onClick={() => usarAgente(item)}><span>Abrir conversa</span><span aria-hidden="true">→</span></button>
                    </article>
                  )
                })}
              </div>
            </section>
          )}

          {!carregando && !erro && disponiveis.length > 0 && (
            <section className="store-section">
              <div className="store-section-head"><h2>Explorar mais agentes</h2><span>{disponiveis.length} {disponiveis.length === 1 ? 'agente' : 'agentes'} — A AI Store cresce continuamente</span></div>
              <div className="store-grid store-grid-catalog">
                {disponiveisPagina.map((item) => {
                  const emDesenvolvimento = item.status === 'em_desenvolvimento'
                  const nivel = item.nivel_comercial || nivelAgente(item.nome_agente)
                  return (
                  <article
                    key={item.id}
                    className={`store-catalog-card store-catalog-card-clickable${emDesenvolvimento ? ' store-catalog-card-dev' : ''}`}
                    tabIndex={0}
                    aria-label={`Ver detalhes de ${item.nome_agente}`}
                    onClick={() => setDetalhe(item)}
                    onKeyDown={(e) => {
                      if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault()
                        setDetalhe(item)
                      }
                    }}
                  >
                    <div className="store-catalog-top">
                      <div className="store-avatar" style={{ background: getLevelAvatarColor(nivel) }} aria-hidden="true">{item.avatar_url ? <img src={item.avatar_url} alt="" /> : iniciais(item.nome_agente)}</div>
                      <span className={`store-tier store-tier-${nivel.toLowerCase()}`}>{nivel}</span>
                    </div>
                    <div className="store-catalog-heading">
                      <span className="store-catalog-category">{item.categoria || "Geral"}</span>
                      <h3>{item.nome_agente}</h3>
                      {emDesenvolvimento && <span className="store-dev-badge">Em desenvolvimento</span>}
                    </div>
                    <p>{item.descricao || 'Sem descrição.'}</p>
                    <span className="store-card-more" aria-hidden="true">Ver detalhes e prévia →</span>
                    <div className="store-catalog-foot" onClick={(e) => e.stopPropagation()}>
                      {emDesenvolvimento ? (
                        <>
                          <span className="store-dev-note">Em breve disponível</span>
                          <button
                            type="button"
                            className={`store-btn-notify${interesses.has(item.id) ? ' is-on' : ''}`}
                            aria-pressed={interesses.has(item.id)}
                            onClick={() => alternarInteresse(item)}
                          >
                            {interesses.has(item.id) ? '✓ Avisaremos' : '🔔 Avise-me'}
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="store-catalog-price">{formatCurrencyBRL(item.preco_mensal)}<small>/mês</small></span>
                          {isAdmin ? (
                            <button type="button" className="store-btn-gold" disabled={instalandoId === item.id} onClick={() => requestInstall(item)}>
                            {instalandoId === item.id ? 'Instalando...' : 'Contratar'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="store-btn-muted"
                              disabled
                              title="Perfil Colaborador não pode contratar agentes — peça a um Admin da empresa."
                            >
                              Solicite ao Admin
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </article>
                  )
                })}
              </div>

              {totalPaginas > 1 && (
                <nav className="store-pagination" aria-label="Paginação de agentes">
                  <button
                    type="button"
                    className="store-pagination-nav"
                    disabled={paginaAtual === 1}
                    onClick={() => setPaginaAtual((p) => Math.max(1, p - 1))}
                  >
                    <span aria-hidden="true">←</span> Anterior
                  </button>
                  <div className="store-pagination-pages">
                    {paginasVisiveis(paginaAtual, totalPaginas).map((p, i) =>
                      p === 'ellipsis' ? (
                        <span key={`ellipsis-${i}`} className="store-pagination-ellipsis" aria-hidden="true">…</span>
                      ) : (
                        <button
                          key={p}
                          type="button"
                          className={p === paginaAtual ? 'is-active' : ''}
                          aria-current={p === paginaAtual ? 'page' : undefined}
                          onClick={() => setPaginaAtual(p)}
                        >
                          {p}
                        </button>
                      ),
                    )}
                  </div>
                  <button
                    type="button"
                    className="store-pagination-nav"
                    disabled={paginaAtual === totalPaginas}
                    onClick={() => setPaginaAtual((p) => Math.min(totalPaginas, p + 1))}
                  >
                    Próxima <span aria-hidden="true">→</span>
                  </button>
                </nav>
              )}
            </section>
          )}

          {detalhe && (
            <StoreDetalheAgente
              key={detalhe.id}
              item={detalhe}
              avatar={detalhe.avatar_url ? <img src={detalhe.avatar_url} alt="" /> : iniciais(detalhe.nome_agente)}
              corAvatar={getLevelAvatarColor(detalhe.nivel_comercial)}
              preco={formatCurrencyBRL(detalhe.preco_mensal)}
              isAdmin={isAdmin}
              interessado={interesses.has(detalhe.id)}
              onFechar={() => setDetalhe(null)}
              onContratar={() => {
                const item = detalhe
                setDetalhe(null)
                requestInstall(item)
              }}
              onAbrirConversa={() => usarAgente(detalhe)}
              onAlternarInteresse={() => alternarInteresse(detalhe)}
              renderTexto={renderNegrito}
            />
          )}

          {pendingInstall && (
            <div className="store-modal-overlay" onClick={() => setPendingInstall(null)}>
              <div
                className="store-modal-card"
                ref={installDialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="store-modal-title"
                tabIndex={-1}
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  className="store-modal-close"
                  onClick={() => setPendingInstall(null)}
                  aria-label="Fechar"
                >
                  ×
                </button>
                <div
                  className="store-modal-avatar"
                  style={{ background: getLevelAvatarColor(pendingInstall.nivel_comercial) }}
                  aria-hidden="true"
                >
                  {pendingInstall.avatar_url ? <img src={pendingInstall.avatar_url} alt="" /> : iniciais(pendingInstall.nome_agente)}
                </div>
                <h3 id="store-modal-title" className="store-modal-title">Confirmar contratação</h3>
                <p className="store-modal-subtitle">
                  Você está prestes a contratar <strong>{pendingInstall.nome_agente}</strong> por{' '}
                  <strong>{formatCurrencyBRL(pendingInstall.preco_mensal)}/mês</strong>. O valor entra
                  na mensalidade da empresa a partir de agora, em <strong>Financeiro</strong>.
                </p>
                <div className="store-modal-actions">
                  <button
                    type="button"
                    className="store-modal-cancel-btn"
                    onClick={() => setPendingInstall(null)}
                    disabled={instalandoId === pendingInstall.id}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="store-modal-confirm-btn"
                    onClick={() => void confirmarInstalacao()}
                    disabled={instalandoId === pendingInstall.id}
                  >
                    {instalandoId === pendingInstall.id ? 'Contratando...' : 'Confirmar contratação'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
