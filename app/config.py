"""Configurações da API Luxbrain."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

# Valor de exemplo do repositório — nunca deve chegar em produção. Exposto
# como constante (em vez de repetir a string em vários lugares) para que
# app.main possa recusar subir se ninguém sobrescreveu JWT_SECRET; ver
# app/main.py.
JWT_SECRET_PADRAO = "troque_em_producao"


class Configuracoes(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = "postgresql+psycopg://luxbrain:luxbrain@postgres:5432/luxbrain"
    ambiente: str = "desenvolvimento"
    fuso_horario: str = "America/Sao_Paulo"
    url_publica: str = "https://luxbrain.luxtia.ia.br"
    allowed_origins: str = (
        "https://luxbrain.luxtia.ia.br,"
        "http://luxbrain.luxtia.ia.br,"
        "http://localhost:8080,"
        "http://127.0.0.1:8080,"
        "http://localhost:5173"
    )
    jwt_secret: str = JWT_SECRET_PADRAO
    jwt_algoritmo: str = "HS256"
    jwt_expiracao_minutos: int = 60
    gemini_api_key: str = ""
    webhook_timeout_segundos: float = 120.0
    # Pool de conexões do SQLAlchemy — configurável porque API e worker (ver
    # app/worker.py) são processos separados com necessidades diferentes: a
    # API só faz consultas rápidas, o worker segura conexão pelo tempo
    # inteiro de espera do webhook (até webhook_timeout_segundos). Mesmo
    # nome de variável de ambiente, valor diferente por container via
    # docker-compose.yml. Defaults abaixo reproduzem o valor hardcoded que
    # existia antes desta config existir (nenhuma mudança de comportamento
    # para quem não sobrescrever via env).
    db_pool_size: int = 20
    db_max_overflow: int = 20
    db_pool_timeout_segundos: int = 30
    # Parâmetros do worker de fila (app/worker.py) — fila via Postgres
    # (SELECT ... FOR UPDATE SKIP LOCKED) no lugar de BackgroundTasks no
    # mesmo processo da API. Ver docs/analise-seguranca-escala-2026-09-05.md
    # e CLAUDE.md (Fase 2) para o contexto completo.
    worker_poll_intervalo_segundos: float = 1.0
    worker_tamanho_lote: int = 40
    worker_max_por_empresa: int = 3
    worker_limite_bruto: int = 500
    worker_concorrencia_maxima: int = 30
    worker_max_reclaims_automaticos: int = 3
    audio_url_expiracao_segundos: int = 900
    audio_assinatura_secret: str = ""
    audio_storage_backend: str = "local"
    audio_s3_bucket: str = ""
    audio_s3_region: str = "us-east-1"
    audio_s3_endpoint_url: str = ""
    audio_s3_access_key_id: str = ""
    audio_s3_secret_access_key: str = ""
    audio_s3_prefix: str = "chat-audios"
    audio_s3_force_path_style: bool = False
    anexo_s3_prefix: str = "chat-anexos"
    webhook_hosts_permitidos: str = ""
    # API de arquivos (POST /api/files/upload — ver app/servicos/arquivos_api.py
    # e docs/api-arquivos.md). Diretório como o processo da API o enxerga;
    # `arquivos_diretorio_host` (opcional) é o mesmo diretório visto pelo host
    # do Docker, só para informar `host_path` na resposta. Extensões vazias =
    # todas as suportadas; para restringir, lista separada por vírgula.
    arquivos_diretorio: str = "/app/data/luxbrain_files"
    arquivos_diretorio_host: str = ""
    arquivos_max_bytes: int = 20 * 1024 * 1024
    arquivos_extensoes_permitidas: str = ""
    admin_email: str = "admin@luxbrain.luxtia.ia.br"
    admin_senha: str = "AltereEstaSenha123"
    admin_nome: str = "Administrador"
    empresa_padrao_nome: str = "Luxbrain"
    empresa_padrao_slug: str = "luxbrain"

    @property
    def hosts_webhook_permitidos(self) -> set[str]:
        return {host.strip().lower() for host in self.webhook_hosts_permitidos.split(",") if host.strip()}

    @property
    def origens_permitidas(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


@lru_cache
def obter_configuracoes() -> Configuracoes:
    return Configuracoes()
