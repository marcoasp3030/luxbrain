import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const DEFAULT_ALLOWED_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173']

const baseCorsHeaders = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
}
const rateLimitStore = new Map<string, { count: number; resetAt: number }>()

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '')
}

function getAllowedOrigins(): string[] {
  const configured = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((origin) => normalizeOrigin(origin))
    .filter((origin) => origin.length > 0)

  return configured.length > 0 ? configured : DEFAULT_ALLOWED_ORIGINS.map(normalizeOrigin)
}

function getCorsHeaders(req: Request) {
  const origin = req.headers.get('origin') ?? ''
  const normalizedOrigin = normalizeOrigin(origin)
  const allowedOrigins = getAllowedOrigins()
  const isAllowed = normalizedOrigin.length === 0 || allowedOrigins.includes(normalizedOrigin)

  return {
    headers: {
      ...baseCorsHeaders,
      'Access-Control-Allow-Origin': normalizedOrigin.length === 0 ? allowedOrigins[0] : normalizedOrigin,
    },
    isAllowed,
  }
}

function jsonResponse(req: Request, status: number, payload: Record<string, unknown>) {
  const { headers } = getCorsHeaders(req)
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json' },
  })
}

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function isStrongPassword(password: string) {
  if (password.length < 8 || password.length > 128) return false
  const hasLetter = /[a-zA-Z]/.test(password)
  const hasNumber = /\d/.test(password)
  return hasLetter && hasNumber
}

function isRateLimited(key: string, maxRequests: number, windowMs: number) {
  const now = Date.now()
  const current = rateLimitStore.get(key)
  if (!current || current.resetAt <= now) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs })
    return false
  }

  if (current.count >= maxRequests) return true
  current.count += 1
  rateLimitStore.set(key, current)
  return false
}

serve(async (req) => {
  const { isAllowed } = getCorsHeaders(req)

  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    if (!isAllowed) {
      return jsonResponse(req, 403, { error: 'Origem não permitida' })
    }
    return new Response('ok', { headers: getCorsHeaders(req).headers })
  }

  if (!isAllowed) {
    return jsonResponse(req, 403, { error: 'Origem não permitida' })
  }

  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { error: 'Método não permitido' })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return jsonResponse(req, 500, { error: 'Configuração de segurança incompleta no servidor' })
    }

    // Create a Supabase client with the Auth context of the logged in user
    const supabaseClient = createClient(
      supabaseUrl,
      supabaseAnonKey,
      {
        global: {
          headers: { Authorization: req.headers.get('Authorization')! },
        },
      }
    )

    // Get the session from the Authorization header
    const {
      data: { user },
    } = await supabaseClient.auth.getUser()

    if (!user) {
      return jsonResponse(req, 401, { error: 'Não autenticado' })
    }

    if (isRateLimited(`create-user:${user.id}`, 10, 60_000)) {
      return jsonResponse(req, 429, { error: 'Muitas requisições. Tente novamente em instantes.' })
    }

    // Verify that the user is an Admin
    const { data: profile } = await supabaseClient
      .from('profiles')
      .select('role, status')
      .eq('id', user.id)
      .single()

    const profileRole = String(profile?.role ?? '').trim().toLowerCase()
    const profileStatus = String(profile?.status ?? '').trim().toLowerCase()
    if (!profile || profileRole !== 'admin' || profileStatus !== 'ativo') {
      return jsonResponse(req, 403, { error: 'Acesso negado. Apenas administradores ativos podem criar usuários.' })
    }

    // Parse request body
    const payload = await req.json()
    const email = typeof payload?.email === 'string' ? payload.email.trim().toLowerCase() : ''
    const password = typeof payload?.password === 'string' ? payload.password : ''
    const name = typeof payload?.name === 'string' ? payload.name.trim() : ''
    const role = payload?.role === 'Admin' || payload?.role === 'Operacional' ? payload.role : 'Operacional'
    const status = payload?.status === 'Ativo' || payload?.status === 'Inativo' ? payload.status : 'Ativo'
    const avatar_url = typeof payload?.avatar_url === 'string' ? payload.avatar_url.trim() : null

    if (!email || !password || !name) {
      return jsonResponse(req, 400, { error: 'Email, senha e nome são obrigatórios' })
    }

    if (!isValidEmail(email)) {
      return jsonResponse(req, 400, { error: 'Email inválido' })
    }

    if (!isStrongPassword(password)) {
      return jsonResponse(req, 400, {
        error: 'Senha fraca. Use 8+ caracteres com letras e números.',
      })
    }

    if (name.length < 3 || name.length > 120) {
      return jsonResponse(req, 400, { error: 'Nome deve ter entre 3 e 120 caracteres' })
    }

    // Create Supabase Admin client
    const supabaseAdmin = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    )

    // Create the user in Auth
    const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true, // Auto-confirm email
      user_metadata: {
        full_name: name,
        name: name,
        avatar_url: avatar_url || null,
      },
    })

    if (createError || !newUser.user) {
      return jsonResponse(req, 400, {
        error: createError?.message ?? 'Não foi possível criar o usuário',
      })
    }

    // Update the profile with role and status
    const { error: updateError } = await supabaseAdmin
      .from('profiles')
      .update({
        role: role || 'Operacional',
        status: status || 'Ativo',
        avatar_url: avatar_url || null,
      })
      .eq('id', newUser.user.id)

    if (updateError) {
      console.error('create-user: erro ao atualizar perfil do novo usuário')
      // Não falha aqui, pois o trigger já criou o perfil básico
    }

    return jsonResponse(req, 200, {
      success: true,
      user: {
        id: newUser.user.id,
        email: newUser.user.email,
        name,
        role,
        status,
      },
    })
  } catch (error) {
    console.error('create-user: erro interno', error)
    return jsonResponse(req, 500, { error: 'Erro interno ao criar usuário' })
  }
})
