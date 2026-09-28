-- Parte 1 multitenant: empresas e vínculo dos usuários existentes.
-- A aplicação executa a mesma migração de modo idempotente no startup.

CREATE TABLE IF NOT EXISTS empresas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'Ativa' CHECK (status IN ('Ativa', 'Inativa')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO empresas (nome, slug, status)
VALUES ('Luxbrain', 'luxbrain', 'Ativa')
ON CONFLICT (slug) DO NOTHING;

ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS empresa_id UUID;

UPDATE usuarios
SET empresa_id = (SELECT id FROM empresas WHERE slug = 'luxbrain')
WHERE empresa_id IS NULL;

ALTER TABLE usuarios ALTER COLUMN empresa_id SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_usuarios_empresa'
  ) THEN
    ALTER TABLE usuarios
      ADD CONSTRAINT fk_usuarios_empresa
      FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_usuarios_empresa_id ON usuarios (empresa_id);
