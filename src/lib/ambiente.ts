import { apiFetch } from './api'

/** Flag de build — definida só na imagem de homologação. */
export const isHomologacaoBuild = import.meta.env.VITE_AMBIENTE === 'homologacao'

let cacheHomologacao: boolean | null = null

/** Confirma ambiente em runtime via /api/status (evita vazamento se a imagem errada subir). */
export async function isHomologacao(): Promise<boolean> {
  if (!isHomologacaoBuild) return false
  if (cacheHomologacao !== null) return cacheHomologacao
  try {
    const status = await apiFetch<{ ambiente: string }>('/api/status', { autenticado: false })
    cacheHomologacao = status.ambiente === 'homologacao'
  } catch {
    cacheHomologacao = isHomologacaoBuild
  }
  return cacheHomologacao
}

export const CHAVE_ABERTURA_HMG = 'luxbrain_hmg_abertura_concluida'

export function aberturaJaVista(): boolean {
  return sessionStorage.getItem(CHAVE_ABERTURA_HMG) === '1'
}

export function marcarAberturaConcluida(): void {
  sessionStorage.setItem(CHAVE_ABERTURA_HMG, '1')
}

export function limparAberturaSessao(): void {
  sessionStorage.removeItem(CHAVE_ABERTURA_HMG)
}
