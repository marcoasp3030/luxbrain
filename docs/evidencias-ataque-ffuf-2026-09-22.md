# Relatório de evidências — indisponibilidade https://luxbrain.luxtia.ia.br

**Data da coleta:** 22/09/2026 (horários em UTC nos logs do Apache; fuso da operação America/Sao_Paulo = UTC−3)  
**Host:** `luxbrain` — interface `ens160` `10.0.0.227/22`  
**Gateway/NAT:** `10.0.0.1` (rota padrão `default via 10.0.0.1 dev ens160`)  
**Alvo observado:** `https://luxbrain.luxtia.ia.br` (Apache 2.4.58 + OpenSSL 3.0.13, vhost `000-luxbrain-le-ssl.conf`)  
**Fontes:** `/var/log/apache2/error.log`, `/var/log/apache2/luxbrain_access.log`, `/var/log/apache2/luxbrain_error.log`, `ss`, `ps`, `curl`, `docker compose ps`, `apache2ctl -S`

Este arquivo é a trilha das evidências coletadas na sessão de diagnóstico. Não substitui os logs brutos do Apache.

---

## 1. Sintoma

- URL pública `https://luxbrain.luxtia.ia.br/` e `/api/status` **timeout** (`curl: (28) Connection timed out`).
- Stack Docker **saudável** no mesmo instante:
  - `luxbrain-api` healthy, `GET http://127.0.0.1:8000/api/status` → **200**
  - `luxbrain-frontend` em `:8080` → **200**
  - `luxbrain-postgres` healthy
  - `luxbrain-worker-1` no ar
- Conclusão: a API/frontend **não caíram**. O ponto de falha foi o **Apache na porta 443/80** na frente do Docker.

Resposta da API (acesso interno, sem Apache):

```json
{"status":"ok","ambiente":"producao","fuso_horario":"America/Sao_Paulo","banco_conectado":true,"mensagem":"API Luxbrain operacional"}
```

---

## 2. Configuração Apache no momento da queda

| Item | Valor observado |
|------|-----------------|
| MPM | `prefork` (obrigatório: `php8.2` habilitado — showroom) |
| `MaxRequestWorkers` | **150** (depois elevado a 180 no mitigação) |
| `Timeout` | **300** segundos (depois 25s no anti-flood) |
| KeepAlive | On, `KeepAliveTimeout 5` (depois Off no vhost Luxbrain HTTPS) |
| Vhost 443 | `luxbrain.luxtia.ia.br` → `ProxyPass / http://127.0.0.1:8080/` |
| Vhost 443 (outro site) | `showroom.luxtia.ia.br` no mesmo Apache |

---

## 3. Saturamento de workers (causa imediata da queda)

### 3.1 Primeiro esgotamento (manhã)

`/var/log/apache2/error.log`:

```
[Tue Sep 22 06:01:48.991462 2026] [mpm_prefork:error] [pid 826048] AH00161: server reached MaxRequestWorkers setting, consider raising the MaxRequestWorkers setting
```

Coincide com o **primeiro request FFuF** no access log (06:01:31 UTC).

### 3.2 Reinício e recaída (tarde, sessão de correção)

```
[Tue Sep 22 19:56:58.221100 2026] [mpm_prefork:notice] [pid 826048] AH00170: caught SIGWINCH, shutting down gracefully
[Tue Sep 22 19:56:58.996880 2026] [mpm_prefork:notice] [pid 3298227] AH00163: Apache/2.4.58 (Ubuntu) OpenSSL/3.0.13 configured -- resuming normal operations
[Tue Sep 22 19:57:22.739609 2026] [mpm_prefork:notice] [pid 3298227] AH00170: caught SIGWINCH, shutting down gracefully
[Tue Sep 22 19:57:22.900669 2026] [mpm_prefork:notice] [pid 3298599] AH00163: Apache/2.4.58 (Ubuntu) OpenSSL/3.0.13 configured -- resuming normal operations
[Tue Sep 22 19:57:46.209453 2026] [mpm_prefork:error] [pid 3298599] AH00161: server reached MaxRequestWorkers setting, consider raising the MaxRequestWorkers setting
```

**~24 segundos** após o segundo restart (`19:57:22` → `19:57:46`) o teto de 150 workers foi atingido de novo.

### 3.3 Medições de processo / fila

