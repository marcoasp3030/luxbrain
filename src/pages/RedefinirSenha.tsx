import { useMemo, useState } from 'react'
import { useNavigate, Link, useSearchParams } from 'react-router-dom'
import { apiFetch } from '../lib/api'
import loginBg from '../assets/images/login-bg.jpg'
import './Login.css'
import { notify } from '../lib/notifications'

export default function RedefinirSenha() {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const token = useMemo(() => searchParams.get('token')?.trim() ?? '', [searchParams])
  const isRecovery = token.length > 0

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (password !== confirmPassword) {
      notify('As senhas não coincidem.')
      return
    }
    if (password.length < 8) {
      notify('A senha deve ter pelo menos 8 caracteres.')
      return
    }
    setLoading(true)
    try {
      await apiFetch<{ mensagem: string }>('/api/auth/redefinir-senha', {
        method: 'POST',
        body: { token, nova_senha: password },
        autenticado: false,
      })
      notify('Senha alterada com sucesso! Faça login com sua nova senha.')
      navigate('/login', { replace: true })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro ao redefinir senha'
      notify(message)
    } finally {
      setLoading(false)
    }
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
                minLength={8}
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
                minLength={8}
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
