import {
  CSSProperties,
  FormEvent,
  PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { useLocation } from 'react-router-dom'
import { apiFetch } from '../../lib/api'
import LuxExecutiveBot from './LuxExecutiveBot'
import './LuxAssistenteDock.css'

const COMANDOS = [
  { chave: 'ops', rotulo: 'Como está a operação agora?' },
  { chave: 'atendimento', rotulo: 'Como está a fila de atendimento?' },
  { chave: 'financeiro', rotulo: 'Como fechou o financeiro?' },
  { chave: 'risk', rotulo: 'Tem alguma coisa te preocupando?' },
  { chave: 'hire', rotulo: 'Contratar mais um agente' },
] as const

type Fala = { id: string; papel: 'usuario' | 'lux'; texto: string }

type Props = {
  agentesAtivos?: number
  fromIntro?: boolean
}

function renderMarkdownBasico(texto: string): string {
  return texto.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
}

/** Distância (px) do robô até a borda direita e a base da janela. */
type Pos = { x: number; y: number }
type Modo = 'geral' | 'chat'
type PosSalvas = Partial<Record<Modo, Pos>>

const POS_KEY = 'luxbrain_hmg_dock_pos'

function lerPosicoes(): PosSalvas {
  try {
    const bruto = JSON.parse(localStorage.getItem(POS_KEY) || '{}')
    const valida = (p: unknown): p is Pos =>
      !!p && typeof (p as Pos).x === 'number' && typeof (p as Pos).y === 'number'
    const out: PosSalvas = {}
    if (valida(bruto?.geral)) out.geral = bruto.geral
    if (valida(bruto?.chat)) out.chat = bruto.chat
    return out
  } catch {
    return {}
  }
}

function gravarPosicoes(p: PosSalvas) {
  try {
    localStorage.setItem(POS_KEY, JSON.stringify(p))
  } catch {
    /* armazenamento indisponível: posição vale só nesta visita */
  }
}

function novaId(): string {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export default function LuxAssistenteDock({ agentesAtivos = 0, fromIntro = false }: Props) {
  const [visivel, setVisivel] = useState(false)
  const [entradaIntro, setEntradaIntro] = useState(fromIntro)
  const [aberto, setAberto] = useState(false)
  const [sugAbertas, setSugAbertas] = useState(false)
  const [bstatIn, setBstatIn] = useState(false)
  const [falas, setFalas] = useState<Fala[]>([])
  const [digitando, setDigitando] = useState(false)
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const threadRef = useRef<HTMLDivElement>(null)
  const sugListRef = useRef<HTMLUListElement>(null)
  const falasRef = useRef<Fala[]>([])
  const saudouRef = useRef(false)

  useEffect(() => {
    falasRef.current = falas
  }, [falas])

  useEffect(() => {
    const t1 = window.setTimeout(() => setVisivel(true), fromIntro ? 200 : 400)
    const t2 = window.setTimeout(() => setBstatIn(true), fromIntro ? 1100 : 700)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [fromIntro])

  useEffect(() => {
    if (!visivel || !entradaIntro) return
    let segundo = 0
    const primeiro = window.requestAnimationFrame(() => {
      segundo = window.requestAnimationFrame(() => setEntradaIntro(false))
    })
    return () => {
      window.cancelAnimationFrame(primeiro)
      window.cancelAnimationFrame(segundo)
    }
  }, [visivel, entradaIntro])

  useEffect(() => {
    const el = threadRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [falas, digitando])

  useEffect(() => {
    if (sugAbertas) sugListRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [sugAbertas])

  const typeOut = useCallback(async (resposta: string) => {
    const id = novaId()
    setDigitando(true)
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce || resposta.length > 420) {
      setFalas((prev) => [...prev, { id, papel: 'lux', texto: resposta }])
      setDigitando(false)
      return
    }
    setFalas((prev) => [...prev, { id, papel: 'lux', texto: '' }])
    for (let i = 0; i <= resposta.length; i++) {
      const trecho = resposta.slice(0, i)
      setFalas((prev) => prev.map((fala) => (fala.id === id ? { ...fala, texto: trecho } : fala)))
      await new Promise((r) => setTimeout(r, 8))
    }
    setDigitando(false)
  }, [])

  const perguntar = useCallback(
    async (pergunta: string, chave?: string, silencioso = false) => {
      if (busy) return
      setBusy(true)
      setAberto(true)
      setSugAbertas(false)
      const historico = falasRef.current.slice(-8).map((fala) => ({
        papel: fala.papel,
        texto: fala.texto,
      }))
      if (!silencioso) {
        setFalas((prev) => [...prev, { id: novaId(), papel: 'usuario', texto: pergunta }])
      }
      try {
        const res = await apiFetch<{ resposta: string }>('/api/homologacao/lux-assistente', {
          method: 'POST',
          body: { pergunta, chave: chave ?? null, historico },
        })
        await typeOut(res.resposta)
      } catch {
        await typeOut('Não consegui consultar agora. Tente de novo em instantes.')
      } finally {
        setBusy(false)
      }
    },
    [busy, typeOut],
  )

  const toggle = useCallback(
    (valor?: boolean) => {
      const next = valor ?? !aberto
      setAberto(next)
      if (next) {
        if (!saudouRef.current && falasRef.current.length === 0 && !busy) {
          saudouRef.current = true
          perguntar('oi', undefined, true)
        }
      } else {
        setSugAbertas(false)
        inputRef.current?.blur()
      }
    },
    [aberto, busy, perguntar],
  )

  function enviar(e?: FormEvent) {
    e?.preventDefault()
    const v = inputRef.current?.value.trim()
    if (!v || busy) return
    if (inputRef.current) inputRef.current.value = ''
    const chave = /pico|gr[áa]fico|volume|semana/i.test(v)
      ? 'peak'
      : /preocup|risco|alerta|problema/i.test(v)
        ? 'risk'
        : /fila|chamado|sla|atend/i.test(v)
          ? 'atendimento'
          : /financ|receita|despesa|inadimpl/i.test(v)
            ? 'financeiro'
            : /contrat|novo agente|store/i.test(v)
              ? 'hire'
              : /opera|agora/i.test(v)
                ? 'ops'
                : undefined
    perguntar(v, chave)
  }

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && aberto) toggle(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [aberto, toggle])

  // ---------- Posição (arrastável, salva por modo) ----------
  const { pathname } = useLocation()
  const modo: Modo = pathname.startsWith('/agente/') ? 'chat' : 'geral'
  const compacto = modo === 'chat'
  const [posSalvas, setPosSalvas] = useState<PosSalvas>(lerPosicoes)
  const [posArraste, setPosArraste] = useState<Pos | null>(null)
  const [, setRedimensionou] = useState(0)
  const dragRef = useRef<{ px: number; py: number; x: number; y: number; moveu: boolean } | null>(null)
  const ignorarCliqueRef = useRef(false)

  useEffect(() => {
    const onResize = () => setRedimensionou((n) => n + 1)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const vw = window.innerWidth
  const vh = window.innerHeight
  const mobile = vw <= 900
  const botTam = compacto ? 64 : mobile ? 84 : 104
  // No chat do agente o robô começa menor e acima da barra de envio (clipe, microfone, enviar).
  const posPadrao: Pos = compacto
    ? { x: mobile ? 12 : 20, y: Math.round(vh * 0.38) }
    : mobile
      ? { x: 14, y: 12 }
      : { x: 26, y: 22 }

  const limitar = (p: Pos): Pos => ({
    x: Math.min(Math.max(p.x, 8), Math.max(8, vw - botTam - 8)),
    y: Math.min(Math.max(p.y, 8), Math.max(8, vh - botTam - 8)),
  })
  const pos = limitar(posArraste ?? posSalvas[modo] ?? posPadrao)
  const movido = !!posSalvas[modo]

  // O painel abre para o lado e na direção onde houver espaço.
  const paraDireita = vw - pos.x - botTam / 2 < vw / 2
  const espacoAcima = vh - pos.y - botTam - 12
  const espacoAbaixo = pos.y - 12
  const abreAbaixo = espacoAcima < 360 && espacoAbaixo > espacoAcima
  const painelMax = Math.max(220, Math.min(600, (abreAbaixo ? espacoAbaixo : espacoAcima) - 12))
  const ancoraEsq = vw - pos.x - botTam
  const larguraMax = Math.min(384, (paraDireita ? vw - ancoraEsq : vw - pos.x) - 8)

  const estiloDock = {
    '--lux-panel-max': `${painelMax}px`,
    '--lux-open-w': `${larguraMax}px`,
    left: paraDireita ? ancoraEsq : 'auto',
    right: paraDireita ? 'auto' : pos.x,
    top: abreAbaixo ? vh - pos.y - botTam : 'auto',
    bottom: abreAbaixo ? 'auto' : pos.y,
  } as CSSProperties

  function onBotPointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return
    dragRef.current = { px: e.clientX, py: e.clientY, x: pos.x, y: pos.y, moveu: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function onBotPointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    const d = dragRef.current
    if (!d) return
    const dx = e.clientX - d.px
    const dy = e.clientY - d.py
    if (!d.moveu && Math.hypot(dx, dy) < 6) return
    d.moveu = true
    setPosArraste(limitar({ x: d.x - dx, y: d.y - dy }))
  }

  function onBotPointerUp(e: ReactPointerEvent<HTMLButtonElement>) {
    const d = dragRef.current
    dragRef.current = null
    if (!d?.moveu) return
    ignorarCliqueRef.current = true
    const final = limitar({ x: d.x - (e.clientX - d.px), y: d.y - (e.clientY - d.py) })
    const novas = { ...posSalvas, [modo]: final }
    setPosSalvas(novas)
    gravarPosicoes(novas)
    setPosArraste(null)
  }

  function onBotPointerCancel() {
    dragRef.current = null
    setPosArraste(null)
  }

  function onBotClick() {
    if (ignorarCliqueRef.current) {
      ignorarCliqueRef.current = false
      return
    }
    toggle()
  }

  function restaurarPosicao() {
    const novas = { ...posSalvas }
    delete novas[modo]
    setPosSalvas(novas)
    gravarPosicoes(novas)
  }

  const statLabel = agentesAtivos > 0 ? `${agentesAtivos} agentes ativos` : 'Luxbrain'
  const ultimaLux = [...falas].reverse().find((fala) => fala.papel === 'lux')
  const jaPerguntou = falas.some((fala) => fala.papel === 'usuario')
  const mostrarLista = !jaPerguntou || sugAbertas

  return (
    <div
      className={[
        'lux-dock',
        visivel && 'in',
        entradaIntro && visivel && 'from-intro',
        aberto && 'open',
        compacto && 'compact',
        paraDireita && 'to-right',
        abreAbaixo && 'to-bottom',
        posArraste && 'is-dragging',
      ]
        .filter(Boolean)
        .join(' ')}
      style={estiloDock}
      data-state={busy ? 'busy' : 'idle'}
    >
      <div className="lux-talk" role="dialog" aria-label="Luxbrain · assistente da plataforma">
        <div className="lux-head">
          <span className="lux-head-avatar" aria-hidden="true">L</span>
          <div className="lux-head-txt">
            <strong>Luxbrain</strong>
            <span>
              <i className={busy ? 'is-busy' : ''} />
              {busy ? 'Analisando…' : 'Assistente da plataforma · online'}
            </span>
          </div>
          {movido && (
            <button
              type="button"
              className="lux-head-close"
              aria-label="Voltar o assistente para a posição padrão"
              title="Voltar à posição padrão"
              onClick={restaurarPosicao}
            >
              <svg viewBox="0 0 24 24">
                <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" />
              </svg>
            </button>
          )}
          <button
            type="button"
            className="lux-head-close"
            aria-label="Fechar assistente"
            onClick={() => toggle(false)}
          >
            <svg viewBox="0 0 24 24">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className="lux-body" ref={threadRef}>
          {falas.length === 0 && (
            <p className="lux-empty">Olá! Sou o Luxbrain. Escolha uma pergunta abaixo ou escreva a sua.</p>
          )}
          {falas.length > 0 && (
            <div className="lux-thread" aria-live="polite">
              {falas.map((fala) => (
                <div key={fala.id} className={`lux-fala lux-fala-${fala.papel}`}>
                  <span dangerouslySetInnerHTML={{ __html: renderMarkdownBasico(fala.texto) }} />
                  {digitando && fala.id === ultimaLux?.id && <span className="caret" />}
                </div>
              ))}
            </div>
          )}
          <div className="lux-sug">
            {jaPerguntou ? (
              <button
                type="button"
                className={`lux-sug-toggle${sugAbertas ? ' is-open' : ''}`}
                aria-expanded={sugAbertas}
                onClick={() => setSugAbertas((v) => !v)}
              >
                <span>Sugestões de perguntas</span>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
            ) : (
              <span className="lux-sug-title">Sugestões para começar</span>
            )}
            {mostrarLista && (
              <ul className="lux-sug-list" ref={sugListRef}>
                {COMANDOS.map((c) => (
                  <li key={c.chave}>
                    <button
                      type="button"
                      className="lux-cmd"
                      disabled={busy}
                      onClick={() => perguntar(c.rotulo, c.chave)}
                    >
                      <span>{c.rotulo}</span>
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M9 6l6 6-6 6" />
                      </svg>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <form className="lux-askbar" onSubmit={enviar}>
          <input
            ref={inputRef}
            placeholder="Pergunte ao Luxbrain…"
            aria-label="Pergunta ao Luxbrain"
            disabled={busy}
          />
          <button type="submit" aria-label="Enviar" disabled={busy}>
            <svg viewBox="0 0 24 24">
              <path d="M4 12l16-8-6 8 6 8z" />
            </svg>
          </button>
        </form>
      </div>
      <div className="lux-orbrow">
        <span className={`lux-bstat${bstatIn ? ' in' : ''}`}>
          <i />
          {statLabel}
        </span>
        <button
          type="button"
          className={`lux-bot${busy ? ' is-busy' : ''}`}
          aria-label="Falar com o Luxbrain (arraste para mover)"
          title="Clique para conversar · arraste para mover"
          onClick={onBotClick}
          onPointerDown={onBotPointerDown}
          onPointerMove={onBotPointerMove}
          onPointerUp={onBotPointerUp}
          onPointerCancel={onBotPointerCancel}
        >
          <LuxExecutiveBot className="lux-exec" />
        </button>
      </div>
    </div>
  )
}
