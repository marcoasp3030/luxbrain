#!/bin/bash
# Configura Apache para proxy HTTPS → Docker frontend (:8080)
# Uso: sudo bash /var/www/html/luxbrain/scripts/ativar-proxy-apache.sh

set -euo pipefail

a2enmod proxy proxy_http headers rewrite

SSL_CONF="/etc/apache2/sites-available/000-luxbrain-le-ssl.conf"
HTTP_CONF="/etc/apache2/sites-available/000-luxbrain.conf"

cat > "$SSL_CONF" <<'EOF'
<IfModule mod_ssl.c>
<VirtualHost *:443>
    ServerName luxbrain.luxtia.ia.br
    ServerAlias www.luxbrain.luxtia.ia.br

    ProxyPreserveHost On
    RequestHeader set X-Forwarded-Proto "https"
    RequestHeader set X-Forwarded-Port "443"

    ProxyPass / http://127.0.0.1:8080/
    ProxyPassReverse / http://127.0.0.1:8080/

    ErrorLog ${APACHE_LOG_DIR}/luxbrain_error.log
    CustomLog ${APACHE_LOG_DIR}/luxbrain_access.log combined

    Include /etc/letsencrypt/options-ssl-apache.conf
    SSLCertificateFile /etc/letsencrypt/live/luxbrain.luxtia.ia.br/fullchain.pem
    SSLCertificateKeyFile /etc/letsencrypt/live/luxbrain.luxtia.ia.br/privkey.pem
</VirtualHost>
</IfModule>
EOF

# Mantém redirect HTTP→HTTPS do certbot
if ! grep -q 'RewriteRule' "$HTTP_CONF" 2>/dev/null; then
  cat > "$HTTP_CONF" <<'EOF'
<VirtualHost *:80>
    ServerName luxbrain.luxtia.ia.br
    ServerAlias www.luxbrain.luxtia.ia.br
    RewriteEngine on
    RewriteCond %{SERVER_NAME} =www.luxbrain.luxtia.ia.br [OR]
    RewriteCond %{SERVER_NAME} =luxbrain.luxtia.ia.br
    RewriteRule ^ https://%{SERVER_NAME}%{REQUEST_URI} [END,NE,R=permanent]
</VirtualHost>
EOF
fi

apache2ctl configtest
systemctl reload apache2
echo "OK: Apache proxy → http://127.0.0.1:8080 (https://luxbrain.luxtia.ia.br)"
