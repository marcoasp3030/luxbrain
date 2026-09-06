"""Dashboard com métricas reais baseadas em telemetria sem conteúdo."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import obter_sessao, verificar_conexao_banco
from app.dependencias import obter_usuario_atual
from app.models import (
    AgenteContratado,
    ConexaoAgente,
    ConversaChat,
    MensagemChat,
    TelemetriaChat,
    Usuario,
)
from app.schemas.dashboard import (
    AtividadeRecente,
    DashboardKpisResposta,
    PontoSemana,
    UsoAgente,
)

router = APIRouter(prefix="/dashboard", tags=["dashboard"])

FUSO = ZoneInfo("America/Sao_Paulo")
DIAS_SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"]


def _agora_brasilia() -> datetime:
    return datetime.now(FUSO)


def _inicio_dia(dt: datetime) -> datetime:
    return dt.replace(hour=0, minute=0, second=0, microsecond=0)


def _tempo_relativo(criado_em: datetime | None, agora: datetime) -> str:
    if not criado_em:
        return "-"
    if criado_em.tzinfo is None:
        criado_em = criado_em.replace(tzinfo=FUSO)
    delta = agora - criado_em.astimezone(FUSO)
    minutos = max(0, int(delta.total_seconds() // 60))
    if minutos < 1:
        return "agora"
    if minutos < 60:
        return f"{minutos} min"
    horas = minutos // 60
    if horas < 24:
        return f"{horas} h"
    return f"{horas // 24} d"


def _serie_periodo(
    sessao: Session,
    empresa_id,
    inicio_serie: datetime,
    dias: int,
) -> list[PontoSemana]:
    """Agrega todo o periodo em uma unica consulta."""
    dia_local = func.date_trunc(
        "day",
        func.timezone("America/Sao_Paulo", TelemetriaChat.criado_em),
    ).label("dia")
    rows = sessao.execute(
        select(
            dia_local,
            func.count(TelemetriaChat.id).label("solicitacoes"),
            func.count(TelemetriaChat.id)
            .filter(TelemetriaChat.status_processamento == "concluida")
            .label("respostas"),
        )
        .where(
            TelemetriaChat.empresa_id == empresa_id,
            TelemetriaChat.criado_em >= inicio_serie,
        )
        .group_by(dia_local)
        .order_by(dia_local)
    ).all()
    por_dia = {
        row.dia.date(): (int(row.solicitacoes), int(row.respostas))
        for row in rows
    }

    serie: list[PontoSemana] = []
    for indice in range(dias):
        data = (inicio_serie + timedelta(days=indice)).date()
        solicitacoes, respostas = por_dia.get(data, (0, 0))
        rotulo = DIAS_SEMANA[data.weekday()] if dias == 7 else data.strftime("%d/%m")
        serie.append(
            PontoSemana(
                dia=rotulo,
                mensagens_usuario=solicitacoes,
                mensagens_agente=respostas,
            )
        )
    return serie


def _uso_por_agente(
    sessao: Session,
    empresa_id,
    inicio_periodo: datetime,
) -> list[UsoAgente]:
    rows = sessao.execute(
        select(
            TelemetriaChat.agente_contratado_id,
            TelemetriaChat.agente_nome,
            func.count(TelemetriaChat.id).label("total"),
        )
        .where(
            TelemetriaChat.empresa_id == empresa_id,
            TelemetriaChat.criado_em >= inicio_periodo,
        )
        .group_by(TelemetriaChat.agente_contratado_id, TelemetriaChat.agente_nome)
        .order_by(func.count(TelemetriaChat.id).desc(), TelemetriaChat.agente_nome)
    ).all()
    total_uso = sum(int(row.total) for row in rows)
    if not total_uso:
        return []

    limite_principais = 4 if len(rows) > 5 else 5
    principais = rows[:limite_principais]
    resultado = [
        UsoAgente(
            agente_id=str(row.agente_contratado_id) if row.agente_contratado_id else None,
            nome=row.agente_nome,
            percentual=round((int(row.total) / total_uso) * 100, 1),
            total_mensagens=int(row.total),
        )
        for row in principais
    ]
    restantes = rows[limite_principais:]
    if restantes:
        total_outros = sum(int(row.total) for row in restantes)
        resultado.append(
            UsoAgente(
                agente_id=None,
                nome="Outros",
                percentual=round((total_outros / total_uso) * 100, 1),
                total_mensagens=total_outros,
            )
        )
    return resultado


@router.get("/kpis", response_model=DashboardKpisResposta)
def obter_kpis_dashboard(
    usuario: Usuario = Depends(obter_usuario_atual),
    sessao: Session = Depends(obter_sessao),
    dias: int = 7,
) -> DashboardKpisResposta:
    if dias not in (7, 30):
        raise HTTPException(status_code=422, detail="O período deve ser de 7 ou 30 dias.")

    banco_ok = verificar_conexao_banco()
    agora = _agora_brasilia()
    inicio_hoje = _inicio_dia(agora)
    inicio_7d = inicio_hoje - timedelta(days=6)
    inicio_serie = inicio_hoje - timedelta(days=dias - 1)

    agentes_ativos = sessao.scalar(
        select(func.count()).select_from(AgenteContratado).where(
            AgenteContratado.empresa_id == usuario.empresa_id
        )
    ) or 0
    agentes_catalogo = sessao.scalar(
        select(func.count()).select_from(ConexaoAgente)
    ) or 0
    investimento = sessao.scalar(
        select(func.coalesce(func.sum(AgenteContratado.preco_mensal), 0)).where(
            AgenteContratado.empresa_id == usuario.empresa_id
        )
    ) or 0

    metricas = sessao.execute(
        select(
            func.count(func.distinct(TelemetriaChat.conversa_id)).label("conversas_total"),
            func.count(func.distinct(TelemetriaChat.conversa_id))
            .filter(TelemetriaChat.criado_em >= inicio_7d)
            .label("conversas_ativas"),
            func.count(TelemetriaChat.id)
            .filter(TelemetriaChat.criado_em >= inicio_hoje)
            .label("solicitacoes_hoje"),
            func.count(TelemetriaChat.id)
            .filter(TelemetriaChat.criado_em >= inicio_7d)
            .label("solicitacoes_7d"),
            func.count(TelemetriaChat.id)
            .filter(
                TelemetriaChat.criado_em >= inicio_7d,
                TelemetriaChat.status_processamento == "concluida",
            )
            .label("concluidas_7d"),
            func.count(TelemetriaChat.id)
            .filter(
                TelemetriaChat.criado_em >= inicio_7d,
                TelemetriaChat.status_processamento == "falhou",
            )
            .label("falhas_7d"),
            func.count(TelemetriaChat.id)
            .filter(TelemetriaChat.status_processamento == "processando")
            .label("processando"),
            func.avg(TelemetriaChat.duracao_ms)
            .filter(
                TelemetriaChat.criado_em >= inicio_7d,
                TelemetriaChat.status_processamento == "concluida",
                TelemetriaChat.duracao_ms.is_not(None),
            )
            .label("tempo_medio_ms"),
        )
        .where(TelemetriaChat.empresa_id == usuario.empresa_id)
    ).one()

    finalizadas_7d = int(metricas.concluidas_7d) + int(metricas.falhas_7d)
    taxa_sucesso = (
        round((int(metricas.concluidas_7d) / finalizadas_7d) * 100, 1)
        if finalizadas_7d else None
    )
    serie = _serie_periodo(sessao, usuario.empresa_id, inicio_serie, dias)
    uso_por_agente = _uso_por_agente(sessao, usuario.empresa_id, inicio_7d)

    nomes_agentes = {
        str(agente.id): agente.nome_agente
        for agente in sessao.scalars(
            select(AgenteContratado).where(
                AgenteContratado.empresa_id == usuario.empresa_id
            )
        ).all()
    }
    recentes = sessao.execute(
        select(MensagemChat, ConversaChat.agente_contratado_id)
        .outerjoin(ConversaChat, MensagemChat.conversa_id == ConversaChat.id)
        .where(
            MensagemChat.empresa_id == usuario.empresa_id,
            MensagemChat.usuario_id == usuario.id,
        )
        .order_by(MensagemChat.criado_em.desc())
        .limit(8)
    ).all()
    atividades: list[AtividadeRecente] = []
    for mensagem, agente_contratado_id in recentes:
        nome = nomes_agentes.get(
            str(agente_contratado_id),
            "Histórico sem agente associado",
        )
        if mensagem.texto.startswith("[[audio:"):
            trecho = "Mensagem de áudio"
        else:
            trecho = (mensagem.texto or "").strip().replace("\n", " ")
            if len(trecho) > 80:
                trecho = trecho[:77] + "..."
        texto_atividade = (
            f"Você enviou para {nome}: {trecho or '(vazio)'}"
            if mensagem.remetente == "usuario"
            else f"{nome} respondeu: {trecho or '(vazio)'}"
        )
        atividades.append(
            AtividadeRecente(
                id=str(mensagem.id),
                texto=texto_atividade,
                tempo_relativo=_tempo_relativo(mensagem.criado_em, agora),
                remetente=mensagem.remetente,
            )
        )

    pontos: list[str] = []
    if not banco_ok:
        pontos.append("Banco de dados sem resposta — API em modo degradado.")
    if agentes_ativos == 0:
        pontos.append("Nenhum agente contratado. Acesse a AI Store para adicionar um agente.")
    if int(metricas.solicitacoes_7d) == 0:
        pontos.append("Sem solicitações nos últimos 7 dias.")
    if int(metricas.falhas_7d):
        pontos.append(
            f"{int(metricas.falhas_7d)} solicitação(ões) falharam nos últimos 7 dias."
        )
    if int(metricas.processando):
        pontos.append(
            f"{int(metricas.processando)} solicitação(ões) ainda estão processando."
        )
    if not pontos:
        pontos.append("Nenhum ponto crítico no momento. Plataforma operacional.")

    return DashboardKpisResposta(
        status_api="ok" if banco_ok else "degradado",
        banco_conectado=banco_ok,
        agentes_ativos=int(agentes_ativos),
        agentes_catalogo=int(agentes_catalogo),
        mensagens_hoje=int(metricas.solicitacoes_hoje),
        mensagens_7_dias=int(metricas.solicitacoes_7d),
        conversas_total=int(metricas.conversas_total),
        conversas_ativas_7_dias=int(metricas.conversas_ativas),
        solicitacoes_7_dias=int(metricas.solicitacoes_7d),
        respostas_sucesso_7_dias=int(metricas.concluidas_7d),
        mensagens_falhas_7_dias=int(metricas.falhas_7d),
        mensagens_processando=int(metricas.processando),
        taxa_sucesso_7_dias=taxa_sucesso,
        tempo_medio_resposta_ms=(
            round(float(metricas.tempo_medio_ms))
            if metricas.tempo_medio_ms is not None else None
        ),
        investimento_mensal=float(investimento),
        serie_semana=serie,
        uso_por_agente=uso_por_agente,
        atividades_recentes=atividades,
        pontos_atencao=pontos,
    )
