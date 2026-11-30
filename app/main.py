"""Aplicação FastAPI — Luxbrain."""

from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.config import JWT_SECRET_PADRAO, obter_configuracoes
from app.database import SessionLocal
from app.routers import agentes, armazenamento, arquivos_api, auth, chat, configuracoes, dashboard, empresas, homologacao, status, usuarios
from app.seed import garantir_admin_inicial, garantir_agente_custos_inicial, garantir_agentes_demo_homologacao
from app.routers.configuracoes import garantir_tabela_configuracoes
from app.routers.agentes import garantir_coluna_categoria_agentes
from app.routers.auth import garantir_colunas_aceite_politica, garantir_coluna_senha_alterada_em
from app.routers.usuarios import garantir_papel_colaborador
from app.servicos.multitenancy import garantir_estrutura_multitenant
from app.servicos.rate_limit import limitador_global_ip, obter_ip_cliente
from app.servicos.telemetria_chat import garantir_estrutura_telemetria_chat
from app.servicos.arquivos_api import garantir_estrutura_arquivos_api

# Caminhos fora do limite genérico: health check (monitoramento externo pode
# bater com frequência) e downloads assinados por HMAC (áudio/anexo do chat),
# que já têm sua própria proteção (assinatura + expiração) e podem ser
# legitimamente abertos em rajada ao carregar uma conversa com várias mídias.
_CAMINHOS_SEM_LIMITE_GLOBAL = {"/api/status"}


class LimiteTaxaGlobalMiddleware(BaseHTTPMiddleware):
    """Teto genérico de requisições por IP em toda a API — mitigação de
    camada 7 (scraping/flood) além dos limites mais apertados que as rotas
    de autenticação já aplicam. Ver app/servicos/rate_limit.py.
    """

    async def dispatch(self, request: Request, call_next):
        caminho = request.url.path
        if caminho not in _CAMINHOS_SEM_LIMITE_GLOBAL and not caminho.startswith("/api/chat/audios/") \
                and not caminho.startswith("/api/chat/anexos/"):
            try:
                limitador_global_ip.verificar(f"ip:{obter_ip_cliente(request)}")
            except HTTPException as exc:
                return JSONResponse(
                    status_code=exc.status_code,
                    content={"detail": exc.detail},
                    headers=exc.headers or {},
                )
        return await call_next(request)


