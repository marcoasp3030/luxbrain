import { createContext, useContext, useState, useCallback, useEffect, ReactNode } from 'react'
import { User as SupabaseUser } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

export interface User {
  name: string
  email: string
  role: string
  avatar?: string
  id?: string
}

interface AuthContextType {
  user: User | null
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  isAuthenticated: boolean
  isAdmin: boolean
  loading: boolean
}

const AuthContext = createContext<AuthContextType | null>(null)
const LOGIN_TIMEOUT_MS = 15000
const AUTH_LOADING_TIMEOUT_MS = 8000
const ADMIN_CHECK_TIMEOUT_MS = 5000

function normalizeRole(rawRole: unknown): string {
  const role = String(rawRole ?? '').trim().toLowerCase()
  if (role === 'admin' || role === 'super admin' || role === 'superadmin' || role === 'gestor') {
    return 'Admin'
  }
  return 'Operacional'
}

async function inferAdminViaRpc(): Promise<boolean> {
  try {
    const rpcPromise = supabase.rpc('get_admin_users_with_email')
    const timeoutPromise = new Promise<null>((resolve) => {
      setTimeout(() => resolve(null), ADMIN_CHECK_TIMEOUT_MS)
    })
    const result = await Promise.race([rpcPromise, timeoutPromise])
    if (!result) return false
    return !result.error
  } catch {
    return false
  }
}

function mapSupabaseUser(sbUser: SupabaseUser): User {
  const metadata = sbUser.user_metadata ?? {}
  const appMetadata = sbUser.app_metadata ?? {}
  return {
    id: sbUser.id,
    name: metadata.full_name ?? metadata.name ?? sbUser.email?.split('@')[0] ?? 'Usuário',
    email: sbUser.email ?? '',
    role: normalizeRole(appMetadata.role ?? metadata.role),
    avatar: metadata.avatar_url,
  }
}

async function enrichUserWithProfile(baseUser: User): Promise<User> {
  if (!baseUser.id) return baseUser
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('full_name, role, avatar_url')
      .eq('id', baseUser.id)
      .maybeSingle()
    if (error || !data) {
      const isAdminByRpc = await inferAdminViaRpc()
      return isAdminByRpc ? { ...baseUser, role: 'Admin' } : baseUser
    }
    return {
      ...baseUser,
      name: data.full_name ?? baseUser.name,
      role: normalizeRole(data.role ?? baseUser.role),
      avatar: data.avatar_url ?? baseUser.avatar,
    }
  } catch {
    // O login não deve falhar caso o perfil não esteja acessível.
    const isAdminByRpc = await inferAdminViaRpc()
    return isAdminByRpc ? { ...baseUser, role: 'Admin' } : baseUser
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    const finishLoading = () => {
      if (active) setLoading(false)
    }

    const loadingTimeout = setTimeout(finishLoading, AUTH_LOADING_TIMEOUT_MS)

    supabase.auth.getSession()
      .then(({ data: { session } }) => {
        if (session?.user) {
          const base = mapSupabaseUser(session.user)
          setUser(base)
          void enrichUserWithProfile(base).then((enriched) => {
            setUser((current) => (current?.id === base.id ? enriched : current))
          })
        }
      })
      .finally(finishLoading)

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (session?.user) {
          const base = mapSupabaseUser(session.user)
          setUser(base)
          void enrichUserWithProfile(base).then((enriched) => {
            setUser((current) => (current?.id === base.id ? enriched : current))
          })
        } else {
          setUser(null)
        }
        finishLoading()
      }
    )

    return () => {
      active = false
      clearTimeout(loadingTimeout)
      subscription.unsubscribe()
    }
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const signInPromise = supabase.auth.signInWithPassword({ email, password })
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('Login demorou muito para responder. Tente novamente.')), LOGIN_TIMEOUT_MS)
    })

    const { data, error } = await Promise.race([signInPromise, timeoutPromise])
    if (error) throw error
    if (data.user) {
      const base = mapSupabaseUser(data.user)
      setUser(base)
      void enrichUserWithProfile(base).then((enriched) => {
        setUser((current) => (current?.id === base.id ? enriched : current))
      })
    }
  }, [])

  const logout = useCallback(async () => {
    await supabase.auth.signOut()
    setUser(null)
  }, [])

  return (
    <AuthContext.Provider
      value={{
        user,
        login,
        logout,
        isAuthenticated: !!user,
        isAdmin: normalizeRole(user?.role) === 'Admin',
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
