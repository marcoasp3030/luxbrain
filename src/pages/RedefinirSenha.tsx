import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import loginBg from '../assets/images/login-bg.jpg'
import './Login.css'

function getHashParam(key: string): string | null {
  const hash = window.location.hash.slice(1)
  const params = new URLSearchParams(hash)
  return params.get(key)
}

export default function RedefinirSenha() {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [isRecovery, setIsRecovery] = useState<boolean | null>(null)

  const navigate = useNavigate()

  useEffect(() => {
    const type = getHashParam('type')
    const hasTokens = getHashParam('access_token') || getHashParam('refresh_token')
    const hasRecoveryParams = type === 'recovery' || !!hasTokens

    if (!hasRecoveryParams) {
      setIsRecovery(false)
      return
    }

    const checkSession = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      setIsRecovery(!!session)
    }
    checkSession()
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (password !== confirmPassword) {
      alert('As senhas não coincidem.')
      return
    }
    if (password.length < 6) {
      alert('A senha deve ter pelo menos 6 caracteres.')
      return
    }
    setLoading(true)
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      alert('Senha alterada com sucesso! Faça login com sua nova senha.')
      await supabase.auth.signOut()
      navigate('/login', { replace: true })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro ao redefinir senha'
      alert(message)
    } finally {
      setLoading(false)
    }
  }

  if (isRecovery === null) {
    return (
      <main className="login-page">
        <div className="login-panel login-panel-form" style={{ backgroundImage: `url(${loginBg})` }}>
          <div className="login-form-wrap">
            <p className="login-reset-hint">Verificando link...</p>
          </div>
        </div>
      </main>
    )
  }

  if (!isRecovery) {
    return (
      <main className="login-page">
        <div className="login-panel login-panel-form" style={{ backgroundImage: `url(${loginBg})` }}>
          <div className="login-form-wrap">
            <h1 className="login-title">Link inválido ou expirado</h1>
            <p className="login-reset-hint">
              O link de redefinição de senha é inválido ou já expirou. Solicite um novo link.
            </p>
            <Link to="/esqueci-senha" className="login-forgot">Solicitar novo link</Link>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="login-page">
      <div
        className="login-panel login-panel-form"
        style={{ backgroundImage: `url(${loginBg})` }}
      >
        <div className="login-form-wrap">
          <h1 className="login-title">Nova senha</h1>

          <form className="login-form" onSubmit={handleSubmit}>
            <label className="login-label">
              nova senha
              <input
                type="password"
                className="login-input"
                placeholder="Digite sua nova senha"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                required
                minLength={6}
              />
            </label>

            <label className="login-label">
              confirmar senha
              <input
                type="password"
                className="login-input"
                placeholder="Confirme sua nova senha"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                required
                minLength={6}
              />
            </label>

            <button
              type="submit"
              className="login-submit"
              disabled={loading}
            >
              {loading ? 'Salvando...' : 'Redefinir senha'}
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
