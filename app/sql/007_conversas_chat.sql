-- Conversas persistentes: separa sessões do mesmo usuário/agente e preserva o histórico legado.
CREATE TABLE IF NOT EXISTS conversas_chat (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE RESTRICT,
  usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  agente_contratado_id UUID REFERENCES agentes_contratados(id) ON DELETE CASCADE,
  agente_id TEXT NOT NULL,
  titulo TEXT NOT NULL DEFAULT 'Nova conversa',
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS conversa_id UUID;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_mensagens_chat_conversa') THEN
    ALTER TABLE mensagens_chat ADD CONSTRAINT fk_mensagens_chat_conversa
      FOREIGN KEY (conversa_id) REFERENCES conversas_chat(id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_conversas_chat_usuario_agente
  ON conversas_chat (usuario_id, agente_id, atualizado_em DESC);
CREATE INDEX IF NOT EXISTS idx_conversas_chat_empresa ON conversas_chat (empresa_id);
CREATE INDEX IF NOT EXISTS idx_mensagens_chat_conversa_criado
  ON mensagens_chat (conversa_id, criado_em);
CREATE INDEX IF NOT EXISTS idx_conversas_chat_agente_contratado
  ON conversas_chat (empresa_id, usuario_id, agente_contratado_id, atualizado_em DESC);

ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS status_processamento TEXT NOT NULL DEFAULT 'concluida';
ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS erro_processamento TEXT;
ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS tentativas INTEGER NOT NULL DEFAULT 0;
ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS processado_em TIMESTAMPTZ;
ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS mensagem_origem_id UUID;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_mensagens_status_processamento') THEN
    ALTER TABLE mensagens_chat ADD CONSTRAINT ck_mensagens_status_processamento
      CHECK (status_processamento IN ('processando', 'concluida', 'falhou'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_mensagens_chat_origem') THEN
    ALTER TABLE mensagens_chat ADD CONSTRAINT fk_mensagens_chat_origem
      FOREIGN KEY (mensagem_origem_id) REFERENCES mensagens_chat(id) ON DELETE CASCADE;
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_mensagens_chat_origem
  ON mensagens_chat (mensagem_origem_id) WHERE mensagem_origem_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_mensagens_chat_status
  ON mensagens_chat (status_processamento) WHERE status_processamento <> 'concluida';


INSERT INTO conversas_chat (empresa_id, usuario_id, agente_id, titulo, criado_em, atualizado_em)
SELECT m.empresa_id, m.usuario_id, m.agente_id, 'Histórico anterior', MIN(m.criado_em), MAX(m.criado_em)
FROM mensagens_chat m
WHERE m.conversa_id IS NULL
GROUP BY m.empresa_id, m.usuario_id, m.agente_id;

UPDATE mensagens_chat m SET conversa_id = c.id
FROM conversas_chat c
WHERE m.conversa_id IS NULL AND c.empresa_id = m.empresa_id
  AND c.usuario_id = m.usuario_id AND c.agente_id = m.agente_id;