| Momento (aprox. BRT) | Observação |
|----------------------|------------|
| 16:53 | HTTPS timeout 15s; Docker OK; Apache `LISTEN` em *:80 e *:443 |
| 16:54 | `ps` ~**153** processos apache2; backlog `ss` na 443 alto; curl **local** em 80/443 também timeout |
| 16:55 | `ss` ~**350** conexões established em `:443`; ~**282** ESTAB filtradas |
| 16:57 | Após `systemctl restart apache2`: HTTPS **200**, workers **7** |
| 16:58 | Caiu de novo: workers **151**, established 443 **411**, HTTPS timeout |
| 17:01 | Após anti-flood: HTTPS **200**, UA FFuF **403**, workers **7** |
| 17:49 (coleta deste relatório) | Apache `active`, workers **11–15**, `est_443` **2394**; HTTP local `:80` **200**; HTTPS público timeout (fila TCP, não 150 workers) |

---

## 4. Evidência do scanner (FFuF)

### 4.1 Ferramenta

User-Agent literal nos logs:

```
Fuzz Faster U Fool v2.3.0
```

Ferramenta pública de fuzzing de paths HTTP (**ffuf**). Padrão: milhares de `GET /<wordlist>` em sequência.

### 4.2 Volume

| Métrica | Valor |
|---------|--------|
| Ocorrências em `luxbrain_access.log` (no momento desta coleta) | **507.165** |
| IP visto pelo Apache para 100% desses hits | **`10.0.0.1`** |
| Primeiro hit | `22/Sep/2026:06:01:31 +0000` |
| Último hit (coleta) | `22/Sep/2026:20:49:12 +0000` (ainda ativo) |
| Duração mínima observada | **~15 horas** contínuas |

Amostra do primeiro e do último registro:

```
10.0.0.1 - - [22/Sep/2026:06:01:31 +0000] "GET /.git/logs/ HTTP/1.1" 403 4404 "-" "Fuzz Faster U Fool v2.3.0"
10.0.0.1 - - [22/Sep/2026:20:49:12 +0000] "GET /prev HTTP/1.1" 403 4424 "-" "Fuzz Faster U Fool v2.3.0"
```

Amostra após o bloqueio de UA (anti-flood): últimos 200 FFuF → **200 × status 403**.

### 4.3 Volume por hora (UTC), trecho coletado

```
 33306  22/Sep/2026:06
 23790  22/Sep/2026:07
 21860  22/Sep/2026:08
 28436  22/Sep/2026:09
 27426  22/Sep/2026:10
 38064  22/Sep/2026:11
 23790  22/Sep/2026:12
 42822  22/Sep/2026:13
 42822  22/Sep/2026:14
 23790  22/Sep/2026:15
 14274  22/Sep/2026:16
 19032  22/Sep/2026:17
 19032  22/Sep/2026:18
 23790  22/Sep/2026:19
 10922  22/Sep/2026:20   (parcial)
```

Ordem de **20k–43k requests/hora**. Com prefork de 150 workers e `Timeout 300`, isso esgota o Apache.

### 4.4 Tipo de paths (wordlist)

Exemplos no access log: `/.git/logs/`, `/.cache`, `/forum`, `/forum_old`, `/livezilla`, `/livechat`, `/liveness`, `/package.json`, `/wp-config`, `/php.ini`, `/dump`, além de sequências numéricas (`/0` … `/123`). É enumeração de superfícies web, não tráfego de usuário.

`luxbrain_error.log` no mesmo padrão (`client denied by server configuration: proxy:http://127.0.0.1:8080/...`) — as regras `LocationMatch` do vhost já recusavam vários paths; **mesmo assim o worker ficava ocupado**.

---

## 5. Origem / IP

### 5.1 O que este servidor enxerga

**Todo o FFuF aparece como `10.0.0.1`.**

Isso **não é o IP público do atacante**. É o **gateway NAT** da rede desta VM:

- VM: `10.0.0.227/22` em `ens160`
- Default route: `via 10.0.0.1`
- Tráfego de internet chega SNAT/mascarado; o Apache registra o gateway, não o cliente real

**Banir `10.0.0.1` derrubaria o site inteiro** (é o caminho de entrada/saída da rede).

O IP público real do FFuF só existe no log de NAT/conexão **do equipamento `10.0.0.1`** (firewall/proxy Luxtia), destino TCP **443** para `10.0.0.227`, a partir de 06:01 UTC.

O `LogFormat combined` do Apache **não registra `X-Forwarded-For`**. Com SNAT puro esse header nem chega.

### 5.2 IPs públicos visíveis neste host (22/Sep/2026)

Lista extraída de `/var/log/apache2/luxbrain_access.log` **excluindo** RFC1918 (`10.0.0.1`, `10.0.0.227`), `127.0.0.1` e `::1`.

- **131 IPs públicos** · **843 hits** no total (o FFuF **não entra aqui**: os 500k+ hits dele só aparecem como `10.0.0.1`)
- Planilha completa (hits, janela UTC, status HTTP, User-Agent, paths): [evidencias-ips-publicos-2026-09-22.csv](evidencias-ips-publicos-2026-09-22.csv)

**Prioridade para investigar no firewall / abuse (comportamento hostil ou scanner):**

