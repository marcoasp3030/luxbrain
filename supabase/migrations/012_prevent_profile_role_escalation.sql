-- Hardening: impedir elevação de privilégio por autoedição de role em profiles.
CREATE OR REPLACE FUNCTION public.prevent_profile_role_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.id = auth.uid()
     AND NEW.role IS DISTINCT FROM OLD.role
     AND NOT public.is_admin_user(auth.uid()) THEN
    RAISE EXCEPTION 'Não é permitido alterar o papel do próprio usuário.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_profile_role_change() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prevent_profile_role_change() TO authenticated;

DROP TRIGGER IF EXISTS trg_prevent_profile_role_change ON public.profiles;
CREATE TRIGGER trg_prevent_profile_role_change
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_role_change();
