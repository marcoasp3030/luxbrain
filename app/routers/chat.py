"""Conversas persistentes com agentes contratados."""

import asyncio
import base64
from contextlib import AsyncExitStack, asynccontextmanager
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import ipaddress
from pathlib import Path
import socket
import time
from urllib.parse import urlparse
from uuid import UUID, uuid4

import filetype
import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse, RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import and_, delete, func, or_, select, text, update
from sqlalchemy.orm import Session

from app.config import obter_configuracoes
from app.database import SessionLocal, engine, obter_sessao
from app.dependencias import obter_usuario_atual
from app.models import AgenteContratado, ConversaChat, MensagemChat, TelemetriaChat, Usuario
from app.routers.agentes import _validar_url_webhook
from app.servicos.audio_storage import anexo_storage, audio_storage
from app.servicos.telemetria_chat import (
    finalizar_solicitacao,
    marcar_nova_tentativa,
    registrar_solicitacao,
)

router = APIRouter(prefix="/chat", tags=["chat"])
AUDIO_TYPES = {"audio/webm": ".webm", "audio/ogg": ".ogg", "audio/mp4": ".m4a", "audio/mpeg": ".mp3"}
AUDIO_MEDIA_BY_SUFFIX = {suffix: media_type for media_type, suffix in AUDIO_TYPES.items()}
MAX_AUDIO_BYTES = 12 * 1024 * 1024
ANEXO_TYPES = {
    "application/pdf": ".pdf",
    "text/plain": ".txt",
    "text/csv": ".csv",
    "application/vnd.ms-excel": ".xls",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
    "application/msword": ".doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
    "image/png": ".png",
    "image/jpeg": ".jpg",
}
MAX_ANEXO_BYTES = 20 * 1024 * 1024
# Só os tipos abaixo têm assinatura de bytes (magic number) confiável o
# suficiente pra validar sem risco de falso positivo — e são justamente os
# únicos servidos de volta com Content-Disposition inline (imagem, pra
# aparecer na bolha do chat) ou que fazem sentido abrir direto no navegador
# (PDF). DOC/DOCX/XLS/XLSX/TXT/CSV sempre saem como "attachment" (força
# download, nunca renderiza no navegador) e texto puro não tem magic bytes
# — validar esses exigiria abrir o ZIP/OLE por dentro, mais risco de rejeitar
# arquivo legítimo do que de bloquear algo perigoso. Ver docs/analise-
# seguranca-escala-2026-09-05.md, item #10.
ANEXO_MAGIC_BYTES_VERIFICAVEL = {".png", ".jpg", ".pdf"}
# Um agente pode devolver gráfico/CSV/PDF/planilha junto da resposta de
# texto (ver _extrair_arquivo_resposta) — reaproveita os mesmos tipos e o
# mesmo limite de tamanho já aceitos quando é o USUÁRIO quem envia um anexo,
# em vez de criar uma segunda lista de regras pra manter sincronizada.
_MEDIA_TYPE_POR_EXTENSAO = {extensao: media_type for media_type, extensao in ANEXO_TYPES.items()}


def _extensao_bate_com_conteudo_real(extensao: str, conteudo: bytes) -> bool:
    """Confere se os bytes reais do arquivo batem com o Content-Type que o
    cliente declarou (que é só um header HTTP, forjável). Cobre o caso de
    "MIME confusion" — enviar um arquivo malicioso disfarçado de imagem."""
    if extensao not in ANEXO_MAGIC_BYTES_VERIFICAVEL:
        return True
    detectado = filetype.guess(conteudo)
    if detectado is None:
        return False
    if extensao == ".pdf":
        return detectado.extension == "pdf"
    return detectado.extension == "jpg" if extensao == ".jpg" else detectado.extension == "png"
config = obter_configuracoes()
# Desde a Fase 2 (fila via Postgres, ver app/worker.py), uma mensagem
# "processando" pode legitimamente estar na 2ª ou 3ª tentativa automática
# (reclaim de worker) — não dá mais para usar um múltiplo pequeno do timeout
# do webhook como corte, isso derrubaria uma mensagem que um worker saudável
# ainda está processando de verdade. Este limite é só o catch-all final:
# "a frota de workers inteira está fora do ar" (nesse caso a mensagem pode
# nem ter sido reivindicada ainda — tentativas_automaticas=0 — então o
# próprio janitor do worker, que olha tentativas_automaticas, nunca dispara
# sozinho). Fórmula: tempo de uma tentativa completa (webhook + 1 poll) vezes
# o total de tentativas possíveis (1 original + N reclaims), mais uma margem.
LIMITE_SEM_WORKER_SEGUNDOS = (
    (config.webhook_timeout_segundos + config.worker_poll_intervalo_segundos)
    * (config.worker_max_reclaims_automaticos + 1)
) + 120


@asynccontextmanager
async def _bloquear_conversa(conversa_id: UUID):
    """Serializa operações da conversa entre processos e réplicas da API.

    Devolve a própria conexão (crua) que segura o advisory lock para quem
    precisar reaproveitá-la — ver `_processar_em_segundo_plano`, que liga
    a Session de processamento a ela em vez de abrir uma segunda conexão
    do pool. Isso evita que cada mensagem em processamento prenda DUAS
    conexões (uma só para o lock, outra para a sessão) pelo tempo inteiro
    de espera do webhook (até WEBHOOK_TIMEOUT_SEGUNDOS): com o pool padrão
    do SQLAlchemy, poucas mensagens simultâneas bastavam para esgotá-lo e
    derrubar a API inteira, não só o chat.
    """
    chave = conversa_id.int % (2**63 - 1)
    conexao = await asyncio.to_thread(engine.connect)
    try:
        await asyncio.to_thread(
            conexao.execute,
            text("SELECT pg_advisory_lock(:chave)"),
            {"chave": chave},
        )
        # Fecha a transação implícita aberta pelo próprio SELECT acima: o
        # advisory lock é por sessão de banco (não por transação), então
        # segue valendo — e quem for ligar uma Session a esta conexão
        # começa com uma transação limpa, sem herdar nada pendente.
        await asyncio.to_thread(conexao.commit)
        yield conexao
    finally:
        try:
            await asyncio.to_thread(
                conexao.execute,
                text("SELECT pg_advisory_unlock(:chave)"),
                {"chave": chave},
            )
        finally:
            await asyncio.to_thread(conexao.close)


@asynccontextmanager
async def _bloquear_conversas(conversa_ids: list[UUID]):
    async with AsyncExitStack() as stack:
        for conversa_id in sorted(set(conversa_ids), key=str):
            await stack.enter_async_context(_bloquear_conversa(conversa_id))
        yield


class MensagemResposta(BaseModel):
    id: UUID
    texto: str
    remetente: str
    agente_id: str
    status_processamento: str
    erro_processamento: str | None = None
    tentativas: int = 0
    mensagem_origem_id: UUID | None = None
    anexo_nome: str | None = None
    anexo_url: str | None = None
    anexo_tipo: str | None = None
    anexo_tamanho: int | None = None
    criado_em: datetime

    model_config = {"from_attributes": True}


class ConversaResposta(BaseModel):
    id: UUID
    titulo: str
    agente_id: str
    agente_contratado_id: UUID | None
    criado_em: datetime
    atualizado_em: datetime
    total_mensagens: int = 0


class CriarConversaRequisicao(BaseModel):
    agente_contratado_id: UUID
    agente_chave: str = Field(min_length=1, max_length=120)


