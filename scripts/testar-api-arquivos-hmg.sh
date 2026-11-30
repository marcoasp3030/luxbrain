#!/usr/bin/env bash
# Teste ponta a ponta da API de arquivos (POST /api/files/upload) e da aba
# Token contra a HOMOLOGAÇÃO, pelo caminho real (Apache → Nginx → API).
#
# - Recusa rodar contra qualquer URL que não seja a de homologação.
# - Sessões de teste: JWT emitido por app.seguranca.criar_token_acesso dentro
#   do container de homologação (mesma função do login; nenhuma senha usada).
# - Cria só dados de teste (token "teste-automatizado-*") e REMOVE ao final
#   os tokens, registros e arquivos que ele mesmo criou.
#
# Uso: scripts/testar-api-arquivos-hmg.sh

set -Euo pipefail

BASE_URL="${BASE_URL:-https://luxbrain-hmg.luxtia.ia.br}"
API_CONTAINER="luxbrain-hmg-api"
PG_CONTAINER="luxbrain-hmg-postgres"
HOST_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/data/luxbrain_files"

[[ "$BASE_URL" == *"luxbrain-hmg"* || "$BASE_URL" == "http://127.0.0.1:8081" ]] \
  || { echo "Recusado: BASE_URL não é de homologação ($BASE_URL)"; exit 2; }
