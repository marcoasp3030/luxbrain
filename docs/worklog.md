# Worklog — Luxbrain

## [2026-09-28 15:18] — Commit do estado atual para GitHub
- **Autor:** Cursor Grok 4.6
- **Objetivo:** Versionar o working tree (código/docs/testes) para push; commit/push não mexem no Docker/Apache.
- **Arquivos alterados:** working tree já existente (app, src, docs, tests, scripts) — commit único
- **Resumo das mudanças:** Sobe política/SMTP/store/usuários/chat e evidências FFuF. Fora: `.env`, `.claude/`.
- **Decisões e justificativas:** GitHub só guarda código; produção continua nos containers atuais.
- **Comandos executados:** `git add` seletivo + `git commit` + `git push -u origin HEAD`
- **Erros e resoluções:** —
- **Pendências / TODO:** conferir repo no GitHub após o push
- **Próximos passos:** —

## [2026-09-22 18:05] — IPs públicos no relatório de evidências
- **Autor:** Cursor Grok 4.6
- **Objetivo:** Incluir os IPs públicos visíveis no Apache para investigação.
- **Arquivos alterados:**
  - `docs/evidencias-ips-publicos-2026-09-22.csv` — criado — 131 IPs, hits, UA, paths
  - `docs/evidencias-ataque-ffuf-2026-09-22.md` — seções 5.2/5.3 com lista plana e prioridade
- **Resumo das mudanças:** Extraído do access log do dia 22/09 (sem 10.0.0.1). FFuF continua só no NAT.
- **Decisões e justificativas:** CSV para o firewall; tabela de prioridade para não misturar visitante com scanner.
- **Comandos executados:** parse Python do luxbrain_access.log → 131 IPs / 843 hits
- **Erros e resoluções:** —
- **Pendências / TODO:** IP público do FFuF só no gateway 10.0.0.1
- **Próximos passos:** cruzar 443→10.0.0.227 no firewall 06:01–20:49 UTC

## [2026-09-22 17:49] — Relatório de evidências do incidente Apache/FFuF
- **Autor:** Cursor Grok 4.6
- **Objetivo:** Gerar o log/relatório das evidências coletadas na queda do site.
- **Arquivos alterados:**
  - `docs/evidencias-ataque-ffuf-2026-09-22.md` — criado — IPs, horários, trechos de log, volume FFuF, NAT 10.0.0.1
- **Resumo das mudanças:** Consolidação forense do diagnóstico (Docker ok, Apache prefork esgotado, 507k hits FFuF via gateway).
- **Decisões e justificativas:** Relatório em `docs/` para auditoria; IP real do atacante continua só no firewall.
- **Comandos executados:** grep/awk nos logs Apache → OK
- **Erros e resoluções:** —
- **Pendências / TODO:** log de NAT no 10.0.0.1; fila TCP 443 ainda alta na recoleta 17:49
- **Próximos passos:** WAF/rate-limit na borda

## [2026-09-22 16:59] — Site caiu de novo: anti-flood no Apache
- **Autor:** Cursor Grok 4.6
- **Objetivo:** Site voltou e parou de novo; impedir o scanner de esgotar workers.
- **Arquivos alterados:**
  - `docs/apache-anti-flood.conf` — criado — Timeout 25s, bloqueio de UA FFuF/sqlmap/etc.
  - `/etc/apache2/conf-available/anti-flood.conf` — instalado + `a2enconf`
  - `/etc/apache2/mods-enabled/mpm_prefork.conf` — ServerLimit/MaxRequestWorkers 180, recycle de filhos
  - `/etc/apache2/sites-available/000-luxbrain-le-ssl.conf` — KeepAlive Off + ProxyTimeout 30
- **Resumo das mudanças:** Restart sozinho não bastava: FFuF reenchia os 150 workers em ~24s. Agora o UA do scanner toma 403 e conexões ociosas caem em 25s.
- **Decisões e justificativas:** Não deu para ir a mpm_event (showroom usa mod_php). Não banir 10.0.0.1 (é NAT de todo o tráfego).
- **Comandos executados:** configtest Syntax OK; restart apache2 → active; HTTPS `/api/status` 200; UA FFuF 403
- **Erros e resoluções:** `sudo tee` na primeira tentativa escreveu lixo no mpm_prefork e o Apache parou; restaurado com `cp` a partir de arquivo em `/tmp`.
- **Pendências / TODO:** WAF/rate-limit de verdade; trocar senha de sudo (foi usada no chat)
- **Próximos passos:** monitorar workers nos próximos minutos