class EnviarMensagemRequisicao(BaseModel):
    agente_contratado_id: UUID
    conversa_id: UUID | None = None
    texto: str = Field(min_length=1, max_length=4000)
    agente_chave: str = Field(default="agente", max_length=120)


class EnviarMensagemResposta(BaseModel):
    conversa: ConversaResposta
    mensagem_usuario: MensagemResposta
    mensagem_agente: MensagemResposta | None = None
    erro: str | None = None


def garantir_estrutura_conversas() -> None:
    """Migração idempotente para instalações novas e bancos já em produção."""
    statements = [
        """CREATE TABLE IF NOT EXISTS conversas_chat (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE RESTRICT,
            usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
            agente_contratado_id UUID REFERENCES agentes_contratados(id) ON DELETE CASCADE,
            agente_id TEXT NOT NULL,
            titulo TEXT NOT NULL DEFAULT 'Nova conversa',
            criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )""",
        "ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS conversa_id UUID",
        """DO $$ BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_mensagens_chat_conversa') THEN
                ALTER TABLE mensagens_chat ADD CONSTRAINT fk_mensagens_chat_conversa
                    FOREIGN KEY (conversa_id) REFERENCES conversas_chat(id) ON DELETE CASCADE;
            END IF;
        END $$""",
        "CREATE INDEX IF NOT EXISTS idx_conversas_chat_usuario_agente ON conversas_chat (usuario_id, agente_id, atualizado_em DESC)",
        "CREATE INDEX IF NOT EXISTS idx_conversas_chat_empresa ON conversas_chat (empresa_id)",
        "CREATE INDEX IF NOT EXISTS idx_mensagens_chat_conversa_criado ON mensagens_chat (conversa_id, criado_em)",
        "ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS status_processamento TEXT NOT NULL DEFAULT 'concluida'",
        "ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS erro_processamento TEXT",
        "ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS tentativas INTEGER NOT NULL DEFAULT 0",
        "ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS processado_em TIMESTAMPTZ",
        "ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS mensagem_origem_id UUID",
        """DO $$ BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_mensagens_status_processamento') THEN
                ALTER TABLE mensagens_chat ADD CONSTRAINT ck_mensagens_status_processamento
                    CHECK (status_processamento IN ('processando', 'concluida', 'falhou'));
            END IF;
        END $$""",
        """DO $$ BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_mensagens_chat_origem') THEN
                ALTER TABLE mensagens_chat ADD CONSTRAINT fk_mensagens_chat_origem
                    FOREIGN KEY (mensagem_origem_id) REFERENCES mensagens_chat(id) ON DELETE CASCADE;
            END IF;
        END $$""",
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_mensagens_chat_origem ON mensagens_chat (mensagem_origem_id) WHERE mensagem_origem_id IS NOT NULL",
        "CREATE INDEX IF NOT EXISTS idx_conversas_chat_agente_contratado ON conversas_chat (empresa_id, usuario_id, agente_contratado_id, atualizado_em DESC)",
        "CREATE INDEX IF NOT EXISTS idx_mensagens_chat_status ON mensagens_chat (status_processamento) WHERE status_processamento <> 'concluida'",
        "ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS anexo_nome_original TEXT",
        "ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS anexo_nome_arquivo TEXT",
        "ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS anexo_tipo TEXT",
        "ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS anexo_tamanho INTEGER",
        "CREATE INDEX IF NOT EXISTS idx_mensagens_chat_anexo ON mensagens_chat (anexo_nome_arquivo) WHERE anexo_nome_arquivo IS NOT NULL",
        """INSERT INTO conversas_chat (empresa_id, usuario_id, agente_id, titulo, criado_em, atualizado_em)
            SELECT m.empresa_id, m.usuario_id, m.agente_id, 'Histórico anterior', MIN(m.criado_em), MAX(m.criado_em)
            FROM mensagens_chat m
            WHERE m.conversa_id IS NULL
            GROUP BY m.empresa_id, m.usuario_id, m.agente_id""",
        """UPDATE mensagens_chat m SET conversa_id = c.id
            FROM conversas_chat c
            WHERE m.conversa_id IS NULL AND c.empresa_id = m.empresa_id
              AND c.usuario_id = m.usuario_id AND c.agente_id = m.agente_id""",
    ]
    with engine.begin() as conexao:
        for statement in statements:
            conexao.exec_driver_sql(statement)


def garantir_colunas_fila_chat() -> None:
    """Migração idempotente para a Fase 2 (fila via Postgres, app/worker.py):
    colunas de controle de claim/reclaim do worker e o índice que a query de
    dequeue usa. Chamada tanto pelo lifespan da API quanto pelo boot do
    worker — rodar duas vezes não tem efeito (tudo IF NOT EXISTS)."""
    statements = [
        "ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS bloqueado_em TIMESTAMPTZ",
        "ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS worker_id TEXT",
        "ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS tentativas_automaticas INTEGER NOT NULL DEFAULT 0",
        """CREATE INDEX IF NOT EXISTS idx_mensagens_chat_fila_claim
            ON mensagens_chat (criado_em, id)
            WHERE status_processamento = 'processando' AND remetente = 'usuario'""",
    ]
    with engine.begin() as conexao:
        for statement in statements:
            conexao.exec_driver_sql(statement)


def _liberar_mensagens_travadas(sessao: Session, conversa_id: UUID) -> None:
    """Autocura em tempo de leitura — catch-all final para o caso "a frota de
    workers inteira está fora do ar" (ver app/worker.py, que já cuida do
    reclaim automático e do janitor de tentativas esgotadas para os casos
    normais de queda/exceção; esta função só entra em ação quando nem isso
    rodou). Só mexe em mensagens mais velhas que LIMITE_SEM_WORKER_SEGUNDOS,
    para nunca marcar como falha uma mensagem que um worker saudável ainda
    está processando de verdade (múltiplas tentativas automáticas legítimas
    podem levar mais tempo que um único timeout de webhook).
    """
    limite = datetime.now(timezone.utc) - timedelta(seconds=LIMITE_SEM_WORKER_SEGUNDOS)
    ids = list(
        sessao.scalars(
            update(MensagemChat)
            .where(
                MensagemChat.conversa_id == conversa_id,
                MensagemChat.status_processamento == "processando",
                MensagemChat.remetente == "usuario",
                MensagemChat.criado_em < limite,
            )
            .values(
                status_processamento="falhou",
                erro_processamento="Processamento interrompido antes de concluir (tempo limite excedido). Tente novamente.",
                processado_em=func.now(),
            )
            .returning(MensagemChat.id)
        ).all()
    )
    if not ids:
        return
    sessao.execute(
        update(TelemetriaChat)
        .where(TelemetriaChat.mensagem_id.in_(ids), TelemetriaChat.status_processamento == "processando")
        .values(status_processamento="falhou", processado_em=func.now())
    )
    sessao.commit()


def _resposta_conversa(conversa: ConversaChat, total: int = 0) -> ConversaResposta:
    return ConversaResposta(
        id=conversa.id,
        titulo=conversa.titulo,
        agente_id=conversa.agente_id,
        agente_contratado_id=conversa.agente_contratado_id,
        criado_em=conversa.criado_em,
        atualizado_em=conversa.atualizado_em,
        total_mensagens=total,
    )


def _validar_agente(sessao: Session, agente_id: UUID, usuario: Usuario) -> AgenteContratado:
    agente = sessao.get(AgenteContratado, agente_id)
    if not agente or agente.empresa_id != usuario.empresa_id:
        raise HTTPException(status_code=404, detail="Agente contratado não encontrado")
    return agente