| Hits | IP | UTC | O que fez |
|------|-----|-----|-----------|
| 237 | `213.209.159.175` | 01:20–13:12 | Probe `/.env`, path traversal, 218× 404 |
| 90 | `45.138.12.51` | 03:15–03:16 | LeakIX `l9explore/1.2.2`, `/.env_sample` |
| 48 | `43.153.206.75` | 05:55–05:56 | `libredtail-http` — path traversal CGI + PHP `allow_url_include` |
| 27 | `204.76.203.31` | 00:06 | `HighPerfScanner/10G` |
| 19 | `34.146.37.154` | 14:41 | `crusader-worker` — `/.env`, `/actuator/configprops` |
| 10 | `45.55.209.236` | 01:31 | TLS raw / handshake lixo na 80 |
| 10 | `34.53.174.95` | 06:31–06:36 | TLS raw |
| 10 | `104.199.71.171` | 07:02–07:07 | TLS raw |
| 7 | `84.200.91.155` | 15:09 | `/.env`, `/.git/config`, `/config.php` |
| 6 | `66.132.195.71` | 05:47–05:51 | CensysInspect |
| 6 | `207.175.22.11` | 06:11–06:16 | TLS raw |
| 5 | `65.49.1.38` | 02:44–02:50 | TLS raw + `/geoserver/web/` |
| 5 | `123.58.210.106` | 17:08–17:10 | TLS raw |
| 4 | `91.92.40.236` | 02:54–09:09 | Wget em `/` |
| 4 | `209.54.106.219` | 03:58–20:28 | `/ISAPI/Security/userCheck` (câmera/DVR) |
| 3 | `187.108.1.142` | 01:21–09:09 | `ivre-masscan` |
| 3 | `87.236.176.209` | 15:24 | nmap-like `/nice ports...Trinity.txt.bak` |
| 2 | `45.198.224.188` | 00:08–17:33 | **IoT malware** (`wget http://45.198.224.188/arm7`) |
| 2 | `45.198.224.59` | 02:18 | `/api/auth/validate-sso` |
| 2 | `103.4.145.10` | 04:38–11:52 | masscan |
| 2 | `187.17.228.239` | 08:45–09:10 | `/admin/config.php` |
| 2 | `222.122.224.114` | 13:23 | `/.env` |
| 1 | `45.43.60.98` | 10:44 | `libredtail-http` CGI traversal |
| 1 | `20.168.10.213` | 01:09 | zgrab |
| 1 | `20.127.240.127` | 01:38 | zgrab `/actuator/health` |
| 1 | `20.64.98.221` | 04:33 | zgrab |
| 1 | `66.240.236.109` | 07:52 | zgrab |
| 1 | `40.124.172.29` | 09:15 | zgrab `/hudson` |
| 1 | `79.171.112.60` | 04:22 | masscan |
| 1 | `212.28.186.169` | 07:12 | masscan |
| 1 | `195.177.94.18` | 05:44 | `/.env` |
| 1 | `110.38.8.51` | 20:52 | `/boaform/admin/formLogin` (router) |
| 1 | `147.185.132.91` | 07:34 | Palo Alto scan (identificado) |

**Provável tráfego legítimo (não bloquear sem checar):** `179.83.14.3`, `187.32.109.57`, `45.170.67.153`, `177.103.59.54`, `189.34.144.226` (login/assets Chrome/Firefox/Safari).

Nginx confirmou visitante `45.170.67.153` no campo extra do log.

### 5.3 Lista plana — 131 IPs públicos (copiar para o firewall)

