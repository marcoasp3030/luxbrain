import { FormEvent, useEffect, useRef, useState } from 'react'
import { apiFetch, ApiErro } from '../lib/api'

/** Aba Configurações → Token: tokens exclusivos da API de arquivos
 *  (POST /api/files/upload). Ver docs/api-arquivos.md. */

type TokenArquivos = {
  id: string
  nome: string
  prefixo: string
  escopo: string
  status: 'ativo' | 'revogado'
  criado_em: string
  revogado_em: string | null
  ultimo_uso_em: string | null
}

type TokenCriado = TokenArquivos & { token: string }

const ENDPOINT = '/api/files/upload'

function formatarData(valor: string | null): string {
  if (!valor) return '—'
  return new Date(valor).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

function mensagemErro(err: unknown, padrao: string): string {
  return err instanceof ApiErro || err instanceof Error ? err.message : padrao
}

export default function ConfigTokensArquivos() {
  const [tokens, setTokens] = useState<TokenArquivos[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [sucesso, setSucesso] = useState<string | null>(null)
  const [nome, setNome] = useState('')
  const [gerando, setGerando] = useState(false)
  const [tokenNovo, setTokenNovo] = useState<TokenCriado | null>(null)
  const [copiado, setCopiado] = useState(false)
  const [confirmandoRevogar, setConfirmandoRevogar] = useState<string | null>(null)
  const [revogando, setRevogando] = useState<string | null>(null)
  const campoTokenRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let cancelado = false
    apiFetch<TokenArquivos[]>('/api/configuracoes/tokens-arquivos')
      .then((dados) => {
        if (!cancelado) setTokens(dados)
      })
      .catch((err) => {
        if (!cancelado) setErro(mensagemErro(err, 'Erro ao carregar tokens'))
      })
      .finally(() => {
        if (!cancelado) setCarregando(false)
      })
    return () => {
      cancelado = true
    }
  }, [])

  async function gerarToken(event: FormEvent) {
    event.preventDefault()
    setGerando(true)
    setErro(null)
    setSucesso(null)
    setCopiado(false)
    try {
      const criado = await apiFetch<TokenCriado>('/api/configuracoes/tokens-arquivos', {
        method: 'POST',
        body: { nome: nome.trim() },
      })
      const metadados: TokenArquivos = {
        id: criado.id,
        nome: criado.nome,
        prefixo: criado.prefixo,
        escopo: criado.escopo,
        status: criado.status,
        criado_em: criado.criado_em,
        revogado_em: criado.revogado_em,
        ultimo_uso_em: criado.ultimo_uso_em,
      }
      setTokens((prev) => [metadados, ...prev])
      setTokenNovo(criado)
      setNome('')
      setSucesso('Token gerado. Copie o valor agora — ele não será exibido novamente.')
    } catch (err) {
      setErro(mensagemErro(err, 'Erro ao gerar token'))
    } finally {
      setGerando(false)
    }
  }

  async function copiarToken() {
    if (!tokenNovo) return
    try {
      await navigator.clipboard.writeText(tokenNovo.token)
      setCopiado(true)
    } catch {
      // Sem permissão de clipboard: deixa o valor selecionado para Ctrl+C.
      campoTokenRef.current?.select()
      setErro('Não foi possível copiar automaticamente. O token está selecionado: use Ctrl+C.')
    }
  }

  async function revogar(id: string) {
    setRevogando(id)
    setErro(null)
    setSucesso(null)
    try {
      const atualizado = await apiFetch<TokenArquivos>(`/api/configuracoes/tokens-arquivos/${id}/revogar`, {
        method: 'POST',
      })
      setTokens((prev) => prev.map((t) => (t.id === id ? atualizado : t)))
      if (tokenNovo?.id === id) setTokenNovo(null)
      setSucesso(`Token "${atualizado.nome}" revogado. Requisições com ele passam a ser recusadas imediatamente.`)
    } catch (err) {
      setErro(mensagemErro(err, 'Erro ao revogar token'))
    } finally {
      setRevogando(null)
      setConfirmandoRevogar(null)
    }
  }

  const exemploCurl = `curl -X POST "${window.location.origin}${ENDPOINT}" \\
  -H "Authorization: Bearer SEU_TOKEN_DE_ACESSO" \\
  -F "file=@documento.pdf"`

  return (
    <div className="config-docs">
      {erro && <p className="config-status config-status-error">{erro}</p>}
      {sucesso && <p className="config-status config-status-ok">{sucesso}</p>}

      <form className="config-card" onSubmit={gerarToken}>
        <header className="config-card-header">
          <div>
            <h2>Tokens da API de arquivos</h2>
            <p>
              Tokens de acesso exclusivos para enviar arquivos ao servidor por <code>POST {ENDPOINT}</code>.
              Não dão acesso a nenhuma outra função do Luxbrain (usuários, agentes, configurações) e não
              substituem o login da plataforma.
            </p>
          </div>
        </header>

        <div className="config-test-row">
          <label className="config-field">
            <span>Nome ou descrição do token</span>
            <input
              type="text"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Integração do agente financeiro"
              maxLength={80}
              required
            />
          </label>
          <button type="submit" className="config-save-btn" disabled={gerando || !nome.trim()}>
            {gerando ? 'Gerando...' : 'Gerar token'}
          </button>
        </div>
        <p className="config-smtp-hint">
          O valor completo do token é exibido <strong>uma única vez</strong>, logo após a geração. O Luxbrain
          guarda apenas uma impressão criptográfica (hash) e não consegue mostrá-lo de novo.
        </p>

        {tokenNovo && (
          <div className="config-token-novo" role="status">
            <strong>Token &quot;{tokenNovo.nome}&quot; gerado — copie agora</strong>
            <div className="config-token-novo-linha">
              <input
                ref={campoTokenRef}
                type="text"
                readOnly
                value={tokenNovo.token}
                aria-label="Valor do token gerado"
                onFocus={(e) => e.currentTarget.select()}
              />
              <button type="button" className="config-test-btn" onClick={() => void copiarToken()}>
                {copiado ? 'Copiado' : 'Copiar'}
              </button>
            </div>
            <p>
              Guarde em local seguro (cofre de segredos / variável de ambiente da integração). Ao fechar este aviso
              ou sair da página, o valor não poderá ser recuperado — será preciso gerar outro token.
            </p>
            <button type="button" className="config-link-btn" onClick={() => setTokenNovo(null)}>
              Já copiei, ocultar
            </button>
          </div>
        )}
      </form>

      <div className="config-card">
        <header className="config-card-header">
          <div>
            <h2>Tokens cadastrados</h2>
            <p>Revogar um token o invalida na hora; ele não pode ser reativado.</p>
          </div>
        </header>

        {carregando ? (
          <p className="config-status">Carregando tokens...</p>
        ) : tokens.length === 0 ? (
          <p className="config-status">Nenhum token gerado ainda.</p>
        ) : (
          <div className="config-docs-table-wrap">
            <table className="config-docs-table">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>Token</th>
                  <th>Status</th>
                  <th>Criado em</th>
                  <th>Último uso</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {tokens.map((t) => (
                  <tr key={t.id}>
                    <td>{t.nome}</td>
                    <td><code>{t.prefixo}…</code></td>
                    <td>
                      <span className={`config-token-status config-token-status-${t.status}`}>
                        {t.status === 'ativo' ? 'Ativo' : 'Revogado'}
                      </span>
                      {t.revogado_em && <div className="config-smtp-hint">em {formatarData(t.revogado_em)}</div>}
                    </td>
                    <td>{formatarData(t.criado_em)}</td>
                    <td>{formatarData(t.ultimo_uso_em)}</td>
                    <td>
                      {t.status === 'ativo' && confirmandoRevogar !== t.id && (
                        <button
                          type="button"
                          className="config-token-revogar"
                          onClick={() => setConfirmandoRevogar(t.id)}
                        >
                          Revogar
                        </button>
                      )}
                      {t.status === 'ativo' && confirmandoRevogar === t.id && (
                        <div className="config-token-confirmar">
                          <span>Revogar este token?</span>
                          <button
                            type="button"
                            className="config-token-revogar"
                            disabled={revogando === t.id}
                            onClick={() => void revogar(t.id)}
                          >
                            {revogando === t.id ? 'Revogando...' : 'Confirmar'}
                          </button>
                          <button
                            type="button"
                            className="config-token-cancelar"
                            disabled={revogando === t.id}
                            onClick={() => setConfirmandoRevogar(null)}
                          >
                            Cancelar
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="config-card">
        <header className="config-card-header">
          <div>
            <h2>Como usar</h2>
            <p>
              Envie o arquivo como <code>multipart/form-data</code> no campo <code>file</code>, com o token no
              cabeçalho <code>Authorization</code>. A resposta (HTTP 201) traz o identificador e o caminho absoluto
              do arquivo no servidor. Formatos aceitos: PDF, PNG, JPG/JPEG, WEBP, TXT, CSV, JSON, DOC/DOCX e
              XLS/XLSX, até 20 MB. Detalhes em <code>docs/api-arquivos.md</code>.
            </p>
          </div>
        </header>
        <pre className="config-docs-code">{exemploCurl}</pre>
      </div>
    </div>
  )
}