def _obter_conversa(sessao: Session, conversa_id: UUID, usuario: Usuario) -> ConversaChat:
    conversa = sessao.scalar(
        select(ConversaChat).where(
            ConversaChat.id == conversa_id,
            ConversaChat.empresa_id == usuario.empresa_id,
            ConversaChat.usuario_id == usuario.id,
        )
    )
    if not conversa:
        raise HTTPException(status_code=404, detail="Conversa não encontrada")
    return conversa


def _criar_conversa(sessao: Session, usuario: Usuario, agente: AgenteContratado, agente_chave: str) -> ConversaChat:
    conversa = ConversaChat(
        empresa_id=usuario.empresa_id,
        usuario_id=usuario.id,
        agente_contratado_id=agente.id,
        agente_id=agente_chave,
        titulo="Nova conversa",
    )
    sessao.add(conversa)
    sessao.flush()
    return conversa


def _titulo_da_mensagem(texto_mensagem: str) -> str:
    texto_limpo = " ".join(texto_mensagem.split())
    return texto_limpo[:72] + ("…" if len(texto_limpo) > 72 else "")


def _arquivos_audio_das_conversas(sessao: Session, conversa_ids: list[UUID]) -> list[tuple[str, str]]:
    if not conversa_ids:
        return []
    linhas = sessao.execute(
        select(MensagemChat.texto, MensagemChat.empresa_id).where(
            MensagemChat.conversa_id.in_(conversa_ids),
            MensagemChat.texto.like("[[audio:/api/chat/audios/%]]"),
        )
    ).all()
    arquivos: list[tuple[str, str]] = []
    for texto_audio, empresa_id in linhas:
        nome = Path(texto_audio[8:-2]).name
        if nome and nome == Path(nome).name:
            arquivos.append((nome, str(empresa_id)))
    return arquivos


def _arquivos_anexo_das_conversas(sessao: Session, conversa_ids: list[UUID]) -> list[tuple[str, str]]:
    if not conversa_ids:
        return []
    linhas = sessao.execute(
        select(MensagemChat.anexo_nome_arquivo, MensagemChat.empresa_id).where(
            MensagemChat.conversa_id.in_(conversa_ids),
            MensagemChat.anexo_nome_arquivo.is_not(None),
        )
    ).all()
    return [(nome, str(empresa_id)) for nome, empresa_id in linhas if nome]


def _remover_arquivos(storage, arquivos: list[tuple[str, str]], rotulo: str) -> None:
    for nome, tenant_id in arquivos:
        try:
            storage.excluir(nome, tenant_id)
        except Exception as exc:
            print(f"[chat] não foi possível remover {rotulo} órfão {nome}: {exc}")


def migrar_audios_para_objetos() -> None:
    if audio_storage.backend != "s3":
        return
    with SessionLocal() as sessao:
        linhas = sessao.execute(
            select(MensagemChat.texto, MensagemChat.empresa_id).where(
                MensagemChat.texto.like("[[audio:/api/chat/audios/%]]")
            )
        ).all()
    tenant_por_nome = {Path(texto_audio[8:-2]).name: str(empresa_id) for texto_audio, empresa_id in linhas}
    migrados, falhas = audio_storage.migrar_locais(tenant_por_nome)
    print(f"[chat] migração de áudio para S3: {migrados} migrados, {falhas} falhas")


def _assinatura_audio(nome: str, empresa_id: UUID, usuario_id: UUID, expira_em: int) -> str:
    segredo = (config.audio_assinatura_secret or config.jwt_secret).encode("utf-8")
    conteudo = f"{nome}:{empresa_id}:{usuario_id}:{expira_em}".encode("utf-8")
    return hmac.new(segredo, conteudo, hashlib.sha256).hexdigest()


def _url_audio_assinada(nome: str, empresa_id: UUID, usuario_id: UUID) -> str:
    expira_em = int(time.time()) + config.audio_url_expiracao_segundos
    assinatura = _assinatura_audio(nome, empresa_id, usuario_id, expira_em)
    return (
        f"/api/chat/audios/{nome}?tenant_id={empresa_id}&user_id={usuario_id}"
        f"&expires={expira_em}&signature={assinatura}"
    )


def _texto_com_audio_assinado(texto_mensagem: str, usuario: Usuario) -> str:
    if not (texto_mensagem.startswith("[[audio:/api/chat/audios/") and texto_mensagem.endswith("]]")):
        return texto_mensagem
    nome = Path(texto_mensagem[8:-2]).name
    return f"[[audio:{_url_audio_assinada(nome, usuario.empresa_id, usuario.id)}]]"


def _nome_download_seguro(nome: str) -> str:
    """Remove aspas/controle do nome original antes de usá-lo num header HTTP."""
    limpo = "".join(ch for ch in nome if ch.isprintable() and ch not in '"\\').strip()
    return (limpo or "arquivo")[:180]


def _assinatura_anexo(nome: str, empresa_id: UUID, usuario_id: UUID, expira_em: int) -> str:
    segredo = (config.audio_assinatura_secret or config.jwt_secret).encode("utf-8")
    # Prefixo "anexo:" garante que uma assinatura de áudio nunca seja aceita
    # como assinatura de anexo (e vice-versa), mesmo reaproveitando o segredo.
    conteudo = f"anexo:{nome}:{empresa_id}:{usuario_id}:{expira_em}".encode("utf-8")
    return hmac.new(segredo, conteudo, hashlib.sha256).hexdigest()


def _url_anexo_assinada(nome: str, empresa_id: UUID, usuario_id: UUID) -> str:
    expira_em = int(time.time()) + config.audio_url_expiracao_segundos
    assinatura = _assinatura_anexo(nome, empresa_id, usuario_id, expira_em)
    return (
        f"/api/chat/anexos/{nome}?tenant_id={empresa_id}&user_id={usuario_id}"
        f"&expires={expira_em}&signature={assinatura}"
    )


def _resposta_mensagem(mensagem: MensagemChat, usuario: Usuario) -> MensagemResposta:
    anexo_url = None
    if mensagem.anexo_nome_arquivo:
        anexo_url = _url_anexo_assinada(mensagem.anexo_nome_arquivo, usuario.empresa_id, usuario.id)
    return MensagemResposta(
        id=mensagem.id,
        texto=_texto_com_audio_assinado(mensagem.texto, usuario),
        remetente=mensagem.remetente,
        agente_id=mensagem.agente_id,
        status_processamento=mensagem.status_processamento,
        erro_processamento=mensagem.erro_processamento,
        tentativas=mensagem.tentativas,
        mensagem_origem_id=mensagem.mensagem_origem_id,
        anexo_nome=mensagem.anexo_nome_original,
        anexo_url=anexo_url,
        anexo_tipo=mensagem.anexo_tipo,
        anexo_tamanho=mensagem.anexo_tamanho,
        criado_em=mensagem.criado_em,
    )


def _extrair_resposta(data: object) -> str | None:
    if isinstance(data, str) and data.strip():
        return data.strip()
    if not isinstance(data, dict):
        return None
    for key in ("reply", "answer", "message", "text", "output", "response", "mensagem"):
        value = data.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


