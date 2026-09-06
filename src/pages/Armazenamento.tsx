import { useEffect, useMemo, useState } from 'react'
import AppHamburger from '../components/AppHamburger'
import AppPageHeader from '../components/AppPageHeader'
import AppSidebar from '../components/AppSidebar'
import { useResponsiveSidebar } from '../components/pageChrome'
import { apiFetch, ApiErro } from '../lib/api'
import { useDialogFocus } from '../components/useDialogFocus'
import './Armazenamento.css'

type Contagem = { arquivos: number; bytes: number }

type EmpresaArmazenamento = {
  empresa_id: string
  nome: string
  total_arquivos: number
  total_bytes: number
  audio: Contagem
  anexo: Contagem
  arquivo_mais_antigo: string | null
}

type PreviewLimpeza = { arquivos_afetados: number; bytes_liberados: number }
type ResultadoLimpeza = { arquivos_removidos: number; bytes_liberados: number; falhas: number }

const PRAZOS_SUGERIDOS = [30, 90, 180, 365]

function formatarBytes(bytes: number): string {
  if (bytes <= 0) return '0 B'
  const unidades = ['B', 'KB', 'MB', 'GB', 'TB']
  const indice = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), unidades.length - 1)
  const valor = bytes / Math.pow(1024, indice)
  // parseFloat descarta zeros decimais desnecessários (50.00 -> 50, 1.50 -> 1.5)
  const casas = indice === 0 ? 0 : valor < 10 ? 2 : 1
  return `${parseFloat(valor.toFixed(casas))} ${unidades[indice]}`
}

