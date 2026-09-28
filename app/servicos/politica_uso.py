"""Política de uso — hash e leitura da versão vigente."""

from __future__ import annotations

import hashlib
import json

from sqlalchemy.orm import Session

from app.models import ConfiguracaoSistema
from app.schemas.configuracoes import PoliticasUsoConfig

CHAVE_POLITICAS_USO = "politicas_uso"


def hash_politica(texto: str) -> str:
    """Hash estável do texto vigente (mudança de texto invalida aceites anteriores)."""
    normalizado = (texto or "").strip().encode("utf-8")
    return hashlib.sha256(normalizado).hexdigest()


def obter_texto_politica_vigente(sessao: Session) -> str:
    linha = sessao.get(ConfiguracaoSistema, CHAVE_POLITICAS_USO)
    if linha and linha.valor.strip():
        try:
            dados = json.loads(linha.valor)
            if isinstance(dados, dict) and str(dados.get("texto") or "").strip():
                return str(dados["texto"]).strip()
        except json.JSONDecodeError:
            pass
    return PoliticasUsoConfig().texto.strip()


def usuario_precisa_aceitar_politica(usuario, sessao: Session) -> bool:
    texto = obter_texto_politica_vigente(sessao)
    hash_atual = hash_politica(texto)
    aceito = getattr(usuario, "politica_hash_aceita", None) or ""
    return aceito != hash_atual