def _payload_skyone(
    conversa: ConversaChat,
    usuario: Usuario,
    mensagem: MensagemChat,
    texto_mensagem: str,
    audio_url: str | None = None,
    anexo: dict[str, str] | None = None,
) -> dict[str, str]:
    payload = {
        "conversation_id": str(conversa.id),
        "user_id": str(usuario.id),
        "user_name": usuario.nome_completo,
        "tenant_id": str(usuario.empresa_id),
        "agent_id": str(conversa.agente_contratado_id),
        "message_id": str(mensagem.id),
        "message": texto_mensagem,
        "prompt": texto_mensagem,
    }
    if audio_url:
        payload["type"] = "audio"
        payload["audio_url"] = audio_url
    elif anexo:
        payload["type"] = "arquivo"
        payload["arquivo_url"] = anexo["url"]
        payload["arquivo_nome"] = anexo["nome"]
        payload["arquivo_tipo"] = anexo["tipo"]
    else:
        payload["type"] = "text"
    return payload


def _extrair_arquivo_resposta(data: object) -> dict[str, str | None] | None:
    """Extrai a especificação de um arquivo (gráfico/CSV/PDF/planilha) que o
    agente devolveu junto da resposta — por URL (o backend baixa e guarda
    como qualquer outro anexo, ver `_baixar_e_salvar_arquivo_resposta`) ou
    por base64 embutido no próprio JSON do webhook. Contrato documentado em
    Configurações > Documentação. Aceita nomes de campo em inglês e
    português pelo mesmo motivo de `_extrair_resposta`: cada workflow
    (n8n/Skyone/Make) tende a nomear diferente."""
    if not isinstance(data, dict):
        return None
    nome = None
    for key in ("file_name", "arquivo_nome", "filename"):
        valor = data.get(key)
        if isinstance(valor, str) and valor.strip():
            nome = valor.strip()
            break
    tipo = None
    for key in ("file_type", "arquivo_tipo", "content_type", "mime_type"):
        valor = data.get(key)
        if isinstance(valor, str) and valor.strip():
            tipo = valor.strip()
            break
    for key in ("file_url", "arquivo_url"):
        valor = data.get(key)
        if isinstance(valor, str) and valor.strip():
            return {"modo": "url", "url": valor.strip(), "nome": nome, "tipo": tipo}
    for key in ("file_base64", "arquivo_base64"):
        valor = data.get(key)
        if isinstance(valor, str) and valor.strip():
            return {"modo": "base64", "base64": valor.strip(), "nome": nome, "tipo": tipo}
    return None


def _extensao_do_arquivo_resposta(tipo: str | None, nome: str | None) -> str | None:
    if tipo:
        extensao = ANEXO_TYPES.get(tipo.split(";")[0].strip().lower())
        if extensao:
            return extensao
    if nome:
        sufixo = Path(nome).suffix.lower()
        if sufixo in _MEDIA_TYPE_POR_EXTENSAO:
            return sufixo
    return None


