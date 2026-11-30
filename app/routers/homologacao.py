"""Endpoints exclusivos do ambiente de homologação."""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.config import obter_configuracoes
from app.database import obter_sessao
from app.dependencias import obter_usuario_atual
from app.models import Usuario
from app.servicos.lux_assistente import responder_lux_assistente

router = APIRouter(prefix="/homologacao", tags=["homologacao"])


class FalaHistorico(BaseModel):
    papel: Literal["usuario", "lux"]
    texto: str = Field(default="", max_length=2000)


class LuxAssistenteEntrada(BaseModel):
    pergunta: str = Field(default="", max_length=2000)
    chave: str | None = Field(default=None, max_length=32)
    historico: list[FalaHistorico] = Field(default_factory=list, max_length=12)


class LuxAssistenteResposta(BaseModel):
    resposta: str
    agente: str = "Luxbrain"


def _exigir_homologacao() -> None:
    if obter_configuracoes().ambiente != "homologacao":
        raise HTTPException(status_code=404, detail="Recurso indisponível neste ambiente.")


@router.post("/lux-assistente", response_model=LuxAssistenteResposta)
def lux_assistente(
    dados: LuxAssistenteEntrada,
    usuario: Usuario = Depends(obter_usuario_atual),
    sessao: Session = Depends(obter_sessao),
) -> LuxAssistenteResposta:
    _exigir_homologacao()
    texto = responder_lux_assistente(
        sessao,
        usuario.empresa_id,
        dados.pergunta,
        usuario.nome_completo or usuario.email,
        dados.chave,
        historico=[item.model_dump() for item in dados.historico[-8:]],
        usuario_id=usuario.id,
    )
    return LuxAssistenteResposta(resposta=texto)
