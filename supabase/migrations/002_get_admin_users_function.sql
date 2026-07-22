-- =============================================================================
-- Função: listar usuários com email (auth.users + profiles)
-- Não requer coluna email em profiles - usa auth.users diretamente
-- Execute no Supabase Dashboard: SQL Editor > New query > Cole e execute
-- =============================================================================

CREATE OR REPLACE FUNCTION public.get_admin_users_with_email()
RETURNS TABLE (
  id UUID,
  full_name TEXT,
  email TEXT,
  role TEXT,
  status TEXT,
  avatar_url TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Apenas Admin pode listar usuários
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role = 'Admin'
  ) THEN
    RAISE EXCEPTION 'Acesso negado';
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    p.full_name,
    u.email::TEXT,
    p.role,
    p.status,
    p.avatar_url
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.id = u.id
  ORDER BY p.created_at DESC NULLS LAST, u.created_at DESC;
END;
$$;

-- Permitir que usuários autenticados chamem a função (a checagem de Super Admin é feita dentro)
REVOKE ALL ON FUNCTION public.get_admin_users_with_email() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_users_with_email() TO authenticated;
