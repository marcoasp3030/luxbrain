-- Aceite da política de uso por usuário
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS politica_hash_aceita TEXT;

ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS politica_aceita_em TIMESTAMPTZ;