```
213.209.159.175
45.138.12.51
179.83.14.3
187.32.109.57
43.153.206.75
45.170.67.153
204.76.203.31
34.146.37.154
177.103.59.54
16.5.0.236
45.55.209.236
34.53.174.95
104.199.71.171
84.200.91.155
216.73.216.152
66.132.195.71
207.175.22.11
189.34.144.226
52.123.190.89
185.218.86.25
65.49.1.38
123.58.210.106
91.92.40.236
209.54.106.219
176.65.149.199
94.183.174.99
195.182.16.23
187.108.1.142
85.217.149.22
65.49.1.212
66.132.172.108
66.132.172.110
87.236.176.209
45.198.224.188
47.253.116.19
47.245.135.169
103.4.145.10
187.17.228.239
47.89.244.160
34.186.50.80
222.122.224.114
216.180.246.175
43.155.162.41
40.67.170.13
3.151.194.164
91.196.152.156
91.196.152.226
91.196.152.57
20.168.10.213
20.127.240.127
172.234.217.192
45.198.224.59
65.49.1.48
20.169.91.29
45.79.181.251
51.8.102.111
109.105.210.92
172.239.71.244
43.153.107.22
194.195.210.47
172.235.41.245
195.96.139.110
195.96.139.78
172.235.41.203
79.171.112.60
195.178.110.204
20.64.98.221
45.33.109.8
172.232.108.36
124.156.179.141
172.235.41.44
195.177.94.18
100.55.80.54
34.227.163.200
44.203.253.5
34.140.3.155
212.28.186.169
123.132.158.164
147.185.132.91
192.248.150.180
52.4.140.84
66.240.236.109
43.155.27.244
74.7.244.45
74.7.241.6
40.124.172.29
77.239.124.112
146.190.247.209
170.106.167.214
165.154.10.165
45.43.60.98
69.5.169.97
69.5.169.38
69.5.169.116
69.5.169.106
43.135.172.89
204.48.29.28
69.5.169.37
8.216.9.246
64.62.156.52
43.131.26.226
89.248.172.14
87.236.176.206
87.236.176.184
195.96.139.204
87.236.176.191
185.247.137.183
195.96.139.187
195.96.139.195
185.247.137.215
87.236.176.210
185.247.137.211
185.247.137.188
185.242.226.114
87.236.176.215
185.247.137.184
23.160.24.159
43.153.26.165
94.231.206.107
34.57.48.217
151.245.151.135
204.48.24.63
207.175.120.146
51.8.102.230
43.164.0.21
35.187.94.117
32.194.74.48
54.81.151.22
185.12.59.118
110.38.8.51
20.14.94.17
```

Cruzar no `10.0.0.1` as conexões 443→`10.0.0.227` **06:01–20:49 UTC** para achar o IP público do FFuF (não está nesta lista).

---

## 6. Linha do tempo (BRT, 22/09/2026)

| Hora BRT | Evento |
|----------|--------|
| 03:01 | Início FFuF (`06:01:31 UTC`); imediatamente MaxRequestWorkers |
| ~13:53 | Relato “site fora do ar”; Docker OK; Apache saturado; HTTPS timeout |
| ~13:57 | `systemctl restart apache2` → 200; workers 7 |
| ~13:58 | Recai (~24s); workers 151 de novo |
| ~14:01 | Anti-flood + restart: FFuF **403**, site **200** |
| 14:05 | FFuF ainda ativo, agora 403 (`/forum*`) |
| 17:49 | FFuF ainda ativo (`/prev`); 507k hits acumulados; fila TCP 443 ~2394 established |

---

## 7. Mitigação aplicada neste host (evidência de correção)

Arquivos:

- Repositório: [docs/apache-anti-flood.conf](apache-anti-flood.conf)
- Apache: `/etc/apache2/conf-available/anti-flood.conf` (`a2enconf anti-flood`)
- MPM: `/etc/apache2/mods-enabled/mpm_prefork.conf` — `MaxRequestWorkers 180`, `MaxConnectionsPerChild 1000`
- Vhost TLS Luxbrain: `KeepAlive Off`, `ProxyTimeout 30`

Prova funcional (após mitigação):

```
https://luxbrain.luxtia.ia.br/api/status  → 200
https://luxbrain.luxtia.ia.br/            → 200
User-Agent "Fuzz Faster U Fool v2.3.0"    → 403
```

Não se migrou para `mpm_event` porque o **showroom** no mesmo Apache usa **mod_php 8.2**.

---

## 8. Como reproduzir a leitura dos logs

```bash
# Esgotamento de workers
grep MaxRequestWorkers /var/log/apache2/error.log

# Volume FFuF
grep -cF 'Fuzz Faster U Fool' /var/log/apache2/luxbrain_access.log

# IP visto (NAT)
grep -F 'Fuzz Faster U Fool' /var/log/apache2/luxbrain_access.log | awk '{print $1}' | sort | uniq -c

# IPs do dia
awk -v d='22/Sep/2026' '$4 ~ d {print $1}' /var/log/apache2/luxbrain_access.log | sort | uniq -c | sort -nr | head
```

---

## 9. Limitações desta evidência

1. **IP público do FFuF não está neste host** — só no firewall `10.0.0.1`.
2. Access log `combined` não guarda `X-Forwarded-For` nem `Host` por request.
3. Contagens de “hoje” variam conforme o horário da consulta (o scanner continuou rodando).
4. Senha de sudo usada na sessão **não** entra neste relatório.

---

## 10. Próximos passos recomendados (fora deste log)

1. Extrair no firewall `10.0.0.1` as conexões inbound 443 → `10.0.0.227` a partir de `06:01 UTC`.
2. WAF/rate-limit na borda (ModSecurity ou Cloudflare), já documentado em `docs/apache-waf-modsecurity.md`.
3. Se o gateway puder preservar IP de origem (DNAT sem SNAT) ou enviar `X-Forwarded-For`, passar a logar esse campo no Apache.
