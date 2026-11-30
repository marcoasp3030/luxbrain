# Luxbrain / Luxtia AI — Instruções de Desenvolvimento

## Decisão arquitetural (2026-07-27)

- **Não usar Supabase** em produção.
- Stack alvo: **Docker** + **PostgreSQL** + **FastAPI** (API) + frontend React (Vite) servido por Nginx.
- Autenticação própria (JWT), autorização na API (substitui RLS do Supabase).
- Nomes de tabelas, endpoints e variáveis em **português (Brasil)**.
- Fuso horário padrão: **America/Sao_Paulo**.

O legado Supabase foi removido; autenticação, dados e chat usam exclusivamente a API própria.

---

## Ambiente de homologação (isolado)

**Status:** ativo neste worktree (`/home/twadmin/luxbrain-hmg`, branch `homologacao`).

- **URL:** https://luxbrain-hmg.luxtia.ia.br
- Compose exclusivo: `docker-compose.hmg.yml` (não altera `docker-compose.yml` de produção).
- Containers: `luxbrain-hmg-postgres`, `luxbrain-hmg-api`, `luxbrain-hmg-worker`, `luxbrain-hmg-frontend`.
- Banco novo: volume `luxbrain_hmg_postgres_data`, usuário/banco `luxbrain_hmg`, porta no host `127.0.0.1:5434`.
- Dados de arquivo em `./data` deste diretório (vazio na criação; não monta o `data/` de produção).
- Imagens Docker próprias: `luxbrain-hmg-api`, `luxbrain-hmg-worker`, `luxbrain-hmg-frontend`.
- Ajustes de código desta branch não entram em produção até um deploy explícito do diretório `/var/www/html/luxbrain`.
- Proxy Apache: `docs/apache-luxbrain-hmg-le-ssl.conf` → `127.0.0.1:8081`. Ativar com `sudo ./scripts/ativar-proxy-hmg.sh`.
- **Agentes internos (Meus agentes, só homologação):** seed com `AMBIENTE=homologacao`. Agentes de uso diário com webhook interno. O LUX no canto usa a mesma base mocada (`POST /api/homologacao/lux-assistente`, 404 fora da homologação). Código em `app/servicos/agentes_demo.py` e `app/servicos/lux_assistente.py`.

## Domínio de produção

- **URL:** https://luxbrain.luxtia.ia.br (diretório `/var/www/html/luxbrain`, containers `luxbrain-*`).
- CORS / `URL_PUBLICA` / Nginx `server_name` de produção já apontam para esse host.
- Proxy Apache de exemplo: `docs/apache-luxbrain.luxtia.ia.br.conf`

---

## Fase 1 — Infraestrutura Docker + Postgres + API

**Status:** concluída

- `docker-compose.yml` com serviços: `postgres`, `api`, `frontend` (Nginx).
- API FastAPI em `app/` com healthcheck e conexão ao banco.
- Schema inicial em `app/sql/001_schema_inicial.sql` (usuários, chat, agentes, produtos).
- Variáveis de ambiente em `.env.example` (sem secrets commitados).

**Como subir (dev/local):**

```bash
cp .env.example .env
# editar senhas e JWT_SECRET
docker compose up -d --build
curl http://localhost:8080/api/status
```

---

## Fase 2 — Autenticação e usuários (atual)

**Status:** concluída (parcial no frontend)

### Multitenancy — Parte 1 concluída

- Tabela `empresas` e vínculo obrigatório `usuarios.empresa_id`.
- Migração idempotente atribui registros legados à empresa padrão.
- JWT e `/api/auth/eu` propagam e validam `empresa_id`.
- Empresa inativa não autentica; token sem tenant é rejeitado.
- Listagem, criação e edição de usuários limitadas ao tenant do Admin.

### Multitenancy — Parte 2A concluída

- Catálogo de agentes global; instalações em `agentes_contratados` isoladas por empresa.
- Uma mesma conexão pode ser instalada independentemente por tenants diferentes.
- Mensagens e perguntas predefinidas possuem `empresa_id`.
- Chat, histórico, mensalidade e dashboard filtram o tenant autenticado.
- Recursos de outro tenant respondem 404 para evitar enumeração.
- Próxima parte: configurações, políticas e regras de acesso por empresa.