## [2026-09-22 16:57] — Site fora do ar: Apache sem workers
- **Autor:** Cursor Grok 4.6
- **Objetivo:** Diagnosticar e restabelecer https://luxbrain.luxtia.ia.br
- **Arquivos alterados:** nenhum
- **Resumo das mudanças:** Docker (api/frontend/postgres/worker) estava saudável. Apache prefork esgotou MaxRequestWorkers=150 (log 06:01) com ~350 conexões na 443; access log recente dominado por scanner FFuF. `systemctl restart apache2` restabeleceu o site.
- **Decisões e justificativas:** Restart imediato para devolver o serviço; hardening (mpm_event, Timeout, WAF) fica para depois.
- **Comandos executados:** restart apache2 → OK; curl HTTPS `/api/status` e `/` → 200
- **Erros e resoluções:** timeout em 80/443 mesmo local; causa = fila Apache cheia, não a API
- **Pendências / TODO:** migrar de prefork para mpm_event; reduzir Timeout; rate-limit/WAF contra scanner
- **Próximos passos:** hardening Apache para não cair de novo no próximo flood

## [2026-07-31 19:58] — UI aceite de política mais legível
- **Autor:** Auto (Composer)
- **Objetivo:** Corrigir política “oculta” / pouco legível na tela de aceite.
- **Arquivos alterados:**
  - `src/pages/AceitarPolitica.tsx` / `.css` — card claro com z-index acima do overlay
  - `dist/` — rebuild frontend
- **Resumo das mudanças:** Conteúdo saía atrás do overlay roxo do login; agora fica em card bege/branco, texto maior e área de leitura ampliada.
- **Decisões e justificativas:** Separar o aceite do formulário escuro do login para contraste alto.
- **Comandos executados:** build + compose frontend → OK
- **Erros e resoluções:** z-index ausente em `.politica-wrap` → card com `z-index: 3`
- **Pendências / TODO:** hard refresh
- **Próximos passos:** —

## [2026-07-31 19:49] — Aceite obrigatório da política de uso
- **Autor:** Auto (Composer)
- **Objetivo:** Exigir “Li e aceito” no 1º login ou após alteração do texto, com data.
- **Arquivos alterados:**
  - `app/sql/004_aceite_politica_uso.sql`, `001_schema`, `models` — colunas hash/data
  - `app/servicos/politica_uso.py`, `app/routers/auth.py`, `main.py` — API + migration startup
  - `src/pages/AceitarPolitica.tsx` / `.css` — tela de aceite
  - `AuthContext`, `ProtectedRoute`, `Login`, `App` — bloqueio até aceitar
  - `Configuracoes.tsx`, docs — aviso de reaceitação
- **Resumo das mudanças:** Hash SHA-256 do texto vigente; aceite grava hash + `politica_aceita_em` (Brasília); rotas protegidas redirecionam para `/aceitar-politica`.
- **Decisões e justificativas:** Aceite pós-login (não checkbox fake no login); mudança do texto invalida aceites anteriores automaticamente.
- **Comandos executados:** build + compose → OK; TestClient eu/politica/aceitar + invalidação por texto → OK
- **Erros e resoluções:** —
- **Pendências / TODO:** hard refresh; usuários existentes verão a tela no próximo login
- **Próximos passos:** enforcement de regras de liberação no login

## [2026-07-31 19:42] — Editar usuário + Store categorias/busca
- **Autor:** Auto (Composer)
- **Objetivo:** PUT usuários (papel/status/senha) e categorias + busca na Store.
- **Arquivos alterados:**
  - `app/routers/usuarios.py`, `app/schemas/auth.py` — `PUT /api/usuarios/{id}`
  - `app/models`, `app/sql/003_categoria_agentes.sql`, `001_schema`, `agentes.py`, `seed.py`, `main.py` — coluna `categoria`
  - `src/pages/Administracao.tsx` — edição via API + campo categoria ao publicar
  - `src/pages/Store.tsx` / `.css` — chips de categoria + busca por categoria
  - `instrucoes.md`, `README.md`, `dist/` — docs + rebuild
