# Worklog — Luxbrain

## [2026-11-30 14:40] — Envio completo para GitHub (luxbrain)
- **Autor:** Auto
- **Objetivo:** Subir o código pendente da homologação para o repositório `luxbrain` no GitHub.
- **Arquivos alterados:**
 - branch `homologacao` — commit com alterações e arquivos novos da HMG (API arquivos, store, assistente, deploy)
 - `.gitignore` — ignora `.pw-tmp/`
- **Resumo das mudanças:** Working tree limpa enviada para `luxbrain-prog/luxbrain`. `.env` permanece fora do git.
- **Decisões e justificativas:** Remoto já era `luxbrain`; SSH autenticado como `luxbrain-prog`.
- **Comandos executados:** `git push origin homologacao` (+ main se fast-forward)
- **Erros e resoluções:** —
- **Pendências / TODO:** —
- **Próximos passos:** conferir no GitHub a branch `homologacao`

## [2026-10-06 14:30] — Assistente se apresenta como Brain
- **Autor:** Cursor Grok 4.6
- **Objetivo:** Trocar a apresentação LUX → Brain na homologação.
- **Arquivos alterados:**
  - `app/servicos/lux_assistente.py` / `app/routers/homologacao.py` — modificado — saudação e nome da API
  - `src/components/homologacao/LuxAssistenteDock.tsx` — modificado — selo, placeholder e aria
  - `tests/test_lux_assistente.py` — modificado
- **Resumo das mudanças:** O usuário vê “Sou o Brain”. Marca LUXBRAIN da abertura permanece.
- **Decisões e justificativas:** Só o nome falado ao usuário; código interno continua lux_*.
- **Comandos executados:** `./scripts/deploy-hmg.sh all` → API/frontend healthy
- **Erros e resoluções:** —
- **Pendências / TODO:** —
- **Próximos passos:** recarregar e clicar no assistente


## [2026-10-06 14:28] — LUX 422: body stringify duplicado
- **Autor:** Cursor Grok 4.6
- **Objetivo:** O assistente respondia só “Não consegui consultar agora”.
- **Arquivos alterados:**
  - `src/components/homologacao/LuxAssistenteDock.tsx` — modificado — `apiFetch` recebe objeto, não string JSON
- **Resumo das mudanças:** O dock fazia `JSON.stringify` e o `apiFetch` stringify de novo → FastAPI 422. Logs da API: `POST /api/homologacao/lux-assistente` 422.
- **Decisões e justificativas:** Mesmo padrão das outras chamadas autenticadas.
- **Comandos executados:** `./scripts/deploy-hmg.sh frontend` → tsc+vite OK; hmg 200
- **Erros e resoluções:** 422 no log → stringify duplo → objeto cru
- **Pendências / TODO:** —
- **Próximos passos:** recarregar a homologação e falar com o LUX


## [2026-10-06 14:25] — LUX com base mocada só na homologação
- **Autor:** Cursor Grok 4.6
- **Objetivo:** O assistente do canto conversar com o usuário usando a base mocada, só em homologação.
- **Arquivos alterados:**
  - `app/servicos/lux_assistente.py` — modificado — roteia fila/financeiro/RH/vendas/TI/pedidos/processos para a base interna
  - `app/routers/homologacao.py` — modificado — aceita histórico de falas; segue 404 fora de homologação
  - `src/components/homologacao/LuxAssistenteDock.tsx` / `.css` — modificado — thread de conversa
  - `tests/test_lux_assistente.py` — criado
  - `instrucoes.md` / `docs/worklog.md` — modificado
- **Resumo das mudanças:** Follow-up curto (ex.: “e a ACME?”) reusa o último tema. Atalhos passam a incluir fila e financeiro.
- **Decisões e justificativas:** Reaproveita `responder_agente_interno`; o endpoint já exige `AMBIENTE=homologacao`.
- **Comandos executados:** `./scripts/deploy-hmg.sh all` → healthy; `python -m unittest tests.test_lux_assistente`
- **Erros e resoluções:** —
- **Pendências / TODO:** —
- **Próximos passos:** clicar no LUX e perguntar pela fila e depois “e a ACME?”


## [2026-10-06 14:12] — Abertura: agentes sem sobrepor o trilho
- **Autor:** Cursor Grok 4.6
- **Objetivo:** Corrigir sobreposição de “Ativando agentes” na abertura da homologação.
- **Arquivos alterados:**
  - `src/components/homologacao/AberturaLuxOverlay.tsx` — modificado — classe `agents-on` no trilho
  - `src/components/homologacao/AberturaLuxOverlay.css` — modificado — trilho sobe; avatares e texto ficam abaixo
