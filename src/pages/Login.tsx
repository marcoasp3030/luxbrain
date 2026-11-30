import { useEffect, useRef, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import loginBg from '../assets/images/login-bg.jpg'
import './Login.css'
import { notify } from '../lib/notifications'
import { apiFetch } from '../lib/api'
import RecaptchaWidget, { RecaptchaWidgetHandle } from '../components/RecaptchaWidget'
import { isHomologacaoBuild, limparAberturaSessao } from '../lib/ambiente'

type RecaptchaConfig = { habilitado: boolean; site_key: string }

type RedeSocial = { ativa: boolean; url: string }
type Rede = 'facebook' | 'instagram' | 'linkedin' | 'youtube' | 'whatsapp'
type RedesSociais = Record<Rede, RedeSocial>

const NOMES_REDES: Record<Rede, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
  whatsapp: 'WhatsApp',
}

function SocialIcon({ rede }: { rede: Rede }) {
  const props = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  }
  if (rede === 'facebook') return <svg {...props}><path d="M14 8h3V4h-3c-3 0-5 2-5 5v3H6v4h3v5h4v-5h3l1-4h-4V9c0-.7.3-1 1-1Z"/></svg>
  if (rede === 'instagram') return <svg {...props}><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".8" fill="currentColor" stroke="none"/></svg>
  if (rede === 'linkedin') return <svg {...props} fill="currentColor" stroke="none"><path d="M6.5 8.25H3.25V20H6.5V8.25ZM4.88 3A1.88 1.88 0 1 0 4.88 6.75 1.88 1.88 0 0 0 4.88 3ZM20.75 13.27C20.75 9.73 18.86 8.08 16.34 8.08c-2.03 0-2.94 1.12-3.45 1.9V8.25H9.64V20h3.25v-5.82c0-1.53.29-3.01 2.19-3.01 1.87 0 1.89 1.75 1.89 3.11V20h3.25l.53-6.73Z"/></svg>
  if (rede === 'youtube') return <svg {...props}><path d="M21 12c0 4-.5 6-1.3 6.7S16 20 12 20s-6.9-.5-7.7-1.3S3 16 3 12s.5-6 1.3-6.7S8 4 12 4s6.9.5 7.7 1.3S21 8 21 12Z"/><path d="m10 9 5 3-5 3Z"/></svg>
  return <svg {...props}><path d="M20 11.5a8 8 0 0 1-11.7 7.1L4 20l1.4-4.1A8 8 0 1 1 20 11.5Z"/><path d="M8.5 8.5c.5 3 2 4.5 5 5l1.2-1.2 2 .8c-.3 1.6-1.3 2.4-2.8 2.4-3 0-6.4-3.4-6.4-6.4 0-1.5.8-2.5 2.4-2.8l.8 2Z"/></svg>
}

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [redesSociais, setRedesSociais] = useState<RedesSociais | null>(null)
  const [recaptcha, setRecaptcha] = useState<RecaptchaConfig | null>(null)
  const [recaptchaToken, setRecaptchaToken] = useState<string | null>(null)
  const recaptchaRef = useRef<RecaptchaWidgetHandle>(null)
  const { login } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    let ativo = true
    apiFetch<RedesSociais>('/api/configuracoes/publicas/redes-sociais', { autenticado: false })
      .then((dados) => { if (ativo) setRedesSociais(dados) })
      .catch(() => { /* A indisponibilidade dos links não bloqueia o login. */ })
    apiFetch<RecaptchaConfig>('/api/configuracoes/publicas/recaptcha', { autenticado: false })
      .then((dados) => { if (ativo) setRecaptcha(dados) })
      .catch(() => { /* Sem reCAPTCHA configurado, login segue normalmente. */ })
    return () => { ativo = false }
  }, [])

  const recaptchaExigido = Boolean(recaptcha?.habilitado && recaptcha.site_key)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      const usuario = await login(email, password, recaptchaToken ?? undefined)
      if (isHomologacaoBuild) limparAberturaSessao()
      navigate(usuario.precisaAceitarPolitica ? '/aceitar-politica' : '/dashboard', { replace: true })
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao fazer login')
      // Token do reCAPTCHA é de uso único — precisa reverificar antes de tentar de novo.
      recaptchaRef.current?.reset()
      setRecaptchaToken(null)
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="login-page">
      <div className="login-panel login-panel-form" style={{ backgroundImage: `url(${loginBg})` }}>
        <div className="login-form-wrap">
          <p className="login-eyebrow">LuxBrain</p>
          <h1 className="login-title">Faça o seu login</h1>
          <form className="login-form" onSubmit={handleSubmit}>
            <label className="login-label">email
              <input type="email" className="login-input" placeholder="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
            </label>
            <label className="login-label">senha
              <input type="password" className="login-input" placeholder="senha" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
            </label>
            <Link to="/esqueci-senha" className="login-forgot">esqueci minha senha</Link>
            {recaptchaExigido && (
              <RecaptchaWidget ref={recaptchaRef} siteKey={recaptcha!.site_key} onChange={setRecaptchaToken} />
            )}
            <p className="login-reset-hint">Após o login, se a política de uso estiver pendente ou tiver sido atualizada, será necessário aceitá-la para continuar.</p>
            <button type="submit" className="login-submit" disabled={loading || (recaptchaExigido && !recaptchaToken)}>{loading ? 'Entrando...' : 'Entrar'}</button>
          </form>
        </div>
      </div>
      <div className="login-panel login-panel-brand">
        <img className="login-logo" src="/images/brand/luxbrain-logo.jpeg" alt="LuxBrain" />
        <p className="login-panel-brand-endosso">uma plataforma Luxtia</p>
        {redesSociais && (
          <nav className="login-social-links" aria-label="Redes sociais">
            {(Object.keys(redesSociais) as Rede[]).map((rede) => {
              const config = redesSociais[rede]
              if (!config.ativa || !config.url) return null
              return (
                <a key={rede} href={config.url} target="_blank" rel="noopener noreferrer" aria-label={NOMES_REDES[rede]} title={NOMES_REDES[rede]}>
                  <SocialIcon rede={rede} />
                </a>
              )
            })}
          </nav>
        )}
      </div>
    </main>
  )
}
