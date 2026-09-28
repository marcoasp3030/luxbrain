import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiFetch, ApiErro } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import loginBg from '../assets/images/login-bg.jpg'
import './Login.css'
import './AceitarPolitica.css'

type PoliticaApi = {
  texto: string
  hash: string
  precisa_aceitar: boolean
  politica_aceita_em: string | null
}

function formatarDataBrasil(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Sao_Paulo',
  }).format(d)
}

export default function AceitarPolitica() {
  const navigate = useNavigate()
  const { logout, marcarPoliticaAceita, precisaAceitarPolitica } = useAuth()
  const [texto, setTexto] = useState('')
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [concorda, setConcorda] = useState(false)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (!precisaAceitarPolitica) {
      navigate('/dashboard', { replace: true })
    }
  }, [precisaAceitarPolitica, navigate])

  useEffect(() => {
    let cancelado = false
    async function carregar() {
      setCarregando(true)
      setErro(null)
      try {
        const dados = await apiFetch<PoliticaApi>('/api/auth/politica-uso')
        if (cancelado) return
        setTexto(dados.texto)
        if (!dados.precisa_aceitar) {
          marcarPoliticaAceita(dados.politica_aceita_em)
          navigate('/dashboard', { replace: true })
        }
      } catch (err) {
        if (cancelado) return
        setErro(err instanceof ApiErro || err instanceof Error ? err.message : 'Erro ao carregar política')
      } finally {
        if (!cancelado) setCarregando(false)
      }
    }
    void carregar()
    return () => {
      cancelado = true
    }
  }, [marcarPoliticaAceita, navigate])

  async function confirmar() {
    if (!concorda) return
    setSalvando(true)
    setErro(null)
    try {
      const resp = await apiFetch<{ mensagem: string; politica_aceita_em: string }>(
        '/api/auth/aceitar-politica',
        { method: 'POST' },
      )
      marcarPoliticaAceita(resp.politica_aceita_em)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível registrar o aceite')
    } finally {
      setSalvando(false)
    }
  }

  async function sair() {
    await logout()
    navigate('/login', { replace: true })
  }

  const agoraLabel = formatarDataBrasil(new Date().toISOString())

  return (
    <main className="login-page politica-page">
      <div
        className="login-panel login-panel-form politica-panel"
        style={{ backgroundImage: `url(${loginBg})` }}
      >
        <article className="politica-card" aria-labelledby="politica-titulo">
          <header className="politica-card-header">
            <p className="politica-eyebrow">Obrigatório para continuar</p>
            <h1 id="politica-titulo" className="politica-titulo">
              Política de uso
            </h1>
            <p className="politica-intro">
              Leia o texto completo abaixo. O aceite fica registrado com data e hora no fuso de
              Brasília (America/Sao_Paulo).
            </p>
          </header>

          {carregando && <p className="politica-status">Carregando política...</p>}
          {erro && <p className="politica-status politica-status-error">{erro}</p>}

          {!carregando && !erro && (
            <>
              <section className="politica-texto" tabIndex={0} aria-label="Texto da política de uso">
                {texto.split(/\n+/).map((paragrafo, idx) => (
                  <p key={idx}>{paragrafo}</p>
                ))}
              </section>

              <div className="politica-aceite-box">
                <label className="politica-check">
                  <input
                    type="checkbox"
                    checked={concorda}
                    onChange={(e) => setConcorda(e.target.checked)}
                  />
                  <span>
                    <strong>Li e aceito</strong> a política de uso acima.
                  </span>
                </label>
                <p className="politica-data">
                  Data e hora do aceite: <time dateTime={new Date().toISOString()}>{agoraLabel}</time>
                </p>
              </div>

              <div className="politica-actions">
                <button
                  type="button"
                  className="politica-btn-primary"
                  disabled={!concorda || salvando}
                  onClick={() => void confirmar()}
                >
                  {salvando ? 'Registrando...' : 'Aceitar e continuar'}
                </button>
                <button type="button" className="politica-sair" onClick={() => void sair()}>
                  Sair sem aceitar
                </button>
              </div>
            </>
          )}
        </article>
      </div>

      <div className="login-panel login-panel-brand" aria-hidden="true">
        <img src="/images/logo-luxtia-2.jpg" alt="Luxtia" className="login-logo" />
        <p className="login-panel-brand-endosso">uma plataforma Luxtia</p>
      </div>
    </main>
  )
}
