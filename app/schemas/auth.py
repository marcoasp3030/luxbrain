"""Schemas de autenticação e usuários."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field


class LoginRequisicao(BaseModel):
    email: EmailStr
    senha: str = Field(min_length=1)
    recaptcha_token: str | None = None


class TokenResposta(BaseModel):
    access_token: str
    token_type: str = "bearer"
    usuario: "UsuarioResposta"


class UsuarioResposta(BaseModel):
    id: UUID
    empresa_id: UUID
    empresa_nome: str | None = None
    email: EmailStr
    nome_completo: str
    papel: str
    status: str
    avatar_url: str | None = None
    criado_em: datetime | None = None
    precisa_aceitar_politica: bool = False
    politica_aceita_em: datetime | None = None
    admin_plataforma: bool = False

    model_config = {"from_attributes": True}


class PoliticaUsoResposta(BaseModel):
    texto: str
    hash: str
    precisa_aceitar: bool
    politica_aceita_em: datetime | None = None


class AceitarPoliticaResposta(BaseModel):
    mensagem: str
    politica_aceita_em: datetime
    hash: str


class CriarUsuarioRequisicao(BaseModel):
    email: EmailStr
    senha: str = Field(min_length=8, max_length=128)
    nome_completo: str = Field(min_length=3, max_length=120)
    papel: str = Field(default="Colaborador")
    status: str = Field(default="Ativo")
    avatar_url: str | None = None


class AtualizarUsuarioRequisicao(BaseModel):
    """Atualiza usuário existente. Senha vazia/omitida mantém a atual."""

    email: EmailStr
    nome_completo: str = Field(min_length=3, max_length=120)
    papel: str = Field(default="Colaborador")
    status: str = Field(default="Ativo")
    avatar_url: str | None = None
    senha: str | None = Field(default=None, max_length=128)


class AtualizarPerfilRequisicao(BaseModel):
    """Usuário editando os próprios dados (não o formulário de Admin em /usuarios)."""

    nome_completo: str = Field(min_length=3, max_length=120)


class TrocarSenhaRequisicao(BaseModel):
    senha_atual: str = Field(min_length=1)
    nova_senha: str = Field(min_length=8, max_length=128)


class EsqueciSenhaRequisicao(BaseModel):
    email: EmailStr
    recaptcha_token: str | None = None


class RedefinirSenhaRequisicao(BaseModel):
    token: str
    nova_senha: str = Field(min_length=8, max_length=128)


class MensagemResposta(BaseModel):
    mensagem: str
