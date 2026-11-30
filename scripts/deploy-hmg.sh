#!/usr/bin/env bash
# Sobe somente a homologação. Não usa o compose, as portas nem o domínio de produção.

set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE=(docker compose --project-directory "$ROOT_DIR" --project-name luxbrain-hmg --env-file "$ROOT_DIR/.env" -f "$ROOT_DIR/docker-compose.hmg.yml")
PUBLIC_URL="https://luxbrain-hmg.luxtia.ia.br"
LOCAL_URL="http://127.0.0.1:8081"
TARGET="${1:-all}"

log() { printf '[deploy-hmg] %s\n' "$*"; }
fail() { printf '[deploy-hmg] ERRO: %s\n' "$*" >&2; exit 1; }

command -v docker >/dev/null 2>&1 || fail "Docker não está instalado."
docker compose version >/dev/null 2>&1 || fail "Docker Compose v2 não está disponível."
docker info >/dev/null 2>&1 || fail "O usuário atual não tem acesso ao Docker."
[[ -f "$ROOT_DIR/.env" ]] || fail "Arquivo .env ausente na homologação."
[[ -f "$ROOT_DIR/docker-compose.hmg.yml" ]] || fail "docker-compose.hmg.yml ausente."

case "$TARGET" in
  all) SERVICES=(postgres api worker frontend) ;;
  api) SERVICES=(api) ;;
  worker) SERVICES=(worker) ;;
  frontend) SERVICES=(frontend) ;;
  *) fail "Uso: $0 [all|api|worker|frontend]" ;;
esac

log "Validando a configuração da homologação..."
"${COMPOSE[@]}" config --quiet

log "Construindo: ${SERVICES[*]}"
if [[ "$TARGET" == "all" ]]; then
  "${COMPOSE[@]}" up -d --build --remove-orphans
else
  "${COMPOSE[@]}" up -d --build --no-deps "${SERVICES[@]}"
fi

log "Aguardando os serviços ficarem prontos..."
deadline=$((SECONDS + 180))
while (( SECONDS < deadline )); do
  api_status="$("${COMPOSE[@]}" ps --format json api 2>/dev/null || true)"
  postgres_status="$("${COMPOSE[@]}" ps --format json postgres 2>/dev/null || true)"
  if [[ "$api_status" == *'"Health":"healthy"'* && "$postgres_status" == *'"Health":"healthy"'* ]]; then
    break
  fi
  sleep 3
done

api_status="$("${COMPOSE[@]}" ps --format json api 2>/dev/null || true)"
postgres_status="$("${COMPOSE[@]}" ps --format json postgres 2>/dev/null || true)"
[[ "$api_status" == *'"Health":"healthy"'* ]] || fail "A API de homologação não ficou saudável em até 180 segundos."
[[ "$postgres_status" == *'"Health":"healthy"'* ]] || fail "O PostgreSQL de homologação não ficou saudável em até 180 segundos."

command -v curl >/dev/null 2>&1 || fail "curl não está instalado para a verificação final."
curl --fail --silent --show-error --max-time 15 "$LOCAL_URL/api/status" >/dev/null
log "Stack local ok em $LOCAL_URL/api/status"

if curl --fail --silent --show-error --max-time 15 "$PUBLIC_URL/api/status" >/dev/null; then
  log "Deploy concluído e validado em $PUBLIC_URL"
else
  log "Stack no ar em $LOCAL_URL. O domínio $PUBLIC_URL ainda não responde (Apache/certificado)."
fi

"${COMPOSE[@]}" ps
