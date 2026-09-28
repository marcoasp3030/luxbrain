#!/usr/bin/env bash

set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE=(docker compose --project-directory "$ROOT_DIR" --env-file "$ROOT_DIR/.env")
PUBLIC_URL="https://luxbrain.luxtia.ia.br"
TARGET="${1:-all}"

log() { printf '[deploy] %s\n' "$*"; }
fail() { printf '[deploy] ERRO: %s\n' "$*" >&2; exit 1; }

command -v docker >/dev/null 2>&1 || fail "Docker não está instalado."
docker compose version >/dev/null 2>&1 || fail "Docker Compose v2 não está disponível."
docker info >/dev/null 2>&1 || fail "O usuário atual não tem acesso ao Docker."
[[ -f "$ROOT_DIR/.env" ]] || fail "Arquivo .env ausente. Copie .env.example e configure os segredos."

case "$TARGET" in
  all) SERVICES=(postgres api frontend) ;;
  api) SERVICES=(api) ;;
  frontend) SERVICES=(frontend) ;;
  *) fail "Uso: $0 [all|api|frontend]" ;;
esac

log "Validando a configuração..."
"${COMPOSE[@]}" config --quiet

log "Construindo: ${SERVICES[*]}"
if [[ "$TARGET" == "all" ]]; then
  "${COMPOSE[@]}" up -d --build --remove-orphans
else
  "${COMPOSE[@]}" up -d --build --no-deps "${SERVICES[@]}"
fi

log "Aguardando os serviços ficarem prontos..."
deadline=$((SECONDS + 120))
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
[[ "$api_status" == *'"Health":"healthy"'* ]] || fail "A API não ficou saudável em até 120 segundos."
[[ "$postgres_status" == *'"Health":"healthy"'* ]] || fail "O PostgreSQL não ficou saudável em até 120 segundos."

command -v curl >/dev/null 2>&1 || fail "curl não está instalado para a verificação final."
curl --fail --silent --show-error --max-time 15 "http://127.0.0.1:8080/api/status" >/dev/null
curl --fail --silent --show-error --max-time 15 "$PUBLIC_URL/api/status" >/dev/null
curl --fail --silent --show-error --max-time 15 "$PUBLIC_URL/dashboard" >/dev/null

log "Deploy concluído e validado em $PUBLIC_URL/dashboard"
"${COMPOSE[@]}" ps