- **Resumo das mudanças:** Admin edita usuário de verdade (não só local). Catálogo/Store exibe e filtra por categoria.
- **Decisões e justificativas:** Proteção do último Admin ativo e auto-inativação; senha opcional no PUT; categoria default `Geral`.
- **Comandos executados:** build + compose → OK; TestClient PUT usuário + catalogo → OK
- **Erros e resoluções:** CSS órfão em Store.css após merge → removido
- **Pendências / TODO:** hard refresh; opcional editar categoria de agentes já publicados
- **Próximos passos:** enforcement de regras no login ou auditoria mínima

## [2026-07-31 19:30] — Recuperação de senha + SMTP em Configurações
- **Autor:** Auto (Composer)
- **Objetivo:** Incluir recuperação de login/senha por e-mail com configuração e teste SMTP.
- **Arquivos alterados:**
  - `app/servicos/email.py` — criado — envio SMTP + templates
  - `app/schemas/configuracoes.py` — `EmailSmtpConfig`, testar SMTP
  - `app/routers/configuracoes.py` — PUT `/email-smtp`, POST `/testar-smtp`
  - `app/routers/auth.py` — `esqueci-senha` envia e-mail se habilitado
  - `src/pages/Configuracoes.tsx` / `.css`, `App.tsx` — aba E-mail e SMTP
  - `instrucoes.md`, `README.md`, `dist/` — docs + rebuild
- **Resumo das mudanças:** Admin configura host/porta/TLS/SSL/remetente; testa envio; habilita recuperação. Senha SMTP não retorna na API (`senha_configurada`).
- **Decisões e justificativas:** Persistência em `configuracoes_sistema` (chave `email_smtp`); smtplib stdlib; fallback em log se SMTP falhar/desabilitado.
- **Comandos executados:** build + compose api/frontend → OK; TestClient GET/PUT/TEST SMTP → OK (teste fake → timeout esperado)
- **Erros e resoluções:** —
- **Pendências / TODO:** Admin preencher SMTP real e validar e-mail de recuperação
- **Próximos passos:** usar “Testar SMTP” com servidor real; marcar recuperação habilitada

## [2026-07-31 19:20] — Store: remover texto MVP do hero
- **Autor:** Auto (Composer)
- **Objetivo:** Remover o parágrafo “Explore o catálogo… Sem avaliações nem versões nesta MVP…”.
- **Arquivos alterados:**
  - `src/pages/Store.tsx` — modificado — removido parágrafo do hero
  - `dist/` — rebuild frontend
- **Resumo das mudanças:** Hero da Store fica só com eyebrow + título.
- **Decisões e justificativas:** Pedido do usuário para tirar o texto explicativo da MVP.
- **Comandos executados:** `npm run build` + `docker compose up -d --build frontend` → OK
- **Erros e resoluções:** —
- **Pendências / TODO:** hard refresh no browser
- **Próximos passos:** —

## [2026-07-31 19:16] — AI Store MVP (/store)
- **Autor:** Auto (Composer)
- **Objetivo:** Criar Store MVP reusando catálogo atual (sem avaliações/versões).
- **Arquivos alterados:**
  - `app/routers/agentes.py` — `GET /api/store/catalogo`
  - `src/pages/Store.tsx` / `.css` — UI catálogo + instalar/usar
  - `src/App.tsx`, `AppSidebar` — rota/menu; Agentes → Meus agentes
  - `instrucoes.md`, `dist/` — docs + rebuild
- **Resumo das mudanças:** Store lista catálogo; Admin instala; instalado abre chat; sem webhook no browser.
- **Decisões e justificativas:** Endpoint dedicado sem webhook; contratação continua Admin-only nesta MVP.
- **Comandos executados:** build + compose → OK; GET `/api/store/catalogo` → 200
- **Erros e resoluções:** TS iniciais undefined → corrigido
- **Pendências / TODO:** hard refresh
- **Próximos passos:** avaliações/categorias em fase futura

## [2026-07-31 19:04] — Hub Governança (/governanca)
- **Autor:** Auto (Composer)
- **Objetivo:** Criar hub de Governança reunindo usuários, status, agentes e atalhos.
- **Arquivos alterados:**
  - `src/pages/Governanca.tsx` / `.css` — criado
  - `src/App.tsx`, `src/components/AppSidebar.tsx` — rota + item de menu
  - `instrucoes.md`, `README.md`, `dist/` — docs + rebuild
- **Resumo das mudanças:** Tela Admin consolida dados já existentes na API, com atalhos para Usuários, Publicar agentes e Regras.
- **Decisões e justificativas:** Sem nova API; só composição de endpoints atuais.
- **Comandos executados:** build + redeploy frontend → OK
- **Erros e resoluções:** —
- **Pendências / TODO:** hard refresh; enforcement de regras no login
- **Próximos passos:** validar hub no browser

