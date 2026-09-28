import { createContext, useContext, useState, useCallback, useEffect, ReactNode } from 'react'
import { apiFetch, limparToken, obterToken, salvarToken, LoginResposta, UsuarioApi } from '../lib/api'

export interface User {
  name: string
  email: string
  role: string
  avatar?: string
  id?: string
  empresaId?: string
  empresaNome?: string | null
  precisaAceitarPolitica?: boolean
  politicaAceitaEm?: string | null
  platformAdmin?: boolean
}

interface AuthContextType {
  user: User | null
  login: (email: string, password: string, recaptchaToken?: string) => Promise<User>
  logout: () => Promise<void>
  marcarPoliticaAceita: (aceitaEm?: string | null) => void
  atualizarUsuario: (usuario: UsuarioApi) => void
  isAuthenticated: boolean
  isAdmin: boolean
  precisaAceitarPolitica: boolean
  loading: boolean
}

const AuthContext = createContext<AuthContextType | null>(null)
const LOGIN_TIMEOUT_MS = 15000
const AUTH_LOADING_TIMEOUT_MS = 8000

function normalizeRole(rawRole: unknown): string {
  const role = String(rawRole ?? '').trim().toLowerCase()
  if (role === 'admin' || role === 'super admin' || role === 'superadmin' || role === 'gestor') {
    return 'Admin'
  }
  return 'Colaborador'
}

function mapUsuarioApi(usuario: UsuarioApi): User {
  return {
    id: usuario.id,
    empresaId: usuario.empresa_id,
    empresaNome: usuario.empresa_nome ?? null,
    name: usuario.nome_completo || usuario.email.split('@')[0] || 'Usuário',
    email: usuario.email,
    role: normalizeRole(usuario.papel),
    avatar: usuario.avatar_url ?? undefined,
    precisaAceitarPolitica: Boolean(usuario.precisa_aceitar_politica),
    politicaAceitaEm: usuario.politica_aceita_em ?? null,
    platformAdmin: Boolean(usuario.admin_plataforma),
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const handleAuthExpired = () => setUser(null)
    window.addEventListener('luxbrain:auth-expired', handleAuthExpired)
    return () => window.removeEventListener('luxbrain:auth-expired', handleAuthExpired)
  }, [])

  useEffect(() => {
    let active = true
    const finishLoading = () => {
      if (active) setLoading(false)
    }

    const loadingTimeout = setTimeout(finishLoading, AUTH_LOADING_TIMEOUT_MS)
    const token = obterToken()

    if (!token) {
      finishLoading()
      return () => {
        active = false
        clearTimeout(loadingTimeout)
      }
    }

    apiFetch<UsuarioApi>('/api/auth/eu')
      .then((usuario) => {
        if (active) setUser(mapUsuarioApi(usuario))
      })
      .catch(() => {
        limparToken()
        if (active) setUser(null)
      })
      .finally(finishLoading)

    return () => {
      active = false
      clearTimeout(loadingTimeout)
    }
  }, [])

  const login = useCallback(async (email: string, password: string, recaptchaToken?: string) => {
    const loginPromise = apiFetch<LoginResposta>('/api/auth/login', {
      method: 'POST',
      body: { email, senha: password, recaptcha_token: recaptchaToken },
      autenticado: false,
    })
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(
        () => reject(new Error('Login demorou muito para responder. Tente novamente.')),
        LOGIN_TIMEOUT_MS,
      )
    })

    const data = await Promise.race([loginPromise, timeoutPromise])
    salvarToken(data.access_token)
    const mapped = mapUsuarioApi(data.usuario)
    setUser(mapped)
    return mapped
  }, [])

  const logout = useCallback(async () => {
    limparToken()
    setUser(null)
  }, [])

  // Usado pela página de Perfil após editar nome, trocar/remover avatar ou
  // trocar senha — o backend devolve o UsuarioResposta atualizado e isto
  // sincroniza o header/sidebar sem precisar de um GET /auth/eu extra.
  const atualizarUsuario = useCallback((usuario: UsuarioApi) => {
    setUser(mapUsuarioApi(usuario))
  }, [])

  const marcarPoliticaAceita = useCallback((aceitaEm?: string | null) => {
    setUser((prev) =>
      prev
        ? {
            ...prev,
            precisaAceitarPolitica: false,
            politicaAceitaEm: aceitaEm ?? new Date().toISOString(),
          }
        : prev,
    )
  }, [])

  return (
    <AuthContext.Provider
      value={{
        user,
        login,
        logout,
        marcarPoliticaAceita,
        atualizarUsuario,
        isAuthenticated: !!user,
        isAdmin: normalizeRole(user?.role) === 'Admin',
        precisaAceitarPolitica: Boolean(user?.precisaAceitarPolitica),
        loading,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
