"""Schemas Pydantic — respostas da API."""

from pydantic import BaseModel, Field


class StatusResposta(BaseModel):
    status: str = Field(description="ok ou degradado")
    ambiente: str
    fuso_horario: str
    banco_conectado: bool
    mensagem: str
