-- Perguntas predefinidas por usuario e agente contratado
CREATE TABLE IF NOT EXISTS public.agent_predefined_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contracted_agent_id TEXT NOT NULL,
  label TEXT NOT NULL,
  question TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, contracted_agent_id, label)
);

CREATE INDEX IF NOT EXISTS idx_agent_predefined_questions_user_agent_created
  ON public.agent_predefined_questions (user_id, contracted_agent_id, created_at);

ALTER TABLE public.agent_predefined_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users can view own agent predefined questions" ON public.agent_predefined_questions;
CREATE POLICY "users can view own agent predefined questions"
  ON public.agent_predefined_questions
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "users can insert own agent predefined questions" ON public.agent_predefined_questions;
CREATE POLICY "users can insert own agent predefined questions"
  ON public.agent_predefined_questions
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "users can delete own agent predefined questions" ON public.agent_predefined_questions;
CREATE POLICY "users can delete own agent predefined questions"
  ON public.agent_predefined_questions
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "users can update own agent predefined questions" ON public.agent_predefined_questions;
CREATE POLICY "users can update own agent predefined questions"
  ON public.agent_predefined_questions
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