# Mesmo conjunto de headers que o Nginx aplica ao SPA (nginx/frontend.conf) —
# aqui cobre quem acessa a API direto (a porta 8000 está exposta no
# docker-compose.yml, então nem sempre a requisição passa pelo Nginx) e
# reforça em profundidade quem passa por ele. CSP é conservador de propósito
# (respostas de API são JSON, não HTML) mas não custa nada tê-lo aqui também.
_SECURITY_HEADERS = {
    "Strict-Transport-Security": "max-age=31536000",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "microphone=(), clipboard-write=(), camera=(), geolocation=(), payment=(), usb=()",
}


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Aplica os headers de segurança HTTP em toda resposta da API."""

    async def dispatch(self, request: Request, call_next):
        resposta = await call_next(request)
        for chave, valor in _SECURITY_HEADERS.items():
            resposta.headers.setdefault(chave, valor)
        return resposta


config = obter_configuracoes()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Recusa subir em produção com o segredo de exemplo do repositório: com
    # esse valor qualquer pessoa forja um JWT válido para qualquer usuário
    # (inclusive Admin da plataforma) sem precisar de senha nenhuma. Falha
    # rápido e alto em vez de rodar silenciosamente inseguro.
    if config.ambiente == "producao" and config.jwt_secret == JWT_SECRET_PADRAO:
        raise RuntimeError(
            "JWT_SECRET está com o valor de exemplo do repositório em ambiente de produção "
            "(AMBIENTE=producao). Defina uma variável de ambiente JWT_SECRET com um segredo "
            "longo e aleatório antes de subir a API."
        )

    try:
        chat.garantir_estrutura_conversas()
    except Exception as exc:
        print(f"[chat] falha ao garantir estrutura de conversas: {exc}")
        raise

    try:
        chat.garantir_colunas_fila_chat()
    except Exception as exc:
        print(f"[chat] falha ao garantir colunas da fila (Fase 2): {exc}")
        raise

    # NÃO tem mais um "liberar_mensagens_travadas_no_boot()" aqui de
    # propósito: desde a Fase 2 (fila via Postgres, ver app/worker.py), um
    # restart só da API não significa mais que todo processamento em segundo
    # plano morreu — o worker roda num processo separado e pode estar são e
    # salvo processando mensagens de verdade neste exato momento. Forçar
    # 'falhou' aqui incondicionalmente derrubaria trabalho legítimo só
    # porque a API reiniciou (ex.: deploy de frontend). O papel de limpar
    # mensagens realmente travadas agora é do reclaim automático da query de
    # claim + do janitor, ambos em app/worker.py, com o catch-all final em
    # `_liberar_mensagens_travadas` (chat.py) para o caso "frota de workers
    # inteira fora do ar".

    try:
        garantir_estrutura_telemetria_chat()
    except Exception as exc:
        print(f"[telemetria] falha ao garantir estrutura: {exc}")
        raise

    try:
        garantir_estrutura_multitenant()
    except Exception as exc:
        print(f"[multitenancy] falha ao garantir estrutura: {exc}")
        raise

    try:
        garantir_estrutura_arquivos_api()
    except Exception as exc:
        print(f"[arquivos] falha ao garantir estrutura da API de arquivos: {exc}")
        raise

    try:
        garantir_tabela_configuracoes()
    except Exception as exc:
        print(f"[config] falha ao garantir tabela configuracoes_sistema: {exc}")

    try:
        garantir_coluna_categoria_agentes()
    except Exception as exc:
        print(f"[agentes] falha ao garantir coluna categoria: {exc}")

    try:
        garantir_colunas_aceite_politica()
    except Exception as exc:
        print(f"[auth] falha ao garantir colunas de aceite de política: {exc}")

    try:
        garantir_coluna_senha_alterada_em()
    except Exception as exc:
        print(f"[auth] falha ao garantir coluna senha_alterada_em: {exc}")

    try:
        garantir_papel_colaborador()
    except Exception as exc:
        print(f"[usuarios] falha ao renomear papel Operacional -> Colaborador: {exc}")

    sessao = SessionLocal()
    try:
        garantir_admin_inicial(sessao)
        garantir_agente_custos_inicial(sessao)
        garantir_agentes_demo_homologacao(sessao)
    except Exception as exc:
        print(f"[seed] falha no seed inicial: {exc}")
    finally:
        sessao.close()
    yield


app = FastAPI(
    title="Luxbrain API",
    description="API própria (Docker + PostgreSQL) — sem Supabase",
    version="0.3.0",
    lifespan=lifespan,
)

# Ordem importa (o último `add_middleware` fica por fora, então roda
# primeiro na ida e por último na volta): CORSMiddleware precisa ficar por
# fora do rate limit para que toda resposta — inclusive um 429 — saia com os
# headers de CORS certos (senão o navegador reporta "erro de CORS" em vez do
# 429 de verdade); e SecurityHeadersMiddleware por fora de tudo, para
# garantir que os headers de segurança cheguem em QUALQUER resposta,
# inclusive as que os middlewares mais internos cortam no meio do caminho.
app.add_middleware(LimiteTaxaGlobalMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.origens_permitidas,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(SecurityHeadersMiddleware)

app.include_router(status.router, prefix="/api")
app.include_router(auth.router, prefix="/api")
app.include_router(usuarios.router, prefix="/api")
app.include_router(agentes.router, prefix="/api")
app.include_router(chat.router, prefix="/api")
app.include_router(configuracoes.router, prefix="/api")
app.include_router(dashboard.router, prefix="/api")
app.include_router(empresas.router, prefix="/api")
app.include_router(armazenamento.router, prefix="/api")
app.include_router(homologacao.router, prefix="/api")
app.include_router(arquivos_api.router, prefix="/api")
app.include_router(arquivos_api.router_tokens, prefix="/api")
