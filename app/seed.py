"""Seed inicial: admin + agente de custos/preços."""

from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import obter_configuracoes
from app.models import AgenteContratado, ConexaoAgente, Empresa, Usuario
from app.seguranca import gerar_hash_senha

AGENTE_CUSTOS_NOME = "Especialista em Custos e Preços"
AGENTE_CUSTOS_DESCRICAO = (
    "Audita preços e custos, detecta prejuízos e sugere metas de margem."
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
        # Agente padrão de custos deve aparecer na categoria Financeiro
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
