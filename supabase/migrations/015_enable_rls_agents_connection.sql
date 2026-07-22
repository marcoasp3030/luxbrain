ALTER TABLE public.agents_connection ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "agents_connection_admin_select" ON public.agents_connection;
CREATE POLICY "agents_connection_admin_select"
  ON public.agents_connection
  FOR SELECT
  TO authenticated
  USING (public.is_admin_user(auth.uid()));

DROP POLICY IF EXISTS "agents_connection_admin_insert" ON public.agents_connection;
CREATE POLICY "agents_connection_admin_insert"
  ON public.agents_connection
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin_user(auth.uid()));

DROP POLICY IF EXISTS "agents_connection_admin_update" ON public.agents_connection;
CREATE POLICY "agents_connection_admin_update"
  ON public.agents_connection
  FOR UPDATE
  TO authenticated
  USING (public.is_admin_user(auth.uid()))
  WITH CHECK (public.is_admin_user(auth.uid()));

DROP POLICY IF EXISTS "agents_connection_admin_delete" ON public.agents_connection;
CREATE POLICY "agents_connection_admin_delete"
  ON public.agents_connection
  FOR DELETE
  TO authenticated
  USING (public.is_admin_user(auth.uid()));
