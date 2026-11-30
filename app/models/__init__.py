"""Modelos SQLAlchemy — nomes em português."""

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Numeric, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Empresa(Base):
    __tablename__ = "empresas"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    nome: Mapped[str] = mapped_column(Text, nullable=False)
    slug: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Ativa")
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    atualizado_em: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    usuarios: Mapped[list["Usuario"]] = relationship(back_populates="empresa")

    __table_args__ = (
        CheckConstraint("status IN ('Ativa', 'Inativa')", name="ck_empresas_status"),
    )


class Usuario(Base):
    __tablename__ = "usuarios"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    empresa_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("empresas.id", ondelete="RESTRICT"), nullable=False
    )
    email: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    senha_hash: Mapped[str] = mapped_column(Text, nullable=False)
    nome_completo: Mapped[str] = mapped_column(Text, nullable=False)
    papel: Mapped[str] = mapped_column(Text, nullable=False, default="Colaborador")
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Ativo")
    avatar_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    politica_hash_aceita: Mapped[str | None] = mapped_column(Text, nullable=True)
    politica_aceita_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Marca a última troca de senha para invalidar tokens JWT emitidos antes
    # dela (ver app.dependencias.obter_usuario_atual). Fica NULL até a
    # primeira troca de senha depois desta coluna existir — não invalida
    # sessões antigas retroativamente no deploy desta feature.
    senha_alterada_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    atualizado_em: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    empresa: Mapped[Empresa] = relationship(back_populates="usuarios")

    __table_args__ = (
        CheckConstraint("papel IN ('Admin', 'Colaborador')", name="ck_usuarios_papel"),
        CheckConstraint("status IN ('Ativo', 'Inativo')", name="ck_usuarios_status"),
    )


class MensagemChat(Base):
    __tablename__ = "mensagens_chat"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    empresa_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("empresas.id", ondelete="RESTRICT"), nullable=False
    )
    usuario_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("usuarios.id", ondelete="CASCADE"), nullable=False
    )
    conversa_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("conversas_chat.id", ondelete="CASCADE"), nullable=True
    )
    agente_id: Mapped[str] = mapped_column(Text, nullable=False)
    texto: Mapped[str] = mapped_column(Text, nullable=False)
    remetente: Mapped[str] = mapped_column(Text, nullable=False)
    status_processamento: Mapped[str] = mapped_column(Text, nullable=False, default="concluida")
    erro_processamento: Mapped[str | None] = mapped_column(Text, nullable=True)
    tentativas: Mapped[int] = mapped_column(nullable=False, default=0)
    processado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    mensagem_origem_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("mensagens_chat.id", ondelete="CASCADE"), nullable=True
    )
    anexo_nome_original: Mapped[str | None] = mapped_column(Text, nullable=True)
    anexo_nome_arquivo: Mapped[str | None] = mapped_column(Text, nullable=True)
    anexo_tipo: Mapped[str | None] = mapped_column(Text, nullable=True)
    anexo_tamanho: Mapped[int | None] = mapped_column(nullable=True)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Fase 2 — controle de claim/reclaim do worker de fila (ver
    # app/worker.py e app/routers/chat.garantir_colunas_fila_chat).
    bloqueado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    worker_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    tentativas_automaticas: Mapped[int] = mapped_column(nullable=False, default=0)

    __table_args__ = (
        CheckConstraint("remetente IN ('usuario', 'agente')", name="ck_mensagens_remetente"),
        CheckConstraint(
            "status_processamento IN ('processando', 'concluida', 'falhou')",
            name="ck_mensagens_status_processamento",
        ),
        UniqueConstraint("mensagem_origem_id", name="uq_mensagens_chat_origem"),
    )


class ConversaChat(Base):
    __tablename__ = "conversas_chat"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    empresa_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("empresas.id", ondelete="RESTRICT"), nullable=False
    )
    usuario_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("usuarios.id", ondelete="CASCADE"), nullable=False
    )
    agente_contratado_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("agentes_contratados.id", ondelete="CASCADE"), nullable=True
    )
    agente_id: Mapped[str] = mapped_column(Text, nullable=False)
    titulo: Mapped[str] = mapped_column(Text, nullable=False, default="Nova conversa")
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class TelemetriaChat(Base):
    """Metadados operacionais sem conteudo, preservados apos excluir o chat."""

    __tablename__ = "telemetria_chat"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    empresa_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("empresas.id", ondelete="CASCADE"), nullable=False
    )
    usuario_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True
    )
    agente_contratado_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("agentes_contratados.id", ondelete="SET NULL"), nullable=True
    )
    agente_nome: Mapped[str] = mapped_column(Text, nullable=False)
    conversa_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    mensagem_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, unique=True)
    tipo_mensagem: Mapped[str] = mapped_column(Text, nullable=False, default="text")
    status_processamento: Mapped[str] = mapped_column(Text, nullable=False, default="processando")
    tentativas: Mapped[int] = mapped_column(nullable=False, default=1)
    duracao_ms: Mapped[int | None] = mapped_column(nullable=True)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    processado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        CheckConstraint("tipo_mensagem IN ('text', 'audio', 'arquivo')", name="ck_telemetria_chat_tipo"),
        CheckConstraint(
            "status_processamento IN ('processando', 'concluida', 'falhou')",
            name="ck_telemetria_chat_status",
        ),
    )


