# Luxbrain / Luxtia AI — homologação

Este diretório (`/home/twadmin/luxbrain-hmg`, branch `homologacao`) é o ambiente de teste. A produção continua em `/var/www/html/luxbrain` e não usa este Compose.

**Homologação:** https://luxbrain-hmg.luxtia.ia.br  
**Stack:** `docker compose -f docker-compose.hmg.yml` (projeto `luxbrain-hmg`)  
**Banco:** volume `luxbrain_hmg_postgres_data`, Postgres só em `127.0.0.1:5434`  
**Frontend local:** http://127.0.0.1:8081  
**API local:** http://127.0.0.1:8002  

```bash
./scripts/deploy-hmg.sh
sudo ./scripts/ativar-proxy-hmg.sh
```

Não rode `./scripts/deploy.sh` aqui: esse script é o de produção.

**Agentes da homologação:** em Meus agentes há atendimento, financeiro, RH, vendas e TI com respostas locais (sem tokens). Os agentes copiados da produção que ainda apontam para HTTPS podem chamar o webhook real.

Frontend React (Vite) + API FastAPI + PostgreSQL em Docker.

**Produção (outro diretório):** https://luxbrain.luxtia.ia.br  
**Sem Supabase** — autenticação e dados integralmente na stack própria.

## Subir com Docker

```bash
cp .env.example .env
# edite POSTGRES_PASSWORD, JWT_SECRET e ADMIN_SENHA
docker compose up -d --build
```

## Deploy de produção

O usuário que executa o deploy precisa pertencer ao grupo `docker`. A senha de
login/sudo não deve ser salva no projeto ou no `.env`.

```bash
# Stack completa (padrão)
./scripts/deploy.sh

# Somente um serviço
./scripts/deploy.sh api
./scripts/deploy.sh frontend
```

O script valida o Compose e o `.env`, reconstrói os containers, aguarda API e
PostgreSQL ficarem saudáveis e testa `/api/status` e `/dashboard` no domínio.
Também é possível usar `npm run deploy`, quando o Node estiver instalado no host.

- Produção: https://luxbrain.luxtia.ia.br  
- Local: http://localhost:8080  
- API status: `/api/status`  
- Docs OpenAPI: http://localhost:8000/docs  
- Proxy Apache (exemplo): `docs/apache-luxbrain.luxtia.ia.br.conf`

## Base multitenant

- Empresas possuem identidade própria (`empresas`) e status Ativa/Inativa.
- Todo usuário pertence obrigatoriamente a uma empresa (`empresa_id`).
- O JWT carrega o tenant e tokens sem tenant ou de outro tenant são rejeitados.
- Administração de usuários é isolada pela empresa do Admin autenticado.
- Dados anteriores foram migrados para a empresa padrão Luxbrain.
- Agentes contratados pertencem à empresa; o catálogo permanece global.
- Chat, histórico e perguntas predefinidas carregam `empresa_id`.
- Dashboard e financeiro operacional calculam somente dados do tenant autenticado.
- Acesso a agente contratado por outra empresa retorna 404.

## Administração (Admin)

- **Usuários:** `/administracao` — criar e editar (papel, status, reset de senha)
- **Publicar agentes:** `/administracao/agentes` — controla o que aparece em `/agentes` (com categoria)
- **Financeiro:** `/administracao/financeiro`

## AI Store

- **Catálogo:** `/store` — busca + filtros por status e categoria

## Configurações (Admin)

- **Usuários e perfis:** `/configuracoes`
- **Políticas de uso:** `/configuracoes/politicas-uso`
- **Regras de liberação e bloqueio:** `/configuracoes/regras-liberacao`
- **E-mail e SMTP:** `/configuracoes/email-smtp` — recuperação de senha + teste de envio

## Recuperação de senha

- Tela pública: `/esqueci-senha` → e-mail com link `/redefinir-senha?token=…`
- Requer SMTP habilitado em Configurações → E-mail e SMTP
- Token válido por 2 horas (fuso America/Sao_Paulo)

## Política de uso (aceite)

- Tela obrigatória: `/aceitar-politica` após login se pendente ou se o texto mudou
- Aceite registrado com data/hora (Brasília) em `politica_aceita_em`

## Governança (Admin)

- **Hub:** `/governanca` — usuários, status sistemas, agentes publicados e atalhos

## Desenvolvimento

Veja `instrucoes.md` para fases e `docs/worklog.md` para o histórico.

## Estrutura

- `app/` — API FastAPI  
- `src/` — frontend React  
- `dist/` — build estático servido pelo Nginx  