- Endpoints: `POST /api/auth/login`, `GET /api/auth/eu`, `POST /api/auth/esqueci-senha`, `POST /api/auth/redefinir-senha`.
- `GET/POST /api/usuarios`, `PUT /api/usuarios/{id}` (somente Admin) — editar papel, status, senha.
- Seed do Admin no startup (`ADMIN_EMAIL` / `ADMIN_SENHA`).
- Frontend: `AuthContext`, login, esqueci/redefinir senha usam a API própria.
- Recuperação por e-mail: depende de SMTP em Configurações → E-mail e SMTP.
- Administração, Agentes e Chat usam exclusivamente a API própria.

---

## Fase 3 — Domínio agentes e chat

**Status:** em andamento (publicação admin concluída)

- CRUD conexões de agentes e agentes contratados.
- **Admin — Publicar agentes** (`/administracao/agentes`):
  - Submenu Administração → **Publicar agentes**.
  - KPIs: publicados / catálogo / aguardando.
  - Lista “Visíveis em /agentes” + lista Catálogo (rascunho → Publicar).
  - Modal “+ Publicar novo agente” com opção **Publicar agora na página Agentes**.
  - API: `POST /api/agentes/publicar` (cria catálogo; opcionalmente publica).
  - Despublicar remove de `agentes_contratados` (some de `/agentes`); catálogo permanece.
- Mensagens de chat e perguntas predefinidas.
- Proxy seguro do webhook no backend (URL do webhook não exposta ao browser).
- Endpoint de chat com IA (substitui `chat-agent` / Gemini secrets no servidor).

---

## Fase 3b — Configurações (Admin)

**Status:** concluída (UI + persistência + e-mail/SMTP)

- Menu lateral **Configurações** (somente Admin) com:
  - **Usuários e perfis** (`/configuracoes`) — descrições Admin/Operacional + auto-cadastro
  - **Políticas de uso** (`/configuracoes/politicas-uso`)
  - **Regras de liberação e bloqueio** (`/configuracoes/regras-liberacao`)
  - **E-mail e SMTP** (`/configuracoes/email-smtp`) — recuperação de senha + teste SMTP
- API: `GET /api/configuracoes`, `PUT` das seções acima + `POST /api/configuracoes/testar-smtp`
- Tabela `configuracoes_sistema` (chave/valor JSON); senha SMTP não é devolvida na leitura (`senha_configurada`)
- `POST /api/auth/esqueci-senha` envia e-mail quando `recuperacao_habilitada` estiver ativa
- **Aceite da política de uso:** obrigatório no primeiro acesso ou após alteração do texto
  - Colunas `politica_hash_aceita` / `politica_aceita_em` em `usuarios` (fuso America/Sao_Paulo)
  - `GET /api/auth/politica-uso`, `POST /api/auth/aceitar-politica`
  - Tela `/aceitar-politica` bloqueia o restante até o aceite
  - Login/`/api/auth/eu` informam `precisa_aceitar_politica`

---

## Fase 3d — AI Store (MVP)

**Status:** concluída (MVP + categorias/busca)

- Rota `/store` + menu **AI Store** (todos autenticados).
- API `GET /api/store/catalogo` — catálogo sem webhook; flag `instalado`; campo `categoria`.
- Admin: **Instalar** (`POST /api/agentes-contratados`); Operacional: “Solicite ao Admin”.
- Instalado → **Usar agente** (chat). `/agentes` renomeado para **Meus agentes**.
- Hero da Store: só eyebrow + título (sem texto explicativo da MVP).
- Busca por nome/descrição/categoria + filtros de status e chips de categoria.
- Publicar agente exige categoria (padrão `Geral`).
- Fora do MVP: avaliações, versões, licenciamento.

---

## Fase 3c — Governança (hub)

**Status:** hub inicial concluído

- Menu **Governança** (`/governanca`) — visão consolidada (Admin):
  - KPIs: usuários ativos, agentes publicados, mensagens 7 dias, status API/banco
  - Cards: usuários, status sistemas, agentes publicados, regras de liberação
  - Atalhos para Usuários, Publicar agentes, Regras, Políticas, Perfis, Dashboard
- Reutiliza APIs existentes (`/api/status`, `/api/usuarios`, `/api/agentes-contratados`, `/api/dashboard/kpis`, `/api/configuracoes`)
- Regras de acesso aplicadas no login: status inativo, dias úteis, janela de horário e mensagem configurável. Admin mantém acesso de emergência fora da janela.
- Aprovação administrativa fica preparada para o futuro auto-cadastro; hoje toda criação de usuário já é feita por Admin.
- Pendente: auditoria, times e provedores