docker inspect "$API_CONTAINER" --format '{{index .Config.Labels "com.docker.compose.project"}}' | grep -qx luxbrain-hmg \
  || { echo "Recusado: $API_CONTAINER não pertence ao projeto luxbrain-hmg"; exit 2; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
PASSOU=0; FALHOU=0
RUN_ID="teste-automatizado-$(date +%s)"

ok()   { PASSOU=$((PASSOU+1)); printf '  \033[32mOK\033[0m   %s\n' "$*"; }
nok()  { FALHOU=$((FALHOU+1)); printf '  \033[31mFALHA\033[0m %s\n' "$*"; }
esperar() { # esperar <descricao> <esperado> <obtido>
  if [[ "$2" == "$3" ]]; then ok "$1 → $3"; else nok "$1 → esperado $2, obtido $3"; fi
}
psql_hmg() { docker exec "$PG_CONTAINER" psql -U luxbrain_hmg -d luxbrain_hmg -At -c "$1"; }
json() { python3 -c "import json,sys; d=json.load(open('$1')); print(eval('d'+sys.argv[1]))" "$2"; }

jwt() { # jwt plataforma|admin_empresa|colaborador
  docker exec -i "$API_CONTAINER" python - "$1" <<'PY'
import sys
from sqlalchemy import select
from app.config import obter_configuracoes
from app.database import SessionLocal
from app.models import Usuario
from app.seguranca import criar_token_acesso
modo = sys.argv[1]
email_plataforma = obter_configuracoes().admin_email.strip().lower()
with SessionLocal() as s:
    q = select(Usuario).where(Usuario.status == "Ativo")
    usuarios = s.scalars(q).all()
    if modo == "plataforma":
        u = next(u for u in usuarios if u.papel == "Admin" and u.email.lower() == email_plataforma)
    elif modo == "admin_empresa":
        u = next(u for u in usuarios if u.papel == "Admin" and u.email.lower() != email_plataforma)
    else:
        u = next(u for u in usuarios if u.papel == "Colaborador")
    dados = {"sub": str(u.id), "email": u.email, "papel": u.papel, "empresa_id": str(u.empresa_id)}
    if u.senha_alterada_em is not None:
        dados["pwd_ts"] = int(u.senha_alterada_em.timestamp())
    print(criar_token_acesso(dados, minutos=15))
PY
}

req() { # req <saida.json> curl-args... → imprime o status HTTP
  local saida="$1"; shift
  curl -sS -o "$saida" -w '%{http_code}' --max-time 60 "$@"
}

echo "== Ambiente: $BASE_URL (container $API_CONTAINER)"
JWT_PLAT="$(jwt plataforma)"
JWT_ADMIN_EMP="$(jwt admin_empresa)"
JWT_COLAB="$(jwt colaborador)"

# ---------------------------------------------------------------- arquivos de teste
printf '%%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%%%EOF\n' > "$TMP/documento.pdf"
python3 -c "import base64;open('$TMP/imagem.png','wb').write(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='))"
printf '#!/bin/sh\necho pwned\n' > "$TMP/script.sh"
cp "$TMP/imagem.png" "$TMP/disfarcado.pdf"
: > "$TMP/vazio.txt"
head -c $((20*1024*1024 + 1)) /dev/zero > "$TMP/grande.txt"
cp "$TMP/documento.pdf" "$TMP/relatório final (v2) ção.pdf"
echo '{"ok": true}' > "$TMP/dados.json"

echo "== Gerenciamento de tokens (aba Token)"
esperar "Colaborador lista tokens" 403 "$(req "$TMP/r.json" -H "Authorization: Bearer $JWT_COLAB" "$BASE_URL/api/configuracoes/tokens-arquivos")"
esperar "Admin de empresa (não plataforma) cria token" 403 "$(req "$TMP/r.json" -H "Authorization: Bearer $JWT_ADMIN_EMP" -H 'Content-Type: application/json' -d '{"nome":"x"}' "$BASE_URL/api/configuracoes/tokens-arquivos")"
esperar "Sem login lista tokens" 401 "$(req "$TMP/r.json" "$BASE_URL/api/configuracoes/tokens-arquivos")"

status="$(req "$TMP/criado.json" -H "Authorization: Bearer $JWT_PLAT" -H 'Content-Type: application/json' -d "{\"nome\":\"$RUN_ID\"}" "$BASE_URL/api/configuracoes/tokens-arquivos")"
esperar "Admin da plataforma cria token" 201 "$status"
TOKEN="$(json "$TMP/criado.json" "['token']")"
TOKEN_ID="$(json "$TMP/criado.json" "['id']")"
[[ "$TOKEN" == lbf_* ]] && ok "Token retornado na criação (prefixo lbf_, ${#TOKEN} caracteres)" || nok "Token não retornado"

req "$TMP/lista.json" -H "Authorization: Bearer $JWT_PLAT" "$BASE_URL/api/configuracoes/tokens-arquivos" >/dev/null
if grep -q "$TOKEN_ID" "$TMP/lista.json" && ! grep -q "$TOKEN" "$TMP/lista.json"; then
  ok "Listagem mostra metadados do token e NÃO o valor secreto"
else nok "Listagem expõe o token ou não mostra o registro"; fi
HASH_DB="$(psql_hmg "select token_hash from tokens_api_arquivos where id='$TOKEN_ID'")"
if [[ ${#HASH_DB} == 64 ]] && ! psql_hmg "select count(*) from tokens_api_arquivos where token_hash='$TOKEN' or prefixo='$TOKEN'" | grep -qx '[1-9]'; then
  ok "Banco guarda só hash SHA-256 (64 hex), nunca o token em texto puro"
else nok "Armazenamento do token no banco"; fi

echo "== Autenticação do upload"
esperar "Upload sem token" 401 "$(req "$TMP/r.json" -F "file=@$TMP/documento.pdf" "$BASE_URL/api/files/upload")"
esperar "Upload com token inválido" 401 "$(req "$TMP/r.json" -H "Authorization: Bearer lbf_tokenquenaoexiste000000000000000000000000" -F "file=@$TMP/documento.pdf" "$BASE_URL/api/files/upload")"
esperar "Upload com JWT de sessão (admin) no lugar do token" 401 "$(req "$TMP/r.json" -H "Authorization: Bearer $JWT_PLAT" -F "file=@$TMP/documento.pdf" "$BASE_URL/api/files/upload")"

echo "== Token de arquivos não abre outras APIs"
for rota in /api/auth/eu /api/configuracoes /api/configuracoes/tokens-arquivos /api/usuarios /api/agentes-contratados /api/conexoes-agentes /api/store/catalogo /api/chat/conversas /api/administracao/armazenamento; do
  st="$(req "$TMP/r.json" -H "Authorization: Bearer $TOKEN" "$BASE_URL$rota")"
  if [[ "$st" == 401 || "$st" == 403 ]]; then ok "GET $rota com token de arquivos → $st"; else nok "GET $rota com token de arquivos → $st"; fi
done
grep -q "$TOKEN" "$TMP/r.json" && nok "Resposta de erro ecoou o token" || ok "Respostas de erro não ecoam o token"

echo "== Uploads"
status="$(req "$TMP/pdf.json" -H "Authorization: Bearer $TOKEN" -F "file=@$TMP/documento.pdf" "$BASE_URL/api/files/upload")"
esperar "PDF válido" 201 "$status"
PDF_PATH="$(json "$TMP/pdf.json" "['file']['storage_path']")"
PDF_HOST="$(json "$TMP/pdf.json" "['file']['host_path']")"
PDF_ID="$(json "$TMP/pdf.json" "['file']['id']")"
[[ "$(json "$TMP/pdf.json" "['success']")" == "True" && "$(json "$TMP/pdf.json" "['file']['mime_type']")" == "application/pdf" ]] \
  && ok "Resposta estruturada (success, mime_type real)" || nok "Formato da resposta"
[[ "$PDF_PATH" == /app/data/luxbrain_files/*/"${PDF_ID//-/}.pdf" ]] && ok "storage_path absoluto e com nome interno UUID: $PDF_PATH" || nok "storage_path inesperado: $PDF_PATH"
if [[ "$PDF_HOST" == "$HOST_DIR"/* && -f "$PDF_HOST" ]] && cmp -s "$PDF_HOST" "$TMP/documento.pdf"; then
  ok "Arquivo existe no diretório autorizado do host e é idêntico ao enviado: $PDF_HOST"
else nok "Arquivo não encontrado/difere em $PDF_HOST"; fi
docker exec "$API_CONTAINER" test -f "$PDF_PATH" && ok "storage_path existe dentro do container da API" || nok "storage_path não existe no container"
[[ "$(stat -c %a "$PDF_HOST")" == 640 ]] && ok "Permissão do arquivo 640 (sem execução)" || nok "Permissão $(stat -c %a "$PDF_HOST")"

esperar "Imagem PNG válida" 201 "$(req "$TMP/png.json" -H "Authorization: Bearer $TOKEN" -F "file=@$TMP/imagem.png" "$BASE_URL/api/files/upload")"
esperar "JSON válido" 201 "$(req "$TMP/json.json" -H "Authorization: Bearer $TOKEN" -F "file=@$TMP/dados.json" "$BASE_URL/api/files/upload")"
esperar "Formato não permitido (.sh)" 415 "$(req "$TMP/r.json" -H "Authorization: Bearer $TOKEN" -F "file=@$TMP/script.sh" "$BASE_URL/api/files/upload")"
esperar "PNG disfarçado de .pdf" 415 "$(req "$TMP/r.json" -H "Authorization: Bearer $TOKEN" -F "file=@$TMP/disfarcado.pdf;type=application/pdf" "$BASE_URL/api/files/upload")"
esperar "Arquivo vazio" 422 "$(req "$TMP/r.json" -H "Authorization: Bearer $TOKEN" -F "file=@$TMP/vazio.txt" "$BASE_URL/api/files/upload")"
esperar "Campo 'file' ausente" 422 "$(req "$TMP/r.json" -H "Authorization: Bearer $TOKEN" -F "outro=@$TMP/documento.pdf" "$BASE_URL/api/files/upload")"
esperar "Corpo não multipart" 415 "$(req "$TMP/r.json" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{}' "$BASE_URL/api/files/upload")"
esperar "Acima de 20 MB" 413 "$(req "$TMP/r.json" -H "Authorization: Bearer $TOKEN" -F "file=@$TMP/grande.txt" "$BASE_URL/api/files/upload")"

status="$(req "$TMP/esp.json" -H "Authorization: Bearer $TOKEN" -F "file=@$TMP/relatório final (v2) ção.pdf" "$BASE_URL/api/files/upload")"
esperar "Nome com caracteres especiais" 201 "$status"
[[ "$(json "$TMP/esp.json" "['file']['original_name']")" == "relatório final (v2) ção.pdf" ]] && ok "Nome original preservado só como metadado" || nok "Nome original: $(json "$TMP/esp.json" "['file']['original_name']")"

status="$(req "$TMP/trav.json" -H "Authorization: Bearer $TOKEN" -F "file=@$TMP/documento.pdf;filename=../../../../etc/cron.d/x.pdf" "$BASE_URL/api/files/upload")"
esperar "Nome com path traversal" 201 "$status"
TRAV_PATH="$(json "$TMP/trav.json" "['file']['storage_path']")"
[[ "$TRAV_PATH" == /app/data/luxbrain_files/* && "$(json "$TMP/trav.json" "['file']['original_name']")" == "x.pdf" ]] \
  && ok "Traversal neutralizado: gravado em $TRAV_PATH, original_name=x.pdf" || nok "Traversal: $TRAV_PATH"

echo "== Revogação"
esperar "Revogar token" 200 "$(req "$TMP/rev.json" -X POST -H "Authorization: Bearer $JWT_PLAT" "$BASE_URL/api/configuracoes/tokens-arquivos/$TOKEN_ID/revogar")"
esperar "Upload com token revogado" 401 "$(req "$TMP/r.json" -H "Authorization: Bearer $TOKEN" -F "file=@$TMP/documento.pdf" "$BASE_URL/api/files/upload")"
[[ -n "$(psql_hmg "select ultimo_uso_em from tokens_api_arquivos where id='$TOKEN_ID'")" ]] && ok "Último uso registrado" || nok "ultimo_uso_em vazio"

echo "== Regressão rápida"
esperar "GET /api/status" 200 "$(req "$TMP/r.json" "$BASE_URL/api/status")"
esperar "GET /api/auth/eu com JWT de sessão" 200 "$(req "$TMP/r.json" -H "Authorization: Bearer $JWT_PLAT" "$BASE_URL/api/auth/eu")"
esperar "GET /api/configuracoes (admin plataforma)" 200 "$(req "$TMP/r.json" -H "Authorization: Bearer $JWT_PLAT" "$BASE_URL/api/configuracoes")"
esperar "GET /api/configuracoes (colaborador)" 403 "$(req "$TMP/r.json" -H "Authorization: Bearer $JWT_COLAB" "$BASE_URL/api/configuracoes")"
esperar "SPA /configuracoes/token" 200 "$(req "$TMP/r.html" "$BASE_URL/configuracoes/token")"
esperar "Diretório físico não é público (/data/luxbrain_files/)" 1 "$(curl -sS --max-time 15 "$BASE_URL/data/luxbrain_files/" | grep -c 'id="root"' || true)"

echo "== Limpeza dos dados criados por este teste"
ARQS="$(psql_hmg "select caminho_absoluto from arquivos_api where token_id='$TOKEN_ID'")"
for caminho in $ARQS; do docker exec "$API_CONTAINER" rm -f -- "$caminho"; done
psql_hmg "delete from arquivos_api where token_id='$TOKEN_ID'; delete from tokens_api_arquivos where id='$TOKEN_ID';" >/dev/null
echo "  removidos: $(wc -w <<<"$ARQS") arquivo(s), 1 token"

echo
echo "Resultado: $PASSOU OK, $FALHOU falha(s)"
[[ $FALHOU -eq 0 ]]
