import { FormEvent, useRef, useState } from 'react'
import { apiFetch, ApiErro, LoginResposta, salvarToken, UsuarioApi } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { notify } from '../lib/notifications'
import AppSidebar from '../components/AppSidebar'
import AppHamburger from '../components/AppHamburger'
import AppPageHeader from '../components/AppPageHeader'
import { getUserInitials, useResponsiveSidebar } from '../components/pageChrome'
import './Perfil.css'

const MAX_AVATAR_BYTES = 2 * 1024 * 1024

export default function Perfil() {
  const { user, atualizarUsuario } = useAuth()
  const [isSidebarOpen, setIsSidebarOpen] = useResponsiveSidebar()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [avatarBroken, setAvatarBroken] = useState(false)

  const [nome, setNome] = useState(user?.name ?? '')
  const [salvandoPerfil, setSalvandoPerfil] = useState(false)
  const [enviandoAvatar, setEnviandoAvatar] = useState(false)

  const [senhaAtual, setSenhaAtual] = useState('')
  const [novaSenha, setNovaSenha] = useState('')
  const [confirmarSenha, setConfirmarSenha] = useState('')
  const [trocandoSenha, setTrocandoSenha] = useState(false)

  const initials = getUserInitials(user?.name || 'Usuário')
  const nomeAlterado = nome.trim() !== '' && nome.trim() !== (user?.name ?? '')

  async function handleAvatarSelecionado(file: File | undefined) {
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      notify('Use uma imagem PNG, JPEG ou WebP.', 'error')
      return
    }
    if (file.size > MAX_AVATAR_BYTES) {
      notify('A foto deve ter no máximo 2 MB.', 'error')
      return
    }
    setEnviandoAvatar(true)
    try {
      const body = new FormData()
      body.append('arquivo', file)
      const usuario = await apiFetch<UsuarioApi>('/api/auth/eu/avatar', { method: 'POST', body })
      atualizarUsuario(usuario)
      setAvatarBroken(false)
      notify('Foto de perfil atualizada.', 'success')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao enviar a foto', 'error')
    } finally {
      setEnviandoAvatar(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  async function handleRemoverAvatar() {
    setEnviandoAvatar(true)
    try {
      const usuario = await apiFetch<UsuarioApi>('/api/auth/eu/avatar', { method: 'DELETE' })
      atualizarUsuario(usuario)
      notify('Foto de perfil removida.', 'success')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao remover a foto', 'error')
    } finally {
      setEnviandoAvatar(false)
    }
  }

  async function salvarPerfil(event: FormEvent) {
    event.preventDefault()
    setSalvandoPerfil(true)
    try {
      const usuario = await apiFetch<UsuarioApi>('/api/auth/eu', {
        method: 'PUT',
        body: { nome_completo: nome.trim() },
      })
      atualizarUsuario(usuario)
      notify('Dados do perfil salvos.', 'success')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao salvar', 'error')
    } finally {
      setSalvandoPerfil(false)
    }
  }

  async function trocarSenha(event: FormEvent) {
    event.preventDefault()
    if (novaSenha !== confirmarSenha) {
      notify('A confirmação não bate com a nova senha.', 'error')
      return
    }
    setTrocandoSenha(true)
    try {
      const resposta = await apiFetch<LoginResposta>('/api/auth/eu/trocar-senha', {
        method: 'POST',
        body: { senha_atual: senhaAtual, nova_senha: novaSenha },
      })
      // A troca de senha invalida o token atual (ver app/dependencias.py) —
      // sem salvar o token novo devolvido aqui, a próxima chamada à API
      // deslogaria o usuário na hora.
      salvarToken(resposta.access_token)
      atualizarUsuario(resposta.usuario)
      setSenhaAtual('')
      setNovaSenha('')
      setConfirmarSenha('')
      notify('Senha alterada com sucesso.', 'success')
    } catch (err) {
      notify(err instanceof ApiErro || err instanceof Error ? err.message : 'Erro ao trocar a senha', 'error')
    } finally {
      setTrocandoSenha(false)
    }
  }

  return (
    <main className={`dashboard-page admin-mode ${isSidebarOpen ? '' : 'sidebar-hidden'}`}>
      <div className="dashboard-overlay" />
      <AppSidebar active="perfil" />

      <section className="dashboard-content">
        <AppHamburger
          isSidebarOpen={isSidebarOpen}
          onToggle={() => setIsSidebarOpen((prev) => !prev)}
        />
        <AppPageHeader breadcrumb="Minha conta" title="Meu perfil" />

        <section className="admin-view perfil-view">
          <article className="perfil-card">
            <header className="perfil-card-header">
              <div>
                <h2>Foto do perfil</h2>
                <p>Aparece no cabeçalho e em qualquer lugar que mostre quem você é na plataforma.</p>
              </div>
            </header>
            <div className="perfil-avatar-row">
              <span className="perfil-avatar-preview" aria-hidden="true">
                {user?.avatar && !avatarBroken ? (
                  <img src={user.avatar} alt="" onError={() => setAvatarBroken(true)} />
                ) : (
                  initials
                )}
              </span>
              <div className="perfil-avatar-actions">
                <label className="perfil-avatar-upload-btn">
                  {enviandoAvatar ? 'Enviando...' : user?.avatar ? 'Trocar foto' : 'Adicionar foto'}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={enviandoAvatar}
                    onChange={(e) => void handleAvatarSelecionado(e.target.files?.[0])}
                  />
                </label>
                {user?.avatar && (
                  <button
                    type="button"
                    className="perfil-avatar-remove-btn"
                    disabled={enviandoAvatar}
                    onClick={() => void handleRemoverAvatar()}
                  >
                    Remover foto
                  </button>
                )}
                <small>PNG, JPEG ou WebP · máximo 2 MB</small>
              </div>
            </div>
          </article>

          <form className="perfil-card" onSubmit={salvarPerfil}>
            <header className="perfil-card-header">
              <div>
                <h2>Dados pessoais</h2>
                <p>Nome exibido para você e para o restante da equipe.</p>
              </div>
            </header>
            <div className="perfil-fields-grid">
              <label className="perfil-field">
                <span>Nome completo</span>
                <input
                  type="text"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  minLength={3}
                  maxLength={120}
                  required
                />
              </label>
              <label className="perfil-field">
                <span>Email</span>
                <input type="email" value={user?.email ?? ''} disabled title="Fale com o administrador para trocar o email de login." />
              </label>
              <label className="perfil-field">
                <span>Empresa</span>
                <input type="text" value={user?.empresaNome ?? '—'} disabled />
              </label>
              <label className="perfil-field">
                <span>Papel</span>
                <input type="text" value={user?.role ?? '—'} disabled />
              </label>
            </div>
            <div className="perfil-actions">
              <button type="submit" className="perfil-save-btn" disabled={salvandoPerfil || !nomeAlterado}>
                {salvandoPerfil ? 'Salvando...' : 'Salvar alterações'}
              </button>
            </div>
          </form>

          <form className="perfil-card" onSubmit={trocarSenha}>
            <header className="perfil-card-header">
              <div>
                <h2>Segurança</h2>
                <p>Trocar a senha encerra qualquer outra sessão aberta com a senha antiga.</p>
              </div>
            </header>
            <div className="perfil-fields-grid">
              <label className="perfil-field">
                <span>Senha atual</span>
                <input
                  type="password"
                  value={senhaAtual}
                  onChange={(e) => setSenhaAtual(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </label>
              <label className="perfil-field">
                <span>Nova senha</span>
                <input
                  type="password"
                  value={novaSenha}
                  onChange={(e) => setNovaSenha(e.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                />
              </label>
              <label className="perfil-field">
                <span>Confirmar nova senha</span>
                <input
                  type="password"
                  value={confirmarSenha}
                  onChange={(e) => setConfirmarSenha(e.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                />
              </label>
            </div>
            <p className="perfil-hint">Use 8+ caracteres com letras e números.</p>
            <div className="perfil-actions">
              <button type="submit" className="perfil-save-btn" disabled={trocandoSenha}>
                {trocandoSenha ? 'Trocando...' : 'Trocar senha'}
              </button>
            </div>
          </form>
        </section>
      </section>
    </main>
  )
}
