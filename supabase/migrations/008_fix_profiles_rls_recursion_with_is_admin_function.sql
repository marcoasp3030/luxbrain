-- =============================================================================
-- Migration: Corrigir recursão de RLS em profiles/categories/products
-- =============================================================================

-- Função para verificar admin sem depender de policy recursiva.
CREATE OR REPLACE FUNCTION public.is_admin_user(user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = user_id
      AND role = 'Admin'
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin_user(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin_user(UUID) TO authenticated;

-- Profiles: remover policy recursiva e recriar usando função.
DROP POLICY IF EXISTS "Admin pode ver todos os perfis" ON public.profiles;
CREATE POLICY "Admin pode ver todos os perfis"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (public.is_admin_user(auth.uid()));

-- Categories: usar função nas policies de admin.
DROP POLICY IF EXISTS "Admin pode gerenciar categorias" ON public.categories;
CREATE POLICY "Admin pode gerenciar categorias"
  ON public.categories FOR ALL
  TO authenticated
  USING (public.is_admin_user(auth.uid()))
  WITH CHECK (public.is_admin_user(auth.uid()));

-- Products: usar função nas policies de admin.
DROP POLICY IF EXISTS "Admin pode gerenciar produtos" ON public.products;
CREATE POLICY "Admin pode gerenciar produtos"
  ON public.products FOR ALL
  TO authenticated
  USING (public.is_admin_user(auth.uid()))
  WITH CHECK (public.is_admin_user(auth.uid()));
