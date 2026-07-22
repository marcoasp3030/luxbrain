-- Adicionar política DELETE para chat_messages
-- Permite que usuários deletem suas próprias mensagens

DROP POLICY IF EXISTS "Usuários podem deletar suas mensagens" ON public.chat_messages;
CREATE POLICY "Usuários podem deletar suas mensagens"
  ON public.chat_messages FOR DELETE
  USING (auth.uid() = user_id);
