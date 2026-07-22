import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import loginBg from '../assets/images/login-bg.jpg'
import './Login.css'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [agreeTerms, setAgreeTerms] = useState(false)
  const [loading, setLoading] = useState(false)
  const { login } = useAuth()
  const navigate = useNavigate()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!agreeTerms) return
    setLoading(true)
    try {
      await login(email, password)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro ao fazer login'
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
          <h1 className="login-title">Faça o seu login</h1>

          <form className="login-form" onSubmit={handleSubmit}>
            <label className="login-label">
              email
              <input
                type="email"
                className="login-input"
                placeholder="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                required
              />
            </label>

            <label className="login-label">
              senha
              <input
                type="password"
                className="login-input"
                placeholder="senha"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </label>

            <Link to="/esqueci-senha" className="login-forgot">
              esqueci minha senha
            </Link>

            <label className="login-checkbox-wrap">
              <input
                type="checkbox"
                className="login-checkbox"
                checked={agreeTerms}
                onChange={(e) => setAgreeTerms(e.target.checked)}
              />
              <span>
                Li e concordo com a{' '}
                <a href="/politica-privacidade" className="login-link">
                  Política de Privacidade
                </a>{' '}
                e os{' '}
                <a href="/termos-uso" className="login-link">
                  Termos de Uso
                </a>
                .
              </span>
            </label>

            <button
              type="submit"
              className="login-submit"
              disabled={!agreeTerms || loading}
            >
              {loading ? 'Entrando...' : 'Entrar'}
            </button>
          </form>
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