export default function Armazenamento() {
  const [sidebar, setSidebar] = useResponsiveSidebar()
  const [empresas, setEmpresas] = useState<EmpresaArmazenamento[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [mensagem, setMensagem] = useState<string | null>(null)

  const [limpeza, setLimpeza] = useState<{ empresa: EmpresaArmazenamento; dias: number } | null>(null)
  const [preview, setPreview] = useState<PreviewLimpeza | null>(null)
  const [carregandoPreview, setCarregandoPreview] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const limpezaDialogRef = useDialogFocus<HTMLDivElement>(Boolean(limpeza), () => setLimpeza(null))

  async function carregar() {
    setCarregando(true)
    setErro(null)
    try {
      setEmpresas(await apiFetch<EmpresaArmazenamento[]>('/api/administracao/armazenamento'))
    } catch (err) {
      setErro(err instanceof ApiErro || err instanceof Error ? err.message : 'Erro ao carregar armazenamento')
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => { void carregar() }, [])

  const resumo = useMemo(() => ({
    empresas: empresas.length,
    arquivos: empresas.reduce((total, e) => total + e.total_arquivos, 0),
    bytes: empresas.reduce((total, e) => total + e.total_bytes, 0),
    maiorConsumidora: empresas[0]?.nome ?? '—',
  }), [empresas])

  const maiorTotal = empresas[0]?.total_bytes || 1

  function abrirLimpeza(empresa: EmpresaArmazenamento) {
    setLimpeza({ empresa, dias: 90 })
    setPreview(null)
    setMensagem(null)
  }

  useEffect(() => {
    if (!limpeza) return
    let cancelado = false
    setCarregandoPreview(true)
    setPreview(null)
    const tempo = setTimeout(() => {
      apiFetch<PreviewLimpeza>(`/api/administracao/armazenamento/${limpeza.empresa.empresa_id}/preview?dias=${limpeza.dias}`)
        .then((dados) => { if (!cancelado) setPreview(dados) })
        .catch(() => { if (!cancelado) setPreview(null) })
        .finally(() => { if (!cancelado) setCarregandoPreview(false) })
    }, 300)
    return () => { cancelado = true; clearTimeout(tempo) }
  }, [limpeza?.empresa.empresa_id, limpeza?.dias])

  async function confirmarLimpeza() {
    if (!limpeza) return
    setConfirmando(true)
    setErro(null)
    try {
      const resultado = await apiFetch<ResultadoLimpeza>(
        `/api/administracao/armazenamento/${limpeza.empresa.empresa_id}/limpeza?dias=${limpeza.dias}`,
        { method: 'DELETE' },
      )
      setMensagem(
        resultado.arquivos_removidos === 0
          ? `Nenhum arquivo com mais de ${limpeza.dias} dias em ${limpeza.empresa.nome}.`
          : `${resultado.arquivos_removidos} arquivo(s) removido(s) de ${limpeza.empresa.nome}, ${formatarBytes(resultado.bytes_liberados)} liberados.${resultado.falhas ? ` (${resultado.falhas} falha(s))` : ''}`,
      )
      setLimpeza(null)
      await carregar()
    } catch (err) {
      setErro(err instanceof ApiErro || err instanceof Error ? err.message : 'Erro ao limpar armazenamento')
    } finally {
      setConfirmando(false)
    }
  }

  return (
    <main className={`dashboard-page admin-mode ${sidebar ? '' : 'sidebar-hidden'}`}>
      <div className="dashboard-overlay" />
      <AppSidebar active="armazenamento" />
      <section className="dashboard-content">
        <AppHamburger isSidebarOpen={sidebar} onToggle={() => setSidebar((v) => !v)} />
        <AppPageHeader
          breadcrumb="Administração / Plataforma"
          title="Armazenamento"
          defaultRole="Administrador da plataforma"
        />

        <section className="armazenamento-view">
          <header className="armazenamento-intro">
            <div>
              <span className="armazenamento-eyebrow">Armazenamento multitenant</span>
              <h2>Áudios e anexos do chat, por empresa</h2>
              <p>Acompanhe o que cada empresa-cliente vem acumulando em uploads de chat e libere espaço de forma manual e controlada quando fizer sentido.</p>
            </div>
          </header>

          <section className="armazenamento-summary" aria-label="Resumo da plataforma">
            <article><span>Empresas com arquivos</span><strong>{resumo.empresas}</strong><small>De todas cadastradas</small></article>
            <article><span>Arquivos</span><strong>{resumo.arquivos}</strong><small>Áudio + anexo</small></article>
            <article><span>Espaço usado</span><strong>{formatarBytes(resumo.bytes)}</strong><small>Total na plataforma</small></article>
            <article><span>Maior consumidora</span><strong className="armazenamento-summary-nome">{resumo.maiorConsumidora}</strong><small>Por espaço usado</small></article>
          </section>

          {erro && <p className="armazenamento-alert armazenamento-alert-error" role="alert">{erro}</p>}
          {mensagem && <p className="armazenamento-alert armazenamento-alert-ok" role="status">{mensagem}</p>}

          <section className="armazenamento-directory">
            <header>
              <div>
                <h3>Por empresa</h3>
                <p>{empresas.length} {empresas.length === 1 ? 'empresa' : 'empresas'} com arquivo salvo</p>
              </div>
            </header>

            {carregando && <p className="armazenamento-empty">Carregando...</p>}
            {!carregando && empresas.length === 0 && (
              <p className="armazenamento-empty">Nenhuma empresa tem áudio ou anexo salvo ainda.</p>
            )}

            <div className="armazenamento-list">
              {empresas.map((empresa) => (
                <article className="armazenamento-card" key={empresa.empresa_id}>
                  <header className="armazenamento-card-header">
                    <div>
                      <strong>{empresa.nome}</strong>
                      <span>{empresa.total_arquivos} arquivo(s) · mais antigo em {empresa.arquivo_mais_antigo ? new Date(empresa.arquivo_mais_antigo).toLocaleDateString('pt-BR') : '—'}</span>
                    </div>
                    <strong className="armazenamento-card-total">{formatarBytes(empresa.total_bytes)}</strong>
                  </header>

                  <div className="armazenamento-bar" aria-hidden="true">
                    <span
                      className="armazenamento-bar-audio"
                      style={{ width: `${(empresa.audio.bytes / maiorTotal) * 100}%` }}
                    />
                    <span
                      className="armazenamento-bar-anexo"
                      style={{ width: `${(empresa.anexo.bytes / maiorTotal) * 100}%` }}
                    />
                  </div>

                  <dl>
                    <div><dt><i className="armazenamento-dot armazenamento-dot-audio" />Áudio</dt><dd>{formatarBytes(empresa.audio.bytes)} · {empresa.audio.arquivos}</dd></div>
                    <div><dt><i className="armazenamento-dot armazenamento-dot-anexo" />Anexo</dt><dd>{formatarBytes(empresa.anexo.bytes)} · {empresa.anexo.arquivos}</dd></div>
                  </dl>

                  <footer className="armazenamento-actions">
                    <button type="button" className="armazenamento-action-secondary" onClick={() => abrirLimpeza(empresa)}>
                      Limpar arquivos antigos
                    </button>
                  </footer>
                </article>
              ))}
            </div>
          </section>
        </section>
      </section>

      {limpeza && (
        <div className="armazenamento-modal-overlay" onClick={() => setLimpeza(null)}>
          <div
            ref={limpezaDialogRef}
            className="armazenamento-modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="armazenamento-limpeza-title"
            tabIndex={-1}
            onClick={(event) => event.stopPropagation()}
          >
            <button type="button" className="armazenamento-modal-close" onClick={() => setLimpeza(null)} aria-label="Fechar">×</button>
            <h2 id="armazenamento-limpeza-title">Limpar arquivos antigos</h2>
            <p>
              Apaga o arquivo de áudio/anexo das mensagens de <strong>{limpeza.empresa.nome}</strong> mais antigas que o
              prazo escolhido. A mensagem continua no histórico da conversa, só sem o arquivo — esta ação não pode ser desfeita.
            </p>

            <label className="armazenamento-modal-label">
              Remover arquivos com mais de
              <div className="armazenamento-prazo-opcoes">
                {PRAZOS_SUGERIDOS.map((dias) => (
                  <button
                    type="button"
                    key={dias}
                    className={`armazenamento-prazo-btn ${limpeza.dias === dias ? 'is-active' : ''}`}
                    onClick={() => setLimpeza({ ...limpeza, dias })}
                  >
                    {dias} dias
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={limpeza.dias}
                  onChange={(event) => setLimpeza({ ...limpeza, dias: Math.max(1, Number(event.target.value) || 1) })}
                />
              </div>
            </label>

            <div className="armazenamento-preview" role="status">
              {carregandoPreview && 'Calculando...'}
              {!carregandoPreview && preview && (
                preview.arquivos_afetados === 0
                  ? 'Nenhum arquivo será removido com esse prazo.'
                  : `${preview.arquivos_afetados} arquivo(s) serão removidos, liberando ${formatarBytes(preview.bytes_liberados)}.`
              )}
            </div>

            <div className="armazenamento-modal-actions">
              <button type="button" className="armazenamento-action-secondary" onClick={() => setLimpeza(null)}>Cancelar</button>
              <button
                type="button"
                className="armazenamento-action-danger"
                disabled={confirmando || carregandoPreview || !preview || preview.arquivos_afetados === 0}
                onClick={() => void confirmarLimpeza()}
              >
                {confirmando ? 'Removendo...' : 'Confirmar limpeza'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
