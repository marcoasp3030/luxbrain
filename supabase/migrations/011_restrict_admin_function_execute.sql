-- Hardening: restringir execução da função administrativa a usuários autenticados.
REVOKE ALL ON FUNCTION public.get_admin_users_with_email() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_admin_users_with_email() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_admin_users_with_email() TO authenticated;