## [2026-07-31 19:05] — Análise: módulo Governança (ponto 4 do esboço)
- **Autor:** Auto (Composer)
- **Objetivo:** Ver o que falta em Governança e o que dá para fazer de imediato.
- **Arquivos alterados:** nenhum (somente análise)
- **Resumo das mudanças:** Checklist do esboço vs código. Parcial: usuários/papéis/status. Falta times, auditoria, provedores, tokens, Studio. Imediato: hub Governança, PUT usuário, enforcement regras, status sistemas.
- **Decisões e justificativas:** Separar Governança (controle) de Configurações (políticas/temas).
- **Comandos executados:** leitura routers/SQL/pages → OK
- **Erros e resoluções:** —
- **Pendências / TODO:** usuário escolher o item imediato a implementar
- **Próximos passos:** hub `/governanca` ou enforcement no login

## [2026-07-31 19:00] — Menu lateral flat + abas internas
- **Autor:** Auto (Composer)
- **Objetivo:** Organizar o menu (sem expandir Administração/Configurações com listas longas).
- **Arquivos alterados:**
  - `src/components/AppSidebar.tsx` / `.css` — grupos Operação/Gestão; itens flat
  - `src/pages/Administracao.tsx` / `.css` — abas Usuários / Publicar / Financeiro
  - `src/pages/Configuracoes.tsx` / `.css` — abas internas das 3 seções
  - `dist/` — rebuild
- **Resumo das mudanças:** Sidebar não abre submenu ao clicar; cada destino é item próprio. Detalhes ficam em abas na página.
- **Decisões e justificativas:** Menos ruído no menu; navegação secundária no conteúdo.
- **Comandos executados:** build + redeploy frontend → OK
- **Erros e resoluções:** —
- **Pendências / TODO:** hard refresh
- **Próximos passos:** validar UX com o usuário

## [2026-07-31 18:52] — Dashboard com KPIs reais
- **Autor:** Auto (Composer)
- **Objetivo:** Ligar o Dashboard a contagens reais de agentes, mensagens e status.
- **Arquivos alterados:**
  - `app/routers/dashboard.py`, `app/schemas/dashboard.py` — `GET /api/dashboard/kpis`
  - `app/main.py` — router dashboard
  - `src/pages/Dashboard.tsx` / `.css` — consome API
  - `instrucoes.md`, `dist/` — docs + rebuild
- **Resumo das mudanças:** KPIs (investimento, tempo estimado, agentes, msgs hoje), gráfico 7 dias, atividades, uso por agente, saúde da API/banco.
- **Decisões e justificativas:** Tempo economizado = msgs×3min (estimativa); ROI/NPS inventados foram removidos dos cards principais.
- **Comandos executados:** build + compose → OK; GET `/api/dashboard/kpis` → 200
- **Erros e resoluções:** TS `color | undefined` no map de cores → fallback.
- **Pendências / TODO:** hard refresh; telemetria avançada (SLA/erro) ainda não existe no banco
- **Próximos passos:** enforcement de regras no login ou Store fina

## [2026-07-31 18:45] — Análise: esboço LuxBrain × código atual
- **Autor:** Auto (Composer)
- **Objetivo:** Cruzar o infográfico da plataforma com o projeto e listar o mais fácil de aplicar.
- **Arquivos alterados:** nenhum (somente análise)
- **Resumo das mudanças:** Dashboard/Store/Financeiro/Governança/Config/App mapeados. Mais fácil: KPIs reais no dashboard, enforcement de regras no login, expandir Config, faturas mínimas, rota Store fina.
- **Decisões e justificativas:** Priorizar reuso do que já existe (catálogo, configs, mensagens_chat).
- **Comandos executados:** exploração de rotas/API/SQL → OK
- **Erros e resoluções:** —
- **Pendências / TODO:** usuário escolher o item #1 a implementar
- **Próximos passos:** implementar o top escolhido

