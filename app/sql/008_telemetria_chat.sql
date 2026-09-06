-- Telemetria operacional sem conteudo, preservada ao excluir conversas.
CREATE TABLE IF NOT EXISTS telemetria_chat (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    usuario_id UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    agente_contratado_id UUID REFERENCES agentes_contratados(id) ON DELETE SET NULL,
    agente_nome TEXT NOT NULL,
    conversa_id UUID NOT NULL,
    mensagem_id UUID NOT NULL UNIQUE,
    tipo_mensagem TEXT NOT NULL DEFAULT 'text',
    status_processamento TEXT NOT NULL DEFAULT 'processando',
    tentativas INTEGER NOT NULL DEFAULT 1,
    duracao_ms BIGINT,
    criado_em TIMESTAMPTZ NOT NULL,
    processado_em TIMESTAMPTZ,
    CONSTRAINT ck_telemetria_chat_tipo CHECK (tipo_mensagem IN ('text', 'audio')),
    CONSTRAINT ck_telemetria_chat_status
        CHECK (status_processamento IN ('processando', 'concluida', 'falhou'))
);

CREATE INDEX IF NOT EXISTS idx_telemetria_chat_empresa_criado
    ON telemetria_chat (empresa_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_telemetria_chat_empresa_agente_criado
    ON telemetria_chat (empresa_id, agente_contratado_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_telemetria_chat_empresa_status_criado
    ON telemetria_chat (empresa_id, status_processamento, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_mensagens_chat_empresa_usuario_criado
    ON mensagens_chat (empresa_id, usuario_id, criado_em DESC);

UPDATE telemetria_chat
SET agente_nome = 'Histórico sem agente associado'
WHERE agente_contratado_id IS NULL
  AND agente_nome = 'Historico sem agente associado';

INSERT INTO telemetria_chat (
    empresa_id, usuario_id, agente_contratado_id, agente_nome,
    conversa_id, mensagem_id, tipo_mensagem, status_processamento,
    tentativas, duracao_ms, criado_em, processado_em
)
SELECT
    m.empresa_id,
    m.usuario_id,
    c.agente_contratado_id,
    COALESCE(a.nome_agente, 'Histórico sem agente associado'),
    m.conversa_id,
    m.id,
    CASE WHEN m.texto LIKE '[[audio:/api/chat/audios/%' THEN 'audio' ELSE 'text' END,
    m.status_processamento,
    m.tentativas,
    CASE
        WHEN m.processado_em IS NULL THEN NULL
        ELSE GREATEST(
            0,
            FLOOR(EXTRACT(EPOCH FROM (m.processado_em - m.criado_em)) * 1000)
        )::BIGINT
    END,
    m.criado_em,
    m.processado_em
FROM mensagens_chat m
JOIN conversas_chat c ON c.id = m.conversa_id
LEFT JOIN agentes_contratados a ON a.id = c.agente_contratado_id
WHERE m.remetente = 'usuario'
ON CONFLICT (mensagem_id) DO UPDATE SET
    agente_contratado_id = COALESCE(EXCLUDED.agente_contratado_id, telemetria_chat.agente_contratado_id),
    agente_nome = CASE
        WHEN EXCLUDED.agente_contratado_id IS NOT NULL THEN EXCLUDED.agente_nome
        ELSE telemetria_chat.agente_nome
    END,
    status_processamento = EXCLUDED.status_processamento,
    tentativas = EXCLUDED.tentativas,
    duracao_ms = EXCLUDED.duracao_ms,
    processado_em = EXCLUDED.processado_em;
