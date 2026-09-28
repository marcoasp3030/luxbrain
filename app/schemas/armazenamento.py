"""Schemas da visão de armazenamento por empresa (Admin da plataforma)."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel


class ContagemArmazenamento(BaseModel):
    arquivos: int = 0
    bytes: int = 0


class EmpresaArmazenamentoResposta(BaseModel):
    empresa_id: UUID
    nome: str
    total_arquivos: int
    total_bytes: int
    audio: ContagemArmazenamento
    anexo: ContagemArmazenamento
    arquivo_mais_antigo: datetime | None = None


class PreviewLimpezaResposta(BaseModel):
    empresa_id: UUID
    dias: int
    arquivos_afetados: int
    bytes_liberados: int


class LimpezaResposta(BaseModel):
    empresa_id: UUID
    dias: int
    arquivos_removidos: int
    bytes_liberados: int
    falhas: int
