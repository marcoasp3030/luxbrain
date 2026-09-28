"""Utilitários de autenticação: senha e JWT."""

from datetime import datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

from jose import JWTError, jwt
from passlib.context import CryptContext

from app.config import obter_configuracoes

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def gerar_hash_senha(senha: str) -> str:
    return pwd_context.hash(senha)


def verificar_senha(senha: str, senha_hash: str) -> bool:
    return pwd_context.verify(senha, senha_hash)


def criar_token_acesso(dados: dict[str, Any], minutos: int | None = None) -> str:
    config = obter_configuracoes()
    payload = dados.copy()
    agora = datetime.now(ZoneInfo(config.fuso_horario))
    expira = agora + timedelta(minutes=minutos or config.jwt_expiracao_minutos)
    payload.update({"exp": expira.astimezone(timezone.utc), "iat": agora.astimezone(timezone.utc)})
    return jwt.encode(payload, config.jwt_secret, algorithm=config.jwt_algoritmo)


def decodificar_token(token: str) -> dict[str, Any] | None:
    config = obter_configuracoes()
    try:
        return jwt.decode(token, config.jwt_secret, algorithms=[config.jwt_algoritmo])
    except JWTError:
        return None
