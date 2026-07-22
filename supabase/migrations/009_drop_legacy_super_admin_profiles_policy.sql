-- =============================================================================
-- Migration: Remover policy legada de Super Admin em profiles
-- =============================================================================

DROP POLICY IF EXISTS "Super Admin pode ver todos os perfis" ON public.profiles;