## [2026-07-31 18:40] — Aplicar Design System & Brandbook Luxtia
- **Autor:** Auto (Composer)
- **Objetivo:** Incorporar o brandbook Luxtia v1 no LuxBrain (tokens, tipografia, zonas, CTAs).
- **Arquivos alterados:**
  - `src/styles/tokens.css` — criado (roxo editorial, base clara, ouro, semânticas)
  - `src/index.css`, `index.html` — Fraunces + Inter; aliases legados
  - `src/pages/Login.tsx` / `.css` — Zona B + CTA ouro; tagline e endosso
  - CSS admin/dashboard/agentes/chat/config — removidos magenta/Poppins/glow
  - `instrucoes.md` — seção Design System
  - `dist/` — rebuild
- **Resumo das mudanças:** Base visual alinhada ao DS (curadoria editorial): sem gradiente roxo→rosa, tipografia oficial, login com “Menos hype. Mais direção.” e “uma plataforma Luxtia”.
- **Decisões e justificativas:** LuxBrain lidera; Luxtia como endosso removível. Tokens centralizados para evoluir o produto sem cicatriz.
- **Comandos executados:** build + redeploy frontend → OK
- **Erros e resoluções:** —
- **Pendências / TODO:** hard refresh; refinamento fino de KPIs/dashboard; assets oficiais de logo se disponíveis.
- **Próximos passos:** revisar Dashboard/Agentes visualmente com o usuário.

## [2026-07-30 19:45] — Configurações: perfis, políticas e regras
- **Autor:** Auto (Composer)
- **Objetivo:** Incluir em Configurações as opções Usuários e perfis, Políticas de uso e Regras de liberação e bloqueio.
- **Arquivos alterados:**
  - `src/components/AppSidebar.tsx` — menu Configurações + 3 subitens
  - `src/pages/Configuracoes.tsx` / `.css` — telas das 3 seções
  - `src/App.tsx` — rotas `/configuracoes*`
  - `app/routers/configuracoes.py`, `app/schemas/configuracoes.py`, `app/models`
  - `app/sql/002_configuracoes_sistema.sql`, `docker-compose.yml`, docs
  - `dist/` — rebuild
- **Resumo das mudanças:** Admin vê Configurações no menu; cada opção tem formulário salvável via API em `configuracoes_sistema`.
- **Decisões e justificativas:** Persistência chave/valor JSON; tabela criada no startup se o volume Postgres já existia.
- **Comandos executados:** build + compose api/frontend → OK
- **Erros e resoluções:** —
- **Pendências / TODO:** hard refresh; enforcement das regras no login ainda não aplicado (só persistência/UI).
- **Próximos passos:** aplicar regras de bloqueio no endpoint de login quando o usuário pedir.

## [2026-07-27 21:56] — Exibir URL do webhook em Publicar agentes
- **Autor:** Auto (Composer)
- **Objetivo:** Mostrar a URL do webhook dos agentes na Admin.
- **Arquivos alterados:**
  - `src/pages/Administracao.tsx` — webhook nas listas Visíveis e Catálogo; join catálogo→publicado
  - `src/pages/Administracao.css` — estilo `.publish-agents-webhook`
  - `dist/` — rebuild
- **Resumo das mudanças:** Cada agente na tela Publicar agentes mostra `Webhook: <url>`.
- **Decisões e justificativas:** Só Admin vê essa tela; webhook continua oculto na listagem pública `/agentes`.
- **Comandos executados:** build + redeploy → OK
- **Erros e resoluções:** —
- **Pendências / TODO:** hard refresh
- **Próximos passos:** —

## [2026-07-27 21:51] — Ajuste layout botão Publicar novo agente
- **Autor:** Auto (Composer)
- **Objetivo:** Corrigir botão “+ Publicar novo agente” fora de ordem na Admin.
- **Arquivos alterados:**
  - `src/pages/Administracao.tsx` — toolbar alinhada (KPIs → barra título+botão → listas)
  - `src/pages/Administracao.css` — botão próprio (`width: auto`), sem margem dupla
  - `dist/` — rebuild
- **Resumo das mudanças:** O botão usava `admin-new-user-btn` (195px fixos) e o texto estourava; agora tem classe dedicada e fica alinhado à direita como em Usuários.
- **Decisões e justificativas:** Seguir o padrão visual da seção Usuários.
- **Comandos executados:** build + redeploy frontend → OK
- **Erros e resoluções:** —
- **Pendências / TODO:** hard refresh
- **Próximos passos:** validar visual em `/administracao/agentes`

