import { ReactNode, useEffect, useRef, useState } from 'react'
import { useDialogFocus } from '../components/useDialogFocus'
import { detalheDoAgente } from './storeMock'

export type ItemDetalhe = {
  id: string
  nome_agente: string
  descricao: string
  categoria: string
  avatar_url: string | null
  nivel_comercial: 'Assistente' | 'Analista' | 'Especialista'
  preco_mensal: number
  status: 'ativo' | 'em_desenvolvimento'
  instalado: boolean
}

type Props = {
  item: ItemDetalhe
  avatar: ReactNode
  corAvatar: string
  preco: string
  isAdmin: boolean
  interessado: boolean
  onFechar: () => void
  onContratar: () => void
  onAbrirConversa: () => void
  onAlternarInteresse: () => void
  renderTexto: (texto: string) => ReactNode
}

type Msg = { id: number; papel: 'usuario' | 'agente'; texto: string }

export default function StoreDetalheAgente({
  item,
  avatar,
  corAvatar,
  preco,
  isAdmin,
  interessado,
  onFechar,
  onContratar,
  onAbrirConversa,
  onAlternarInteresse,
  renderTexto,
}: Props) {
  const dialogRef = useDialogFocus<HTMLDivElement>(true, onFechar)
  const detalhe = detalheDoAgente(item.nome_agente, item.categoria, item.descricao)
  const emDev = item.status === 'em_desenvolvimento'
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [pensando, setPensando] = useState(false)
  const [usadas, setUsadas] = useState<Set<number>>(new Set())
  const threadRef = useRef<HTMLDivElement>(null)
  const timers = useRef<number[]>([])

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), [])

  useEffect(() => {
    const el = threadRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [msgs, pensando])

  function perguntar(indice: number) {
    if (pensando) return
    const p = detalhe.perguntas[indice]
    if (!p) return
    setUsadas((u) => new Set(u).add(indice))
    setMsgs((m) => [...m, { id: Date.now(), papel: 'usuario', texto: p.pergunta }])
    setPensando(true)
    timers.current.push(
      window.setTimeout(() => {
        setPensando(false)
        setMsgs((m) => [...m, { id: Date.now() + 1, papel: 'agente', texto: p.resposta }])
      }, 900),
    )
  }

  return (
    <div className="store-modal-overlay store-detail-overlay" onClick={onFechar}>
      <div
        className="store-detail"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="store-detail-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="store-modal-close" onClick={onFechar} aria-label="Fechar">
          ×
        </button>

        <header className="store-detail-head">
          <div className="store-detail-avatar" style={{ background: corAvatar }} aria-hidden="true">
            {avatar}
          </div>
          <div className="store-detail-id">
            <div className="store-detail-tags">
              <span className={`store-tier store-tier-${item.nivel_comercial.toLowerCase()}`}>{item.nivel_comercial}</span>
              <span className="store-catalog-category">{item.categoria}</span>
              {emDev ? (
                <span className="store-dev-badge">Em desenvolvimento</span>
              ) : item.instalado ? (
                <span className="store-status-badge">Ativo na empresa</span>
              ) : (
                <span className="store-available-badge">Disponível</span>
              )}
            </div>
            <h3 id="store-detail-title">{item.nome_agente}</h3>
            <p>{item.descricao}</p>
          </div>
        </header>

        <div className="store-detail-body">
          <section className="store-detail-col">
            <h4>O que ele faz</h4>
            <ul className="store-detail-caps">
              {detalhe.capacidades.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
            <h4>Conecta com</h4>
            <div className="store-detail-integracoes">
              {detalhe.integracoes.map((i) => (
                <span key={i}>{i}</span>
              ))}
            </div>
          </section>

          <section className="store-detail-col store-detail-preview" aria-label="Prévia da conversa">
            <h4>
              Experimente <small>prévia com dados simulados</small>
            </h4>
            <div className="store-preview-thread" ref={threadRef} aria-live="polite">
              {msgs.length === 0 && (
                <p className="store-preview-empty">Escolha uma pergunta abaixo para ver como o agente responde.</p>
              )}
              {msgs.map((m) => (
                <div key={m.id} className={`store-preview-msg is-${m.papel}`}>
                  {renderTexto(m.texto)}
                </div>
              ))}
              {pensando && (
                <div className="store-preview-msg is-agente is-typing" aria-label="Agente digitando">
                  <i />
                  <i />
                  <i />
                </div>
              )}
            </div>
            <div className="store-preview-perguntas">
              {detalhe.perguntas.map((p, i) => (
                <button
                  key={p.pergunta}
                  type="button"
                  disabled={pensando}
                  className={usadas.has(i) ? 'is-used' : ''}
                  onClick={() => perguntar(i)}
                >
                  {p.pergunta}
                </button>
              ))}
            </div>
          </section>
        </div>

        <footer className="store-detail-foot">
          {emDev ? (
            <>
              <span className="store-detail-foot-note">Este agente ainda está em desenvolvimento.</span>
              <button
                type="button"
                className={`store-btn-notify store-btn-notify-lg${interessado ? ' is-on' : ''}`}
                aria-pressed={interessado}
                onClick={onAlternarInteresse}
              >
                {interessado ? '✓ Você será avisado' : '🔔 Avise-me quando lançar'}
              </button>
            </>
          ) : item.instalado ? (
            <>
              <span className="store-detail-foot-note">Já contratado pela sua empresa.</span>
              <button type="button" className="store-btn-primary" onClick={onAbrirConversa}>
                Abrir conversa →
              </button>
            </>
          ) : (
            <>
              <span className="store-catalog-price">
                {preco}
                <small>/mês</small>
              </span>
              {isAdmin ? (
                <button type="button" className="store-btn-gold" onClick={onContratar}>
                  Contratar
                </button>
              ) : (
                <button type="button" className="store-btn-muted" disabled title="Peça a um Admin da empresa.">
                  Solicite ao Admin
                </button>
              )}
            </>
          )}
        </footer>
      </div>
    </div>
  )
}