class ConexaoAgente(Base):
    __tablename__ = "conexoes_agentes"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    nome_agente: Mapped[str] = mapped_column(Text, nullable=False)
    url_webhook: Mapped[str] = mapped_column(Text, nullable=False)
    url_webhook_real: Mapped[str | None] = mapped_column(Text, nullable=True)
    modo_mock: Mapped[bool] = mapped_column(nullable=False, default=False)
    descricao: Mapped[str] = mapped_column(Text, nullable=False, default="")
    categoria: Mapped[str] = mapped_column(Text, nullable=False, default="Geral")
    nivel_comercial: Mapped[str] = mapped_column(Text, nullable=False, default="Assistente")
    avatar_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    preco_mensal: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=0)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="ativo")
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    atualizado_em: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class AgenteContratado(Base):
    __tablename__ = "agentes_contratados"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    empresa_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("empresas.id", ondelete="RESTRICT"), nullable=False
    )
    agente_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("conexoes_agentes.id", ondelete="RESTRICT"), nullable=False
    )
    nome_agente: Mapped[str] = mapped_column(Text, nullable=False)
    url_webhook: Mapped[str] = mapped_column(Text, nullable=False)
    url_webhook_real: Mapped[str | None] = mapped_column(Text, nullable=True)
    modo_mock: Mapped[bool] = mapped_column(nullable=False, default=False)
    descricao: Mapped[str] = mapped_column(Text, nullable=False, default="")
    avatar_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    preco_mensal: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False, default=0)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    atualizado_em: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    __table_args__ = (
        UniqueConstraint("empresa_id", "agente_id", name="uq_agente_contratado_empresa_agente"),
    )


class PerguntaPredefinidaAgente(Base):
    __tablename__ = "perguntas_predefinidas_agente"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    empresa_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("empresas.id", ondelete="RESTRICT"), nullable=False
    )
    usuario_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("usuarios.id", ondelete="CASCADE"), nullable=False
    )
    agente_contratado_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("agentes_contratados.id", ondelete="CASCADE"), nullable=False
    )
    rotulo: Mapped[str] = mapped_column(Text, nullable=False)
    pergunta: Mapped[str] = mapped_column(Text, nullable=False)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("empresa_id", "usuario_id", "agente_contratado_id", "rotulo", name="uq_pergunta_empresa_usuario_agente_rotulo"),
        UniqueConstraint("usuario_id", "agente_contratado_id", "rotulo", name="uq_pergunta_usuario_agente_rotulo"),
    )


class Categoria(Base):
    __tablename__ = "categorias"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    nome: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    atualizado_em: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    produtos: Mapped[list["Produto"]] = relationship(back_populates="categoria")


class Produto(Base):
    __tablename__ = "produtos"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    nome: Mapped[str] = mapped_column(Text, nullable=False)
    categoria_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("categorias.id", ondelete="RESTRICT"), nullable=True
    )
    unidade: Mapped[str] = mapped_column(Text, nullable=False, default="un")
    custo: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    preco: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="Ativo")
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    atualizado_em: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    categoria: Mapped[Categoria | None] = relationship(back_populates="produtos")

    __table_args__ = (
        CheckConstraint("status IN ('Ativo', 'Inativo')", name="ck_produtos_status"),
        CheckConstraint("custo >= 0", name="ck_produtos_custo"),
        CheckConstraint("preco >= 0", name="ck_produtos_preco"),
    )


class ConfiguracaoSistema(Base):
    """Chave/valor para Configurações (políticas, perfis, regras)."""

    __tablename__ = "configuracoes_sistema"

    chave: Mapped[str] = mapped_column(Text, primary_key=True)
    valor: Mapped[str] = mapped_column(Text, nullable=False, default="")
    atualizado_em: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
