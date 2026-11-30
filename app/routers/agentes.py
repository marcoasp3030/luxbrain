"""Rotas de agentes (catálogo e contratados)."""

from pathlib import Path
from time import perf_counter
from urllib.parse import urlparse
from uuid import UUID, uuid4

import httpx

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select, text, update
from sqlalchemy.orm import Session

from app.config import obter_configuracoes
from app.database import engine, obter_sessao
from app.dependencias import exigir_admin, exigir_admin_plataforma, obter_usuario_atual
from app.models import AgenteContratado, ConexaoAgente, Usuario
from app.routers.configuracoes import obter_precos
from app.servicos.agentes_demo import (
    CHAVE_DEMO_POR_NOME,
    NOMES_CATALOGO_DEMO,
    responder_agente_interno,
    url_webhook_demo,
)
from app.schemas.agentes import (
    AgenteContratadoDetalhe,
    AlternarModoMockRequisicao,
    AtualizarAvatarAgenteRequisicao,
    AtualizarConexaoAgenteRequisicao,
    AgenteContratadoResposta,
    ContratarAgenteRequisicao,
    CriarConexaoAgenteRequisicao,
    PublicarAgenteRequisicao,
)

router = APIRouter(tags=["agentes"])
AVATAR_DIR = Path("/app/data/avatars")
AVATAR_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
MAX_AVATAR_BYTES = 2 * 1024 * 1024
config = obter_configuracoes()


def garantir_coluna_categoria_agentes() -> None:
    """Garante coluna categoria em bancos já existentes."""
    with engine.begin() as conexao:
        # O preço acompanha o nível comercial; a antiga trava impedia corrigir
        # tanto o catálogo quanto as contratações ao trocar de nível.
        conexao.execute(text("DROP TRIGGER IF EXISTS trg_impedir_preco_conexoes_agentes ON conexoes_agentes"))
        conexao.execute(text("DROP TRIGGER IF EXISTS trg_impedir_preco_agentes_contratados ON agentes_contratados"))
        conexao.execute(
            text(
                """
                ALTER TABLE conexoes_agentes
                  ADD COLUMN IF NOT EXISTS categoria TEXT NOT NULL DEFAULT 'Geral'
                """
            )
        )
        conexao.execute(
            text(
                """
                ALTER TABLE conexoes_agentes
                  ADD COLUMN IF NOT EXISTS nivel_comercial TEXT NOT NULL DEFAULT 'Assistente'
                """
            )
        )
        conexao.execute(
            text(
                """
                ALTER TABLE conexoes_agentes ADD COLUMN IF NOT EXISTS avatar_url TEXT;
                ALTER TABLE agentes_contratados ADD COLUMN IF NOT EXISTS avatar_url TEXT
                """
            )
        )
        conexao.execute(
            text(
                """
                ALTER TABLE conexoes_agentes
                  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ativo'
                """
            )
        )
        conexao.execute(
            text(
                """
                UPDATE conexoes_agentes
                SET categoria = 'Geral'
                WHERE categoria IS NULL OR TRIM(categoria) = ''
                """
            )
        )
        conexao.execute(
            text(
                """
                UPDATE conexoes_agentes
                SET status = 'ativo'
                WHERE status IS NULL OR status NOT IN ('ativo', 'em_desenvolvimento')
                """
            )
        )
        conexao.execute(
            text(
                """
                CREATE INDEX IF NOT EXISTS idx_conexoes_agentes_categoria
                  ON conexoes_agentes (categoria)
                """
            )
        )
        conexao.execute(
            text(
                """
                ALTER TABLE conexoes_agentes
                  ADD COLUMN IF NOT EXISTS url_webhook_real TEXT;
                ALTER TABLE conexoes_agentes
                  ADD COLUMN IF NOT EXISTS modo_mock BOOLEAN NOT NULL DEFAULT false;
                ALTER TABLE agentes_contratados
                  ADD COLUMN IF NOT EXISTS url_webhook_real TEXT;
                ALTER TABLE agentes_contratados
                  ADD COLUMN IF NOT EXISTS modo_mock BOOLEAN NOT NULL DEFAULT false;
                """
            )
        )


