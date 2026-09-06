import { FormEvent, useEffect, useMemo, useState } from 'react'
import AppHamburger from '../components/AppHamburger'
import AppPageHeader from '../components/AppPageHeader'
import AppSidebar from '../components/AppSidebar'
import { useResponsiveSidebar } from '../components/pageChrome'
import { apiFetch, ApiErro } from '../lib/api'
import { useDialogFocus } from '../components/useDialogFocus'
import './Empresas.css'

type Empresa = {
  id: string
  nome: string
  slug: string
  status: 'Ativa' | 'Inativa'
  criado_em?: string | null
  total_usuarios: number
  total_agentes: number
}

const vazio = { nome: '', slug: '', admin_nome: '', admin_email: '', admin_senha: '' }

function iniciaisEmpresa(nome: string): string {
  const palavras = nome.trim().split(' ').filter(Boolean)
  if (palavras.length === 0) return 'EP'
  if (palavras.length === 1) return palavras[0]!.slice(0, 2).toUpperCase()
  return (palavras[0]!.charAt(0) + palavras[palavras.length - 1]!.charAt(0)).toUpperCase()
}

export default function Empresas() {
  const [sidebar, setSidebar] = useResponsiveSidebar()
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [form, setForm] = useState(vazio)
  const [busca, setBusca] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [mensagem, setMensagem] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const [editando, setEditando] = useState<{ empresa: Empresa; nome: string; slug: string } | null>(null)
  const editDialogRef = useDialogFocus<HTMLDivElement>(Boolean(editando), closeEditModal)

  function closeEditModal() {
    setEditando(null)
  }

  async function carregar() {
    setCarregando(true)
    setErro(null)
    try {
      setEmpresas(await apiFetch<Empresa[]>('/api/empresas'))
    } catch (err) {
      setErro(err instanceof ApiErro || err instanceof Error ? err.message : 'Erro ao carregar empresas')
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => { void carregar() }, [])

  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    return termo ? empresas.filter((e) => `${e.nome} ${e.slug}`.toLowerCase().includes(termo)) : empresas
  }, [busca, empresas])

  const resumo = useMemo(() => ({
    total: empresas.length,
    ativas: empresas.filter((empresa) => empresa.status === 'Ativa').length,
    usuarios: empresas.reduce((total, empresa) => total + empresa.total_usuarios, 0),
    agentes: empresas.reduce((total, empresa) => total + empresa.total_agentes, 0),
  }), [empresas])

  function mudarNome(nome: string) {
    const slugAnterior = form.nome.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    const slugAutomatico = nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    setForm((atual) => ({ ...atual, nome, slug: !atual.slug || atual.slug === slugAnterior ? slugAutomatico : atual.slug }))
  }

  async function criar(event: FormEvent) {
    event.preventDefault()
    setSalvando(true)
    setErro(null)
    setMensagem(null)
    try {
      const criada = await apiFetch<Empresa>('/api/empresas', { method: 'POST', body: form })
      setEmpresas((atuais) => [...atuais, criada].sort((a, b) => a.nome.localeCompare(b.nome)))
      setForm(vazio)
      setMensagem(`Empresa ${criada.nome} criada com o administrador inicial.`)
    } catch (err) {
      setErro(err instanceof ApiErro || err instanceof Error ? err.message : 'Erro ao criar empresa')
    } finally {
      setSalvando(false)
    }
  }

  async function alternarStatus(empresa: Empresa) {
    setErro(null)
    setMensagem(null)
    const status = empresa.status === 'Ativa' ? 'Inativa' : 'Ativa'
    try {
      const atualizada = await apiFetch<Empresa>(`/api/empresas/${empresa.id}`, {
        method: 'PUT', body: { nome: empresa.nome, slug: empresa.slug, status },
      })
      setEmpresas((atuais) => atuais.map((item) => item.id === empresa.id ? atualizada : item))
      setMensagem(`${empresa.nome} está ${status.toLowerCase()}.`)
    } catch (err) {
      setErro(err instanceof ApiErro || err instanceof Error ? err.message : 'Erro ao atualizar empresa')
    }
  }

  function editar(empresa: Empresa) {
    setEditando({ empresa, nome: empresa.nome, slug: empresa.slug })
  }

  async function salvarEdicao(event: FormEvent) {
    event.preventDefault()
    if (!editando) return
    const nome = editando.nome.trim()
    const slug = editando.slug.trim().toLowerCase()
    if (!nome || !slug) return
    setSalvando(true)
    setErro(null)
    setMensagem(null)
    try {
      const atualizada = await apiFetch<Empresa>(`/api/empresas/${editando.empresa.id}`, {
        method: 'PUT', body: { nome, slug, status: editando.empresa.status },
      })
      setEmpresas((atuais) => atuais.map((item) => item.id === editando.empresa.id ? atualizada : item))
      setMensagem(`Dados de ${atualizada.nome} atualizados.`)
      setEditando(null)
    } catch (err) {
      setErro(err instanceof ApiErro || err instanceof Error ? err.message : 'Erro ao editar empresa')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <main className={`dashboard-page admin-mode ${sidebar ? '' : 'sidebar-hidden'}`}>
      <div className="dashboard-overlay" />
      <AppSidebar active="empresas" />
      <section className="dashboard-content">
        <AppHamburger isSidebarOpen={sidebar} onToggle={() => setSidebar((v) => !v)} />
        <AppPageHeader
          breadcrumb="Administração / Plataforma"
          title="Empresas"
          defaultRole="Administrador da plataforma"
        />

        <section className="empresas-view">
          <header className="empresas-intro">
            <div>
              <span className="empresas-eyebrow">Gestão multitenant</span>
              <h2>Tenants da plataforma</h2>
              <p>Administre organizações, acessos e capacidade operacional em um só lugar.</p>
            </div>
            <label className="empresas-search">
              <span>Buscar empresas</span>
              <input
                type="search"
                placeholder="Nome ou identificador"
                value={busca}
                onChange={(event) => setBusca(event.target.value)}
              />
            </label>
          </header>

          <section className="empresas-summary" aria-label="Resumo da plataforma">
            <article><span>Empresas</span><strong>{resumo.total}</strong><small>Total cadastrado</small></article>
            <article><span>Ativas</span><strong>{resumo.ativas}</strong><small>Com acesso liberado</small></article>
            <article><span>Usuários</span><strong>{resumo.usuarios}</strong><small>Em todos os tenants</small></article>
            <article><span>Agentes</span><strong>{resumo.agentes}</strong><small>Instalações ativas</small></article>
          </section>

          {erro && <p className="empresas-alert empresas-alert-error" role="alert">{erro}</p>}
          {mensagem && <p className="empresas-alert empresas-alert-ok" role="status">{mensagem}</p>}

          <div className="empresas-layout">
            <form className="empresas-form" onSubmit={criar}>
              <header>
                <span className="empresas-form-number">01</span>
                <div>
                  <h3>Nova empresa</h3>
                  <p>Crie o tenant e o primeiro acesso administrativo.</p>
                </div>
              </header>

              <fieldset>
                <legend>Dados da empresa</legend>
                <label>Nome da empresa<input required minLength={2} placeholder="Ex.: Empresa Aurora" value={form.nome} onChange={(e) => mudarNome(e.target.value)} /></label>
                <label>Identificador (slug)<input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" placeholder="empresa-aurora" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })} /></label>
              </fieldset>

              <fieldset>
                <legend>Administrador inicial</legend>
                <label>Nome completo<input required minLength={3} autoComplete="name" value={form.admin_nome} onChange={(e) => setForm({ ...form, admin_nome: e.target.value })} /></label>
                <label>E-mail corporativo<input required type="email" autoComplete="email" value={form.admin_email} onChange={(e) => setForm({ ...form, admin_email: e.target.value })} /></label>
                <label>Senha temporária<input required type="password" minLength={8} autoComplete="new-password" value={form.admin_senha} onChange={(e) => setForm({ ...form, admin_senha: e.target.value })} /></label>
                <small>Use no mínimo 8 caracteres, combinando letras e números.</small>
              </fieldset>

              <button className="empresas-create-btn" disabled={salvando}>
                {salvando ? 'Criando empresa...' : 'Criar empresa'}
              </button>
            </form>

            <section className="empresas-directory">
              <header>
                <div>
                  <h3>Diretório de empresas</h3>
                  <p>{filtradas.length} {filtradas.length === 1 ? 'resultado' : 'resultados'}</p>
                </div>
              </header>

              <div className="empresas-list">
                {carregando && <p className="empresas-empty">Carregando empresas...</p>}
                {!carregando && filtradas.length === 0 && <p className="empresas-empty">Nenhuma empresa encontrada.</p>}
                {filtradas.map((empresa) => (
                  <article className="empresa-card" key={empresa.id}>
                    <header className="empresa-card-header">
                      <span className="empresa-monogram" aria-hidden="true">{iniciaisEmpresa(empresa.nome)}</span>
                      <div className="empresa-main">
                        <strong>{empresa.nome}</strong>
                        <span>/{empresa.slug}</span>
                      </div>
                      <span className={`empresa-status ${empresa.status === 'Ativa' ? 'is-active' : 'is-inactive'}`}>
                        <i aria-hidden="true" />
                        {empresa.status}
                      </span>
                    </header>

                    <dl>
                      <div><dt>Usuários</dt><dd>{empresa.total_usuarios}</dd></div>
                      <div><dt>Agentes</dt><dd>{empresa.total_agentes}</dd></div>
                      <div><dt>Criada em</dt><dd>{empresa.criado_em ? new Date(empresa.criado_em).toLocaleDateString('pt-BR') : '—'}</dd></div>
                    </dl>

                    <footer className="empresa-actions">
                      <button type="button" className="empresa-action-secondary" onClick={() => editar(empresa)}>Editar dados</button>
                      <button
                        type="button"
                        className={empresa.status === 'Ativa' ? 'empresa-action-danger' : 'empresa-action-primary'}
                        onClick={() => void alternarStatus(empresa)}
                      >
                        {empresa.status === 'Ativa' ? 'Inativar acesso' : 'Ativar acesso'}
                      </button>
                    </footer>
                  </article>
                ))}
              </div>
            </section>
          </div>
        </section>
      </section>

      {editando && (
        <div className="empresa-modal-overlay" onClick={closeEditModal}>
          <div ref={editDialogRef} className="empresa-modal-card" role="dialog" aria-modal="true" aria-labelledby="empresa-edit-title" tabIndex={-1} onClick={(event) => event.stopPropagation()}>
            <button type="button" className="empresa-modal-close" onClick={closeEditModal} aria-label="Fechar">×</button>
            <h2 id="empresa-edit-title">Editar empresa</h2>
            <p>Atualize os dados de identificação do tenant.</p>
            <form onSubmit={salvarEdicao}>
              <label>Nome da empresa<input data-autofocus required minLength={2} value={editando.nome} onChange={(event) => setEditando({ ...editando, nome: event.target.value })} /></label>
              <label>Identificador (slug)<input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={editando.slug} onChange={(event) => setEditando({ ...editando, slug: event.target.value.toLowerCase() })} /></label>
              <div className="empresa-modal-actions">
                <button type="button" className="empresa-action-secondary" onClick={closeEditModal}>Cancelar</button>
                <button type="submit" className="empresa-action-primary" disabled={salvando}>{salvando ? 'Salvando...' : 'Salvar alterações'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  )
}
