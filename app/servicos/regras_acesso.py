"""Leitura e aplicação das regras administrativas de acesso."""

import json
from datetime import datetime, time
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.config import obter_configuracoes
from app.models import ConfiguracaoSistema, Usuario
from app.schemas.configuracoes import RegrasLiberacaoConfig

CHAVE_REGRAS_LIBERACAO = "regras_liberacao"


def obter_regras_acesso(sessao: Session) -> RegrasLiberacaoConfig:
    """Retorna regras persistidas ou os padrões seguros do sistema."""
    linha = sessao.get(ConfiguracaoSistema, CHAVE_REGRAS_LIBERACAO)
    if not linha or not linha.valor.strip():
        return RegrasLiberacaoConfig()
    try:
        dados = json.loads(linha.valor)
        if isinstance(dados, dict):
            return RegrasLiberacaoConfig.model_validate(dados)
    except (json.JSONDecodeError, ValueError):
        pass
    return RegrasLiberacaoConfig()


def _hora(valor: str) -> time:
    return time.fromisoformat(valor)


def _dentro_do_intervalo(agora: time, inicio: time, fim: time) -> bool:
    """Aceita intervalos normais e jornadas que cruzam a meia-noite."""
    if inicio == fim:
        return True
    if inicio < fim:
        return inicio <= agora < fim
    return agora >= inicio or agora < fim


def motivo_bloqueio_login(
    usuario: Usuario,
    sessao: Session,
    agora: datetime | None = None,
) -> str | None:
    """Informa por que o login deve ser negado; Admin ignora restrição de horário."""
    regras = obter_regras_acesso(sessao)

    if regras.bloquear_usuarios_inativos and usuario.status != "Ativo":
        return regras.mensagem_bloqueio

    # Preserva uma conta administrativa capaz de corrigir horários mal configurados.
    if usuario.papel == "Admin":
        return None

    config = obter_configuracoes()
    momento = agora or datetime.now(ZoneInfo(config.fuso_horario))

    if regras.dias_uteis_apenas and momento.weekday() >= 5:
        return regras.mensagem_bloqueio

    if regras.bloquear_acesso_fora_horario and not _dentro_do_intervalo(
        momento.time().replace(tzinfo=None),
        _hora(regras.horario_inicio),
        _hora(regras.horario_fim),
    ):
        return regras.mensagem_bloqueio

    return None
