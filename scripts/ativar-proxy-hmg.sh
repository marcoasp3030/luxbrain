#!/usr/bin/env bash
# Publica só o vhost luxbrain-hmg.luxtia.ia.br. Não edita o vhost de produção.

set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
AVAILABLE="/etc/apache2/sites-available"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Execute com sudo: sudo $0" >&2
  exit 1
fi

install -m 644 "$ROOT_DIR/docs/apache-luxbrain-hmg.luxtia.ia.br.conf" "$AVAILABLE/luxbrain-hmg.conf"
a2ensite luxbrain-hmg.conf
apache2ctl configtest
systemctl reload apache2

if [[ ! -f /etc/letsencrypt/live/luxbrain-hmg.luxtia.ia.br/fullchain.pem ]]; then
  certbot certonly --apache -d luxbrain-hmg.luxtia.ia.br --non-interactive --agree-tos --keep-until-expiring
fi

install -m 644 "$ROOT_DIR/docs/apache-luxbrain-hmg-le-ssl.conf" "$AVAILABLE/luxbrain-hmg-le-ssl.conf"
a2ensite luxbrain-hmg-le-ssl.conf
apache2ctl configtest
systemctl reload apache2

echo "OK: https://luxbrain-hmg.luxtia.ia.br → http://127.0.0.1:8081"
