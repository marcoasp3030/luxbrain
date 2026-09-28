-- Categoria do agente no catálogo / AI Store
ALTER TABLE conexoes_agentes
  ADD COLUMN IF NOT EXISTS categoria TEXT NOT NULL DEFAULT 'Geral';

UPDATE conexoes_agentes
SET categoria = 'Geral'
WHERE categoria IS NULL OR TRIM(categoria) = '';

CREATE INDEX IF NOT EXISTS idx_conexoes_agentes_categoria
  ON conexoes_agentes (categoria);
