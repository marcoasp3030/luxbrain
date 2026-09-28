-- Parte 2A multitenant: dados operacionais por empresa.
-- Executada de forma idempotente pelo startup da API.

ALTER TABLE agentes_contratados ADD COLUMN IF NOT EXISTS empresa_id UUID;
UPDATE agentes_contratados
SET empresa_id = (SELECT id FROM empresas WHERE slug = 'luxbrain')
WHERE empresa_id IS NULL;
ALTER TABLE agentes_contratados ALTER COLUMN empresa_id SET NOT NULL;

ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS empresa_id UUID;
UPDATE mensagens_chat m
SET empresa_id = u.empresa_id
FROM usuarios u
WHERE m.usuario_id = u.id AND m.empresa_id IS NULL;
ALTER TABLE mensagens_chat ALTER COLUMN empresa_id SET NOT NULL;

ALTER TABLE perguntas_predefinidas_agente ADD COLUMN IF NOT EXISTS empresa_id UUID;
UPDATE perguntas_predefinidas_agente p
SET empresa_id = u.empresa_id
FROM usuarios u
WHERE p.usuario_id = u.id AND p.empresa_id IS NULL;
ALTER TABLE perguntas_predefinidas_agente ALTER COLUMN empresa_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_agentes_contratados_empresa_id
  ON agentes_contratados (empresa_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_agente_contratado_empresa_agente
  ON agentes_contratados (empresa_id, agente_id);
CREATE INDEX IF NOT EXISTS idx_mensagens_chat_empresa_id
  ON mensagens_chat (empresa_id);
CREATE INDEX IF NOT EXISTS idx_perguntas_predefinidas_empresa_id
  ON perguntas_predefinidas_agente (empresa_id);