def _url_arquivo_e_segura(url: str) -> bool:
    """HTTPS, sem credenciais embutidas (mesma linha de `_validar_url_webhook`
    em app/routers/agentes.py) e sem resolver pra IP privado/loopback/link-
    local — mitiga SSRF, já que aqui não dá pra restringir a um allowlist de
    hosts fechado como WEBHOOK_HOSTS_PERMITIDOS (o arquivo pode estar em
    qualquer storage de terceiro: S3, Google Drive, o próprio storage do
    n8n...). Não elimina 100% o risco: a checagem de IP roda antes da
    conexão, não fica pinada nela, então não cobre DNS rebinding — mitiga o
    caso comum (URL apontando pra rede interna ou metadata da nuvem), não é
    prova contra um atacante ativo controlando o DNS em tempo real."""
    parsed = urlparse(url)
    host = (parsed.hostname or "").strip()
    if parsed.scheme != "https" or not host or parsed.username or parsed.password:
        return False
    try:
        enderecos = socket.getaddrinfo(host, None)
    except socket.gaierror:
        return False
    for endereco in enderecos:
        ip = ipaddress.ip_address(endereco[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            return False
    return True


async def _baixar_e_salvar_arquivo_resposta(
    especificacao: dict[str, str | None],
    tenant_id: UUID,
) -> tuple[dict[str, object] | None, str | None]:
    """Materializa o arquivo que o agente devolveu no mesmo armazenamento e
    sob as mesmas regras dos anexos que o usuário envia (extensão permitida,
    limite de 20 MB, magic bytes onde dá pra verificar). Nunca lança: um
    arquivo malformado/indisponível não pode derrubar a resposta de texto
    que já veio junto — só perde o anexo."""
    try:
        if especificacao["modo"] == "url":
            url = especificacao["url"]
            if not url or not _url_arquivo_e_segura(url):
                return None, "URL de arquivo recusada (precisa ser HTTPS e não pode apontar para rede interna)"
            async with httpx.AsyncClient(timeout=config.webhook_timeout_segundos, follow_redirects=False) as client:
                resposta_http = await client.get(url)
            if not resposta_http.is_success:
                return None, f"Não foi possível baixar o arquivo do agente ({resposta_http.status_code})"
            if len(resposta_http.content) > MAX_ANEXO_BYTES:
                return None, "O arquivo devolvido pelo agente ultrapassa 20 MB"
            conteudo = resposta_http.content
            tipo_declarado = especificacao["tipo"] or resposta_http.headers.get("content-type", "").split(";")[0].strip()
        else:
            try:
                conteudo = base64.b64decode(especificacao["base64"] or "", validate=True)
            except Exception:
                return None, "Arquivo em base64 inválido"
            tipo_declarado = especificacao["tipo"]

        if not conteudo:
            return None, "Arquivo vazio"
        if len(conteudo) > MAX_ANEXO_BYTES:
            return None, "O arquivo devolvido pelo agente ultrapassa 20 MB"

        extensao = _extensao_do_arquivo_resposta(tipo_declarado, especificacao["nome"])
        if not extensao:
            return None, "Tipo de arquivo não suportado"
        if not _extensao_bate_com_conteudo_real(extensao, conteudo):
            return None, "O conteúdo do arquivo não corresponde ao tipo declarado"

        media_type = _MEDIA_TYPE_POR_EXTENSAO[extensao]
        nome_original = _nome_download_seguro(Path(especificacao["nome"] or f"arquivo{extensao}").name)
        nome_arquivo = f"{uuid4().hex}{extensao}"
        await asyncio.to_thread(anexo_storage.salvar, nome_arquivo, conteudo, media_type, str(tenant_id))
        return {
            "nome_original": nome_original,
            "nome_arquivo": nome_arquivo,
            "tipo": media_type,
            "tamanho": len(conteudo),
        }, None
    except httpx.TimeoutException:
        return None, "O agente demorou mais que o limite configurado para entregar o arquivo"
    except Exception as exc:
        return None, f"Erro ao processar o arquivo devolvido pelo agente: {exc}"


async def _responder_webhook(
    url_webhook: str,
    payload: dict[str, str],
    token: str | None,
    tenant_id: UUID | None = None,
) -> tuple[str | None, dict[str, object] | None, str | None]:
    if url_webhook.startswith("interno://"):
        return ("Olá! Sou o agente de custos e preços. A integração completa de IA será ativada em breve. Enquanto isso, cadastre produtos e categorias para análises detalhadas.", None, None)
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    try:
        # Uma única chamada síncrona do ponto de vista do frontend: aguardamos o
        # fluxo Skyone terminar e devolver a resposta HTTP. Não há callback.
        async with httpx.AsyncClient(timeout=config.webhook_timeout_segundos) as client:
            response = await client.post(url_webhook, headers=headers, json=payload)
        try:
            data: object = response.json() if response.text else None
        except Exception:
            data = response.text
        if not response.is_success:
            return None, None, f"Erro do webhook ({response.status_code})"

        answer = _extrair_resposta(data)
        arquivo_info: dict[str, object] | None = None
        especificacao = _extrair_arquivo_resposta(data)
        if especificacao and tenant_id is not None:
            arquivo_info, arquivo_erro = await _baixar_e_salvar_arquivo_resposta(especificacao, tenant_id)
            if not arquivo_info and arquivo_erro:
                # Não derruba a resposta de texto por causa do anexo — só
                # registra pra investigar depois (ex.: URL de arquivo caiu,
                # storage do agente fora do ar).
                print(f"[chat] agente devolveu arquivo mas não foi possível salvar: {arquivo_erro}")
        if not answer and arquivo_info:
            answer = f"Arquivo: {arquivo_info['nome_original']}"
        return (answer, arquivo_info, None) if answer else (None, None, "Resposta inválida do webhook")
    except httpx.TimeoutException:
        return None, None, "O agente demorou mais que o limite configurado para responder"
    except Exception as exc:
        return None, None, f"Erro de conexão com o webhook: {exc}"

def _associar_conversas_legadas(
    sessao: Session,
    usuario: Usuario,
    agente: AgenteContratado,
    agente_chave_legada: str | None,
) -> None:
    """Vincula apenas o histórico legado do próprio usuário ao agente selecionado."""
    if not agente_chave_legada:
        return
    sessao.execute(
        update(ConversaChat)
        .where(
            ConversaChat.empresa_id == usuario.empresa_id,
            ConversaChat.usuario_id == usuario.id,
            ConversaChat.agente_contratado_id.is_(None),
            ConversaChat.agente_id == agente_chave_legada,
        )
        .values(agente_contratado_id=agente.id)
    )
    sessao.commit()


def _audio_url_da_mensagem(mensagem: MensagemChat, usuario: Usuario) -> str | None:
    prefixo = "[[audio:/api/chat/audios/"
    if not (mensagem.texto.startswith(prefixo) and mensagem.texto.endswith("]]")):
        return None
    nome = Path(mensagem.texto[8:-2]).name
    return f"{config.url_publica.rstrip('/')}{_url_audio_assinada(nome, usuario.empresa_id, usuario.id)}"


def _anexo_info_da_mensagem(mensagem: MensagemChat, usuario: Usuario) -> dict[str, str] | None:
    if not mensagem.anexo_nome_arquivo:
        return None
    url = f"{config.url_publica.rstrip('/')}{_url_anexo_assinada(mensagem.anexo_nome_arquivo, usuario.empresa_id, usuario.id)}"
    return {
        "url": url,
        "nome": mensagem.anexo_nome_original or mensagem.anexo_nome_arquivo,
        "tipo": mensagem.anexo_tipo or "application/octet-stream",
    }


async def _processar_execucao(
    sessao: Session,
    conversa: ConversaChat,
    agente: AgenteContratado,
    usuario: Usuario,
    mensagem: MensagemChat,
) -> tuple[MensagemChat | None, str | None]:
    audio_url = _audio_url_da_mensagem(mensagem, usuario)
    anexo_info = None if audio_url else _anexo_info_da_mensagem(mensagem, usuario)
    if audio_url:
        texto_payload = "Mensagem de áudio enviada pelo usuário."
    elif anexo_info:
        texto_payload = f"Arquivo enviado pelo usuário: {anexo_info['nome']}"
    else:
        texto_payload = mensagem.texto
    payload = _payload_skyone(conversa, usuario, mensagem, texto_payload, audio_url, anexo_info)
    duracao_ms = 0
    # Revalida o host do webhook no momento da chamada, não só quando foi
    # salvo (agentes.py já faz essa checagem ao criar/editar a conexão e no
    # botão "testar webhook", mas nunca no fluxo real de chat até agora).
    # Importante: essa checagem fica aqui, não dentro de `_responder_webhook`
    # — dois testes (ChatWebhookTest) chamam `_responder_webhook` direto com
    # um host de teste que não está no WEBHOOK_HOSTS_PERMITIDOS real.
    try:
        url_webhook_validada = _validar_url_webhook(agente.url_webhook)
    except HTTPException as exc:
        answer, arquivo_info, erro = None, None, str(exc.detail)
    else:
        inicio_webhook = time.perf_counter()
        answer, arquivo_info, erro = await _responder_webhook(
            url_webhook_validada, payload, None, usuario.empresa_id
        )
        duracao_ms = round((time.perf_counter() - inicio_webhook) * 1000)

    # A conversa pode ter sido apagada em outra aba enquanto o webhook respondia.
    # Roda em segundo plano agora (sem requisição HTTP esperando) — só desiste.
    conversa_atual = sessao.scalar(select(ConversaChat).where(ConversaChat.id == conversa.id))
    mensagem_atual = sessao.scalar(select(MensagemChat).where(MensagemChat.id == mensagem.id))
    if not conversa_atual or not mensagem_atual:
        sessao.rollback()
        return None, None

    resposta = sessao.scalar(
        select(MensagemChat).where(MensagemChat.mensagem_origem_id == mensagem_atual.id)
    )
    if answer and not resposta:
        resposta = MensagemChat(
            empresa_id=usuario.empresa_id,
            usuario_id=usuario.id,
            conversa_id=conversa_atual.id,
            agente_id=conversa_atual.agente_id,
            texto=answer,
            remetente="agente",
            status_processamento="concluida",
            mensagem_origem_id=mensagem_atual.id,
            processado_em=func.now(),
            anexo_nome_original=arquivo_info["nome_original"] if arquivo_info else None,
            anexo_nome_arquivo=arquivo_info["nome_arquivo"] if arquivo_info else None,
            anexo_tipo=arquivo_info["tipo"] if arquivo_info else None,
            anexo_tamanho=arquivo_info["tamanho"] if arquivo_info else None,
        )
        sessao.add(resposta)

    mensagem_atual.status_processamento = "concluida" if answer else "falhou"
    mensagem_atual.erro_processamento = None if answer else (erro or "O agente não devolveu uma resposta válida")
    mensagem_atual.processado_em = func.now()
    finalizar_solicitacao(
        sessao,
        conversa_atual,
        agente,
        usuario,
        mensagem_atual,
        concluida=bool(answer),
        duracao_ms=duracao_ms,
    )
    sessao.commit()
    sessao.refresh(mensagem_atual)
    if resposta:
        sessao.refresh(resposta)
    return resposta, mensagem_atual.erro_processamento

async def _processar_fila_ate(
    sessao: Session,
    conversa: ConversaChat,
    agente: AgenteContratado,
    usuario: Usuario,
    mensagem_alvo: MensagemChat,
) -> tuple[MensagemChat | None, str | None]:
    """Processa pendências da conversa na ordem persistida até alcançar a mensagem alvo."""
    pendentes = list(
        sessao.scalars(
            select(MensagemChat)
            .where(
                MensagemChat.conversa_id == conversa.id,
                MensagemChat.remetente == "usuario",
                MensagemChat.status_processamento == "processando",
            )
            .order_by(MensagemChat.criado_em.asc(), MensagemChat.id.asc())
        ).all()
    )
    resultado: tuple[MensagemChat | None, str | None] | None = None
    for pendente in pendentes:
        atual = await _processar_execucao(sessao, conversa, agente, usuario, pendente)
        if pendente.id == mensagem_alvo.id:
            resultado = atual
    if resultado is not None:
        return resultado

    mensagem_atual = sessao.get(MensagemChat, mensagem_alvo.id)
    resposta = sessao.scalar(
        select(MensagemChat).where(MensagemChat.mensagem_origem_id == mensagem_alvo.id)
    )
    if not mensagem_atual:
        return None, None
    return resposta, mensagem_atual.erro_processamento


async def _processar_em_segundo_plano(
    conversa_id: UUID,
    agente_id: UUID,
    usuario_id: UUID,
    mensagem_id: UUID,
) -> None:
    """Executa o webhook do agente fora do ciclo da requisição HTTP.

    Chamado pelo loop do worker (app/worker.py) depois de reivindicar a
    mensagem na fila (ver query de claim) — roda num processo totalmente
    separado do que atendeu a requisição original, então abre sua própria
    sessão e nunca deixa uma exceção escapar: se algo inesperado quebrar
    aqui (não confundir com o processo do worker inteiro morrer — esse caso
    é coberto pelo reclaim automático da query de claim), o melhor que dá
    pra fazer é marcar a mensagem como falha para o usuário poder tentar
    novamente.

    A sessão é ligada à MESMA conexão que segura o advisory lock (em vez de
    abrir uma `SessionLocal()` própria, que pegaria uma segunda conexão do
    pool) — assim esta tarefa em segundo plano usa 1 conexão do pool, não 2,
    pelo tempo inteiro em que fica esperando o webhook do agente responder.
    """
    async with _bloquear_conversa(conversa_id) as conexao_lock:
        sessao = Session(bind=conexao_lock)
        try:
            conversa = sessao.get(ConversaChat, conversa_id)
            agente = sessao.get(AgenteContratado, agente_id)
            usuario = sessao.get(Usuario, usuario_id)
            mensagem = sessao.get(MensagemChat, mensagem_id)
            if not conversa or not agente or not usuario or not mensagem:
                return
            await _processar_fila_ate(sessao, conversa, agente, usuario, mensagem)
        except Exception as exc:
            print(f"[chat] erro ao processar mensagem {mensagem_id} em segundo plano: {exc}")
            try:
                sessao.rollback()
                atual = sessao.get(MensagemChat, mensagem_id)
                if atual and atual.status_processamento == "processando":
                    atual.status_processamento = "falhou"
                    atual.erro_processamento = "Erro interno ao processar a mensagem"
                    atual.processado_em = func.now()
                    sessao.commit()
            except Exception as exc_marcacao:
                print(f"[chat] falha ao marcar mensagem {mensagem_id} como falha: {exc_marcacao}")
        finally:
            sessao.close()



@router.get("/conversas", response_model=list[ConversaResposta])
def listar_conversas(
    agente_contratado_id: UUID = Query(...),
    agente_chave_legada: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    usuario: Usuario = Depends(obter_usuario_atual),
    sessao: Session = Depends(obter_sessao),
) -> list[ConversaResposta]:
    agente = _validar_agente(sessao, agente_contratado_id, usuario)
    _associar_conversas_legadas(sessao, usuario, agente, agente_chave_legada)
    total = func.count(MensagemChat.id).label("total")
    rows = sessao.execute(
        select(ConversaChat, total)
        .outerjoin(MensagemChat, MensagemChat.conversa_id == ConversaChat.id)
        .where(
            ConversaChat.empresa_id == usuario.empresa_id,
            ConversaChat.usuario_id == usuario.id,
            ConversaChat.agente_contratado_id == agente.id,
        )
        .group_by(ConversaChat.id)
        .order_by(ConversaChat.atualizado_em.desc())
        .limit(limit).offset(offset)
    ).all()
    return [_resposta_conversa(conversa, count) for conversa, count in rows]


@router.post("/conversas", response_model=ConversaResposta, status_code=status.HTTP_201_CREATED)
def criar_conversa(
    dados: CriarConversaRequisicao,
    usuario: Usuario = Depends(obter_usuario_atual),
    sessao: Session = Depends(obter_sessao),
) -> ConversaResposta:
    agente = _validar_agente(sessao, dados.agente_contratado_id, usuario)
    conversa = _criar_conversa(sessao, usuario, agente, dados.agente_chave)
    sessao.commit()
    sessao.refresh(conversa)
    return _resposta_conversa(conversa)


@router.delete("/conversas/{conversa_id}", status_code=status.HTTP_204_NO_CONTENT)
async def excluir_conversa(
    conversa_id: UUID,
    usuario: Usuario = Depends(obter_usuario_atual),
    sessao: Session = Depends(obter_sessao),
) -> None:
    async with _bloquear_conversa(conversa_id):
        conversa = _obter_conversa(sessao, conversa_id, usuario)
        arquivos_audio = _arquivos_audio_das_conversas(sessao, [conversa.id])
        arquivos_anexo = _arquivos_anexo_das_conversas(sessao, [conversa.id])
        sessao.delete(conversa)
        sessao.commit()
        _remover_arquivos(audio_storage, arquivos_audio, "áudio")
        _remover_arquivos(anexo_storage, arquivos_anexo, "anexo")


@router.delete("/conversas", status_code=status.HTTP_204_NO_CONTENT)
async def excluir_todas_conversas(
    agente_contratado_id: UUID = Query(...),
    usuario: Usuario = Depends(obter_usuario_atual),
    sessao: Session = Depends(obter_sessao),
) -> None:
    agente = _validar_agente(sessao, agente_contratado_id, usuario)
    conversa_ids = list(
        sessao.scalars(
            select(ConversaChat.id).where(
                ConversaChat.empresa_id == usuario.empresa_id,
                ConversaChat.usuario_id == usuario.id,
                ConversaChat.agente_contratado_id == agente.id,
            )
        ).all()
    )
    async with _bloquear_conversas(conversa_ids):
        arquivos_audio = _arquivos_audio_das_conversas(sessao, conversa_ids)
        arquivos_anexo = _arquivos_anexo_das_conversas(sessao, conversa_ids)
        if conversa_ids:
            sessao.execute(delete(ConversaChat).where(ConversaChat.id.in_(conversa_ids)))
            sessao.commit()
        _remover_arquivos(audio_storage, arquivos_audio, "áudio")
        _remover_arquivos(anexo_storage, arquivos_anexo, "anexo")


@router.get("/mensagens", response_model=list[MensagemResposta])
def listar_mensagens(
    conversa_id: UUID = Query(...),
    limit: int = Query(default=50, ge=1, le=100),
    antes_de: datetime | None = Query(default=None),
    antes_de_id: UUID | None = Query(default=None),
    usuario: Usuario = Depends(obter_usuario_atual),
    sessao: Session = Depends(obter_sessao),
) -> list[MensagemResposta]:
    conversa = _obter_conversa(sessao, conversa_id, usuario)
    _liberar_mensagens_travadas(sessao, conversa.id)
    consulta = select(MensagemChat).where(MensagemChat.conversa_id == conversa.id)
    if antes_de and antes_de_id:
        consulta = consulta.where(or_(
            MensagemChat.criado_em < antes_de,
            and_(MensagemChat.criado_em == antes_de, MensagemChat.id < antes_de_id),
        ))
    elif antes_de:
        consulta = consulta.where(MensagemChat.criado_em < antes_de)
    rows = list(
        sessao.scalars(
            consulta.order_by(MensagemChat.criado_em.desc(), MensagemChat.id.desc()).limit(limit)
        ).all()
    )
    rows.reverse()
    return [_resposta_mensagem(row, usuario) for row in rows]


@router.get("/audios/{arquivo}", include_in_schema=False)
def obter_audio(
    arquivo: str,
    tenant_id: UUID = Query(...),
    user_id: UUID = Query(...),
    expires: int = Query(...),
    signature: str = Query(..., min_length=64, max_length=64),
    sessao: Session = Depends(obter_sessao),
) -> FileResponse:
    nome = Path(arquivo).name
    if nome != arquivo or expires < int(time.time()):
        raise HTTPException(status_code=403, detail="Link de áudio inválido ou expirado")
    assinatura_esperada = _assinatura_audio(nome, tenant_id, user_id, expires)
    if not hmac.compare_digest(signature, assinatura_esperada):
        raise HTTPException(status_code=403, detail="Assinatura de áudio inválida")
    existe = sessao.scalar(
        select(MensagemChat.id).where(
            MensagemChat.empresa_id == tenant_id,
            MensagemChat.usuario_id == user_id,
            MensagemChat.texto == f"[[audio:/api/chat/audios/{nome}]]",
        ).limit(1)
    )
    if not existe:
        raise HTTPException(status_code=404, detail="Áudio não encontrado")
    media_type = AUDIO_MEDIA_BY_SUFFIX.get(Path(nome).suffix.lower(), "application/octet-stream")
    caminho = audio_storage.caminho_local(nome, str(tenant_id))
    if caminho.is_file():
        return FileResponse(caminho, media_type=media_type, headers={"Cache-Control": "private, no-store"})
    url_objeto = audio_storage.url_download(nome, str(tenant_id), media_type)
    if url_objeto:
        return RedirectResponse(url_objeto, status_code=307, headers={"Cache-Control": "private, no-store"})
    raise HTTPException(status_code=404, detail="Áudio não encontrado")


@router.post("/audio", response_model=EnviarMensagemResposta)
async def enviar_audio(
    agente_contratado_id: UUID = Form(...),
    conversa_id: UUID | None = Form(default=None),
    agente_chave: str = Form(default="agente", max_length=120),
    arquivo: UploadFile = File(...),
    usuario: Usuario = Depends(obter_usuario_atual),
    sessao: Session = Depends(obter_sessao),
) -> EnviarMensagemResposta:
    agente = _validar_agente(sessao, agente_contratado_id, usuario)
    conversa = _obter_conversa(sessao, conversa_id, usuario) if conversa_id else _criar_conversa(sessao, usuario, agente, str(agente.id))
    if conversa.agente_contratado_id != agente.id:
        raise HTTPException(status_code=400, detail="A conversa não pertence a este agente")
    extensao = AUDIO_TYPES.get(arquivo.content_type or "")
    if not extensao:
        raise HTTPException(status_code=400, detail="Formato de áudio não suportado")
    conteudo = await arquivo.read(MAX_AUDIO_BYTES + 1)
    if len(conteudo) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=400, detail="O áudio deve ter no máximo 12 MB")
    nome = f"{uuid4().hex}{extensao}"
    try:
        await asyncio.to_thread(
            audio_storage.salvar,
            nome,
            conteudo,
            arquivo.content_type or "application/octet-stream",
            str(usuario.empresa_id),
        )
    except Exception as exc:
        sessao.rollback()
        raise HTTPException(status_code=503, detail="Não foi possível armazenar o áudio") from exc
    audio_url = f"/api/chat/audios/{nome}"
    msg_usuario = MensagemChat(
        empresa_id=usuario.empresa_id,
        usuario_id=usuario.id,
        conversa_id=conversa.id,
        agente_id=str(agente.id),
        texto=f"[[audio:{audio_url}]]",
        remetente="usuario",
        status_processamento="processando",
        tentativas=1,
        # Reaproveita a coluna anexo_tamanho (mesmo sem ser tecnicamente um
        # "anexo") pra permitir contabilizar áudio na visão de armazenamento
        # por empresa — ver app/routers/armazenamento.py.
        anexo_tamanho=len(conteudo),
    )
    if conversa.titulo == "Nova conversa":
        conversa.titulo = "Mensagem de áudio"
    conversa.atualizado_em = func.now()
    sessao.add(msg_usuario)
    sessao.flush()
    registrar_solicitacao(sessao, conversa, agente, usuario, msg_usuario, "audio")
    sessao.commit()
    sessao.refresh(msg_usuario)
    sessao.refresh(conversa)
    # Responde na hora: quem fala com o webhook do agente é o worker de fila
    # (app/worker.py), num processo separado — este endpoint só persiste a
    # mensagem "processando" e o worker reivindica ela no próximo ciclo de
    # claim (até worker_poll_intervalo_segundos). O front descobre o
    # resultado via polling em GET /mensagens (status_processamento passa
    # de "processando").
    return EnviarMensagemResposta(
        conversa=_resposta_conversa(conversa),
        mensagem_usuario=_resposta_mensagem(msg_usuario, usuario),
        mensagem_agente=None,
        erro=None,
    )


@router.get("/anexos/{arquivo}", include_in_schema=False)
def obter_anexo(
    arquivo: str,
    tenant_id: UUID = Query(...),
    user_id: UUID = Query(...),
    expires: int = Query(...),
    signature: str = Query(..., min_length=64, max_length=64),
    sessao: Session = Depends(obter_sessao),
) -> FileResponse:
    nome = Path(arquivo).name
    if nome != arquivo or expires < int(time.time()):
        raise HTTPException(status_code=403, detail="Link de anexo inválido ou expirado")
    assinatura_esperada = _assinatura_anexo(nome, tenant_id, user_id, expires)
    if not hmac.compare_digest(signature, assinatura_esperada):
        raise HTTPException(status_code=403, detail="Assinatura de anexo inválida")
    mensagem = sessao.scalar(
        select(MensagemChat).where(
            MensagemChat.empresa_id == tenant_id,
            MensagemChat.usuario_id == user_id,
            MensagemChat.anexo_nome_arquivo == nome,
        ).limit(1)
    )
    if not mensagem:
        raise HTTPException(status_code=404, detail="Anexo não encontrado")
    media_type = mensagem.anexo_tipo or "application/octet-stream"
    nome_download = _nome_download_seguro(mensagem.anexo_nome_original or nome)
    # Imagem abre inline na bolha (usada como <img src=...>); demais tipos
    # baixam com o nome original, como qualquer link de arquivo.
    tipo_disposicao = "inline" if media_type.startswith("image/") else "attachment"
    disposicao = f'{tipo_disposicao}; filename="{nome_download}"'
    caminho = anexo_storage.caminho_local(nome, str(tenant_id))
    if caminho.is_file():
        return FileResponse(
            caminho,
            media_type=media_type,
            headers={"Cache-Control": "private, no-store", "Content-Disposition": disposicao},
        )
    url_objeto = anexo_storage.url_download(nome, str(tenant_id), media_type, disposition=disposicao)
    if url_objeto:
        return RedirectResponse(url_objeto, status_code=307, headers={"Cache-Control": "private, no-store"})
    raise HTTPException(status_code=404, detail="Anexo não encontrado")


@router.post("/anexos", response_model=EnviarMensagemResposta)
async def enviar_anexo(
    agente_contratado_id: UUID = Form(...),
    conversa_id: UUID | None = Form(default=None),
    arquivo: UploadFile = File(...),
    usuario: Usuario = Depends(obter_usuario_atual),
    sessao: Session = Depends(obter_sessao),
) -> EnviarMensagemResposta:
    agente = _validar_agente(sessao, agente_contratado_id, usuario)
    conversa = _obter_conversa(sessao, conversa_id, usuario) if conversa_id else _criar_conversa(sessao, usuario, agente, str(agente.id))
    if conversa.agente_contratado_id != agente.id:
        raise HTTPException(status_code=400, detail="A conversa não pertence a este agente")
    extensao = ANEXO_TYPES.get(arquivo.content_type or "")
    if not extensao:
        raise HTTPException(status_code=400, detail="Tipo de arquivo não suportado")
    conteudo = await arquivo.read(MAX_ANEXO_BYTES + 1)
    if not conteudo:
        raise HTTPException(status_code=400, detail="Arquivo vazio")
    if len(conteudo) > MAX_ANEXO_BYTES:
        raise HTTPException(status_code=400, detail="O arquivo deve ter no máximo 20 MB")
    if not _extensao_bate_com_conteudo_real(extensao, conteudo):
        raise HTTPException(
            status_code=400,
            detail="O conteúdo do arquivo não corresponde ao tipo declarado",
        )
    nome_original = _nome_download_seguro(Path(arquivo.filename or "arquivo").name)
    nome = f"{uuid4().hex}{extensao}"
    try:
        await asyncio.to_thread(
            anexo_storage.salvar,
            nome,
            conteudo,
            arquivo.content_type or "application/octet-stream",
            str(usuario.empresa_id),
        )
    except Exception as exc:
        sessao.rollback()
        raise HTTPException(status_code=503, detail="Não foi possível armazenar o arquivo") from exc
    msg_usuario = MensagemChat(
        empresa_id=usuario.empresa_id,
        usuario_id=usuario.id,
        conversa_id=conversa.id,
        agente_id=str(agente.id),
        texto=nome_original,
        remetente="usuario",
        status_processamento="processando",
        tentativas=1,
        anexo_nome_original=nome_original,
        anexo_nome_arquivo=nome,
        anexo_tipo=arquivo.content_type or "application/octet-stream",
        anexo_tamanho=len(conteudo),
    )
    if conversa.titulo == "Nova conversa":
        conversa.titulo = f"Arquivo: {nome_original}"[:72]
    conversa.atualizado_em = func.now()
    sessao.add(msg_usuario)
    sessao.flush()
    registrar_solicitacao(sessao, conversa, agente, usuario, msg_usuario, "arquivo")
    sessao.commit()
    sessao.refresh(msg_usuario)
    sessao.refresh(conversa)
    # Quem processa é o worker de fila (app/worker.py) no próximo ciclo de
    # claim — ver comentário equivalente em enviar_audio.
    return EnviarMensagemResposta(
        conversa=_resposta_conversa(conversa),
        mensagem_usuario=_resposta_mensagem(msg_usuario, usuario),
        mensagem_agente=None,
        erro=None,
    )


@router.post("/mensagens", response_model=EnviarMensagemResposta)
async def enviar_mensagem(
    dados: EnviarMensagemRequisicao,
    usuario: Usuario = Depends(obter_usuario_atual),
    sessao: Session = Depends(obter_sessao),
) -> EnviarMensagemResposta:
    agente = _validar_agente(sessao, dados.agente_contratado_id, usuario)
    conversa = _obter_conversa(sessao, dados.conversa_id, usuario) if dados.conversa_id else _criar_conversa(sessao, usuario, agente, str(agente.id))
    if conversa.agente_contratado_id != agente.id:
        raise HTTPException(status_code=400, detail="A conversa não pertence a este agente")
    texto_mensagem = dados.texto.strip()
    if not texto_mensagem:
        raise HTTPException(status_code=400, detail="Mensagem vazia")
    if conversa.titulo == "Nova conversa":
        conversa.titulo = _titulo_da_mensagem(texto_mensagem)
    conversa.atualizado_em = func.now()
    msg_usuario = MensagemChat(
        empresa_id=usuario.empresa_id,
        usuario_id=usuario.id,
        conversa_id=conversa.id,
        agente_id=str(agente.id),
        texto=texto_mensagem,
        remetente="usuario",
        status_processamento="processando",
        tentativas=1,
    )
    sessao.add(msg_usuario)
    sessao.flush()
    registrar_solicitacao(sessao, conversa, agente, usuario, msg_usuario, "text")
    sessao.commit()
    sessao.refresh(msg_usuario)
    sessao.refresh(conversa)
    # Quem processa é o worker de fila (app/worker.py) no próximo ciclo de
    # claim — ver comentário equivalente em enviar_audio.
    return EnviarMensagemResposta(
        conversa=_resposta_conversa(conversa),
        mensagem_usuario=_resposta_mensagem(msg_usuario, usuario),
        mensagem_agente=None,
        erro=None,
    )


@router.post("/mensagens/{mensagem_id}/retry", response_model=EnviarMensagemResposta)
async def tentar_novamente(
    mensagem_id: UUID,
    usuario: Usuario = Depends(obter_usuario_atual),
    sessao: Session = Depends(obter_sessao),
) -> EnviarMensagemResposta:
    mensagem = sessao.scalar(
        select(MensagemChat).where(
            MensagemChat.id == mensagem_id,
            MensagemChat.empresa_id == usuario.empresa_id,
            MensagemChat.usuario_id == usuario.id,
            MensagemChat.remetente == "usuario",
        )
    )
    if not mensagem or not mensagem.conversa_id:
        raise HTTPException(status_code=404, detail="Mensagem não encontrada")
    conversa = _obter_conversa(sessao, mensagem.conversa_id, usuario)
    if not conversa.agente_contratado_id:
        raise HTTPException(status_code=409, detail="Conversa antiga sem agente associado")
    agente = _validar_agente(sessao, conversa.agente_contratado_id, usuario)

    bloqueada = sessao.execute(
        update(MensagemChat)
        .where(
            MensagemChat.id == mensagem.id,
            MensagemChat.status_processamento == "falhou",
        )
        .values(
            status_processamento="processando",
            erro_processamento=None,
            tentativas=MensagemChat.tentativas + 1,
            # Reset explícito das colunas de controle do worker (Fase 2):
            # se esta mensagem tinha esgotado as tentativas automáticas
            # (worker_max_reclaims_automaticos), a query de claim continuaria
            # ignorando ela pra sempre sem isso, mesmo depois do usuário
            # clicar "tentar novamente" — tentativas_automaticas=0 dá uma
            # folha limpa de reclaims automáticos pra esta nova tentativa
            # manual. Não mexe em `tentativas` (contador visível ao usuário).
            bloqueado_em=None,
            tentativas_automaticas=0,
        )
        .returning(MensagemChat.id)
    ).scalar_one_or_none()
    if not bloqueada:
        raise HTTPException(status_code=409, detail="Esta mensagem não está disponível para nova tentativa")
    sessao.commit()
    sessao.refresh(mensagem)
    marcar_nova_tentativa(sessao, mensagem)
    sessao.commit()

    # Quem processa é o worker de fila (app/worker.py) no próximo ciclo de
    # claim — ver comentário equivalente em enviar_audio.
    return EnviarMensagemResposta(
        conversa=_resposta_conversa(conversa),
        mensagem_usuario=_resposta_mensagem(mensagem, usuario),
        mensagem_agente=None,
        erro=None,
    )