def _sincronizar_webhook_contratados(sessao: Session, conexao: ConexaoAgente) -> None:
    sessao.execute(
        update(AgenteContratado)
        .where(AgenteContratado.agente_id == conexao.id)
        .values(
            url_webhook=conexao.url_webhook,
            url_webhook_real=conexao.url_webhook_real,
            modo_mock=conexao.modo_mock,
            nome_agente=conexao.nome_agente,
            descricao=conexao.descricao,
        )
    )


def aplicar_modo_mock(sessao: Session, conexao: ConexaoAgente, modo_mock: bool) -> None:
    if modo_mock:
        chave = CHAVE_DEMO_POR_NOME.get(conexao.nome_agente)
        if not chave:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Este agente não possui roteiro mockado configurado.",
            )
        if conexao.url_webhook.startswith("https://") and not conexao.url_webhook_real:
            conexao.url_webhook_real = conexao.url_webhook
        conexao.url_webhook = url_webhook_demo(chave)
        conexao.modo_mock = True
    else:
        if not conexao.url_webhook_real:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Webhook real não configurado para este agente.",
            )
        conexao.url_webhook = conexao.url_webhook_real
        conexao.modo_mock = False
    _sincronizar_webhook_contratados(sessao, conexao)


def _normalizar_categoria(valor: str | None) -> str:
    limpa = (valor or "").strip()
    return limpa[:80] if limpa else "Geral"


def _validar_url_webhook(valor: str) -> str:
    url = valor.strip()
    if url.startswith("interno://") and len(url) > len("interno://"):
        return url
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or not host or parsed.username or parsed.password:
        raise HTTPException(status_code=400, detail="Informe uma URL HTTPS válida, sem credenciais embutidas.")
    permitido = any(host == item or (item.startswith(".") and host.endswith(item)) for item in config.hosts_webhook_permitidos)
    if not permitido:
        raise HTTPException(status_code=400, detail=f"O host {host} não está autorizado em WEBHOOK_HOSTS_PERMITIDOS.")
    return url


def _preco_nivel(sessao: Session, nivel: str) -> float:
    precos = obter_precos(sessao)
    return {
        "Assistente": precos.agente_assistente,
        "Analista": precos.agente_analista,
        "Especialista": precos.agente_especialista,
    }[nivel]


@router.post("/agentes/avatar", status_code=status.HTTP_201_CREATED)
async def enviar_avatar_agente(
    arquivo: UploadFile = File(...),
    _: Usuario = Depends(exigir_admin_plataforma),
) -> dict:
    extensao = AVATAR_TYPES.get(arquivo.content_type or "")
    if not extensao:
        raise HTTPException(status_code=400, detail="Use uma imagem PNG, JPEG ou WebP.")
    conteudo = await arquivo.read(MAX_AVATAR_BYTES + 1)
    if len(conteudo) > MAX_AVATAR_BYTES:
        raise HTTPException(status_code=400, detail="O avatar deve ter no máximo 2 MB.")
    AVATAR_DIR.mkdir(parents=True, exist_ok=True)
    nome = f"{uuid4().hex}{extensao}"
    (AVATAR_DIR / nome).write_bytes(conteudo)
    return {"avatar_url": f"/api/agentes/avatars/{nome}"}


@router.get("/agentes/avatars/{arquivo}", include_in_schema=False)
def obter_avatar_agente(arquivo: str) -> FileResponse:
    nome = Path(arquivo).name
    caminho = AVATAR_DIR / nome
    if nome != arquivo or not caminho.is_file():
        raise HTTPException(status_code=404, detail="Avatar não encontrado")
    return FileResponse(caminho)


def _para_resposta(agente: AgenteContratado, nivel_comercial: str = "Assistente") -> AgenteContratadoResposta:
    return AgenteContratadoResposta(
        id=agente.id,
        agente_id=agente.agente_id,
        nome_agente=agente.nome_agente,
        descricao=agente.descricao,
        avatar_url=agente.avatar_url,
        preco_mensal=agente.preco_mensal,
        criado_em=agente.criado_em,
        nivel_comercial=nivel_comercial,  # type: ignore[arg-type]
    )


