ALTER TABLE public.contracted_agents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "contracted_agents_select" ON public.contracted_agents;
CREATE POLICY "contracted_agents_select"
  ON public.contracted_agents
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "contracted_agents_insert" ON public.contracted_agents;
CREATE POLICY "contracted_agents_admin_insert"
  ON public.contracted_agents
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin_user(auth.uid()));

DROP POLICY IF EXISTS "contracted_agents_update" ON public.contracted_agents;
CREATE POLICY "contracted_agents_admin_update"
  ON public.contracted_agents
  FOR UPDATE
  TO authenticated
  USING (public.is_admin_user(auth.uid()))
  WITH CHECK (public.is_admin_user(auth.uid()));

DROP POLICY IF EXISTS "contracted_agents_delete" ON public.contracted_agents;
CREATE POLICY "contracted_agents_admin_delete"
  ON public.contracted_agents
  FOR DELETE
  TO authenticated
  USING (public.is_admin_user(auth.uid()));