## [2026-07-27 21:37] — Diagnóstico: dois diretórios luxbrain no servidor
- **Autor:** Auto (Composer)
- **Objetivo:** Verificar se há código duplicado / baixado em outro diretório.
- **Arquivos alterados:** nenhum (somente leitura)
- **Resumo das mudanças:** Confirmado `/var/luxbrain` (legado PHP, fev/2026, ~2 MB) e `/var/www/html/luxbrain` (app atual React+FastAPI+Docker, único em uso). Produção HTTPS aponta para Docker `:8080` a partir de `/var/www/html/luxbrain`. Não há segundo clone do repo Git.
- **Decisões e justificativas:** `/var/luxbrain` não é referenciado no Apache atual; pode ser arquivado/removido depois de confirmação.
- **Comandos executados:** find/stat/apache/docker inspect → OK
- **Erros e resoluções:** —
- **Pendências / TODO:** usuário decidir se apaga `/var/luxbrain`; dentro do projeto atual ainda coexistem `src/`+`dist/`+`supabase/` (legado).
- **Próximos passos:** se quiser, remover ou arquivar `/var/luxbrain`.

## [2026-07-27 21:21] — Admin: publicar agentes na página /agentes
- **Autor:** Auto (Composer)
- **Objetivo:** Opção organizada em Administração para o admin publicar agentes em `/agentes`.
- **Arquivos alterados:**
  - `app/routers/agentes.py`, `app/schemas/agentes.py` — `POST /api/agentes/publicar`
  - `src/pages/Administracao.tsx` / `.css` — seção Publicar agentes (KPIs, listas, modal)
  - `src/components/AppSidebar.tsx`, `src/App.tsx` — submenu + rota `/administracao/agentes`
  - `instrucoes.md`, `README.md` — documentados
  - `dist/` — rebuild
- **Resumo das mudanças:** Admin vê “Publicar agentes” no submenu; cadastra no catálogo e publica/despublica o que aparece em `/agentes`.
- **Decisões e justificativas:** Publicar = criar em `agentes_contratados`; despublicar remove só a visibilidade (catálogo permanece).
- **Comandos executados:** `npm run build` + `docker compose up -d --build api frontend` → OK
- **Erros e resoluções:** JSX quebrado no modal de cancelar após merge → corrigido antes do build.
- **Pendências / TODO:** hard refresh no browser; validar fluxo ponta a ponta.
- **Próximos passos:** usuário testar em `/administracao/agentes`.

## [2026-07-27 21:13] — Fix Admin usuários Failed to fetch
- **Autor:** Auto (Composer)
- **Objetivo:** Corrigir listagem/criação de usuários na Administração.
- **Arquivos alterados:**
  - `src/pages/Administracao.tsx` — migrado usuários e financeiro/agentes para `/api`
  - `app/routers/agentes.py` — DELETE contratado + webhook nas conexões (admin)
  - `dist/` — rebuild (bundle sem Supabase nessa tela)
- **Resumo das mudanças:** Admin deixou de chamar RPC/edge Supabase; usa `GET/POST /api/usuarios` e endpoints de agentes.
- **Decisões e justificativas:** Mesma causa do erro em Agentes (fetch a host inválido).
- **Comandos executados:** build + compose → OK; GET `/api/usuarios` → 1 admin.
- **Erros e resoluções:** Failed to fetch → API própria.
- **Pendências / TODO:** hard refresh; edição de usuário ainda só local.
- **Próximos passos:** validar tela Administração no browser.

## [2026-07-27 21:10] — Reverter visual do login ao anterior
- **Autor:** Auto (Composer)
- **Objetivo:** Desfazer o redesign do login; voltar ao visual original.
- **Arquivos alterados:**
  - `src/pages/Login.css` — restaurado
  - `src/pages/Login.tsx`, `EsqueciSenha.tsx`, `RedefinirSenha.tsx` — background original
- **Resumo das mudanças:** Usuário pediu para deixar como estava; redesign da paleta foi revertido e redeployado.
- **Decisões e justificativas:** Preferência do usuário pelo visual anterior.
- **Comandos executados:** build + redeploy frontend
- **Erros e resoluções:** —
- **Pendências / TODO:** —
- **Próximos passos:** hard refresh no browser

## [2026-07-27 21:07] — Login alinhado ao padrão visual Luxtia
- **Autor:** Auto (Composer)
- **Objetivo:** Conferir e ajustar login/senha ao design system (roxos/magenta).
- **Arquivos alterados:**
  - `src/pages/Login.css` — modificado — tokens oficiais, inputs #5A4D70, botão magenta, checkbox #A02E7E/#C5339D, painel #F6F6F6
  - `src/pages/Login.tsx`, `EsqueciSenha.tsx`, `RedefinirSenha.tsx` — gradiente oficial sobre textura
