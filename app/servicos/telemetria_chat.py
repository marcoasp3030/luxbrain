"""Telemetria operacional do chat, independente do conteudo das conversas."""

from datetime import datetime, timezone

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.database import engine
from app.models import AgenteContratado, ConversaChat, MensagemChat, TelemetriaChat, Usuario


def garantir_estrutura_telemetria_chat() -> None:
    """Cria a tabela, indices e importa o historico existente de forma idempotente."""
    statements = [
        """CREATE TABLE IF NOT EXISTS telemetria_chat (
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
        )""",
        """CREATE INDEX IF NOT EXISTS idx_telemetria_chat_empresa_criado
            ON telemetria_chat (empresa_id, criado_em DESC)""",
        """CREATE INDEX IF NOT EXISTS idx_telemetria_chat_empresa_agente_criado
            ON telemetria_chat (empresa_id, agente_contratado_id, criado_em DESC)""",
        """CREATE INDEX IF NOT EXISTS idx_telemetria_chat_empresa_status_criado
            ON telemetria_chat (empresa_id, status_processamento, criado_em DESC)""",
        """CREATE INDEX IF NOT EXISTS idx_mensagens_chat_empresa_usuario_criado
            ON mensagens_chat (empresa_id, usuario_id, criado_em DESC)""",
        # Amplia o CHECK para aceitar o tipo 'arquivo' (anexos) em bancos já existentes.
        "ALTER TABLE telemetria_chat DROP CONSTRAINT IF EXISTS ck_telemetria_chat_tipo",
        "ALTER TABLE telemetria_chat ADD CONSTRAINT ck_telemetria_chat_tipo "
        "CHECK (tipo_mensagem IN ('text', 'audio', 'arquivo'))",
        """UPDATE telemetria_chat
            SET agente_nome = 'Histórico sem agente associado'
            WHERE agente_contratado_id IS NULL
              AND agente_nome = 'Historico sem agente associado'""",
        """INSERT INTO telemetria_chat (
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
            processado_em = EXCLUDED.processado_em""",
    ]
    with engine.begin() as conexao:
        for statement in statements:
            conexao.execute(text(statement))


def registrar_solicitacao(
    sessao: Session,
    conversa: ConversaChat,
    agente: AgenteContratado,
    usuario: Usuario,
    mensagem: MensagemChat,
    tipo_mensagem: str,
) -> TelemetriaChat:
    """Registra metadados, nunca o texto ou a URL do audio."""
    registro = TelemetriaChat(
        empresa_id=usuario.empresa_id,
        usuario_id=usuario.id,
        agente_contratado_id=agente.id,
        agente_nome=agente.nome_agente,
        conversa_id=conversa.id,
        mensagem_id=mensagem.id,
        tipo_mensagem=tipo_mensagem,
        status_processamento="processando",
        tentativas=mensagem.tentativas,
        criado_em=mensagem.criado_em,
    )
    sessao.add(registro)
    return registro


def finalizar_solicitacao(
    sessao: Session,
    conversa: ConversaChat,
    agente: AgenteContratado,
    usuario: Usuario,
    mensagem: MensagemChat,
    *,
    concluida: bool,
    duracao_ms: int,
) -> None:
    registro = sessao.scalar(
        select(TelemetriaChat).where(TelemetriaChat.mensagem_id == mensagem.id)
    )
    if not registro:
        if mensagem.anexo_nome_arquivo:
            tipo_inferido = "arquivo"
        elif mensagem.texto.startswith("[[audio:"):
            tipo_inferido = "audio"
        else:
            tipo_inferido = "text"
        registro = registrar_solicitacao(sessao, conversa, agente, usuario, mensagem, tipo_inferido)
    registro.status_processamento = "concluida" if concluida else "falhou"
    registro.tentativas = mensagem.tentativas
    registro.duracao_ms = max(0, duracao_ms)
    registro.processado_em = datetime.now(timezone.utc)


def marcar_nova_tentativa(sessao: Session, mensagem: MensagemChat) -> None:
    registro = sessao.scalar(
        select(TelemetriaChat).where(TelemetriaChat.mensagem_id == mensagem.id)
    )
    if registro:
        registro.status_processamento = "processando"
        registro.tentativas = mensagem.tentativas
        registro.duracao_ms = None
        registro.processado_em = None