- **Resumo das mudanças:** O bloco de agentes era `inset: 0` no centro, em cima de Dados/Agentes/Integrações. Agora o trilho vai a 36% e os avatares a 56%.
- **Decisões e justificativas:** Separação vertical em vez de só z-index.
- **Comandos executados:** `./scripts/deploy-hmg.sh frontend` → tsc+vite OK; hmg status 200
- **Erros e resoluções:** —
- **Pendências / TODO:** —
- **Próximos passos:** rever a abertura (pular e recarregar se já tiver visto)


## [2026-10-06 14:10] — Assistente LUX não encolhe ao clicar
- **Autor:** Cursor Grok 4.6
- **Objetivo:** Ao clicar no assistente da homologação, manter o mesmo tamanho.
- **Arquivos alterados:**
  - `src/components/homologacao/LuxAssistenteDock.tsx` — modificado — `from-intro` só na 1ª animação (estado React)
  - `src/components/homologacao/LuxAssistenteDock.css` — modificado — botão 104px também com o painel aberto
- **Resumo das mudanças:** O clique re-renderizava a classe `from-intro` (`scale(0.4)`). A classe não volta mais depois da entrada.
- **Decisões e justificativas:** Não mutar o DOM na mão; o React recoloca a classe se ela continuar no `className`.
- **Comandos executados:** `./scripts/deploy-hmg.sh frontend` → build tsc+vite OK; hmg `/api/status` 200
- **Erros e resoluções:** —
- **Pendências / TODO:** —
- **Próximos passos:** clicar no LUX no canto e conferir o tamanho


## [2026-10-05 20:45] — Assistente LUX Executive como modelo padrão
- **Autor:** Cursor Composer
- **Objetivo:** Substituir LUX Classic pelo LUX Executive no dock da homologação.
- **Arquivos alterados:**
  - `src/components/homologacao/LuxExecutiveBot.tsx` — criado — SVG terno escuro + visor executivo
  - `src/components/homologacao/LuxClassicBot.tsx` — removido
  - `src/components/homologacao/LuxAssistenteDock.tsx` + `.css` — modificado — referências e animações Executive
  - `app/routers/homologacao.py` — modificado — rótulo `LUX Executive`
- **Comandos executados:** `docker compose -f docker-compose.hmg.yml build/up frontend api` → OK
- **Próximos passos:** validar visual Executive no canto da tela (homologação).

## [2026-10-05 20:40] — Assistente LUX Classic como modelo único
- **Autor:** Cursor Composer
- **Objetivo:** Trocar globo do dock pelo robô LUX Classic, sem alternância de skins.
- **Arquivos alterados:**
  - `src/components/homologacao/LuxClassicBot.tsx` — criado — SVG do modelo clássico do protótipo
  - `src/components/homologacao/LuxAssistenteDock.tsx` + `.css` — modificado — usa só LUX Classic; animações bob/piscar/nod ao pensar
  - `app/routers/homologacao.py` — modificado — rótulo `LUX Classic`
- **Resumo das mudanças:** Removido globo simplificado; assistente fixo no visual Classic (antena dourada, visor roxo, corpo off-white). Sem botão de troca de skin.
- **Comandos executados:** `docker compose -f docker-compose.hmg.yml build/up frontend` → OK
- **Pendências / TODO:** —
- **Próximos passos:** validar visual no canto da tela após login na homologação.

## [2026-10-05 20:35] — Abertura animada + assistente LUX (somente homologação)
- **Autor:** Cursor Composer
- **Objetivo:** Exibir abertura LuxBrain após login e assistente LUX interativo apenas em https://luxbrain-hmg.luxtia.ia.br
- **Arquivos alterados:**
  - `src/lib/ambiente.ts` — criado — detecção build/runtime homologação + sessionStorage da abertura
  - `src/components/homologacao/AberturaLuxOverlay.tsx` + `.css` — criado — animação de abertura (marca, rail, agentes, saudação)
  - `src/components/homologacao/LuxAssistenteDock.tsx` + `.css` + `LuxBrandMark.tsx` — criado — globo LUX + chat com atalhos
  - `src/components/homologacao/ExperienciaHomologacao.tsx` — criado — orquestra abertura (1x/sessão) + dock persistente
  - `src/components/ProtectedRoute.tsx`, `src/pages/Login.tsx`, `src/pages/Dashboard.tsx` — modificado — integração e botão "Rever abertura"
  - `app/servicos/lux_assistente.py`, `app/routers/homologacao.py`, `app/main.py` — criado — POST `/api/homologacao/lux-assistente` com KPIs reais
  - `Dockerfile.frontend`, `docker-compose.hmg.yml` — modificado — `VITE_AMBIENTE=homologacao` no build do frontend hmg
