"""Assistente LUX — concierge com base mocada (somente homologação)."""

from __future__ import annotations

from datetime import datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import AgenteContratado, TelemetriaChat
from app.servicos.agentes_demo import responder_agente_interno

FUSO = ZoneInfo("America/Sao_Paulo")
DIAS_SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"]

# Último tema por usuário neste processo da API (follow-up curto).
_TEMA_POR_USUARIO: dict[str, str] = {}

_URL_BASE = {
    "atendimento": "interno://demo-atendimento",
    "financeiro": "interno://demo-financeiro",
    "rh": "interno://demo-rh",
    "vendas": "interno://demo-vendas",
    "ti": "interno://demo-ti",
    "custos": "interno://chat-agente-custos",
    "advocacia": "interno://demo-advocacia",
    "pedidos": "interno://demo-pedidos",
    "varejo": "interno://demo-vendas-varejo",
}

_PALAVRAS_TEMA: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("atendimento", ("fila", "chamado", "ticket", "sla", "acme", "1042", "atend")),
    ("financeiro", ("financ", "receita", "despesa", "inadimpl", "boleto", "nf 8821", "margem")),
    ("rh", ("vaga", "férias", "ferias", "quadro", "headcount", "turnover", "colaborador", "rh")),
    ("vendas", ("pipeline", "funil", "indústria gama", "industria gama", "conversão", "conversao", "oportunidade")),
    ("varejo", ("varejo", "catálogo", "catalogo", "orçamento", "orcamento", "kit churrasco", "sku")),
    ("ti", ("uptime", "backup", "incidente", "vpn", "inc-331", "ti")),
    ("custos", ("prejuízo", "prejuizo", "sku", "custo", "preço de equilíbrio", "preco de equilibrio")),
    ("advocacia", ("processo", "audiência", "audiencia", "advogad", "pasta", "prazo processual")),
    ("pedidos", ("pedido", "ped-", "entrega", "expedição", "expedicao", "rastrear", "separação", "separacao")),
    ("hire", ("contrat", "novo agente", "ai store", "store")),
    ("peak", ("pico", "gráfico", "grafico", "volume", "semana")),
    ("risk", ("preocup", "risco", "alerta", "problema")),
    ("ops", ("opera", "agora", "dashboard")),
)


def _contem(texto: str, *termos: str) -> bool:
    t = texto.lower()
    return any(termo.lower() in t for termo in termos)


def _primeiro_nome(nome: str) -> str:
    parte = (nome or "Olá").strip().split()[0] if nome else "Olá"
    return parte or "Olá"


def _parece_followup(pergunta: str) -> bool:
    limpa = (pergunta or "").strip()
    if not limpa:
        return False
    if limpa in {"1", "2", "3", "4", "1️⃣", "2️⃣", "3️⃣", "4️⃣"}:
        return True
    if len(limpa) > 48:
        return False
    return _contem(
        limpa,
        "e a ",
        "e o ",
        "desse",
        "dessa",
        "isso",
        "esse",
        "essa",
        "detalh",
        "explica",
        "e agora",
        "e depois",
        "sim",
        "não",
        "nao",
        "ok",
        "menu",
        "voltar",
    )


def _tema_por_palavras(pergunta: str) -> str | None:
    for tema, termos in _PALAVRAS_TEMA:
        if _contem(pergunta, *termos):
            return tema
    return None


def _tema_do_historico(historico: list[dict[str, str]] | None) -> str | None:
    if not historico:
        return None
    for fala in reversed(historico[-8:]):
        texto = str(fala.get("texto") or "")
        tema = _tema_por_palavras(texto)
        if tema and tema not in {"ops", "peak", "risk", "hire"}:
            return tema
        if tema:
            return tema
    return None


def _serie_7_dias(sessao: Session, empresa_id) -> list[tuple[str, int, int]]:
    agora = datetime.now(FUSO)
    inicio = (agora - timedelta(days=6)).replace(hour=0, minute=0, second=0, microsecond=0)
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
            TelemetriaChat.criado_em >= inicio,
        )
        .group_by(dia_local)
    ).all()
    por_dia = {row.dia.date(): (int(row.solicitacoes), int(row.respostas)) for row in rows}
    serie: list[tuple[str, int, int]] = []
    for indice in range(7):
        data = (inicio + timedelta(days=indice)).date()
        sol, resp = por_dia.get(data, (0, 0))
        serie.append((DIAS_SEMANA[data.weekday()], sol, resp))
    return serie


def _resposta_base(tema: str, pergunta: str, nome_usuario: str) -> str:
    url = _URL_BASE[tema]
    return responder_agente_interno(
        url,
        {"message": pergunta, "prompt": pergunta, "user_name": nome_usuario},
    )


