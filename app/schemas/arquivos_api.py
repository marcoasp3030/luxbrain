"""Schemas da API de arquivos e do gerenciamento de tokens (aba Token)."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class CriarTokenArquivosRequisicao(BaseModel):
    nome: str = Field(min_length=1, max_length=80)


class TokenArquivosResposta(BaseModel):
    id: UUID
    nome: str
    prefixo: str
    escopo: str
    status: str
    criado_em: datetime
    revogado_em: datetime | None = None
    ultimo_uso_em: datetime | None = None


class TokenArquivosCriadoResposta(TokenArquivosResposta):
    # Valor completo do token: só existe nesta resposta (criação). O banco
    # guarda apenas o hash; não há como consultá-lo de novo depois.
    token: str


class ArquivoArmazenado(BaseModel):
    id: UUID
    original_name: str
    stored_name: str
    mime_type: str
    size: int
    sha256: str
    storage_path: str
    host_path: str | None = None
    created_at: datetime
    # Link permanente que abre o arquivo no navegador (sem expiração).
    # Consultar de novo: GET /api/files/{id}/link.
    download_url: str


class LinkDownloadResposta(BaseModel):
    id: UUID
    download_url: str


class UploadArquivoResposta(BaseModel):
    success: bool = True
    message: str = "Arquivo armazenado com sucesso."
    file: ArquivoArmazenado
