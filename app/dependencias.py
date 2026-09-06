"""Dependências FastAPI: usuário autenticado e admin."""

import uuid

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.database import obter_sessao
from app.models import Empresa, Usuario
from app.seguranca import decodificar_token
from app.servicos.regras_acesso import obter_regras_acesso
from app.config import obter_configuracoes

esquema_bearer = HTTPBearer(auto_error=False)


def obter_usuario_atual(
    credenciais: HTTPAuthorizationCredentials | None = Depends(esquema_bearer),
    sessao: Session = Depends(obter_sessao),
) -> Usuario:
    if credenciais is None or not credenciais.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Não autenticado",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decodificar_token(credenciais.credentials)
    if not payload or "sub" not in payload:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token inválido ou expirado")

    try:
        usuario_id = uuid.UUID(str(payload["sub"]))
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token inválido") from exc

    usuario = sessao.get(Usuario, usuario_id)
    if not usuario:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Usuário não encontrado")
    if str(usuario.empresa_id) != str(payload.get("empresa_id", "")):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Tenant do token inválido")
    # Token emitido antes da senha ser trocada (reset ou troca por um Admin)
    # deixa de valer — sem isto, uma sessão já aberta continuava ativa até
    # expirar mesmo depois de a senha ser trocada por suspeita de vazamento.
    if usuario.senha_alterada_em is not None:
        if payload.get("pwd_ts") != int(usuario.senha_alterada_em.timestamp()):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Sessão encerrada por troca de senha. Faça login novamente.",
            )
    empresa = sessao.get(Empresa, usuario.empresa_id)
    if not empresa or empresa.status != "Ativa":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Empresa inativa")
    regras = obter_regras_acesso(sessao)
    if regras.bloquear_usuarios_inativos and usuario.status != "Ativo":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Usuário inativo")
    return usuario


def exigir_admin(usuario: Usuario = Depends(obter_usuario_atual)) -> Usuario:
    if usuario.papel != "Admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso restrito a administradores")
    return usuario


def exigir_admin_plataforma(usuario: Usuario = Depends(obter_usuario_atual)) -> Usuario:
    """Restringe operações entre tenants ao administrador raiz configurado."""
    config = obter_configuracoes()
    if usuario.papel != "Admin" or usuario.email.lower() != config.admin_email.strip().lower():
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso restrito ao administrador da plataforma")
    return usuario
