"""Schemas de agentes."""

from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

NivelComercial = Literal["Assistente", "Analista", "Especialista"]
StatusAgente = Literal["ativo", "em_desenvolvimento"]


class AgenteContratadoResposta(BaseModel):
    id: UUID
    agente_id: UUID
    nome_agente: str
    descricao: str
    avatar_url: str | None = None
    preco_mensal: Decimal = Decimal("0")
    criado_em: datetime | None = None
    # Não fica salvo em agentes_contratados (só nome/descrição/avatar/preço são
    # "congelados" na contratação) — vem sempre em consulta ao catálogo
    # (conexoes_agentes) no momento da resposta; "Assistente" se o agente do
    # catálogo tiver sido removido nesse meio-tempo.
    nivel_comercial: NivelComercial = "Assistente"
    # webhook não é exposto na listagem pública do frontend

    model_config = {"from_attributes": True}


class AgenteContratadoDetalhe(AgenteContratadoResposta):
    """Detalhe interno — inclui webhook só para o backend/chat."""

    url_webhook: str


class CriarConexaoAgenteRequisicao(BaseModel):
    nome_agente: str = Field(min_length=2, max_length=200)
    url_webhook: str = Field(min_length=1, max_length=2000)
    descricao: str = Field(default="", max_length=2000)
    categoria: str = Field(default="Geral", min_length=1, max_length=80)
    nivel_comercial: NivelComercial = "Assistente"
    avatar_url: str | None = Field(default=None, max_length=500)
    preco_mensal: Decimal = Field(default=Decimal("0"), ge=0)


class AtualizarConexaoAgenteRequisicao(BaseModel):
    nome_agente: str = Field(min_length=2, max_length=200)
    url_webhook: str = Field(min_length=1, max_length=2000)
    descricao: str = Field(default="", max_length=2000)
    categoria: str = Field(default="Geral", min_length=1, max_length=80)
    nivel_comercial: NivelComercial = "Assistente"
    avatar_url: str | None = Field(default=None, max_length=500)
    status: StatusAgente | None = None
    """None mantém o status atual — evita resetar para 'ativo' em edições que não mexem nisso."""


class AtualizarAvatarAgenteRequisicao(BaseModel):
    avatar_url: str | None = Field(default=None, max_length=500)


class ContratarAgenteRequisicao(BaseModel):
    agente_id: UUID


class AlternarModoMockRequisicao(BaseModel):
    modo_mock: bool


class PublicarAgenteRequisicao(BaseModel):
    """Cria no catálogo e já publica na página Agentes (agentes_contratados)."""

    nome_agente: str = Field(min_length=2, max_length=200)
    url_webhook: str = Field(min_length=1, max_length=2000)
    descricao: str = Field(default="", max_length=2000)
    categoria: str = Field(default="Geral", min_length=1, max_length=80)
    nivel_comercial: NivelComercial = "Assistente"
    avatar_url: str | None = Field(default=None, max_length=500)
    preco_mensal: Decimal = Field(default=Decimal("0"), ge=0)
    publicar_agora: bool = True
