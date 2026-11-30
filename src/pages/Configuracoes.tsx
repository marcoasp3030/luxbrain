import { FormEvent, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { apiFetch, ApiErro } from '../lib/api'
import AppSidebar from '../components/AppSidebar'
import AppHamburger from '../components/AppHamburger'
import AppPageHeader from '../components/AppPageHeader'
import { useResponsiveSidebar } from '../components/pageChrome'
import ConfigTokensArquivos from '../components/ConfigTokensArquivos'
import './Configuracoes.css'

type UsuariosPerfis = {
  descricao_admin: string
  descricao_operacional: string
  permitir_auto_cadastro: boolean
}

type PoliticasUso = {
  texto: string
}

type RegrasLiberacao = {
  bloquear_usuarios_inativos: boolean
  exigir_aprovacao_admin: boolean
  bloquear_acesso_fora_horario: boolean
  horario_inicio: string
  horario_fim: string
  dias_uteis_apenas: boolean
  mensagem_bloqueio: string
}

type EmailSmtp = {
  recuperacao_habilitada: boolean
  host: string
  porta: number
  usuario: string
  usar_tls: boolean
  usar_ssl: boolean
  email_remetente: string
  nome_remetente: string
  senha_configurada: boolean
}

type Recaptcha = {
  habilitado: boolean
  site_key: string
  secret_configurada: boolean
}

type RedeSocial = { ativa: boolean; url: string }

type RedesSociais = {
  facebook: RedeSocial
  instagram: RedeSocial
  linkedin: RedeSocial
  youtube: RedeSocial
  whatsapp: RedeSocial
}

type ConfiguracoesApi = {
  usuarios_perfis: UsuariosPerfis
  politicas_uso: PoliticasUso
  regras_liberacao: RegrasLiberacao
  email_smtp: EmailSmtp
  recaptcha: Recaptcha
  redes_sociais: RedesSociais
}

type ConfigSecao =
  | 'usuarios-perfis'
  | 'politicas-uso'
  | 'regras-liberacao'
  | 'email-smtp'
  | 'recaptcha'
  | 'redes-sociais'
  | 'token'
  | 'documentacao'

const DEFAULT_USUARIOS: UsuariosPerfis = {
  descricao_admin: 'Acesso total: usuários, agentes, financeiro e configurações. Único perfil que pode contratar ou cancelar agentes na AI Store.',
  descricao_operacional: 'Acesso a dashboard, agentes já contratados e chat. Não pode contratar nem cancelar agentes — precisa pedir a um Admin.',
  permitir_auto_cadastro: false,
}

const DEFAULT_POLITICAS: PoliticasUso = {
  texto:
    'O uso da plataforma Luxbrain / Luxtia AI deve respeitar a confidencialidade dos dados da empresa.',
}

const DEFAULT_REGRAS: RegrasLiberacao = {
  bloquear_usuarios_inativos: true,
  exigir_aprovacao_admin: true,
  bloquear_acesso_fora_horario: false,
  horario_inicio: '08:00',
  horario_fim: '18:00',
  dias_uteis_apenas: true,
  mensagem_bloqueio: 'Seu acesso está temporariamente bloqueado. Contate o administrador.',
}

const DEFAULT_REDES: RedesSociais = {
  facebook: { ativa: false, url: "" },
  instagram: { ativa: false, url: "" },
  linkedin: { ativa: false, url: "" },
  youtube: { ativa: false, url: "" },
  whatsapp: { ativa: false, url: "" },
}

const REDES: Array<{ chave: keyof RedesSociais; nome: string; placeholder: string }> = [
  { chave: "facebook", nome: "Facebook", placeholder: "https://facebook.com/sua-pagina" },
  { chave: "instagram", nome: "Instagram", placeholder: "https://instagram.com/seu-perfil" },
  { chave: "linkedin", nome: "LinkedIn", placeholder: "https://linkedin.com/company/sua-empresa" },
  { chave: "youtube", nome: "YouTube", placeholder: "https://youtube.com/@seu-canal" },
  { chave: "whatsapp", nome: "WhatsApp", placeholder: "https://wa.me/5511999999999" },
]

const DEFAULT_SMTP: EmailSmtp = {
  recuperacao_habilitada: false,
  host: '',
  porta: 587,
  usuario: '',
  usar_tls: true,
  usar_ssl: false,
  email_remetente: '',
  nome_remetente: 'Luxbrain',
  senha_configurada: false,
}

const DEFAULT_RECAPTCHA: Recaptcha = {
  habilitado: false,
  site_key: '',
  secret_configurada: false,
}

function secaoDaRota(pathname: string): ConfigSecao {
  if (pathname.startsWith('/configuracoes/politicas-uso')) return 'politicas-uso'
  if (pathname.startsWith('/configuracoes/regras-liberacao')) return 'regras-liberacao'
  if (pathname.startsWith('/configuracoes/email-smtp')) return 'email-smtp'
  if (pathname.startsWith('/configuracoes/recaptcha')) return 'recaptcha'
  if (pathname.startsWith('/configuracoes/redes-sociais')) return 'redes-sociais'
  if (pathname.startsWith('/configuracoes/token')) return 'token'
  if (pathname.startsWith('/configuracoes/documentacao')) return 'documentacao'
  return 'usuarios-perfis'
}

export default function Configuracoes() {
  const location = useLocation()
  const navigate = useNavigate()
  const secao = secaoDaRota(location.pathname)

  const [isSidebarOpen, setIsSidebarOpen] = useResponsiveSidebar()
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [sucesso, setSucesso] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [testando, setTestando] = useState(false)

  const [usuariosPerfis, setUsuariosPerfis] = useState<UsuariosPerfis>(DEFAULT_USUARIOS)
  const [politicasUso, setPoliticasUso] = useState<PoliticasUso>(DEFAULT_POLITICAS)
  const [regrasLiberacao, setRegrasLiberacao] = useState<RegrasLiberacao>(DEFAULT_REGRAS)
  const [emailSmtp, setEmailSmtp] = useState<EmailSmtp>(DEFAULT_SMTP)
  const [recaptcha, setRecaptcha] = useState<Recaptcha>(DEFAULT_RECAPTCHA)
  const [redesSociais, setRedesSociais] = useState<RedesSociais>(DEFAULT_REDES)
  const [senhaSmtp, setSenhaSmtp] = useState('')
  const [secretRecaptcha, setSecretRecaptcha] = useState('')
  const [emailTeste, setEmailTeste] = useState('')

  useEffect(() => {
    let cancelado = false

    async function carregar() {
      setCarregando(true)
      setErro(null)
      try {
        const dados = await apiFetch<ConfiguracoesApi>('/api/configuracoes')
        if (cancelado) return
        setUsuariosPerfis(dados.usuarios_perfis ?? DEFAULT_USUARIOS)
        setPoliticasUso(dados.politicas_uso ?? DEFAULT_POLITICAS)
        setRegrasLiberacao(dados.regras_liberacao ?? DEFAULT_REGRAS)
        setEmailSmtp(dados.email_smtp ?? DEFAULT_SMTP)
        setRecaptcha(dados.recaptcha ?? DEFAULT_RECAPTCHA)
        setRedesSociais(dados.redes_sociais ?? DEFAULT_REDES)
        setSenhaSmtp('')
        setSecretRecaptcha('')
      } catch (err) {
        if (cancelado) return
        setErro(err instanceof ApiErro || err instanceof Error ? err.message : 'Erro ao carregar')
      } finally {
        if (!cancelado) setCarregando(false)
      }
    }

    void carregar()
    return () => {
      cancelado = true
    }
  }, [])

  async function salvarUsuariosPerfis(event: FormEvent) {
    event.preventDefault()
    setSalvando(true)
    setErro(null)
    setSucesso(null)
    try {
      const salvos = await apiFetch<UsuariosPerfis>('/api/configuracoes/usuarios-perfis', {
        method: 'PUT',
        body: usuariosPerfis,
      })
      setUsuariosPerfis(salvos)
      setSucesso('Usuários e perfis salvos.')
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar')
    } finally {
      setSalvando(false)
    }
  }

  async function salvarPoliticas(event: FormEvent) {
    event.preventDefault()
    setSalvando(true)
    setErro(null)
    setSucesso(null)
    try {
      const salvos = await apiFetch<PoliticasUso>('/api/configuracoes/politicas-uso', {
        method: 'PUT',
        body: politicasUso,
      })
      setPoliticasUso(salvos)
      setSucesso('Políticas de uso salvas.')
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar')
    } finally {
      setSalvando(false)
    }
  }

  async function salvarRegras(event: FormEvent) {
    event.preventDefault()
    setSalvando(true)
    setErro(null)
    setSucesso(null)
    try {
      const salvos = await apiFetch<RegrasLiberacao>('/api/configuracoes/regras-liberacao', {
        method: 'PUT',
        body: regrasLiberacao,
      })
      setRegrasLiberacao(salvos)
      setSucesso('Regras de liberação e bloqueio salvas.')
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar')
    } finally {
      setSalvando(false)
    }
  }

  async function salvarEmailSmtp(event: FormEvent) {
    event.preventDefault()
    setSalvando(true)
    setErro(null)
    setSucesso(null)
    try {
      const salvos = await apiFetch<EmailSmtp>('/api/configuracoes/email-smtp', {
        method: 'PUT',
        body: {
          recuperacao_habilitada: emailSmtp.recuperacao_habilitada,
          host: emailSmtp.host,
          porta: Number(emailSmtp.porta) || 587,
          usuario: emailSmtp.usuario,
          senha: senhaSmtp,
          usar_tls: emailSmtp.usar_tls,
          usar_ssl: emailSmtp.usar_ssl,
          email_remetente: emailSmtp.email_remetente,
          nome_remetente: emailSmtp.nome_remetente,
        },
      })
      setEmailSmtp(salvos)
      setSenhaSmtp('')
      setSucesso('Configuração de e-mail / SMTP salva.')
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar')
    } finally {
      setSalvando(false)
    }
  }

  async function salvarRecaptcha(event: FormEvent) {
    event.preventDefault()
    setSalvando(true)
    setErro(null)
    setSucesso(null)
    try {
      const salvo = await apiFetch<Recaptcha>('/api/configuracoes/recaptcha', {
        method: 'PUT',
        body: {
          habilitado: recaptcha.habilitado,
          site_key: recaptcha.site_key,
          secret_key: secretRecaptcha,
        },
      })
      setRecaptcha(salvo)
      setSecretRecaptcha('')
      setSucesso('Configuração de reCAPTCHA salva.')
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao salvar')
    } finally {
      setSalvando(false)
    }
  }

  async function salvarRedesSociais(event: FormEvent) {
    event.preventDefault()
    setSalvando(true)
    setErro(null)
    setSucesso(null)
    try {
      const salvas = await apiFetch<RedesSociais>("/api/configuracoes/redes-sociais", {
        method: "PUT",
        body: redesSociais,
      })
      setRedesSociais(salvas)
      setSucesso("Redes sociais salvas.")
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Erro ao salvar")
    } finally {
      setSalvando(false)
    }
  }

  async function testarSmtp() {
    if (!emailTeste.trim()) {
      setErro('Informe um e-mail de destino para o teste.')
      return
    }
    setTestando(true)
    setErro(null)
    setSucesso(null)
    try {
      const resultado = await apiFetch<{ sucesso: boolean; mensagem: string }>(
        '/api/configuracoes/testar-smtp',
        {
          method: 'POST',
          body: { email_destino: emailTeste.trim() },
        },
      )
      if (resultado.sucesso) {
        setSucesso(resultado.mensagem)
      } else {
        setErro(resultado.mensagem)
      }
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao testar SMTP')
    } finally {
      setTestando(false)
    }
  }

  const breadcrumb =
    secao === 'politicas-uso'
      ? 'Configurações / Políticas de uso'
      : secao === 'regras-liberacao'
        ? 'Configurações / Regras de liberação'
        : secao === 'email-smtp'
          ? 'Configurações / E-mail e SMTP'
          : secao === 'recaptcha'
            ? 'Configurações / reCAPTCHA'
            : secao === 'redes-sociais'
            ? 'Configurações / Redes sociais'
            : secao === 'token'
              ? 'Configurações / Token'
            : secao === 'documentacao'
              ? 'Configurações / Documentação'
              : 'Configurações / Usuários e perfis'

  return (
    <main className={`dashboard-page admin-mode ${isSidebarOpen ? '' : 'sidebar-hidden'}`}>
      <div className="dashboard-overlay" />
      <AppSidebar active="configuracoes" />

      <section className="dashboard-content">
        <AppHamburger
          isSidebarOpen={isSidebarOpen}
          onToggle={() => setIsSidebarOpen((prev) => !prev)}
        />
        <AppPageHeader breadcrumb={breadcrumb} title="Configurações" />

        <section className="admin-view config-view">
          <nav className="admin-section-tabs" aria-label="Seções de configurações">
            <button
              type="button"
              className={`admin-section-tab ${secao === 'usuarios-perfis' ? 'admin-section-tab-active' : ''}`}
              onClick={() => navigate('/configuracoes')}
            >
              Usuários e perfis
            </button>
            <button
              type="button"
              className={`admin-section-tab ${secao === 'politicas-uso' ? 'admin-section-tab-active' : ''}`}
              onClick={() => navigate('/configuracoes/politicas-uso')}
            >
              Políticas de uso
            </button>
            <button
              type="button"
              className={`admin-section-tab ${secao === 'regras-liberacao' ? 'admin-section-tab-active' : ''}`}
              onClick={() => navigate('/configuracoes/regras-liberacao')}
            >
              Regras de liberação
            </button>
            <button
              type="button"
              className={`admin-section-tab ${secao === 'email-smtp' ? 'admin-section-tab-active' : ''}`}
              onClick={() => navigate('/configuracoes/email-smtp')}
            >
              E-mail e SMTP
            </button>
            <button
              type="button"
              className={`admin-section-tab ${secao === 'recaptcha' ? 'admin-section-tab-active' : ''}`}
              onClick={() => navigate('/configuracoes/recaptcha')}
            >
              reCAPTCHA
            </button>
            <button
              type="button"
              className={`admin-section-tab ${secao === "redes-sociais" ? "admin-section-tab-active" : ""}`}
              onClick={() => navigate("/configuracoes/redes-sociais")}
            >
              Redes sociais
            </button>
            <button
              type="button"
              className={`admin-section-tab ${secao === 'token' ? 'admin-section-tab-active' : ''}`}
              onClick={() => navigate('/configuracoes/token')}
            >
              Token
            </button>
            <button
              type="button"
              className={`admin-section-tab ${secao === "documentacao" ? "admin-section-tab-active" : ""}`}
              onClick={() => navigate("/configuracoes/documentacao")}
            >
              Documentação
            </button>
          </nav>

          {carregando && <p className="config-status">Carregando configurações...</p>}
          {erro && <p className="config-status config-status-error">{erro}</p>}
          {sucesso && <p className="config-status config-status-ok">{sucesso}</p>}

          {!carregando && secao === 'usuarios-perfis' && (
            <form className="config-card" onSubmit={salvarUsuariosPerfis}>
              <header className="config-card-header">
                <div>
                  <h2>Usuários e perfis</h2>
                  <p>Defina o que cada perfil pode fazer na plataforma.</p>
                </div>
                <button
                  type="button"
                  className="config-link-btn"
                  onClick={() => navigate('/administracao')}
                >
                  Gerenciar usuários
                </button>
              </header>

              <div className="config-perfis-grid">
                <article className="config-perfil-card">
                  <h3>Admin</h3>
                  <label className="config-field">
                    <span>Descrição do perfil</span>
                    <textarea
                      value={usuariosPerfis.descricao_admin}
                      onChange={(e) =>
                        setUsuariosPerfis((prev) => ({
                          ...prev,
                          descricao_admin: e.target.value,
                        }))
                      }
                      rows={4}
                      required
                    />
                  </label>
                </article>

                <article className="config-perfil-card">
                  <h3>Colaborador</h3>
                  <label className="config-field">
                    <span>Descrição do perfil</span>
                    <textarea
                      value={usuariosPerfis.descricao_operacional}
                      onChange={(e) =>
                        setUsuariosPerfis((prev) => ({
                          ...prev,
                          descricao_operacional: e.target.value,
                        }))
                      }
                      rows={4}
                      required
                    />
                  </label>
                </article>
              </div>

              <label className="config-check">
                <input
                  type="checkbox"
                  checked={usuariosPerfis.permitir_auto_cadastro}
                  onChange={(e) =>
                    setUsuariosPerfis((prev) => ({
                      ...prev,
                      permitir_auto_cadastro: e.target.checked,
                    }))
                  }
                />
                <span>Permitir auto-cadastro de novos usuários (requer aprovação se a regra estiver ativa)</span>
              </label>

              <div className="config-actions">
                <button type="submit" className="config-save-btn" disabled={salvando}>
                  {salvando ? 'Salvando...' : 'Salvar usuários e perfis'}
                </button>
              </div>
            </form>
          )}

          {!carregando && secao === 'politicas-uso' && (
            <form className="config-card" onSubmit={salvarPoliticas}>
              <header className="config-card-header">
                <div>
                  <h2>Políticas de uso</h2>
                  <p>
                    Texto oficial exibido no aceite obrigatório após o login. Ao alterar o conteúdo,
                    todos os usuários precisarão aceitar novamente (com data e hora).
                  </p>
                </div>
              </header>

              <label className="config-field">
                <span>Conteúdo da política</span>
                <textarea
                  className="config-textarea-lg"
                  value={politicasUso.texto}
                  onChange={(e) => setPoliticasUso({ texto: e.target.value })}
                  rows={14}
                  required
                />
              </label>

              <div className="config-actions">
                <button type="submit" className="config-save-btn" disabled={salvando}>
                  {salvando ? 'Salvando...' : 'Salvar políticas de uso'}
                </button>
              </div>
            </form>
          )}

          {!carregando && secao === 'regras-liberacao' && (
            <form className="config-card" onSubmit={salvarRegras}>
              <header className="config-card-header">
                <div>
                  <h2>Regras de liberação e bloqueio</h2>
                  <p>Controle quando e como usuários podem acessar o sistema.</p>
                </div>
              </header>

              <div className="config-rules-list">
                <label className="config-check">
                  <input
                    type="checkbox"
                    checked={regrasLiberacao.bloquear_usuarios_inativos}
                    onChange={(e) =>
                      setRegrasLiberacao((prev) => ({
                        ...prev,
                        bloquear_usuarios_inativos: e.target.checked,
                      }))
                    }
                  />
                  <span>Bloquear login de usuários com status Inativo</span>
                </label>

                <label className="config-check">
                  <input
                    type="checkbox"
                    checked={regrasLiberacao.exigir_aprovacao_admin}
                    onChange={(e) =>
                      setRegrasLiberacao((prev) => ({
                        ...prev,
                        exigir_aprovacao_admin: e.target.checked,
                      }))
                    }
                  />
                  <span>Exigir aprovação do Admin para novos acessos por auto-cadastro</span>
                </label>

                <label className="config-check">
                  <input
                    type="checkbox"
                    checked={regrasLiberacao.bloquear_acesso_fora_horario}
                    onChange={(e) =>
                      setRegrasLiberacao((prev) => ({
                        ...prev,
                        bloquear_acesso_fora_horario: e.target.checked,
                      }))
                    }
                  />
                  <span>Bloquear usuários operacionais fora do horário permitido</span>
                </label>

                <label className="config-check">
                  <input
                    type="checkbox"
                    checked={regrasLiberacao.dias_uteis_apenas}
                    onChange={(e) =>
                      setRegrasLiberacao((prev) => ({
                        ...prev,
                        dias_uteis_apenas: e.target.checked,
                      }))
                    }
                  />
                  <span>Permitir usuários operacionais apenas em dias úteis (Admins mantêm acesso de emergência)</span>
                </label>
              </div>

              <div className="config-hours-grid">
                <label className="config-field">
                  <span>Horário início</span>
                  <input
                    type="time"
                    value={regrasLiberacao.horario_inicio}
                    onChange={(e) =>
                      setRegrasLiberacao((prev) => ({
                        ...prev,
                        horario_inicio: e.target.value,
                      }))
                    }
                  />
                </label>
                <label className="config-field">
                  <span>Horário fim</span>
                  <input
                    type="time"
                    value={regrasLiberacao.horario_fim}
                    onChange={(e) =>
                      setRegrasLiberacao((prev) => ({
                        ...prev,
                        horario_fim: e.target.value,
                      }))
                    }
                  />
                </label>
              </div>

              <label className="config-field">
                <span>Mensagem de bloqueio</span>
                <textarea
                  value={regrasLiberacao.mensagem_bloqueio}
                  onChange={(e) =>
                    setRegrasLiberacao((prev) => ({
                      ...prev,
                      mensagem_bloqueio: e.target.value,
                    }))
                  }
                  rows={3}
                  required
                />
              </label>

              <div className="config-actions">
                <button type="submit" className="config-save-btn" disabled={salvando}>
                  {salvando ? 'Salvando...' : 'Salvar regras'}
                </button>
              </div>
            </form>
          )}

          {!carregando && secao === "redes-sociais" && (
            <form className="config-card" onSubmit={salvarRedesSociais}>
              <header className="config-card-header"><div>
                <h2>Redes sociais</h2>
                <p>Configure os links e escolha quais ícones serão exibidos na página de login.</p>
              </div></header>
              <div className="config-social-list">
                {REDES.map((rede) => {
                  const config = redesSociais[rede.chave]
                  return (
                    <div className="config-social-row" key={rede.chave}>
                      <label className="config-check config-social-toggle">
                        <input type="checkbox" checked={config.ativa} onChange={(e) => setRedesSociais((prev) => ({ ...prev, [rede.chave]: { ...prev[rede.chave], ativa: e.target.checked } }))} />
                        <span>{rede.nome}</span>
                      </label>
                      <label className="config-field">
                        <span>URL do {rede.nome}</span>
                        <input type="url" value={config.url} onChange={(e) => setRedesSociais((prev) => ({ ...prev, [rede.chave]: { ...prev[rede.chave], url: e.target.value } }))} placeholder={rede.placeholder} required={config.ativa} />
                      </label>
                    </div>
                  )
                })}
              </div>
              <div className="config-actions">
                <button type="submit" className="config-save-btn" disabled={salvando}>
                  {salvando ? "Salvando..." : "Salvar redes sociais"}
                </button>
              </div>
            </form>
          )}

          {!carregando && secao === "email-smtp" && (
            <form className="config-card" onSubmit={salvarEmailSmtp}>
              <header className="config-card-header">
                <div>
                  <h2>E-mail e SMTP</h2>
                  <p>
                    Configure o servidor de e-mail para recuperação de login e senha. O link
                    &quot;esqueci minha senha&quot; envia o e-mail quando a recuperação estiver
                    habilitada.
                  </p>
                </div>
              </header>

              <label className="config-check">
                <input
                  type="checkbox"
                  checked={emailSmtp.recuperacao_habilitada}
                  onChange={(e) =>
                    setEmailSmtp((prev) => ({
                      ...prev,
                      recuperacao_habilitada: e.target.checked,
                    }))
                  }
                />
                <span>Habilitar recuperação de senha por e-mail</span>
              </label>

              <div className="config-smtp-grid">
                <label className="config-field">
                  <span>Servidor SMTP (host)</span>
                  <input
                    type="text"
                    value={emailSmtp.host}
                    onChange={(e) => setEmailSmtp((prev) => ({ ...prev, host: e.target.value }))}
                    placeholder="smtp.seudominio.com"
                    autoComplete="off"
                  />
                </label>
                <label className="config-field">
                  <span>Porta</span>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={emailSmtp.porta}
                    onChange={(e) =>
                      setEmailSmtp((prev) => ({
                        ...prev,
                        porta: Number(e.target.value) || 587,
                      }))
                    }
                  />
                </label>
                <label className="config-field">
                  <span>Usuário SMTP</span>
                  <input
                    type="text"
                    value={emailSmtp.usuario}
                    onChange={(e) => setEmailSmtp((prev) => ({ ...prev, usuario: e.target.value }))}
                    placeholder="usuario@seudominio.com"
                    autoComplete="off"
                  />
                </label>
                <label className="config-field">
                  <span>Senha SMTP</span>
                  <input
                    type="password"
                    value={senhaSmtp}
                    onChange={(e) => setSenhaSmtp(e.target.value)}
                    placeholder={
                      emailSmtp.senha_configurada
                        ? 'Deixe em branco para manter a senha atual'
                        : 'Senha do servidor SMTP'
                    }
                    autoComplete="new-password"
                  />
                  {emailSmtp.senha_configurada && (
                    <p className="config-smtp-hint">Senha já configurada. Preencha só para alterar.</p>
                  )}
                </label>
                <label className="config-field">
                  <span>E-mail remetente</span>
                  <input
                    type="email"
                    value={emailSmtp.email_remetente}
                    onChange={(e) =>
                      setEmailSmtp((prev) => ({ ...prev, email_remetente: e.target.value }))
                    }
                    placeholder="noreply@seudominio.com"
                  />
                </label>
                <label className="config-field">
                  <span>Nome do remetente</span>
                  <input
                    type="text"
                    value={emailSmtp.nome_remetente}
                    onChange={(e) =>
                      setEmailSmtp((prev) => ({ ...prev, nome_remetente: e.target.value }))
                    }
                    placeholder="Luxbrain"
                  />
                </label>
              </div>

              <div className="config-rules-list">
                <label className="config-check">
                  <input
                    type="checkbox"
                    checked={emailSmtp.usar_tls}
                    onChange={(e) =>
                      setEmailSmtp((prev) => ({
                        ...prev,
                        usar_tls: e.target.checked,
                        usar_ssl: e.target.checked ? false : prev.usar_ssl,
                      }))
                    }
                  />
                  <span>Usar STARTTLS (porta 587 — recomendado)</span>
                </label>
                <label className="config-check">
                  <input
                    type="checkbox"
                    checked={emailSmtp.usar_ssl}
                    onChange={(e) =>
                      setEmailSmtp((prev) => ({
                        ...prev,
                        usar_ssl: e.target.checked,
                        usar_tls: e.target.checked ? false : prev.usar_tls,
                      }))
                    }
                  />
                  <span>Usar SSL/TLS implícito (porta 465)</span>
                </label>
              </div>

              <div className="config-actions-split">
                <div className="config-test-row">
                  <label className="config-field">
                    <span>E-mail para teste</span>
                    <input
                      type="email"
                      value={emailTeste}
                      onChange={(e) => setEmailTeste(e.target.value)}
                      placeholder="seu@email.com"
                    />
                  </label>
                  <button
                    type="button"
                    className="config-test-btn"
                    disabled={testando || salvando}
                    onClick={() => void testarSmtp()}
                  >
                    {testando ? 'Enviando teste...' : 'Testar SMTP'}
                  </button>
                </div>
                <button type="submit" className="config-save-btn" disabled={salvando || testando}>
                  {salvando ? 'Salvando...' : 'Salvar e-mail / SMTP'}
                </button>
              </div>
            </form>
          )}

          {!carregando && secao === 'recaptcha' && (
            <form className="config-card" onSubmit={salvarRecaptcha}>
              <header className="config-card-header">
                <div>
                  <h2>reCAPTCHA</h2>
                  <p>
                    Protege o login e o &quot;esqueci minha senha&quot; contra automação (força bruta,
                    credential stuffing, bots) com o reCAPTCHA v2 (checkbox &quot;Não sou um robô&quot;) da Google.
                  </p>
                </div>
                <a
                  className="config-link-btn"
                  href="https://www.google.com/recaptcha/admin/create"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Criar chaves no Google
                </a>
              </header>

              <label className="config-check">
                <input
                  type="checkbox"
                  checked={recaptcha.habilitado}
                  onChange={(e) => setRecaptcha((prev) => ({ ...prev, habilitado: e.target.checked }))}
                />
                <span>Habilitar reCAPTCHA no login e no esqueci-senha</span>
              </label>

              <div className="config-smtp-grid">
                <label className="config-field">
                  <span>Chave do site (site key)</span>
                  <input
                    type="text"
                    value={recaptcha.site_key}
                    onChange={(e) => setRecaptcha((prev) => ({ ...prev, site_key: e.target.value }))}
                    placeholder="6Lc..."
                    autoComplete="off"
                  />
                  <p className="config-smtp-hint">Pública — é a mesma chave que vai para o navegador, escolha o tipo &quot;reCAPTCHA v2 / Caixa de seleção&quot;.</p>
                </label>
                <label className="config-field">
                  <span>Chave secreta (secret key)</span>
                  <input
                    type="password"
                    value={secretRecaptcha}
                    onChange={(e) => setSecretRecaptcha(e.target.value)}
                    placeholder={
                      recaptcha.secret_configurada
                        ? 'Deixe em branco para manter a chave atual'
                        : 'Chave secreta do reCAPTCHA'
                    }
                    autoComplete="new-password"
                  />
                  {recaptcha.secret_configurada && (
                    <p className="config-smtp-hint">Chave já configurada. Preencha só para alterar.</p>
                  )}
                </label>
              </div>

              <div className="config-actions-split">
                <div />
                <button type="submit" className="config-save-btn" disabled={salvando}>
                  {salvando ? 'Salvando...' : 'Salvar reCAPTCHA'}
                </button>
              </div>
            </form>
          )}

          {!carregando && secao === 'token' && <ConfigTokensArquivos />}

          {!carregando && secao === 'documentacao' && (
            <div className="config-docs">
              <div className="config-card">
                <header className="config-card-header">
                  <div>
                    <h2>Como o Luxbrain envia mensagens ao webhook do agente</h2>
                    <p>
                      Referência técnica para quem configura ou desenvolve o webhook (ex.: fluxo Skyone)
                      que recebe as mensagens de texto, áudio e arquivo enviadas pelos usuários. A URL do
                      webhook de cada agente fica em <strong>Administração → Publicar agentes</strong>.
                    </p>
                  </div>
                </header>

                <div className="config-docs-section">
                  <h3>Visão geral do fluxo</h3>
                  <p>
                    O envio é <strong>síncrono</strong>: quando o usuário manda uma mensagem, a API faz um
                    único <code>POST</code> para a URL do webhook cadastrada e <strong>aguarda a resposta
                    HTTP</strong> para exibir a resposta do agente na tela. Não existe callback nem
                    confirmação assíncrona — a chamada tem um tempo limite (timeout) e, se ele estourar ou
                    o webhook responder com erro, a mensagem fica marcada como falha e o usuário vê um
                    botão &quot;Tentar novamente&quot; (que reenvia a mesma mensagem).
                  </p>
                  <ul className="config-docs-list">
                    <li>Método: <code>POST</code>, corpo em JSON (<code>Content-Type: application/json</code>)</li>
                    <li>Tempo limite de espera pela resposta: <strong>120 segundos</strong> por padrão</li>
                    <li>A URL do webhook precisa ser HTTPS e o host precisa estar na lista de hosts permitidos configurada no servidor</li>
                    <li>Hoje nenhum header de autenticação (ex.: <code>Authorization</code>) é enviado — trate a própria URL do webhook como segredo</li>
                  </ul>
                </div>

                <div className="config-docs-section">
                  <h3>Corpo da requisição — campos comuns aos 3 tipos</h3>
                  <div className="config-docs-table-wrap">
                    <table className="config-docs-table">
                      <thead>
                        <tr><th>Campo</th><th>Tipo</th><th>Descrição</th></tr>
                      </thead>
                      <tbody>
                        <tr><td><code>conversation_id</code></td><td>string (UUID)</td><td>Identifica a conversa — use para manter contexto entre mensagens</td></tr>
                        <tr><td><code>message_id</code></td><td>string (UUID)</td><td>Identifica esta mensagem específica</td></tr>
                        <tr><td><code>user_id</code> / <code>user_name</code></td><td>string</td><td>Quem enviou a mensagem</td></tr>
                        <tr><td><code>tenant_id</code></td><td>string (UUID)</td><td>Empresa (tenant) do usuário — para isolar dados entre clientes</td></tr>
                        <tr><td><code>agent_id</code></td><td>string (UUID)</td><td>Agente contratado que recebeu a mensagem</td></tr>
                        <tr><td><code>type</code></td><td>string</td><td><code>"text"</code>, <code>"audio"</code> ou <code>"arquivo"</code></td></tr>
                        <tr><td><code>message</code> / <code>prompt</code></td><td>string</td><td>Mesmo conteúdo nos dois campos: o texto digitado, ou uma legenda automática para áudio/arquivo</td></tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="config-docs-section">
                  <h3>Mensagem de texto <span className="config-docs-badge">type: text</span></h3>
                  <pre className="config-docs-code">{`{
  "conversation_id": "b6e6f1b0-2f3a-4e21-9d3a-2f6a0c1e4d21",
  "user_id": "1c9a2e40-8b1d-4f2a-9c3d-6a7b8c9d0e1f",
  "user_name": "Maria Silva",
  "tenant_id": "5b84879d-0c2a-4f64-9af2-f6cbcba9065c",
  "agent_id": "6f21a0a1-1234-4abc-9def-0123456789ab",
  "message_id": "9a52e3c1-aaaa-bbbb-cccc-dddddddddddd",
  "message": "Qual produto está com a menor margem?",
  "prompt": "Qual produto está com a menor margem?",
  "type": "text"
}`}</pre>
                </div>

                <div className="config-docs-section">
                  <h3>Mensagem de áudio <span className="config-docs-badge">type: audio</span></h3>
                  <p>
                    <code>audio_url</code> é um link assinado (HMAC) e temporário para baixar o áudio —
                    válido por <strong>15 minutos</strong> a partir do envio. Formatos aceitos do usuário:
                    WebM, OGG, M4A ou MP3, até <strong>12 MB</strong>.
                  </p>
                  <pre className="config-docs-code">{`{
  "conversation_id": "b6e6f1b0-2f3a-4e21-9d3a-2f6a0c1e4d21",
  "user_id": "1c9a2e40-8b1d-4f2a-9c3d-6a7b8c9d0e1f",
  "user_name": "Maria Silva",
  "tenant_id": "5b84879d-0c2a-4f64-9af2-f6cbcba9065c",
  "agent_id": "6f21a0a1-1234-4abc-9def-0123456789ab",
  "message_id": "9a52e3c1-aaaa-bbbb-cccc-dddddddddddd",
  "message": "Mensagem de áudio enviada pelo usuário.",
  "prompt": "Mensagem de áudio enviada pelo usuário.",
  "type": "audio",
  "audio_url": "https://SEU-DOMINIO/api/chat/audios/ab12cd34.webm?tenant_id=...&user_id=...&expires=1719500000&signature=..."
}`}</pre>
                </div>

                <div className="config-docs-section">
                  <h3>Mensagem com arquivo <span className="config-docs-badge">type: arquivo</span></h3>
                  <p>
                    Mesmo esquema de link assinado e temporário (15 minutos), em <code>arquivo_url</code>.
                    Tipos aceitos do usuário: PDF, TXT, CSV, XLS/XLSX, DOC/DOCX, PNG ou JPG, até{' '}
                    <strong>20 MB</strong>.
                  </p>
                  <pre className="config-docs-code">{`{
  "conversation_id": "b6e6f1b0-2f3a-4e21-9d3a-2f6a0c1e4d21",
  "user_id": "1c9a2e40-8b1d-4f2a-9c3d-6a7b8c9d0e1f",
  "user_name": "Maria Silva",
  "tenant_id": "5b84879d-0c2a-4f64-9af2-f6cbcba9065c",
  "agent_id": "6f21a0a1-1234-4abc-9def-0123456789ab",
  "message_id": "9a52e3c1-aaaa-bbbb-cccc-dddddddddddd",
  "message": "Arquivo enviado pelo usuário: relatorio.pdf",
  "prompt": "Arquivo enviado pelo usuário: relatorio.pdf",
  "type": "arquivo",
  "arquivo_url": "https://SEU-DOMINIO/api/chat/anexos/ab12cd34.pdf?tenant_id=...&user_id=...&expires=1719500000&signature=...",
  "arquivo_nome": "relatorio.pdf",
  "arquivo_tipo": "application/pdf"
}`}</pre>
                </div>

                <div className="config-docs-section">
                  <h3>O que o webhook precisa devolver</h3>
                  <p>
                    Responda com <strong>HTTP 2xx</strong> e um corpo JSON. A API procura o texto da
                    resposta, nesta ordem, na primeira chave que vier preenchida:
                  </p>
                  <p className="config-docs-keys">
                    <code>reply</code> · <code>answer</code> · <code>message</code> · <code>text</code> ·{' '}
                    <code>output</code> · <code>response</code> · <code>mensagem</code>
                  </p>
                  <pre className="config-docs-code">{`{
  "reply": "A margem mais baixa está no produto X (8%). Quer que eu sugira um novo preço de equilíbrio?"
}`}</pre>
                  <p>
                    Também aceita uma string JSON pura como corpo da resposta (ex.: <code>&quot;Resposta direta aqui&quot;</code>).
                    Markdown é suportado e renderizado na conversa (listas, negrito, tabelas, links, blocos de código).
                    Se nenhuma dessas chaves vier com texto, ou o HTTP não for 2xx, ou o tempo limite
                    estourar, a mensagem do usuário fica marcada como falha (com opção de tentar novamente) —
                    nada é enviado ao usuário nesse caso.
                  </p>
                </div>

                <div className="config-docs-section">
                  <h3>Devolvendo um arquivo junto da resposta <span className="config-docs-badge">opcional</span></h3>
                  <p>
                    Além do texto, o agente pode devolver um gráfico, CSV, PDF ou planilha — aparece na
                    conversa como imagem inline (PNG/JPG) ou como um cartão de download, do mesmo jeito
                    que um anexo enviado pelo usuário. É opcional e funciona <strong>junto</strong> com o
                    texto (ex.: <code>reply</code> = &quot;Aqui está o gráfico solicitado.&quot; + o arquivo).
                    Dois formatos aceitos — use o que for mais prático no seu workflow:
                  </p>
                  <p className="config-docs-keys">
                    <strong>Por URL:</strong> <code>file_url</code> / <code>arquivo_url</code> — o arquivo já
                    hospedado em algum lugar (S3, Google Drive, storage do n8n...). A API baixa e guarda uma
                    cópia própria. Precisa ser <strong>HTTPS</strong> e não pode apontar para rede interna.
                  </p>
                  <pre className="config-docs-code">{`{
  "reply": "Aqui está o gráfico de vendas do último trimestre.",
  "file_url": "https://seu-storage.exemplo/graficos/vendas-q3.png",
  "file_name": "vendas-q3.png"
}`}</pre>
                  <p className="config-docs-keys">
                    <strong>Por base64:</strong> <code>file_base64</code> / <code>arquivo_base64</code> — o
                    conteúdo do arquivo já codificado, embutido na própria resposta (sem precisar hospedar em
                    lugar nenhum). Melhor para arquivos pequenos — deixa a resposta do webhook maior.
                  </p>
                  <pre className="config-docs-code">{`{
  "reply": "Segue a planilha com o detalhamento.",
  "file_base64": "iVBORw0KGgoAAAANSUhEUgAA...",
  "file_name": "detalhamento.xlsx",
  "file_type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
}`}</pre>
                  <p>
                    <code>file_name</code>/<code>arquivo_nome</code> é opcional (mas recomendado — define o
                    nome mostrado e ajuda a inferir o tipo). <code>file_type</code>/<code>arquivo_tipo</code>{' '}
                    (também aceita <code>content_type</code>/<code>mime_type</code>) é obrigatório só no modo
                    base64 se o nome do arquivo não tiver uma extensão reconhecível. Mesmos tipos e limite de
                    tamanho aceitos do lado do usuário: PDF, TXT, CSV, XLS/XLSX, DOC/DOCX, PNG ou JPG, até{' '}
                    <strong>20 MB</strong>. Se o arquivo vier num formato não suportado, numa URL recusada ou
                    o download falhar, a resposta de texto ainda chega normalmente — só o anexo é perdido.
                  </p>
                </div>

                <div className="config-docs-section">
                  <h3>Checklist rápido para configurar um novo agente</h3>
                  <ul className="config-docs-list">
                    <li>URL HTTPS pública, sem usuário/senha embutidos na própria URL</li>
                    <li>Host da URL liberado na lista de hosts permitidos (configuração do servidor)</li>
                    <li>Responder em até 120s (ideal: bem menos, para boa experiência do usuário)</li>
                    <li>Tratar os 3 tipos (<code>text</code>/<code>audio</code>/<code>arquivo</code>) ou ao menos ignorar com uma resposta educada os que não processa ainda</li>
                    <li>Baixar <code>audio_url</code>/<code>arquivo_url</code> dentro da janela de 15 minutos — depois disso o link expira</li>
                    <li>Devolver <code>file_url</code>/<code>file_base64</code> junto da resposta se o agente precisar entregar gráfico/CSV/PDF/planilha (opcional)</li>
                    <li>Use <strong>Administração → Publicar agentes → Testar conexão</strong> para validar antes de liberar aos usuários</li>
                  </ul>
                </div>
              </div>
            </div>
          )}
        </section>
      </section>
    </main>
  )
}