- **Resumo das mudanças:** Após login na homologação, overlay de abertura (pular/Escape/modo rápido) → app real por baixo → dock LUX no canto com respostas contextualizadas ao dashboard. Produção não recebe flag de build nem endpoint ativo (404 fora de homologação).
- **Decisões e justificativas:** Dupla guarda — `VITE_AMBIENTE` no build hmg + confirmação `/api/status.ambiente`; abertura só 1x por sessão (`sessionStorage`); LUX usa telemetria real em vez de mock estático do HTML protótipo.
- **Comandos executados:** `docker compose -f docker-compose.hmg.yml build api frontend` → OK; `up -d api frontend` → healthy; teste `POST /api/homologacao/lux-assistente` → OK
- **Erros e resoluções:** ImportError `config` em homologacao.py → `obter_configuracoes()`; ValueError unpack série 7 dias em lux_assistente.py → corrigido tupla (dia, sol, resp).
- **Pendências / TODO:** Evoluir dock com skins múltiplas do protótipo e apontar visualmente para cards do dashboard (fase 2).
- **Próximos passos:** Usuário validar fluxo completo no navegador (login → abertura → clicar no globo LUX).

## [2026-10-05 17:35] — Fix: seed de agentes mock quebrava na homologação
- **Autor:** Cursor Composer
- **Objetivo:** Restaurar funcionamento dos agentes mockados em https://luxbrain-hmg.luxtia.ia.br
- **Arquivos alterados:**
  - `app/seed.py` — modificado — consolida duplicatas antes do loop; migra contratos por nome; prioriza conexão `ativo`; preserva Especialista em Custos
  - `app/routers/agentes.py` — modificado — Store homologação lista só agentes `ativo`; contratação copia `modo_mock`
  - `nginx/frontend.hmg.conf` — modificado — DNS dinâmico Docker no proxy `/api/`
  - `src/pages/AgenteChat.tsx` — modificado — slugs demo-advocacia/pedidos/vendas-varejo
- **Resumo das mudanças:** O seed falhava a cada boot (`ForeignKeyViolation` ao apagar RH duplicado), impedindo sincronizar webhooks `interno://demo-*`. Duplicata de catálogo removida; testes E2E RH/Advocacia OK via worker.
- **Comandos executados:** `docker compose -f docker-compose.hmg.yml build/up api worker frontend` → OK; seed manual → OK
- **Erros e resoluções:** log `[seed] falha no seed inicial: ForeignKeyViolation` — causa: consolidar depois de criar contratos na conexão errada + ordem `status` invertida.
- **Pendências / TODO:** —
- **Próximos passos:** usuário retestar Meus agentes → Abrir conversa → enviar *oi*

## [2026-10-05 16:55] — Agentes contratados mockados + toggle na homologação
- **Autor:** Cursor Composer
- **Objetivo:** Deixar só agentes mockados visíveis em Meus agentes, incluir Advocacia/Pedidos/Vendas Varejo, com botão para desativar mock.
- **Arquivos alterados:**
  - `app/servicos/agentes_demo.py` — 3 novos roteiros + catálogo estendido
  - `app/models/__init__.py`, `app/routers/agentes.py`, `app/schemas/agentes.py` — colunas `modo_mock`/`url_webhook_real` + PATCH `/modo-mock`
  - `app/seed.py` — publica só catálogo demo, despublica demais, consolida duplicatas
  - `src/pages/Administracao.tsx` / `.css` — selo e botão "Desativar/Ativar dados mockados"
  - `src/pages/AgenteChat.tsx` — perfis dos 3 agentes novos
  - `tests/test_agentes_demo.py` — testes advocacia e varejo
- **Resumo das mudanças:** 8 agentes mockados (5 anteriores + Advocacia, Pedidos, Vendas Varejo). Agentes com webhook Skyone foram despublicados de Meus agentes; webhook real fica salvo em `url_webhook_real` para restaurar pelo botão.
- **Comandos executados:** `docker compose -f docker-compose.hmg.yml build/up api worker frontend` → OK; seed despublicou 9 agentes reais
- **Pendências / TODO:** —
- **Próximos passos:** validar Admin → Publicar agentes → toggle mock em Advocacia
