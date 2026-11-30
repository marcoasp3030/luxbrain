"""Seed inicial: admin + agente de custos/preços + demos da homologação."""

from decimal import Decimal

from sqlalchemy import case, delete, select, update
from sqlalchemy.orm import Session

from app.config import obter_configuracoes
from app.models import AgenteContratado, ConexaoAgente, Empresa, Usuario
from app.seguranca import gerar_hash_senha
from app.servicos.agentes_demo import (
    CATALOGO_DEMO,
    NOMES_CATALOGO_DEMO,
    url_webhook_demo,
)
from app.servicos.catalogo_store_demo import (
    CATALOGO_STORE_DEMO,
    NOMES_CATALOGO_STORE,
    url_webhook_catalogo,
)

AGENTE_CUSTOS_NOME = "Especialista em Custos e Preços"
AGENTE_CUSTOS_DESCRICAO = (
    "Audita preços e custos, detecta prejuízos e sugere metas de margem."
)
NOMES_PERMITIDOS_HOMOLOGACAO = NOMES_CATALOGO_DEMO | NOMES_CATALOGO_STORE | {AGENTE_CUSTOS_NOME}


def _preco_por_nivel(sessao: Session, nivel: str) -> Decimal:
    """Preço mensal do nível comercial, lido da tabela de Configurações → Preços."""
    from app.routers.configuracoes import obter_precos

    precos = obter_precos(sessao)
    valor = {
        "Assistente": precos.agente_assistente,
        "Analista": precos.agente_analista,
        "Especialista": precos.agente_especialista,
    }.get(nivel, precos.agente_assistente)
    return Decimal(str(valor))


def _ordenacao_conexao_canonica():
    return (
        case((ConexaoAgente.status == "ativo", 0), else_=1),
        ConexaoAgente.modo_mock.desc(),
        ConexaoAgente.criado_em.asc(),
    )


def _buscar_conexao_demo(sessao: Session, nome_agente: str, url_mock: str) -> ConexaoAgente | None:
    return sessao.scalar(
        select(ConexaoAgente)
        .where(ConexaoAgente.nome_agente == nome_agente)
        .order_by(*_ordenacao_conexao_canonica())
        .limit(1)
    ) or sessao.scalar(
        select(ConexaoAgente)
        .where(ConexaoAgente.url_webhook == url_mock)
        .order_by(*_ordenacao_conexao_canonica())
        .limit(1)
    )


def garantir_admin_inicial(sessao: Session) -> None:
    config = obter_configuracoes()
    email = (config.admin_email or "").strip().lower()
    if not email or not config.admin_senha:
        return

    existente = sessao.scalar(select(Usuario).where(Usuario.email == email))
    if existente:
        return

    empresa = sessao.scalar(select(Empresa).where(Empresa.slug == config.empresa_padrao_slug))
    if not empresa:
        raise RuntimeError("Empresa padrão não encontrada para criar o Admin inicial")

    admin = Usuario(
        empresa_id=empresa.id,
        email=email,
        senha_hash=gerar_hash_senha(config.admin_senha),
        nome_completo=(config.admin_nome or "Administrador").strip(),
        papel="Admin",
        status="Ativo",
    )
    sessao.add(admin)
    sessao.commit()
    print(f"[seed] Admin inicial criado: {email}")


