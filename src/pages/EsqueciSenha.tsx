import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import loginBg from '../assets/images/login-bg.jpg'
import './Login.css'

export default function EsqueciSenha() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setSent(false)
    try {
      const redirectTo = `${window.location.origin}/redefinir-senha`
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
      if (error) throw error
      setSent(true)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro ao enviar email'
      alert(message)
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
              <p>Enviamos um link para <strong>{email}</strong>.</p>
              <p>Verifique sua caixa de entrada e clique no link para redefinir sua senha.</p>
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

              <button
                type="submit"
                className="login-submit"
                disabled={loading}
              >
                {loading ? 'Enviando...' : 'Enviar link'}
              </button>

              <Link to="/login" className="login-forgot" style={{ alignSelf: 'center', marginTop: '1rem' }}>
                Voltar ao login
              </Link>
            </form>
          )}
        </div>

        <div className="login-brand-bottom">
          <img
            src="/images/logo-login-bottom.jpg"
            alt="Luxtia"
            className="login-brand-logo-img"
          />
        </div>
      </div>

      <div className="login-panel login-panel-brand" aria-hidden="true">
        <img
          src="/images/logo-luxtia-2.jpg"
          alt="Luxtia"
          className="login-logo"
        />
      </div>
    </main>
  )
}
