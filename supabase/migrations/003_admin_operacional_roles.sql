-- =============================================================================
-- Migration: Roles Admin e Operacional
-- Admin: acesso total, incluindo Administração
-- Operacional: sem acesso à tela de Administração
-- Execute no Supabase Dashboard: SQL Editor > New query > Cole e execute
-- =============================================================================

-- 1. Migrar roles existentes ANTES de alterar a constraint
UPDATE public.profiles
SET role = CASE
  WHEN role IN ('Super Admin', 'Gestor', 'Financeiro') THEN 'Admin'
  WHEN role IS NULL OR role NOT IN ('Admin', 'Operacional') THEN 'Operacional'
  ELSE role
END;

-- 2. Remover constraint antiga e adicionar nova
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('Admin', 'Operacional'));

-- 3. Atualizar política RLS: Admin pode ver todos os perfis
DROP POLICY IF EXISTS "Super Admin pode ver todos os perfis" ON public.profiles;
CREATE POLICY "Admin pode ver todos os perfis"
  ON public.profiles FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'Admin'
    )
  );

-- 4. Definir seu usuário como Admin
-- Opção A: Define o primeiro usuário cadastrado como Admin
UPDATE public.profiles SET role = 'Admin'
WHERE id = (SELECT id FROM auth.users ORDER BY created_at ASC LIMIT 1);

-- Opção B: Para definir por email, use (substitua pelo seu email):
-- UPDATE public.profiles SET role = 'Admin' WHERE id = (SELECT id FROM auth.users WHERE email = 'seu-email@exemplo.com');