def responder_lux_assistente(
    sessao: Session,
    empresa_id,
    pergunta: str,
    nome_usuario: str,
    chave: str | None = None,
    historico: list[dict[str, str]] | None = None,
    usuario_id: UUID | str | None = None,
) -> str:
    """Resposta do LUX: atalhos da plataforma + base mocada dos times."""
    nome = _primeiro_nome(nome_usuario)
    limpa = (pergunta or "").strip()
    chave = (chave or "").strip().lower()
    chave_usuario = str(usuario_id or "")
    tema_salvo = _TEMA_POR_USUARIO.get(chave_usuario)

    agentes_ativos = sessao.scalar(
        select(func.count(AgenteContratado.id)).where(AgenteContratado.empresa_id == empresa_id)
    ) or 0

    agora = datetime.now(FUSO)
    inicio_7d = agora - timedelta(days=7)
    conversas_ativas = sessao.scalar(
        select(func.count(func.distinct(TelemetriaChat.conversa_id))).where(
            TelemetriaChat.empresa_id == empresa_id,
            TelemetriaChat.criado_em >= inicio_7d,
        )
    ) or 0
    processando = sessao.scalar(
        select(func.count(TelemetriaChat.id)).where(
            TelemetriaChat.empresa_id == empresa_id,
            TelemetriaChat.status_processamento == "processando",
        )
    ) or 0
    falhas = sessao.scalar(
        select(func.count(TelemetriaChat.id)).where(
            TelemetriaChat.empresa_id == empresa_id,
            TelemetriaChat.criado_em >= inicio_7d,
            TelemetriaChat.status_processamento == "falhou",
        )
    ) or 0
    concluidas = sessao.scalar(
        select(func.count(TelemetriaChat.id)).where(
            TelemetriaChat.empresa_id == empresa_id,
            TelemetriaChat.criado_em >= inicio_7d,
            TelemetriaChat.status_processamento == "concluida",
        )
    ) or 0
    total_7d = sessao.scalar(
        select(func.count(TelemetriaChat.id)).where(
            TelemetriaChat.empresa_id == empresa_id,
            TelemetriaChat.criado_em >= inicio_7d,
        )
    ) or 0
    taxa = round((concluidas / total_7d) * 100, 1) if total_7d else None
    serie = _serie_7_dias(sessao, empresa_id)
    if serie:
        pico_dia, pico_sol, pico_resp = max(serie, key=lambda x: x[1] + x[2])
        pico_total = pico_sol + pico_resp
    else:
        pico_dia, pico_total = "—", 0

    tema: str | None = None
    if chave in _URL_BASE or chave in {"ops", "peak", "risk", "hire"}:
        tema = chave
    elif chave:
        tema = chave
    else:
        tema = _tema_por_palavras(limpa)

    if not tema and _parece_followup(limpa):
        tema = tema_salvo or _tema_do_historico(historico)

    if tema in _URL_BASE:
        if chave_usuario:
            _TEMA_POR_USUARIO[chave_usuario] = tema
        return _resposta_base(tema, limpa or "visão geral", nome_usuario)

    if tema == "ops" or (not tema and _contem(limpa, "opera", "conversa", "agora")):
        if chave_usuario:
            _TEMA_POR_USUARIO[chave_usuario] = "ops"
        fila = f" Há {processando} mensagem(ns) em processamento agora." if processando else ""
        return (
            f"{nome}, a operação está com **{conversas_ativas} conversas** nos últimos 7 dias "
            f"e **{agentes_ativos} agentes** no time.{fila}\n\n"
            "Posso olhar a **fila de atendimento**, o **financeiro** ou o **funil de vendas** — é só pedir."
        )

    if tema == "peak":
        if chave_usuario:
            _TEMA_POR_USUARIO[chave_usuario] = "peak"
        if pico_total == 0:
            return (
                f"Ainda não há volume registrado nesta semana, {nome}. "
                "Enquanto isso, posso te contar a fila, o fechamento financeiro ou o pipeline."
            )
        return (
            f"O pico da semana foi **{pico_dia}**, com {pico_total} trocas registradas. "
            "Quer cruzar isso com a fila de atendimento ou com as vendas?"
        )

    if tema == "risk":
        if chave_usuario:
            _TEMA_POR_USUARIO[chave_usuario] = "risk"
        alertas: list[str] = []
        if processando:
            alertas.append(f"{processando} mensagem(ns) ainda em processamento")
        if falhas:
            alertas.append(f"{falhas} falha(s) nos últimos 7 dias")
        if taxa is not None and taxa < 90:
            alertas.append(f"taxa de sucesso em {taxa:.1f}%")
        extra = (
            " No negócio: o chamado **T-1042 da ACME** estourou o SLA e a **NF 8821 da Indústria Gama** "
            "está há 18 dias em atraso."
        )
        if not alertas:
            return (
                f"Na plataforma está estável, {nome}."
                + (f" Taxa de sucesso: **{taxa:.1f}%** nos últimos 7 dias." if taxa is not None else "")
                + extra
                + " Quer o detalhe da ACME ou da Gama?"
            )
        return (
            f"{nome}, notei {len(alertas)} ponto(s) na plataforma: "
            + "; ".join(alertas)
            + "."
            + extra
        )

    if tema == "hire":
        if chave_usuario:
            _TEMA_POR_USUARIO[chave_usuario] = "hire"
        return (
            f"Para contratar outro agente, {nome}, abra a **AI Store**. "
            f"Você já tem **{agentes_ativos}** agente(s) no time — atendimento, financeiro, RH, "
            "vendas, TI, advocacia, pedidos e varejo estão disponíveis para conversar agora."
        )

    if _contem(limpa, "oi", "olá", "ola", "bom dia", "boa tarde", "boa noite", "lux", "brain", "hey"):
        hora = agora.hour
        saudacao = "Bom dia" if hora < 12 else ("Boa tarde" if hora < 18 else "Boa noite")
        return (
            f"{saudacao}, {nome}. Sou o **Luxbrain**, seu concierge.\n\n"
            "Posso falar da **operação**, da **fila**, do **financeiro**, de **pessoas**, "
            "**vendas**, **TI**, **pedidos** ou **processos**.\n\n"
            "Pergunte em linguagem natural ou use um atalho."
        )

    if chave_usuario:
        _TEMA_POR_USUARIO.pop(chave_usuario, None)
    return (
        f"Posso te ajudar com isso, {nome}. Tente um destes temas:\n\n"
        "• Fila e SLA de atendimento\n"
        "• Receita, despesa e inadimplência\n"
        "• Vagas, férias e quadro\n"
        "• Funil de vendas ou varejo\n"
        "• Incidentes de TI, pedidos ou processos\n\n"
        "Pergunte, por exemplo: *como está a fila?* ou *e a Indústria Gama?*"
    )