---

## Fase 4 — Produtos, categorias e dashboard

**Status:** em andamento (KPIs reais do dashboard)

- CRUD categorias/produtos (schema pronto).
- **Dashboard vivo:** `GET /api/dashboard/kpis` — agentes ativos/catálogo, mensagens hoje/7 dias, série semanal, uso por agente, atividades recentes, status API/banco, investimento mensal e pontos de atenção.
- Frontend `/dashboard` consome a API (não usa mais dados inventados nos KPIs principais).
- Domínios gerenciais (vendas, estoque, perdas) conforme necessidade.

---

## Fase 5 — Produção

- HTTPS (Let's Encrypt / proxy reverso).
- Backup automático do Postgres.
- Healthchecks, logs, restart policies.
- Seed do usuário Admin inicial.
- Dependência e arquivos Supabase removidos definitivamente.

---

## Design System & Brandbook Luxtia (v1 — 11/07/2026)

**Status:** tokens aplicados no LuxBrain (produto)

Fonte: *Curadoria Estratégica de Tecnologia — Design System & Brandbook* (Iris Marketing Consulting).

### Regras de marca no produto
- **LuxBrain** lidera na UI; endosso Luxtia como camada removível (“uma plataforma Luxtia”).
- Tipografia compartilhada (halo): **Fraunces** (títulos) + **Inter** (UI/corpo ≥16px).
- Cor por zonas: A conteúdo (base clara) · B marca (roxo âncora) · C ouro ≤5%.
- Proibido: gradiente roxo→rosa→ouro, glow/neon, Poppins, dourado como texto corrido sobre claro.

### Tokens
Arquivo: `src/styles/tokens.css` (importado em `src/index.css`).

Assinaturas: “Menos hype. Mais direção.” (abertura) · “Mais que IA. Luxtia.” (fechamento) — nunca juntas na mesma tela.

---

## Endpoints previstos (API)

| Método | Caminho | Descrição |
|--------|---------|-----------|
| GET | `/api/status` | Saúde da API e do banco |
| POST | `/api/auth/login` | Login |
| GET | `/api/auth/politica-uso` | Política vigente + se o usuário precisa aceitar |
| POST | `/api/auth/aceitar-politica` | Registrar aceite (hash + data Brasília) |
| POST | `/api/usuarios` | Criar usuário (Admin) |
| PUT | `/api/usuarios/{id}` | Atualizar usuário: papel, status, senha (Admin) |
| GET | `/api/agentes-contratados` | Listar agentes publicados (página Agentes) |
| POST | `/api/agentes/publicar` | Admin: cadastrar no catálogo e publicar (opcional) |
| POST | `/api/agentes-contratados` | Admin: publicar agente do catálogo |
| DELETE | `/api/agentes-contratados/{id}` | Admin: despublicar / cancelar |
| GET | `/api/conexoes-agentes` | Admin: listar catálogo |
| POST | `/api/chat/mensagens` | Enviar mensagem ao agente |
| GET | `/api/configuracoes` | Admin: ler configurações do sistema |
| PUT | `/api/configuracoes/usuarios-perfis` | Admin: salvar usuários e perfis |
| PUT | `/api/configuracoes/politicas-uso` | Admin: salvar políticas de uso |
| PUT | `/api/configuracoes/regras-liberacao` | Admin: salvar regras de liberação/bloqueio |
| PUT | `/api/configuracoes/email-smtp` | Admin: salvar SMTP / recuperação de senha |
| POST | `/api/configuracoes/testar-smtp` | Admin: enviar e-mail de teste SMTP |
| GET | `/api/store/catalogo` | AI Store: catálogo (sem webhook) + flag instalado |
| GET | `/api/dashboard/kpis` | KPIs reais (agentes, mensagens, status) |
| GET | `/api/historico-analises` | Histórico (quando aplicável) |

---

## Estrutura de pastas

```
luxbrain/
├── app/                 # FastAPI
│   ├── main.py
│   ├── config.py
│   ├── database.py
│   ├── routers/
│   ├── models/
│   ├── schemas/
│   └── sql/
├── src/                 # Frontend React (Vite)
├── dist/                # Build estático do frontend
├── data/                # Volumes locais (imagens, etc.)
├── docker-compose.yml
├── Dockerfile.api
├── Dockerfile.frontend
├── nginx/frontend.conf
├── instrucoes.md
├── docs/worklog.md
└── README.md
```
