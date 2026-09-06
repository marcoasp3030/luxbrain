"""Router de status / saúde da API."""

from fastapi import APIRouter

from app.config import obter_configuracoes
from app.database import verificar_conexao_banco
from app.schemas import StatusResposta

router = APIRouter(tags=["status"])


@router.get("/status", response_model=StatusResposta)
def obter_status() -> StatusResposta:
    config = obter_configuracoes()
    banco_ok = verificar_conexao_banco()
    return StatusResposta(
        status="ok" if banco_ok else "degradado",
        ambiente=config.ambiente,
        fuso_horario=config.fuso_horario,
        banco_conectado=banco_ok,
        mensagem="API Luxbrain operacional" if banco_ok else "API no ar, mas o banco não respondeu",
    )
