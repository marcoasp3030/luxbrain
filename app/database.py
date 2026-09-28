"""Conexão com o PostgreSQL (SQLAlchemy)."""

from collections.abc import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import obter_configuracoes

config = obter_configuracoes()

engine = create_engine(
    config.database_url,
    pool_pre_ping=True,
    # Tamanho do pool vem de app/config.py (DB_POOL_SIZE/DB_MAX_OVERFLOW/
    # DB_POOL_TIMEOUT_SEGUNDOS) — configurável porque, desde a Fase 2 (fila
    # via Postgres, ver app/worker.py), API e worker são processos separados
    # com necessidades bem diferentes:
    #   - a API (este processo, quando é o `api` do docker-compose) só faz
    #     consultas rápidas de request/response — nunca mais segura conexão
    #     esperando webhook, então um pool pequeno já é generoso;
    #   - o worker (mesmo módulo, processo/container `worker` separado) é
    #     quem prende 1 conexão pelo tempo inteiro de espera do webhook do
    #     agente (até WEBHOOK_TIMEOUT_SEGUNDOS, hoje 120s) — precisa de um
    #     pool maior, dimensionado junto com WORKER_CONCORRENCIA_MAXIMA.
    # Os defaults abaixo reproduzem o valor hardcoded de antes desta config
    # existir (pool_size=20/max_overflow=20/pool_timeout=30) — a API em
    # produção sobrescreve via env para um valor menor (ver docker-compose.yml).
    pool_size=config.db_pool_size,
    max_overflow=config.db_max_overflow,
    pool_timeout=config.db_pool_timeout_segundos,
    connect_args={"options": f"-c timezone={config.fuso_horario}"},
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def obter_sessao() -> Generator[Session, None, None]:
    sessao = SessionLocal()
    try:
        yield sessao
    finally:
        sessao.close()


def verificar_conexao_banco() -> bool:
    """Retorna True se o banco responde a um SELECT 1."""
    try:
        with engine.connect() as conexao:
            conexao.execute(text("SELECT 1"))
        return True
    except Exception:
        return False
