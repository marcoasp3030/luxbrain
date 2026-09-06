/** Cliente HTTP da API Luxbrain (mesma origem em produção). */

const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

const TOKEN_KEY = 'luxbrain_access_token'

export function obterToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function salvarToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token)
}

export function limparToken(): void {
  localStorage.removeItem(TOKEN_KEY)
}

export class ApiErro extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

type OpcoesFetch = {
  method?: string
  body?: unknown
  autenticado?: boolean
}

export async function apiFetch<T>(caminho: string, opcoes: OpcoesFetch = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  }

  const isFormData = opcoes.body instanceof FormData
  if (opcoes.body !== undefined && !isFormData) {
    headers['Content-Type'] = 'application/json'
  }

  if (opcoes.autenticado !== false) {
    const token = obterToken()
    if (token) {
      headers.Authorization = `Bearer ${token}`
    }
  }

  const requestBody: BodyInit | undefined = opcoes.body === undefined
    ? undefined
    : isFormData ? opcoes.body as FormData : JSON.stringify(opcoes.body)

  const resposta = await fetch(`${API_BASE}${caminho}`, {
    method: opcoes.method ?? (opcoes.body !== undefined ? 'POST' : 'GET'),
    headers,
    body: requestBody,
  })

  let dados: unknown = null
  const texto = await resposta.text()
  if (texto) {
    try {
      dados = JSON.parse(texto) as unknown
    } catch {
      dados = { detail: texto }
    }
  }

  if (!resposta.ok) {
    if (resposta.status === 401 && opcoes.autenticado !== false) {
      limparToken()
      window.dispatchEvent(new Event('luxbrain:auth-expired'))
    }
    let detail = `Erro HTTP ${resposta.status}`
    if (dados && typeof dados === 'object' && 'detail' in dados) {
      const raw = (dados as { detail: unknown }).detail
      if (typeof raw === 'string') detail = raw
      else if (Array.isArray(raw)) detail = raw.map((item) => JSON.stringify(item)).join('; ')
      else if (raw != null) detail = String(raw)
    }
    throw new ApiErro(detail, resposta.status)
  }

  return dados as T
}

export type UsuarioApi = {
  id: string
  empresa_id?: string
  empresa_nome?: string | null
  email: string
  nome_completo: string
  papel: string
  status: string
  avatar_url?: string | null
  precisa_aceitar_politica?: boolean
  politica_aceita_em?: string | null
  admin_plataforma?: boolean
}

export type LoginResposta = {
  access_token: string
  token_type: string
  usuario: UsuarioApi
}