@router.get("/agentes-contratados", response_model=list[AgenteContratadoResposta])
def listar_agentes_contratados(
    usuario: Usuario = Depends(obter_usuario_atual),
    sessao: Session = Depends(obter_sessao),
) -> list[AgenteContratadoResposta]:
    agentes = sessao.scalars(
        select(AgenteContratado)
        .where(AgenteContratado.empresa_id == usuario.empresa_id)
        .order_by(AgenteContratado.criado_em.asc())
    ).all()
    # nivel_comercial não é copiado pra agentes_contratados na contratação —
    # busca em lote no catálogo (1 query) em vez de 1 query por agente.
    niveis = dict(
        sessao.execute(
            select(ConexaoAgente.id, ConexaoAgente.nivel_comercial).where(
                ConexaoAgente.id.in_({a.agente_id for a in agentes})
            )
        ).all()
    )
    return [_para_resposta(a, niveis.get(a.agente_id, "Assistente")) for a in agentes]


@router.get("/agentes-contratados/{agente_id}", response_model=AgenteContratadoResposta)
def obter_agente_contratado(
    agente_id: UUID,
    usuario: Usuario = Depends(obter_usuario_atual),
    sessao: Session = Depends(obter_sessao),
) -> AgenteContratadoResposta:
    agente = sessao.get(AgenteContratado, agente_id)
    if not agente or agente.empresa_id != usuario.empresa_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agente não encontrado")
    conexao = sessao.get(ConexaoAgente, agente.agente_id)
    return _para_resposta(agente, conexao.nivel_comercial if conexao else "Assistente")


