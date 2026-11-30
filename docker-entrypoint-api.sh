#!/bin/sh
# Entrypoint da API: roda como root só o tempo necessário para garantir que o
# usuário de aplicação (appuser) tem permissão de escrita no volume montado
# ./data:/app/data (avatars/áudios/anexos do chat) — que no host pode
# pertencer a root, dependendo de quando cada pasta foi criada — e então
# troca para appuser antes de executar o processo real (uvicorn). Nunca serve
# requisições como root.
set -e

mkdir -p /app/data/avatars /app/data/audios /app/data/anexos
# A imagem define USER appuser. Se alguém subir sem esse USER, ainda
# ajusta o volume e desce o privilégio antes do processo da aplicação.
if [ "$(id -u)" = "0" ]; then
  chown -R appuser:appuser /app/data
  exec gosu appuser "$@"
fi
exec "$@"