- **Resumo das mudanças:** Antes estava “roxo genérico”; agora segue paleta/gradientes/tipografia do briefing.
- **Decisões e justificativas:** Poppins mantida; logo em imagem (degradê metálico já na arte).
- **Comandos executados:** build + redeploy frontend
- **Erros e resoluções:** —
- **Pendências / TODO:** validar visual no browser (hard refresh)
- **Próximos passos:** ajuste fino se o usuário apontar divergências pontuais

## [2026-07-27 21:04] — Fix Agentes Failed to fetch (API própria)
- **Autor:** Auto (Composer)
- **Objetivo:** Corrigir erro TypeError Failed to fetch na página Agentes.
- **Arquivos alterados:**
  - `app/routers/agentes.py`, `app/routers/chat.py`, `app/schemas/agentes.py` — criados
  - `app/seed.py`, `app/main.py` — seed agente custos + rotas
  - `src/pages/Agentes.tsx`, `src/pages/AgenteChat.tsx`, `src/lib/api.ts` — migrados para `/api`
  - `dist/` — rebuild/redeploy
- **Resumo das mudanças:** Agentes/chat deixaram de chamar Supabase (URL inválida). API lista agentes contratados; seed cria o Especialista em Custos e Preços; chat envia via backend.
- **Decisões e justificativas:** Webhook fica no servidor (`interno://` stub até IA completa).
- **Comandos executados:** build + compose → OK; GET `/api/agentes-contratados` → 1 agente.
- **Erros e resoluções:** Failed to fetch = fetch ao host legado Supabase.
- **Pendências / TODO:** migrar Administração; IA real no chat.
- **Próximos passos:** hard refresh e validar Agentes no browser.

## [2026-07-27 20:56] — Admin com senha definida pelo usuário
- **Autor:** Auto (Composer)
- **Objetivo:** Criar/atualizar usuário Admin com senha informada.
- **Arquivos alterados:** nenhum (somente banco `usuarios`)
- **Resumo das mudanças:** Admin `admin@luxbrain.luxtia.ia.br` atualizado (papel Admin, ativo); login API validado (HTTP 200).
- **Decisões e justificativas:** Reusou o email do seed do domínio.
- **Comandos executados:** script Python no container `luxbrain-api` → OK; login teste → OK
- **Erros e resoluções:** `ModuleNotFoundError` sem `PYTHONPATH=/app` → corrigido.
- **Pendências / TODO:** —
- **Próximos passos:** usuário validar login no browser.

## [2026-07-27 20:52] — Fix tela branca (Supabase throw no boot)
- **Autor:** Auto (Composer)
- **Objetivo:** Corrigir site que abria HTML mas não renderizava nada.
- **Arquivos alterados:**
  - `src/lib/supabase.ts` — modificado — não lança mais erro sem VITE_SUPABASE_*
  - `dist/` — rebuild e redeploy do container frontend
- **Resumo das mudanças:** Bundle antigo fazia `throw` na carga (sem vars Supabase) → tela branca. Agora o boot segue; login usa `/api`.
- **Decisões e justificativas:** Stub legado até migrar admin/agentes/chat.
- **Comandos executados:** `npm run build` + `docker compose up -d --build frontend` → bundle novo `index-vjur0tW1.js` no ar; `/login` 200; `/api/status` ok.
- **Erros e resoluções:** causa = `Variáveis VITE_SUPABASE_* devem estar definidas` no JS público.
- **Pendências / TODO:** migrar admin/agentes/chat para API; hard refresh no browser.
- **Próximos passos:** validar login em https://luxbrain.luxtia.ia.br/login

## [2026-07-27 20:49] — Stack Docker no ar + build frontend
- **Autor:** Auto (Composer)
- **Objetivo:** Deixar o sistema rodando após instalação Docker/certbot do usuário.
- **Arquivos alterados:**
  - `dist/` — rebuild com auth na API própria
  - `scripts/ativar-proxy-apache.sh` — criado — Apache HTTPS → :8080
  - `.htaccess` — criado — fallback SPA + proxy /api (se mod_proxy ativo)