def garantir_agente_custos_inicial(sessao: Session) -> None:
    """Garante catálogo + contratação do agente padrão."""
    config = obter_configuracoes()
    empresa = sessao.scalar(select(Empresa).where(Empresa.slug == config.empresa_padrao_slug))
    if not empresa:
        raise RuntimeError("Empresa padrão não encontrada para contratar o agente inicial")

    conexao = sessao.scalar(
        select(ConexaoAgente).where(ConexaoAgente.nome_agente == AGENTE_CUSTOS_NOME)
    )
    if not conexao:
        conexao = ConexaoAgente(
            nome_agente=AGENTE_CUSTOS_NOME,
            url_webhook="interno://chat-agente-custos",
            descricao=AGENTE_CUSTOS_DESCRICAO,
            categoria="Financeiro",
            preco_mensal=Decimal("0"),
        )
        sessao.add(conexao)
        sessao.commit()
        sessao.refresh(conexao)
        print(f"[seed] Conexão de agente criada: {AGENTE_CUSTOS_NOME}")
    elif (getattr(conexao, "categoria", None) or "Geral") in ("", "Geral"):
        conexao.categoria = "Financeiro"
        sessao.commit()
        sessao.refresh(conexao)

    contratado = sessao.scalar(
        select(AgenteContratado).where(
            AgenteContratado.empresa_id == empresa.id,
            AgenteContratado.agente_id == conexao.id,
        )
    )
    if contratado:
        return

    contratado = AgenteContratado(
        empresa_id=empresa.id,
        agente_id=conexao.id,
        nome_agente=conexao.nome_agente,
        url_webhook=conexao.url_webhook,
        descricao=conexao.descricao,
        preco_mensal=conexao.preco_mensal,
    )
    sessao.add(contratado)
    sessao.commit()
    print(f"[seed] Agente contratado: {AGENTE_CUSTOS_NOME}")


def _consolidar_duplicatas_catalogo_demo(sessao: Session) -> None:
    """Unifica entradas duplicadas no catálogo (mesmo nome_agente)."""
    for nome in NOMES_CATALOGO_DEMO:
        duplicatas = sessao.scalars(
            select(ConexaoAgente)
            .where(ConexaoAgente.nome_agente == nome)
            .order_by(*_ordenacao_conexao_canonica())
        ).all()
        if len(duplicatas) <= 1:
            continue
        canonico = duplicatas[0]
        for extra in duplicatas[1:]:
            contratos_extra = sessao.scalars(
                select(AgenteContratado).where(AgenteContratado.agente_id == extra.id)
            ).all()
            for contrato in contratos_extra:
                ja_tem = sessao.scalar(
                    select(AgenteContratado).where(
                        AgenteContratado.empresa_id == contrato.empresa_id,
                        AgenteContratado.agente_id == canonico.id,
                    )
                )
                if ja_tem:
                    sessao.delete(contrato)
                else:
                    contrato.agente_id = canonico.id
                    contrato.nome_agente = canonico.nome_agente
                    contrato.descricao = canonico.descricao
                    contrato.url_webhook = canonico.url_webhook
                    contrato.url_webhook_real = canonico.url_webhook_real
                    contrato.modo_mock = canonico.modo_mock
                    contrato.preco_mensal = canonico.preco_mensal
            sessao.delete(extra)
        sessao.flush()


def _despublicar_agentes_fora_do_catalogo_demo(sessao: Session) -> int:
    removidos = sessao.execute(
        delete(AgenteContratado).where(~AgenteContratado.nome_agente.in_(NOMES_PERMITIDOS_HOMOLOGACAO))
    ).rowcount or 0
    sessao.execute(
        update(ConexaoAgente)
        .where(~ConexaoAgente.nome_agente.in_(NOMES_PERMITIDOS_HOMOLOGACAO))
        .values(status="em_desenvolvimento")
    )
    return removidos


def _garantir_catalogo_store_homologacao(sessao: Session) -> int:
    """Publica o catálogo ampliado da AI Store (mock) — uma conexão por nome.

    Reaproveita a conexão canônica que já existir com o mesmo nome (cópias vindas
    da produção), mas troca o webhook por `interno://catalogo-*` e guarda o real em
    `url_webhook_real`: em homologação nenhum desses agentes chama serviço externo.
    Duplicatas do mesmo nome ficam como estão e são ignoradas pela Store
    (o catálogo de homologação só lista conexões em `modo_mock`).
    """
    criados = 0
    for item in CATALOGO_STORE_DEMO:
        url_mock = url_webhook_catalogo(item["nome_agente"])
        conexao = sessao.scalars(
            select(ConexaoAgente)
            .where(ConexaoAgente.nome_agente == item["nome_agente"])
            .order_by(
                case((ConexaoAgente.url_webhook == url_mock, 0), else_=1),
                *_ordenacao_conexao_canonica(),
            )
        ).first()
        if not conexao:
            conexao = ConexaoAgente(nome_agente=item["nome_agente"], url_webhook=url_mock)
            sessao.add(conexao)
            criados += 1
        elif conexao.url_webhook.startswith("https://") and not conexao.url_webhook_real:
            conexao.url_webhook_real = conexao.url_webhook
        conexao.url_webhook = url_mock
        conexao.modo_mock = True
        conexao.descricao = item["descricao"]
        conexao.categoria = item["categoria"]
        conexao.nivel_comercial = item["nivel_comercial"]
        conexao.status = item["status"]
        conexao.preco_mensal = _preco_por_nivel(sessao, item["nivel_comercial"])
        sessao.flush()
        # Contratos existentes seguem o mock (nunca o webhook real).
        for contrato in sessao.scalars(
            select(AgenteContratado).where(AgenteContratado.agente_id == conexao.id)
        ).all():
            contrato.url_webhook = url_mock
            contrato.modo_mock = True
    return criados


