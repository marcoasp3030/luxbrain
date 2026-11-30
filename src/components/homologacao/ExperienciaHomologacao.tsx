import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { apiFetch } from '../../lib/api'
import {
  aberturaJaVista,
  isHomologacao,
  marcarAberturaConcluida,
} from '../../lib/ambiente'
import AberturaLuxOverlay from './AberturaLuxOverlay'
import LuxAssistenteDock from './LuxAssistenteDock'

type StatsAbertura = {
  agentes: number
  integracoes: number
  falhas: number
  latenciaMs: number | null
}

export default function ExperienciaHomologacao() {
  const { user, isAuthenticated } = useAuth()
  const [ativo, setAtivo] = useState(false)
  const [mostrarAbertura, setMostrarAbertura] = useState(false)
  const [dockVisivel, setDockVisivel] = useState(false)
  const [fromIntro, setFromIntro] = useState(false)
  const [stats, setStats] = useState<StatsAbertura | undefined>()

  useEffect(() => {
    let cancelado = false
    isHomologacao().then((hmg) => {
      if (!cancelado) setAtivo(hmg)
    })
    return () => {
      cancelado = true
    }
  }, [])

  useEffect(() => {
    if (!ativo || !isAuthenticated) return

    if (aberturaJaVista()) {
      setDockVisivel(true)
    } else {
      setMostrarAbertura(true)
    }

    apiFetch<{
      agentes_ativos: number
      mensagens_falhas_7_dias: number
      tempo_medio_resposta_ms: number | null
    }>('/api/dashboard/kpis')
      .then((k) => {
        setStats({
          agentes: k.agentes_ativos,
          integracoes: 4,
          falhas: k.mensagens_falhas_7_dias,
          latenciaMs: k.tempo_medio_resposta_ms,
        })
      })
      .catch(() => {
        setStats(undefined)
      })
  }, [ativo, isAuthenticated])

  const concluirAbertura = useCallback(() => {
    marcarAberturaConcluida()
    setMostrarAbertura(false)
    setFromIntro(true)
    setDockVisivel(true)
  }, [])

  if (!ativo || !isAuthenticated) return null

  return (
    <>
      {mostrarAbertura && user && (
        <AberturaLuxOverlay nomeUsuario={user.name} stats={stats} onComplete={concluirAbertura} />
      )}
      {dockVisivel && (
        <LuxAssistenteDock agentesAtivos={stats?.agentes} fromIntro={fromIntro} />
      )}
    </>
  )
}

/** Botão opcional para rever a abertura (ex.: Dashboard em homologação). */
export function BotaoReverAbertura() {
  const [visivel, setVisivel] = useState(false)

  useEffect(() => {
    isHomologacao().then(setVisivel)
  }, [])

  if (!visivel) return null

  return (
    <button
      type="button"
      className="btn-rever-abertura"
      onClick={() => {
        sessionStorage.removeItem('luxbrain_hmg_abertura_concluida')
        window.location.reload()
      }}
      style={{
        fontSize: 12,
        color: 'var(--purple-500)',
        border: '1px solid var(--base-200)',
        borderRadius: 999,
        padding: '6px 14px',
        background: 'none',
        cursor: 'pointer',
      }}
    >
      Rever abertura
    </button>
  )
}
