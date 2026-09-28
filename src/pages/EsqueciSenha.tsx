import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../lib/api'
import loginBg from '../assets/images/login-bg.jpg'
import './Login.css'
import { notify } from '../lib/notifications'
import RecaptchaWidget, { RecaptchaWidgetHandle } from '../components/RecaptchaWidget'

type RecaptchaConfig = { habilitado: boolean; site_key: string }

export default function EsqueciSenha() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [recaptcha, setRecaptcha] = useState<RecaptchaConfig | null>(null)
  const [recaptchaToken, setRecaptchaToken] = useState<string | null>(null)
  const recaptchaRef = useRef<RecaptchaWidgetHandle>(null)

  useEffect(() => {
    let ativo = true
    apiFetch<RecaptchaConfig>('/api/configuracoes/publicas/recaptcha', { autenticado: false })
      .then((dados) => { if (ativo) setRecaptcha(dados) })
      .catch(() => { /* Sem reCAPTCHA configurado, segue normalmente. */ })
    return () => { ativo = false }
  }, [])

  const recaptchaExigido = Boolean(recaptcha?.habilitado && recaptcha.site_key)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setSent(false)
    try {
      await apiFetch<{ mensagem: string }>('/api/auth/esqueci-senha', {
        method: 'POST',
        body: { email, recaptcha_token: recaptchaToken },
        autenticado: false,
      })
      setSent(true)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro ao enviar email'
      notify(message)
      recaptchaRef.current?.reset()
      setRecaptchaToken(null)
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="login-page">
      <div
        className="login-panel login-panel-form"
        style={{ backgroundImage: `url(${loginBg})` }}
      >
        <div className="login-form-wrap">
          <h1 className="login-title">Esqueci minha senha</h1>

          {sent ? (
            <div className="login-reset-success">
              <p>Se o email <strong>{email}</strong> existir, enviamos instruções.</p>
              <p>Verifique sua caixa de entrada e o spam.</p>
              <Link to="/login" className="login-forgot">Voltar ao login</Link>
            </div>
          ) : (
            <form className="login-form" onSubmit={handleSubmit}>
              <label className="login-label">
                email
                <input
                  type="email"
                  className="login-input"
                  placeholder="Digite seu email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </label>

              <p className="login-reset-hint">
                Informe o email da sua conta e enviaremos um link para redefinir sua senha.
              </p>

              {recaptchaExigido && (
                <RecaptchaWidget ref={recaptchaRef} siteKey={recaptcha!.site_key} onChange={setRecaptchaToken} />
              )}

              <button
                type="submit"
                className="login-submit"
                disabled={loading || (recaptchaExigido && !recaptchaToken)}
              >
                {loading ? 'Enviando...' : 'Enviar link'}
              </button>

              <Link to="/login" className="login-forgot" style={{ alignSelf: 'center', marginTop: '1rem' }}>
                Voltar ao login
              </Link>
            </form>
          )}
        </div>

      </div>

      <div className="login-panel login-panel-brand" aria-hidden="true">
        <img
          src="/images/luxbrain-mark.png"
          alt="LuxBrain"
          className="login-logo"
        />
      </div>
    </main>
  )
}