@router.get("/conexoes-agentes")
def listar_conexoes(
    _: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> list[dict]:
    """Catálogo (marketplace) — apenas admin da plataforma (inclui webhook)."""
    conexoes = sessao.scalars(select(ConexaoAgente).order_by(ConexaoAgente.criado_em.asc())).all()
    return [
        {
            "id": str(c.id),
            "nome_agente": c.nome_agente,
            "descricao": c.descricao,
            "categoria": getattr(c, "categoria", None) or "Geral",
            "nivel_comercial": getattr(c, "nivel_comercial", None) or "Assistente",
            "avatar_url": getattr(c, "avatar_url", None),
            "url_webhook": c.url_webhook,
            "url_webhook_real": getattr(c, "url_webhook_real", None),
            "modo_mock": bool(getattr(c, "modo_mock", False)),
            "preco_mensal": _preco_nivel(sessao, getattr(c, "nivel_comercial", None) or "Assistente"),
            "status": getattr(c, "status", None) or "ativo",
            "criado_em": c.criado_em.isoformat() if c.criado_em else None,
        }
        for c in conexoes
    ]


@router.get("/store/catalogo")
def catalogo_store(
    usuario: Usuario = Depends(obter_usuario_atual),
    sessao: Session = Depends(obter_sessao),
) -> list[dict]:
    """
    AI Store: catálogo para usuários autenticados.
    Não expõe webhook. Indica se o agente já está instalado/publicado.
    """
    contratados = sessao.scalars(
        select(AgenteContratado).where(AgenteContratado.empresa_id == usuario.empresa_id)
    ).all()
    instalados_por_conexao = {str(c.agente_id): str(c.id) for c in contratados}

    conexoes = sessao.scalars(select(ConexaoAgente).order_by(ConexaoAgente.nome_agente.asc())).all()
    if (config.ambiente or "").strip().lower() == "homologacao":
        # Homologação: agentes publicados + catálogo mock (inclusive "em desenvolvimento").
        # Conexões não-mock fora de "ativo" (cópias da produção com webhook real) ficam
        # de fora, e cada nome aparece uma vez só.
        vistos: set[str] = set()
        filtradas = []
        for c in sorted(conexoes, key=lambda c: (getattr(c, "status", "ativo") != "ativo", not c.modo_mock)):
            status_c = getattr(c, "status", None) or "ativo"
            if status_c != "ativo" and not c.modo_mock:
                continue
            chave = c.nome_agente.strip().casefold()
            if chave in vistos:
                continue
            vistos.add(chave)
            filtradas.append(c)
        conexoes = sorted(filtradas, key=lambda c: c.nome_agente.casefold())
    return [
        {
            "id": str(c.id),
            "nome_agente": c.nome_agente,
            "descricao": c.descricao,
            "categoria": getattr(c, "categoria", None) or "Geral",
            "nivel_comercial": getattr(c, "nivel_comercial", None) or "Assistente",
            "avatar_url": getattr(c, "avatar_url", None),
            "preco_mensal": _preco_nivel(sessao, getattr(c, "nivel_comercial", None) or "Assistente"),
            "status": getattr(c, "status", None) or "ativo",
            "instalado": str(c.id) in instalados_por_conexao,
            "agente_contratado_id": instalados_por_conexao.get(str(c.id)),
            "criado_em": c.criado_em.isoformat() if c.criado_em else None,
        }
        for c in conexoes
    ]


@router.put("/conexoes-agentes/{agente_id}")
def atualizar_conexao_agente(
    agente_id: UUID,
    dados: AtualizarConexaoAgenteRequisicao,
    _: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> dict:
    conexao = sessao.get(ConexaoAgente, agente_id)
    if not conexao:
        raise HTTPException(status_code=404, detail="Agente não encontrado")
    conexao.nome_agente = dados.nome_agente.strip()
    conexao.descricao = dados.descricao.strip()
    conexao.url_webhook = _validar_url_webhook(dados.url_webhook)
    conexao.categoria = _normalizar_categoria(dados.categoria)
    conexao.nivel_comercial = dados.nivel_comercial
    conexao.preco_mensal = _preco_nivel(sessao, dados.nivel_comercial)
    conexao.avatar_url = dados.avatar_url
    if dados.status is not None:
        conexao.status = dados.status
    sessao.execute(update(AgenteContratado).where(AgenteContratado.agente_id == conexao.id).values(
        nome_agente=conexao.nome_agente, descricao=conexao.descricao,
        url_webhook=conexao.url_webhook, avatar_url=conexao.avatar_url,
        preco_mensal=conexao.preco_mensal,
    ))
    sessao.commit()
    return {"id": str(conexao.id), "nome_agente": conexao.nome_agente, "descricao": conexao.descricao,
        "categoria": conexao.categoria, "nivel_comercial": conexao.nivel_comercial,
        "avatar_url": conexao.avatar_url, "url_webhook": conexao.url_webhook,
        "status": conexao.status, "preco_mensal": _preco_nivel(sessao, conexao.nivel_comercial)}


@router.patch("/conexoes-agentes/{agente_id}/modo-mock")
def alternar_modo_mock_agente(
    agente_id: UUID,
    dados: AlternarModoMockRequisicao,
    admin: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> dict:
    if (config.ambiente or "").strip().lower() != "homologacao":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Alternância de mock disponível apenas na homologação.",
        )
    conexao = sessao.get(ConexaoAgente, agente_id)
    if not conexao:
        raise HTTPException(status_code=404, detail="Agente não encontrado")
    aplicar_modo_mock(sessao, conexao, dados.modo_mock)
    sessao.commit()
    sessao.refresh(conexao)
    return {
        "id": str(conexao.id),
        "nome_agente": conexao.nome_agente,
        "url_webhook": conexao.url_webhook,
        "url_webhook_real": conexao.url_webhook_real,
        "modo_mock": conexao.modo_mock,
    }


@router.post("/conexoes-agentes/{agente_id}/testar-webhook")
async def testar_webhook_agente(
    agente_id: UUID,
    admin: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> dict:
    conexao = sessao.get(ConexaoAgente, agente_id)
    if not conexao:
        raise HTTPException(status_code=404, detail="Agente não encontrado")
    url = _validar_url_webhook(conexao.url_webhook)
    if url.startswith("interno://"):
        previa = responder_agente_interno(url, {"message": "Teste de conexão."})[:500]
        return {"sucesso": True, "status_http": 200, "duracao_ms": 0, "resposta": previa}
    payload = {"conversation_id": f"test_{uuid4()}", "user_id": str(admin.id),
        "user_name": admin.nome_completo, "tenant_id": str(admin.empresa_id),
        "agent_id": str(conexao.id), "message_id": f"test_{uuid4()}", "type": "text",
        "message": "Teste de conexão. Responda apenas confirmando disponibilidade.",
        "prompt": "Teste de conexão. Responda apenas confirmando disponibilidade.", "test": True}
    inicio = perf_counter()
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resposta = await client.post(url, json=payload, headers={"Content-Type": "application/json"})
        duracao_ms = round((perf_counter() - inicio) * 1000)
        previa = resposta.text.strip()[:500]
        if not resposta.is_success:
            raise HTTPException(status_code=502, detail=f"Webhook respondeu HTTP {resposta.status_code}: {previa or 'sem conteúdo'}")
        return {"sucesso": True, "status_http": resposta.status_code, "duracao_ms": duracao_ms,
            "resposta": previa or "Resposta vazia (HTTP válido)."}
    except HTTPException:
        raise
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="O webhook não respondeu ao teste em 30 segundos.") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="Não foi possível conectar ao webhook autorizado.") from exc


@router.put("/conexoes-agentes/{agente_id}/avatar")
def atualizar_avatar_agente(
    agente_id: UUID,
    dados: AtualizarAvatarAgenteRequisicao,
    _: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> dict:
    conexao = sessao.get(ConexaoAgente, agente_id)
    if not conexao:
        raise HTTPException(status_code=404, detail="Agente não encontrado")
    conexao.avatar_url = dados.avatar_url
    sessao.execute(
        update(AgenteContratado)
        .where(AgenteContratado.agente_id == agente_id)
        .values(avatar_url=dados.avatar_url)
    )
    sessao.commit()
    return {"avatar_url": conexao.avatar_url}


@router.post("/conexoes-agentes", status_code=status.HTTP_201_CREATED)
def criar_conexao_agente(
    dados: CriarConexaoAgenteRequisicao,
    _: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> dict:
    conexao = ConexaoAgente(
        nome_agente=dados.nome_agente.strip(),
        url_webhook=_validar_url_webhook(dados.url_webhook),
        descricao=dados.descricao.strip(),
        categoria=_normalizar_categoria(dados.categoria),
        nivel_comercial=dados.nivel_comercial,
        avatar_url=dados.avatar_url,
        preco_mensal=_preco_nivel(sessao, dados.nivel_comercial),
    )
    sessao.add(conexao)
    sessao.commit()
    sessao.refresh(conexao)
    return {
        "id": conexao.id,
        "nome_agente": conexao.nome_agente,
        "descricao": conexao.descricao,
        "categoria": conexao.categoria,
        "nivel_comercial": conexao.nivel_comercial,
        "avatar_url": conexao.avatar_url,
        "preco_mensal": conexao.preco_mensal,
        "url_webhook": conexao.url_webhook,
        "status": conexao.status,
    }


@router.post("/agentes/publicar", status_code=status.HTTP_201_CREATED)
def publicar_agente(
    dados: PublicarAgenteRequisicao,
    admin: Usuario = Depends(exigir_admin_plataforma),
    sessao: Session = Depends(obter_sessao),
) -> dict:
    """
    Fluxo admin: cadastra o agente no catálogo e, se publicar_agora=True,
    já deixa visível na página /agentes (agentes_contratados).
    """
    nome = dados.nome_agente.strip()
    conexao = ConexaoAgente(
        nome_agente=nome,
        url_webhook=_validar_url_webhook(dados.url_webhook),
        descricao=dados.descricao.strip(),
        categoria=_normalizar_categoria(dados.categoria),
        nivel_comercial=dados.nivel_comercial,
        avatar_url=dados.avatar_url,
        preco_mensal=_preco_nivel(sessao, dados.nivel_comercial),
        # Sem publicar_agora, o agente ainda aparece no catálogo da Store (visível a
        # qualquer empresa) — "status" é o que marca "em desenvolvimento" lá e bloqueia
        # a instalação até alguém marcar como ativo (edição do agente).
        status="ativo" if dados.publicar_agora else "em_desenvolvimento",
    )
    sessao.add(conexao)
    sessao.commit()
    sessao.refresh(conexao)

    contratado = None
    if dados.publicar_agora:
        contratado = AgenteContratado(
            empresa_id=admin.empresa_id,
            agente_id=conexao.id,
            nome_agente=conexao.nome_agente,
            url_webhook=conexao.url_webhook,
            descricao=conexao.descricao,
            avatar_url=conexao.avatar_url,
            preco_mensal=_preco_nivel(sessao, getattr(conexao, "nivel_comercial", None) or "Assistente"),
        )
        sessao.add(contratado)
        sessao.commit()
        sessao.refresh(contratado)

    return {
        "conexao": {
            "id": str(conexao.id),
            "nome_agente": conexao.nome_agente,
            "descricao": conexao.descricao,
            "categoria": conexao.categoria,
            "nivel_comercial": conexao.nivel_comercial,
            "avatar_url": conexao.avatar_url,
            "url_webhook": conexao.url_webhook,
            "preco_mensal": float(conexao.preco_mensal),
            "status": conexao.status,
        },
        "publicado": contratado is not None,
        "agente_contratado": (
            {
                "id": str(contratado.id),
                "agente_id": str(contratado.agente_id),
                "nome_agente": contratado.nome_agente,
                "descricao": contratado.descricao,
                "preco_mensal": float(contratado.preco_mensal),
            }
            if contratado
            else None
        ),
    }


@router.post("/agentes-contratados", response_model=AgenteContratadoResposta, status_code=status.HTTP_201_CREATED)
def contratar_agente(
    dados: ContratarAgenteRequisicao,
    admin: Usuario = Depends(exigir_admin),
    sessao: Session = Depends(obter_sessao),
) -> AgenteContratadoResposta:
    conexao = sessao.get(ConexaoAgente, dados.agente_id)
    if not conexao:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conexão de agente não encontrada")
    if getattr(conexao, "status", "ativo") != "ativo":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Este agente ainda está em desenvolvimento e não pode ser instalado.",
        )

    existente = sessao.scalar(
        select(AgenteContratado).where(
            AgenteContratado.empresa_id == admin.empresa_id,
            AgenteContratado.agente_id == conexao.id,
        )
    )
    if existente:
        return _para_resposta(existente)

    contratado = AgenteContratado(
        empresa_id=admin.empresa_id,
        agente_id=conexao.id,
        nome_agente=conexao.nome_agente,
        url_webhook=conexao.url_webhook,
        url_webhook_real=getattr(conexao, "url_webhook_real", None),
        modo_mock=bool(getattr(conexao, "modo_mock", False)),
        descricao=conexao.descricao,
        avatar_url=conexao.avatar_url,
        preco_mensal=_preco_nivel(sessao, getattr(conexao, "nivel_comercial", None) or "Assistente"),
    )
    sessao.add(contratado)
    sessao.commit()
    sessao.refresh(contratado)
    return _para_resposta(contratado)


@router.delete("/agentes-contratados/{agente_id}", status_code=status.HTTP_204_NO_CONTENT)
def cancelar_agente_contratado(
    agente_id: UUID,
    admin: Usuario = Depends(exigir_admin),
    sessao: Session = Depends(obter_sessao),
) -> None:
    agente = sessao.get(AgenteContratado, agente_id)
    if not agente or agente.empresa_id != admin.empresa_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agente contratado não encontrado")
    sessao.delete(agente)
    sessao.commit()


@router.get(
    "/agentes-contratados/{agente_id}/interno",
    response_model=AgenteContratadoDetalhe,
    include_in_schema=False,
)
def obter_agente_interno(
    agente_id: UUID,
    usuario: Usuario = Depends(obter_usuario_atual),
    sessao: Session = Depends(obter_sessao),
) -> AgenteContratadoDetalhe:
    agente = sessao.get(AgenteContratado, agente_id)
    if not agente or agente.empresa_id != usuario.empresa_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agente não encontrado")
    return AgenteContratadoDetalhe(
        id=agente.id,
        agente_id=agente.agente_id,
        nome_agente=agente.nome_agente,
        descricao=agente.descricao,
        avatar_url=agente.avatar_url,
        preco_mensal=agente.preco_mensal,
        criado_em=agente.criado_em,
        url_webhook=agente.url_webhook,
    )