def garantir_agentes_demo_homologacao(sessao: Session) -> None:
    """Cria, publica e mantém agentes mockados só na homologação."""
    config = obter_configuracoes()
    if (config.ambiente or "").strip().lower() != "homologacao":
        return

    empresas = sessao.scalars(select(Empresa).where(Empresa.status == "Ativa")).all()
    if not empresas:
        print("[seed] Homologação sem empresa ativa — agentes demo não instalados")
        return

    _consolidar_duplicatas_catalogo_demo(sessao)

    criados = 0
    instalados = 0
    for item in CATALOGO_DEMO:
        url_mock = url_webhook_demo(item["chave"])
        conexao = _buscar_conexao_demo(sessao, item["nome_agente"], url_mock)
        if not conexao:
            conexao = ConexaoAgente(
                nome_agente=item["nome_agente"],
                url_webhook=url_mock,
                descricao=item["descricao"],
                categoria=item["categoria"],
                nivel_comercial=item["nivel_comercial"],
                preco_mensal=_preco_por_nivel(sessao, item["nivel_comercial"]),
                status="ativo",
                modo_mock=True,
            )
            sessao.add(conexao)
            sessao.flush()
            criados += 1
        else:
            if conexao.url_webhook.startswith("https://") and not conexao.url_webhook_real:
                conexao.url_webhook_real = conexao.url_webhook
            conexao.nome_agente = item["nome_agente"]
            conexao.descricao = item["descricao"]
            conexao.categoria = item["categoria"]
            conexao.nivel_comercial = item["nivel_comercial"]
            conexao.preco_mensal = _preco_por_nivel(sessao, item["nivel_comercial"])
            conexao.status = "ativo"
            conexao.url_webhook = url_mock
            conexao.modo_mock = True

        for empresa in empresas:
            ja_tem = sessao.scalar(
                select(AgenteContratado).where(
                    AgenteContratado.empresa_id == empresa.id,
                    AgenteContratado.nome_agente == item["nome_agente"],
                )
            )
            if ja_tem:
                ja_tem.agente_id = conexao.id
                ja_tem.nome_agente = conexao.nome_agente
                ja_tem.descricao = conexao.descricao
                ja_tem.url_webhook = conexao.url_webhook
                ja_tem.url_webhook_real = conexao.url_webhook_real
                ja_tem.modo_mock = conexao.modo_mock
                ja_tem.preco_mensal = conexao.preco_mensal
                continue
            sessao.add(
                AgenteContratado(
                    empresa_id=empresa.id,
                    agente_id=conexao.id,
                    nome_agente=conexao.nome_agente,
                    url_webhook=conexao.url_webhook,
                    url_webhook_real=conexao.url_webhook_real,
                    modo_mock=conexao.modo_mock,
                    descricao=conexao.descricao,
                    preco_mensal=conexao.preco_mensal,
                )
            )
            instalados += 1

    _consolidar_duplicatas_catalogo_demo(sessao)
    despublicados = _despublicar_agentes_fora_do_catalogo_demo(sessao)
    catalogo_novos = _garantir_catalogo_store_homologacao(sessao)
    sessao.commit()
    print(f"[seed] AI Store homologação: {len(CATALOGO_STORE_DEMO)} agentes no catálogo mock ({catalogo_novos} novos)")
    print(
        f"[seed] Agentes mock homologação: {criados} no catálogo, "
        f"{instalados} instalações novas, {despublicados} despublicados fora do catálogo demo "
        f"({len(empresas)} empresa(s))"
    )
