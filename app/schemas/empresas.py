"""Schemas da administração global de empresas."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field


class EmpresaResposta(BaseModel):
    id: UUID
    nome: str
    slug: str
    status: str
    criado_em: datetime | None = None
    total_usuarios: int = 0
    total_agentes: int = 0


class CriarEmpresaRequisicao(BaseModel):
    nome: str = Field(min_length=2, max_length=120)
    slug: str = Field(min_length=2, max_length=80, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    admin_nome: str = Field(min_length=3, max_length=120)
    admin_email: EmailStr
    admin_senha: str = Field(min_length=8, max_length=128)


class AtualizarEmpresaRequisicao(BaseModel):
    nome: str = Field(min_length=2, max_length=120)
    slug: str = Field(min_length=2, max_length=80, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    status: str