- **Resumo das mudanças:** Containers postgres/api/frontend healthy; API `/api/status` ok; frontend :8080=200. Apache SSL ainda aponta DocumentRoot antigo — falta 1 comando sudo de proxy.
- **Decisões e justificativas:** Manter SSL do certbot e proxyar para o Nginx do Docker (mesma origem /api).
- **Comandos executados:** `docker compose up -d --build` → OK; `npm run build` → OK; curl status → ok.
- **Erros e resoluções:** grupo docker sem relogin → `sg docker`; esbuild EACCES → chmod; tsc permission → chmod bins.
- **Pendências / TODO:** `sudo bash scripts/ativar-proxy-apache.sh`; trocar senhas do `.env` em produção.
- **Próximos passos:** Ativar proxy Apache; validar https://luxbrain.luxtia.ia.br/login.

## [2026-07-27 20:41] — Domínio + Fase 2 auth JWT
- **Autor:** Auto (Composer)
- **Objetivo:** Fixar URL https://luxbrain.luxtia.ia.br e implementar autenticação própria (JWT) sem Supabase.
- **Arquivos alterados:**
  - `.env` / `.env.example` — modificado — URL_PUBLICA, CORS, AMBIENTE=producao, admin do domínio
  - `nginx/frontend.conf` — modificado — server_name luxbrain.luxtia.ia.br
  - `docs/apache-luxbrain.luxtia.ia.br.conf` — criado — proxy HTTPS → :8080
  - `app/config.py`, `app/main.py`, `app/seguranca.py`, `app/dependencias.py`, `app/seed.py` — auth/seed
  - `app/routers/auth.py`, `app/routers/usuarios.py`, `app/schemas/auth.py` — endpoints
  - `src/lib/api.ts`, `src/context/AuthContext.tsx`, páginas login/senha — API própria
  - `instrucoes.md` — domínio + Fase 2
- **Resumo das mudanças:** API com login/JWT/usuários/admin seed; frontend de auth apontando para `/api`; domínio de produção configurado.
- **Decisões e justificativas:** Mesma origem via Nginx (VITE_API_URL vazio). Webhooks/admin/chat ainda legado Supabase (Fase 3).
- **Comandos executados:** (build frontend pode estar pendente)
- **Erros e resoluções:** —
- **Pendências / TODO:** trocar POSTGRES_PASSWORD/ADMIN_SENHA; instalar Docker; DNS+SSL; rebuild frontend; migrar admin/chat.
- **Próximos passos:** Subir compose; proxy Apache; Fase 3 agentes/chat na API.

## [2026-07-27 20:37] — Fase 1: Docker + Postgres + FastAPI
- **Autor:** Auto (Composer)
- **Objetivo:** Trocar caminho Supabase por stack própria Docker/Postgres/FastAPI e deixar base pronta para produção iterativa.
- **Arquivos alterados:**
  - `instrucoes.md` — criado — fases e decisão arquitetural
  - `docs/worklog.md` — criado — registro de desenvolvimento
  - `docker-compose.yml` — criado — postgres, api, frontend
  - `Dockerfile.api` — criado — imagem da API FastAPI
  - `Dockerfile.frontend` — criado — Nginx + dist estático
  - `nginx/frontend.conf` — criado — SPA fallback + proxy /api
  - `app/` — criado — scaffold FastAPI, config, DB, status
  - `app/sql/001_schema_inicial.sql` — criado — schema em português
  - `requirements.txt` — criado — dependências Python
  - `.env.example` — modificado — vars Postgres/JWT/API
  - `README.md` — modificado — visão da stack
  - `.gitignore` — modificado — Python/venv/data
- **Resumo das mudanças:** Infraestrutura de produção local sem Supabase: compose, API com `/api/status`, schema inicial e documentação das próximas fases (auth, chat, dashboard).
- **Decisões e justificativas:** Auth/RLS do Supabase serão substituídos por JWT + autorização na API. Webhooks de agentes ficarão no backend (Fase 3) para não expor URLs no browser.
- **Comandos executados:** permissões OK; `.env` criado a partir do example; AST Python → SYNTAX_ALL_OK. Docker/python3-venv não instalados no host.
- **Erros e resoluções:** escrita bloqueada por dono www-data → chown/chmod pelo usuário. Sem `docker`/`python3-venv` no servidor → validação runtime adiada.
- **Pendências / TODO:** instalar Docker no host; `docker compose up -d --build`; Fase 2 (login JWT + CRUD usuários); migrar frontend para API.
- **Próximos passos:** Instalar Docker e subir o compose; em seguida implementar `POST /api/auth/login`.
