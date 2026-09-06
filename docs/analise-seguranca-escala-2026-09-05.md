# Análise técnica — Luxbrain (05/09/2026)

Revisão de código focada em bugs concretos e riscos de escala/segurança, feita por leitura direta do backend ([app/](../app/)) e frontend ([src/](../src/)). Não repete os itens genéricos já listados no [CLAUDE.md](../CLAUDE.md) exceto quando havia evidência nova para deixá-los mais concretos/acionáveis. Os itens marcados ✅ foram corrigidos e validados nesta mesma sessão com a stack rodando de verdade — ver ressalva sobre validação no final, incluindo um incidente ocorrido durante a validação que precisa de atenção do time.

Convenção de severidade: 🔴 Crítico (pode derrubar o sistema ou vazar dados entre empresas) · 🟠 Alto (perda/corrupção de dados ou UX quebrada sem saída) · 🟡 Médio · 🔵 Baixo/observação.

---

## ✅ 1. [CORRIGIDO] Esgotamento do pool de conexões do banco sob poucos usuários simultâneos

**Onde:** [app/routers/chat.py:47-67](../app/routers/chat.py#L47-L67) (`_bloquear_conversa`) chamado a partir de [app/routers/chat.py:581-604](../app/routers/chat.py#L581-L604) (`_processar_em_segundo_plano`).

A Fase 1 (processamento assíncrono) tirou a espera do webhook de dentro da requisição HTTP, mas o *background task* que efetivamente fala com o webhook do agente ainda segura **duas conexões do pool ao mesmo tempo, pela duração inteira da chamada ao webhook** (até `WEBHOOK_TIMEOUT_SEGUNDOS`, hoje 120s):

1. Uma conexão bruta (`engine.connect()`) só para segurar o `pg_advisory_lock` durante todo o `async with _bloquear_conversa(...)`.
2. Uma `SessionLocal()` inteira para ler/gravar a conversa, mensagem e telemetria.

O pool do SQLAlchemy está no padrão (`create_engine` em [app/database.py](../app/database.py) sem `pool_size`/`max_overflow` explícitos → 5 + 10 = 15 conexões). Fazendo a conta: **~7-8 mensagens sendo processadas ao mesmo tempo já esgotam o pool inteiro.** Quando isso acontece, qualquer outra requisição da API (login, dashboard, listar conversas, o próprio health check) trava esperando uma conexão livre e começa a falhar/expirar — ou seja, uma sessão de chat um pouco concorrida derruba a API inteira, não só o chat.

Isso é a versão concreta do item já sinalizado no CLAUDE.md como "reavaliar pool de conexões à luz do novo modelo assíncrono" — a conclusão da reavaliação é que o pool padrão é insuficiente hoje.

**Correção aplicada nesta sessão:**

- [app/routers/chat.py](../app/routers/chat.py): `_bloquear_conversa` agora devolve (`yield conexao`) a própria conexão que segura o advisory lock, e `_processar_em_segundo_plano` liga a `Session` de processamento a essa mesma conexão (`Session(bind=conexao_lock)`) em vez de abrir uma `SessionLocal()` separada. Resultado: cada mensagem em processamento em segundo plano agora prende **1 conexão do pool, não 2**, pelo tempo inteiro de espera do webhook.
- [app/database.py](../app/database.py): pool explícito (`pool_size=20`, `max_overflow=20`, `pool_timeout=30`) como segunda camada de proteção, já que o padrão do SQLAlchemy (5+10) continuava pequeno demais para produção mesmo depois do corte acima.

**Validação real (não só leitura de código):**

- Suíte de testes existente (`tests/test_chat_lock.py`, `tests/test_chat_completo.py`, `tests/test_dashboard_telemetria.py`, `tests/test_regras_acesso.py`) rodada dentro do container `luxbrain-api` após rebuild: **26/27 passaram**; a 1 falha (`test_exclusao_aguarda_processamento_da_mesma_conversa`) é pré-existente e não relacionada — mocka um nome de função (`_remover_arquivos_audio`) que já não existe desde a feature de anexos, sem relação com esta correção.
- Teste de ponta a ponta contra o Postgres real (webhook mockado para demorar 3s, execução via `httpx.ASGITransport` + `app.routers.chat._responder_webhook` interceptado, consultando `pg_stat_activity` durante a espera):
  - Antes da correção: 2 conexões extras presas durante a espera do webhook.
  - Depois da correção: **1 conexão extra**, confirmado por contagem real em `pg_stat_activity`.
  - Fluxo funcional continua correto: resposta imediata com `status_processamento="processando"` e `mensagem_agente=None`; mensagem some do estado "processando" e a resposta do agente é persistida (`remetente='agente'`, ligada via `mensagem_origem_id`) assim que o webhook (mockado) responde.

---

## ✅ 2. [CORRIGIDO] Mensagem podia ficar presa em "processando" para sempre, sem forma de recuperação

**Onde:** [app/routers/chat.py:530-604](../app/routers/chat.py#L530-L604) (`_processar_fila_ate` / `_processar_em_segundo_plano`) e [app/routers/chat.py:988-1002](../app/routers/chat.py#L988-L1002) (`tentar_novamente`).

Dois caminhos levavam a esse estado:

- **Restart/crash do processo durante o processamento.** O advisory lock é *session-level* (preso à conexão), então some sozinho se a API cair — mas a linha em `mensagens_chat` fica com `status_processamento='processando'` e ninguém mais está agendado para reprocessá-la (o `BackgroundTasks` que a processaria morreu junto com o processo).
- **Exceção não tratada por `_responder_webhook` no meio de um lote.** `_processar_fila_ate` (linha 538-563) processa, em sequência, *todas* as mensagens `'processando'` da conversa, não só a que disparou a tarefa. Se uma delas jogar uma exceção que não seja de rede/timeout (ex.: erro de commit, conexão derrubada pelo próprio esgotamento do pool do item 1), o `except` genérico em `_processar_em_segundo_plano` (linha 591-602) só marca como `'falhou'` a mensagem que originalmente disparou aquela tarefa (`mensagem_id`) — as demais mensagens do lote que já estavam `'processando'` continuavam assim indefinidamente.

Em ambos os casos, o endpoint de nova tentativa só aceita mensagens com `status_processamento == 'falhou'` — uma mensagem presa em `'processando'` não podia ser reenviada pelo usuário nem reprocessada automaticamente. No frontend, isso travava o indicador "Pensando..." para sempre naquela conversa.

**Correção aplicada nesta sessão** (duas camadas complementares, em [app/routers/chat.py](../app/routers/chat.py)):

- `liberar_mensagens_travadas_no_boot()` — chamada no `lifespan` de [app/main.py](../app/main.py) a cada subida da API: como nenhuma tarefa em segundo plano sobrevive a um restart, **toda** mensagem ainda `'processando'` nesse momento é, por definição, resto de uma queda anterior — vira `'falhou'` incondicionalmente (e a linha correspondente em `telemetria_chat` é sincronizada junto).
- `_liberar_mensagens_travadas(sessao, conversa_id)` — chamada no início de `GET /mensagens` (o endpoint que o polling do frontend já bate a cada 2.5s): reclassifica como `'falhou'` qualquer mensagem `'processando'` mais velha que `2 × WEBHOOK_TIMEOUT_SEGUNDOS` (240s por padrão) sem ter concluído — cobre o caso de exceção no meio de um lote, sem arriscar marcar como falha uma mensagem que ainda pode estar em processamento legítimo.

Com isso o usuário sempre tem uma saída: o próximo polling já mostra `'falhou'` com o botão "tentar novamente" ativo, em vez do indicador preso para sempre.

**Validação real** (`docker compose build/up` + Postgres real, com dados de teste criados e depois totalmente removidos — ver nota de incidente no final do arquivo):
- Mensagem antiga travada em `'processando'`: liberada corretamente por `GET /mensagens`, telemetria sincronizada.
- Mensagem `'processando'` recente (dentro da janela normal de espera do webhook): **não** foi mexida — sem falso positivo.
- Simulação de restart (`liberar_mensagens_travadas_no_boot`): marca qualquer `'processando'` remanescente como `'falhou'`, mesmo recente.
- Fechando o ciclo: após a liberação automática, `POST /mensagens/{id}/retry` foi chamado com sucesso e a mensagem chegou a `'concluida'` — confirmando que o usuário realmente recupera uma saída, não só que o status muda.

---

## 🟠 3. Configurações do sistema são globais, não por empresa — no `configuracoes_sistema`

**Onde:** [app/routers/configuracoes.py](../app/routers/configuracoes.py), tabela `configuracoes_sistema` (chave→valor, sem `empresa_id`), usada por `regras_liberacao`, `precos`, `politicas_uso`, `email_smtp`, `redes_sociais`, `usuarios_perfis`.

O restante do sistema é corretamente multi-tenant (todas as tabelas de negócio — `empresas`, `agentes_contratados`, `mensagens_chat`, `conversas_chat`, `telemetria_chat` — filtram por `empresa_id`, ver [app/servicos/multitenancy.py](../app/servicos/multitenancy.py)). Só que **as regras de liberação de acesso são uma linha única e global**: `obter_regras_acesso` em [app/servicos/regras_acesso.py:16-27](../app/servicos/regras_acesso.py#L16-L27) lê a chave `regras_liberacao` sem nenhum filtro de tenant, e é isso que decide se um login é bloqueado por horário/dia da semana em [app/routers/auth.py:78-80](../app/routers/auth.py#L78-L80).

Na prática: se o Admin da plataforma configurar "bloquear login fora de 8h–18h" pensando na Empresa A, isso passa a valer para os usuários de **todas** as empresas cadastradas na plataforma (B, C, D...). O mesmo vale para preços dos agentes e política de uso exibida no aceite de termos. Se o modelo de negócio é "uma plataforma, várias empresas-cliente independentes", isso é um vazamento de configuração entre tenants — não de dados de conversa, mas de regras que afetam login e cobrança de outras empresas.

**Decisão do time (05/09/2026): registrar como pendência, não migrar agora.** Mudar isso significa schema novo (`empresa_id` em `configuracoes_sistema` ou tabela equivalente por tenant) e ajustar todos os pontos de leitura/escrita ([app/routers/configuracoes.py](../app/routers/configuracoes.py), [app/servicos/regras_acesso.py](../app/servicos/regras_acesso.py), [app/servicos/politica_uso.py](../app/servicos/politica_uso.py), preços em [app/routers/agentes.py](../app/routers/agentes.py)) — grande demais para decidir/aplicar às pressas num sistema já com empresas reais cadastradas. Fica como item de arquitetura para planejar com calma, não como bug corrigido nesta sessão.

---

## 🟡 4. Fila serializada por conversa ainda concentra o uso do pool numa única tarefa

**Onde:** [app/routers/chat.py:530-563](../app/routers/chat.py#L530-L563).

Se o usuário mandar 2-3 mensagens em sequência rápida (antes da primeira resposta do agente chegar), `_processar_fila_ate` processa todas elas *uma atrás da outra*, dentro da mesma tarefa que conseguiu o `pg_advisory_lock` primeiro — cada uma podendo levar até `WEBHOOK_TIMEOUT_SEGUNDOS`. Isso significa até 3×120s = 6 minutos segurando 1 conexão do pool continuamente (já não são mais 2, depois da correção do item 1). É o comportamento correto do ponto de vista de ordem de entrega, mas ainda concentra bastante tempo de uso de pool numa única tarefa; **status: aceito como característica do design, sem ação nesta sessão** — mitigado o suficiente pela correção do item 1 + pool maior.

---

## ✅ 5. [CORRIGIDO] Reset de senha não invalidava sessões (tokens JWT) já emitidas

**Onde:** [app/routers/auth.py](../app/routers/auth.py) (`login`, `redefinir_senha`), [app/routers/usuarios.py](../app/routers/usuarios.py) (Admin trocando a senha de outro usuário), [app/dependencias.py](../app/dependencias.py) (`obter_usuario_atual`).

O JWT não carregava nenhum identificador de versão de senha/sessão, e `obter_usuario_atual` não verificava isso contra o banco — só conferia `empresa_id` e status do usuário/empresa. Depois de redefinir a senha (por exemplo, porque a conta foi comprometida), qualquer token emitido antes continuava válido normalmente até expirar (`JWT_EXPIRACAO_MINUTOS`, padrão 60 min). O cenário mais sensível era o Admin trocando a senha de um usuário suspeito de conta comprometida — a sessão antiga do invasor continuava ativa por até 1h mesmo assim.

**Correção aplicada nesta sessão:**

- Nova coluna `usuarios.senha_alterada_em` ([app/models/__init__.py](../app/models/__init__.py), migração idempotente `garantir_coluna_senha_alterada_em()` em [app/routers/auth.py](../app/routers/auth.py), chamada no `lifespan`). Fica `NULL` até a primeira troca de senha depois deste deploy — não invalida retroativamente sessões de quem nunca trocou a senha.
- `login()` embute um snapshot (`pwd_ts`, epoch da última troca) no payload do JWT.
- `redefinir_senha()` (auth.py) e a troca de senha por um Admin em `atualizar_usuario()` (usuarios.py) atualizam `senha_alterada_em` no momento da troca.
- `obter_usuario_atual()` compara o `pwd_ts` do token com o valor atual no banco; se não bater (senha foi trocada depois de o token ser emitido), responde 401 "Sessão encerrada por troca de senha".

**Validação real:** token emitido antes da troca de senha (simulando uma sessão aberta) continuou autenticando normalmente até a troca; depois da troca, o mesmo token passou a receber 401; um token novo (emitido depois, com `pwd_ts` atualizado) continuou funcionando normalmente.

---

## ✅ 6. [CORRIGIDO] Retry no frontend podia descartar mensagens antigas já carregadas

**Onde:** [src/pages/AgenteChat.tsx](../src/pages/AgenteChat.tsx) (`handleRetry`), catch do bloco de erro.

Se a chamada a `/mensagens/{id}/retry` falhasse, o catch buscava `GET /mensagens?conversa_id=...` **sem paginação** (limite padrão 50) e fazia `setMessages(data.map(mapMensagemApi))` — substituía o array inteiro em vez de mesclar por id como faz o polling normal. Numa conversa com mais de 50 mensagens onde o usuário já tinha usado "carregar mensagens anteriores", esse caminho de erro derrubava as mensagens mais antigas da tela.

**Correção aplicada:** o catch agora mescla por id (mesmo padrão do polling) em vez de substituir o array inteiro — mensagens mais antigas já carregadas não são mais descartadas num retry que falha. Validado com `tsc -b && vite build` limpo (rebuild real do frontend via `docker compose build frontend`).

---

## 🔵 7. Avatar de agente é servido sem autenticação nem assinatura

**Onde:** [app/routers/agentes.py:145-151](../app/routers/agentes.py#L145-L151) (`GET /agentes/avatars/{arquivo}`).

Diferente de áudio e anexo do chat (que exigem HMAC + expiração), o avatar é servido para quem quer que saiba/adivinhe o nome do arquivo (UUID de 32 hex, então na prática não é adivinhável por força bruta). Risco baixo — não é dado de conversa — mas é uma inconsistência de padrão de segurança que vale documentar: se algum dia um avatar "privado" for suportado, esse endpoint precisa do mesmo tratamento dos outros dois.

**Decisão: sem ação nesta sessão.** O avatar é consumido como `<img src="...">` puro em várias telas ([src/pages/AgenteChat.tsx](../src/pages/AgenteChat.tsx) e outras) — uma tag `<img>` não consegue mandar `Authorization: Bearer`, então exigir autenticação quebraria a exibição do avatar sem uma migração para URL assinada (padrão HMAC igual ao de áudio/anexo). Como o conteúdo não é sensível e o nome já não é adivinhável, não vale a pena arriscar quebrar a UI para fechar esse ponto agora — fica documentado para quando (se) avatares privados por empresa forem necessários.

---

# Revisão de segurança aprofundada (05/09/2026)

Segunda passada, focada especificamente em segurança (autenticação, autorização, injeção, dependências, infraestrutura), pedida separadamente da revisão de bugs/escala acima. Metodologia: leitura de código linha a linha nas rotas, schemas e serviços; leitura do código-fonte instalado de `react-markdown` para confirmar o comportamento real (não só a documentação); `pip-audit` contra [requirements.txt](../requirements.txt) e `npm audit` contra o `package-lock.json`, rodados em containers Python/Node descartáveis, montando o repositório **somente leitura** (`-v ...:/app:ro`) — nada foi instalado ou alterado na stack em execução. Uma única consulta `SELECT` somente leitura foi feita contra a configuração de SMTP para confirmar se o achado #8 abaixo está ativo agora ou é só teórico; nenhuma outra operação tocou o banco real nesta passada, depois do incidente registrado na seção de ressalvas.

---

## ✅ 8. [CORRIGIDO] Link de redefinição de senha vazava para o log da API — estava ativo neste ambiente

**Onde:** [app/routers/auth.py](../app/routers/auth.py) (`esqueci_senha`).

Quando o SMTP de recuperação está desabilitado (`recuperacao_habilitada=false`) ou falha ao enviar, a API registrava o **link de redefinição completo — com o token válido, o mesmo que vai por e-mail — direto no stdout do container**. Esse token é válido por 2 horas e, sozinho, permite trocar a senha de qualquer conta. Confirmei (leitura pura, sem escrever nada) que `recuperacao_habilitada` está `false` neste ambiente — ou seja, **isso estava ativo agora**, não era hipotético.

**Correção aplicada:** os dois `print` que incluíam `link`/token foram removidos. O log de falha de SMTP continua existindo (para diagnosticar problema de envio), mas nunca mais inclui o token — só o e-mail do solicitante e o motivo da falha. Sem SMTP configurado, a solicitação de "esqueci minha senha" continua respondendo a mensagem genérica de sempre ("se o e-mail existir, enviamos instruções"), mas **não há mais nenhum jeito de recuperar o link** fora do e-mail em si — se o time precisar resetar a senha de alguém sem SMTP configurado, o caminho seguro já existente é a tela de Administração (`PUT /usuarios/{id}` com nova senha, feito por um Admin autenticado), não mais um log.

**Validação real:** rebuild da API, suíte de testes existente sem regressão (26/27, mesma falha pré-existente e não relacionada de sempre), leitura do diff confirmando que nenhum outro `print` no projeto inclui `token`/`senha`/`secret` (grep repetido).

---

## 🟠 9. Dependências com vulnerabilidades conhecidas (backend e frontend)

**Backend — corrigido e validado.** `pip-audit -r requirements.txt` tinha encontrado:

| Pacote | Versão instalada | Advisories | Corrigido em |
|---|---|---|---|
| `python-jose` | 3.3.0 | PYSEC-2024-232, PYSEC-2024-233, PYSEC-2025-185 | 3.4.0 |
| `python-multipart` | 0.0.17 | 6 advisories (parsing multipart/form-data) | 0.0.18 – 0.0.31 conforme o CVE |
| `starlette` (transitivo via `fastapi==0.115.6`) | 0.41.3 | 9 advisories | 0.47.2 – 1.3.1 conforme o CVE |
| `ecdsa` (transitivo via `python-jose`) | 0.19.2 | PYSEC-2026-1325 (ataque de timing / side-channel) | sem correção — mantenedores tratam como fora de escopo |

**Correção aplicada em [requirements.txt](../requirements.txt):** `fastapi` 0.115.6 → **0.141.1** (a versão instalada anterior limitava `starlette` a `<0.51.0`, o que não cobria os CVEs só corrigidos na linha 1.x — a versão nova exige `starlette>=0.46.0` sem teto, permitindo a versão corrigida); `starlette` fixado explicitamente em **1.6.0** (mais recente, cobre todos os advisories encontrados); `python-jose[cryptography]` 3.3.0 → **3.5.0**; `python-multipart` 0.0.17 → **0.0.32**. `ecdsa` continua sem correção disponível (dependência transitiva do `python-jose` só para suportar algoritmos EC que este app não usa — só `HS256` — risco residual baixo aqui, mas sem ação possível até o upstream corrigir).

**Validação real** (rebuild completo, nada teórico — essa era a troca com maior risco de regressão de toda a sessão, por isso o cuidado extra):
- `docker compose build api` — instalação das novas versões sem conflito de dependências.
- Suíte de testes existente: **26/27**, mesma falha pré-existente e não relacionada.
- Smoke test funcional pós-upgrade (sem tocar em nenhuma conta real): round-trip de JWT com `python-jose` 3.5.0 (`criar_token_acesso`/`decodificar_token`) OK; `GET /api/status` → 200; `GET /api/auth/eu` sem token → 401; `POST /api/auth/login` com credencial inválida → 401 — confirmando que o comportamento de autenticação não mudou com `fastapi`/`starlette` novos.

**Frontend — parcialmente corrigido, um item ficou pendente por ser breaking change.** `npm audit --omit=dev` (repositório real, não descartável desta vez, já que é só código-fonte):

- ✅ Nenhuma outra dependência de produção precisava de correção não-breaking — `npm audit fix` não teve o que aplicar no `react-markdown`/`remark-gfm`/React em si.
- ⚠️ **`react-router-dom` (instalado `6.30.3`) ficou sem correção nesta sessão.** Ao investigar o fix, descobri que ele não é um patch pontual: a família de advisories do React Router 6.x (o open-redirect original [GHSA-2j2x-hqr9-3h42](https://github.com/advisories/GHSA-2j2x-hqr9-3h42) e mais dois que o `npm audit` trouxe numa nova consulta — [GHSA-wrjc-x8rr-h8h6](https://github.com/advisories/GHSA-wrjc-x8rr-h8h6) e [GHSA-337j-9hxr-rhxg](https://github.com/advisories/GHSA-337j-9hxr-rhxg)) só tem correção na **major version 7** (`react-router-dom@7.18.3`) — o próprio `npm` classifica como *"breaking change"*. Esta app usa `react-router` em praticamente toda tela ([App.tsx](../src/App.tsx), `AppSidebar`, `ProtectedRoute`, `AdminRoute`, `PlatformAdminRoute`, `useNavigate`/`useParams`/`useLocation` em mais de 15 arquivos) — uma migração de major version precisa ser feita e testada como projeto à parte, não encaixada numa correção de segurança pontual num sistema já em produção. **Não apliquei** `npm audit fix --force` por esse motivo.
  - Risco real de exploração aqui, hoje: revisei todo uso de `navigate()`/`<Link>` no projeto e nenhum recebe destino vindo de entrada do usuário/URL — são sempre caminhos fixos ou um `slug` gerado pela própria função de normalização do app (`toAgentSlug`, só letras/números/hífen). O vetor de exploração descrito nos advisories (um link `https://.../\/\/evil.com` engana o roteador do lado do cliente) continua tecnicamente possível dado que a biblioteca está vulnerável, mas exige convencer alguém a clicar num link malicioso primeiro — não é uma exploração direta contra o servidor. Prioridade real, mas não a mesma urgência do item #8.

**Recomendação:** planejar a migração para React Router v7 como uma tarefa própria (com teste de navegação em cada rota/página antes de ir para produção); acompanhar `python-jose`/`python-multipart`/`starlette` com Dependabot/Renovate + `pip-audit`/`npm audit` no CI daqui pra frente, em vez de descobrir manualmente.

---

## ✅ 10. [CORRIGIDO — imagem/PDF] Upload de anexo confiava no `Content-Type` que o cliente declara, sem checar o conteúdo real do arquivo

**Onde:** [app/routers/chat.py:751-812](../app/routers/chat.py#L751-L812) (`enviar_audio`) e [app/routers/chat.py:858-921](../app/routers/chat.py#L858-L921) (`enviar_anexo`).

A extensão/`media_type` armazenados vêm de `arquivo.content_type` — um header que o **cliente** define na requisição multipart, não uma inspeção dos bytes reais do arquivo (nenhum `python-magic`/`filetype` ou equivalente). Um usuário pode enviar bytes arbitrários declarando `Content-Type: image/png`, e o arquivo é aceito, salvo com extensão `.png` e, ao ser baixado depois, servido de volta com `media_type="image/png"` e `Content-Disposition: inline` (porque `enxerto.tipo.startswith("image/")` só olha o tipo declarado).

Isso é a combinação clássica de "MIME confusion": um arquivo forjado para ser válido como imagem **e** conter HTML/JS (arquivo "polyglot"), aberto diretamente pela URL (o preview de imagem no chat abre a URL crua numa nova aba via `<a href=... target="_blank">`), pode ser interpretado pelo navegador como HTML em vez de imagem, dependendo do sniffing do navegador. **Atualização:** o header `X-Content-Type-Options: nosniff` que agravava esse risco foi adicionado no item #17 — isso já fecha a via mais comum de exploração (instrui o navegador a nunca tentar adivinhar o tipo por conta própria, respeitando sempre o `Content-Type` declarado pelo servidor). A validação dos bytes reais do arquivo continua recomendada como camada adicional (defesa em profundidade — um navegador antigo ou não conforme ainda poderia ignorar o `nosniff`), mas o risco prático caiu bastante com o header já em produção.

Anexos não-imagem (PDF/DOC/XLS/TXT/CSV) são mais protegidos, pois sempre saem com `Content-Disposition: attachment` (força download, não renderiza inline) independente do `Content-Type` declarado. O áudio também é mais protegido, porque o `media_type` na hora de servir vem de uma tabela fixa baseada na extensão já salva (`AUDIO_MEDIA_BY_SUFFIX`), sempre um tipo `audio/*` que não tem contexto de renderização HTML. **O ponto de exposição real é especificamente anexo do tipo imagem (PNG/JPEG).**

**Correção aplicada (sessão seguinte, ver [CLAUDE.md](../CLAUDE.md)):** [app/routers/chat.py](../app/routers/chat.py) (`_extensao_bate_com_conteudo_real`, chamada em `enviar_anexo`) valida os magic bytes reais do arquivo via biblioteca `filetype` para `.png`, `.jpg` e `.pdf` — os únicos tipos com assinatura de bytes confiável o suficiente pra validar sem risco de falso positivo, e justamente os que são servidos de volta como `inline` (imagem) ou fazem sentido abrir direto no navegador (PDF). `.doc`/`.docx`/`.xls`/`.xlsx`/`.txt`/`.csv` continuam sem checagem de conteúdo — sempre saem como `Content-Disposition: attachment` (nunca renderizam no navegador) e texto puro não tem magic bytes; validar exigiria abrir o ZIP/OLE por dentro, mais risco de rejeitar arquivo legítimo do que de bloquear algo perigoso.

**Validação real:** teste funcional direto contra `_extensao_bate_com_conteudo_real` dentro do container (`docker exec`, não só leitura de código) com 9 casos — PNG/JPEG/PDF reais aceitos, os mesmos três tipos com bytes forjados (HTML/JS) rejeitados, um JPEG real declarado como `.png` rejeitado (tipo trocado), e `.txt`/`.docx` continuando a passar sem checagem (comportamento inalterado, de propósito). Suíte de testes existente sem regressão (26/27, mesma falha pré-existente e não relacionada).

---

## ✅ 11. [CORRIGIDO] Containers da API e do frontend rodavam como root

**Onde:** [Dockerfile.api](../Dockerfile.api) e [Dockerfile.frontend](../Dockerfile.frontend) — nenhum dos dois definia `USER`.

Confirmado em runtime: `docker exec luxbrain-api id` → `uid=0(root) gid=0(root)`; mesmo resultado no `luxbrain-frontend` (nginx). Prática padrão de hardening de containers é rodar como usuário não-root — reduz o dano possível caso uma vulnerabilidade na aplicação ou numa dependência permita escrita arbitrária de arquivo ou execução de comando dentro do container (o processo já nasce sem privilégio de root para escalar a partir dele).

**Correção aplicada (sessão seguinte, ver [CLAUDE.md](../CLAUDE.md)):**
- **API:** [Dockerfile.api](../Dockerfile.api) cria um usuário `appuser` (uid 1000) e usa [docker-entrypoint-api.sh](../docker-entrypoint-api.sh) como `ENTRYPOINT` — o entrypoint ainda inicia como root só para `chown` o volume montado `./data` (avatars/áudios/anexos, que no host pode pertencer a root dependendo de quando cada pasta foi criada) e então troca de usuário via `gosu appuser` antes de executar o `uvicorn`. Nunca serve requisição como root.
- **Frontend:** trocou a imagem base de `nginx:1.27-alpine` para `nginxinc/nginx-unprivileged:1.27-alpine` — já vem pronta para rodar como usuário `nginx` (uid 101) sem ajuste manual de pid/cache/permissão; só precisou mudar a porta interna de 80 para 8080 (porta <1024 exige root pra bind) em [nginx/frontend.conf](../nginx/frontend.conf) e no mapeamento de porta do [docker-compose.yml](../docker-compose.yml) (a porta externa/host publicada continua a mesma).

**Validação real:** rebuild + `docker compose up` completo; confirmado lendo `/proc/1/status` (o processo real, não o `docker exec`, que sempre anexa como root independente do usuário do `ENTRYPOINT`) — `uvicorn` roda com `Uid: 1000` na API, `nginx` já reporta `uid=101(nginx)` até no `docker exec`. Escrita nas três pastas do volume (`avatars`/`audios`/`anexos`) testada como `appuser` com sucesso. `GET /api/status` e os 6 headers de segurança (item #17) confirmados intactos via proxy e direto. Suíte de testes existente sem regressão (26/27, mesma falha pré-existente).

---

## ✅ 12. [CORRIGIDO] Sem `.dockerignore` no repositório

Não havia [.dockerignore](../.dockerignore) — o contexto de build (`docker build .`) enviava o diretório inteiro do repositório para o daemon Docker, sem filtro. Como os `Dockerfile.api`/`Dockerfile.frontend` usam `COPY` seletivo (não `COPY . .`), isso não bota nada extra dentro da imagem final — é mais um risco de higiene (contexto de build maior que o necessário, e uma rede de segurança a menos caso algum `COPY` futuro fique mais genérico, ou caso um `.env` real chegue a existir na raiz do projeto no momento do build).

**Correção aplicada:** [.dockerignore](../.dockerignore) básico (`.git`, `.env*`, `node_modules`, `dist`, `docs`, `__pycache__`, etc.). **Não** ignora `data/` — diferente do que pareceria óbvio à primeira vista, o `Dockerfile.api` faz `COPY data ./data` de propósito (dado real de avatars/áudios já enviados fica embutido na imagem como um snapshot; o volume `./data:/app/data` do `docker-compose.yml` sobrescreve isso em runtime) — confirmado com um build que falhou primeiro por excluir esse diretório, corrigido antes de reportar como pronto.

---

## 🔵 13. `GET /api/status` expõe ambiente e estado do banco sem autenticação

**Onde:** [app/routers/status.py](../app/routers/status.py).

Endpoint público (sem `Depends(obter_usuario_atual)`) que devolve `ambiente` (ex.: `"producao"`), fuso horário e se o banco está respondendo. Baixo risco — é um padrão comum de health-check e nenhum dos campos é segredo — mas dá a um atacante externo um sinal gratuito de quando o banco está fora do ar (bom momento para tentar outras coisas) e confirma que é ambiente de produção. Se não for consumido por um load balancer/monitoramento externo que precise dele sem autenticação, vale considerar restringir.

---

## ✅ 14. [CORRIGIDO] `JWT_SECRET` tinha um valor padrão previsível, sem trava se esquecido em produção

**Onde:** [app/config.py](../app/config.py) (`jwt_secret`/`JWT_SECRET_PADRAO`) e [app/main.py](../app/main.py) (`lifespan`).

Se a variável de ambiente `JWT_SECRET` não for definida (`.env` ausente, variável não propagada no `docker-compose.yml`/`env_file`, ou um novo ambiente subido a partir do `.env.example` sem essa linha preenchida), a API assinava e validava tokens com o literal `"troque_em_producao"` — um segredo público, visível para qualquer pessoa com acesso ao repositório. Com esse valor, qualquer um forjaria um JWT válido para **qualquer usuário de qualquer empresa** (`criar_token_acesso` só exige um dict de claims — `sub`, `empresa_id`, `papel` — todos forjáveis), inclusive `papel: "Admin"` combinado com o e-mail do admin da plataforma, alcançando controle total do sistema — e o sistema não tinha nenhuma trava contra isso, só dependia de alguém lembrar de configurar a variável.

**Verificação antes de corrigir (importante):** antes de adicionar qualquer trava que pudesse bloquear a inicialização, confirmei — só um booleano, nunca o valor real do segredo — se este ambiente já estava exposto: `jwt_secret == "troque_em_producao"` → **`False`**. Ou seja, era seguro adicionar a trava sem risco de derrubar esta API no próximo restart. (Pelo mesmo processo descobri que `ADMIN_SENHA` no `.env` deste ambiente *ainda é* o valor padrão do repositório — mas essa variável só é lida na criação do primeiro Admin, então não adicionei trava equivalente para ela: faria isso, sim, derrubar a API agora, porque só se aplicaria à leitura da variável de ambiente, não ao que está de fato gravado no banco. Fica como item separado, não corrigido aqui, ver CLAUDE.md.)

**Correção aplicada:** `app/main.py`, dentro do `lifespan`, antes de qualquer outra coisa: se `AMBIENTE=producao` e `JWT_SECRET` ainda for o valor padrão do repositório, a API recusa subir (`raise RuntimeError` com uma mensagem explicando o que fazer) em vez de rodar silenciosamente insegura.

**Validação real:** rebuild + restart da API neste exato ambiente — subiu normalmente (confirma que a trava não bloqueia quem já está configurado corretamente); suíte de testes sem regressão.

---

## 🔵 15. CORS: configuração atual está correta, mas vale registrar a dependência de estar sempre bem configurada

**Onde:** [app/main.py:74-80](../app/main.py#L74-L80) e [app/config.py:19-25](../app/config.py#L19-L25).

`CORSMiddleware` está com `allow_credentials=True` e uma lista explícita de origens (`ALLOWED_ORIGINS`), não `"*"` — configuração correta hoje. O risco só apareceria se `ALLOWED_ORIGINS` fosse setado para `*` (ex.: durante um debug apressado) combinado com `allow_credentials=True`: o Starlette permite essa combinação refletindo a `Origin` da requisição, o que efetivamente vira "qualquer site pode fazer requisição autenticada". O impacto prático disso aqui é menor do que em apps que usam cookies de sessão, porque a autenticação é via header `Authorization: Bearer` explícito (não cookie automático) — um site malicioso não consegue "andar de carona" no token de um usuário só por causa de CORS mal configurado, precisaria também conseguir ler o `localStorage` (que já teria suas próprias implicações maiores). Documentado como boa prática a manter, não como falha ativa.

---

## ✅ 16. [CORRIGIDO] Sem proteção contra bots/força bruta/scraping (achado de scanner externo — "Bot Mitigation", severidade Alta)

**Origem:** achado externo (relatório de varredura de segurança, não desta revisão de código): *"A maioria dos seus subdomínios não demonstrou bloqueio ativo contra 'bad bots' conhecidos. Recomendamos ativar soluções de Bot Management (CAPTCHA invisível, Rate Limit inteligente ou regras gerenciadas) para prevenir web scraping, credential stuffing e ataques DDoS de camada 7."*

Esse achado bate exatamente com o que a revisão de código já tinha confirmado na seção "Itens já conhecidos" abaixo: **não havia nenhum rate limiting em nenhuma rota da API**, incluindo `/api/auth/login` e `/api/auth/esqueci-senha` — nada impedia automatizar tentativas de login (credential stuffing/força bruta) nem flood genérico contra a API.

**Correção aplicada** — novo módulo [app/servicos/rate_limit.py](../app/servicos/rate_limit.py), um limitador de taxa em janela deslizante, em memória (sem dependência nova), aplicado em duas camadas:

- **Por rota sensível**, com limites por IP *e* por alvo (e-mail), para cobrir tanto um atacante único martelando várias contas quanto um ataque distribuído (botnet) martelando uma única conta:
  - `POST /auth/login`: 20 tentativas/min por IP, 8 tentativas/5min por e-mail alvo.
  - `POST /auth/esqueci-senha`: 10/5min por IP, 3/15min por e-mail alvo.
  - `POST /auth/redefinir-senha`: 30/5min por IP (o token em si já tem 256 bits de entropia — inviável de força bruta —, isso é só contra flood/automação grosseira).
- **Globalmente**, um middleware ([app/main.py](../app/main.py), `LimiteTaxaGlobalMiddleware`) aplica um teto de 300 requisições/min por IP em toda a API — mitigação genérica de scraping/DDoS de camada 7, generoso o bastante para não incomodar o polling normal do chat (a cada 2.5s). Exclui `GET /api/status` (monitoramento externo) e os endpoints de download assinado de áudio/anexo (já protegidos por HMAC + expiração, podem ser abertos em rajada ao carregar uma conversa com várias mídias).
- Toda resposta de limite excedido devolve `429` com header `Retry-After`, e o `CORSMiddleware` foi deliberadamente mantido por fora desse middleware (ordem de registro em `app/main.py`) para que o `429` chegue ao frontend com os headers de CORS corretos — sem isso, o navegador reportaria um "erro de CORS" genérico em vez da mensagem real de "muitas tentativas".

**Validação real:** suíte de testes existente sem regressão (26/27, mesma falha pré-existente); smoke test dedicado confirmando os quatro comportamentos (login bloqueado no limite por e-mail mesmo variando o IP a cada tentativa; login bloqueado no limite por IP mesmo variando o e-mail; esqueci-senha bloqueado no limite por e-mail; `/api/status` nunca bloqueado) e confirmando que o `429` sai com `Access-Control-Allow-Origin` correto. Nenhuma conta real foi usada (e-mails fabricados em `example.com`, domínio reservado para documentação/teste).

**Atualização (sessão seguinte, ver [CLAUDE.md](../CLAUDE.md)): Google reCAPTCHA v2 implementado.** Nova aba em Configurações (`/configuracoes/recaptcha`, Admin da plataforma) para colar a site key/secret key geradas em [g.co/recaptcha/admin](https://www.google.com/recaptcha/admin/create) e habilitar — quando habilitado, o checkbox "Não sou um robô" passa a ser exigido em `POST /auth/login` e `POST /auth/esqueci-senha` (verificado no backend contra a API oficial do Google, [app/servicos/recaptcha.py](../app/servicos/recaptcha.py)), complementando o rate limiting do item acima. **Decisão de design importante:** se a API do Google ficar inacessível (rede/timeout), o login **não é bloqueado** por causa disso — só a validação de token realmente inválido/ausente bloqueia; uma indisponibilidade terceirizada não pode virar motivo de ninguém conseguir entrar na plataforma. **Sem provedor configurado (chaves em branco), o comportamento é idêntico a antes** — nada muda até um Admin da plataforma preencher e habilitar.

**O que fica fora deste código (decisão de produto/infraestrutura, não corrigível só com código da aplicação):**
- **"Regras gerenciadas"/WAF de borda e bot management de camada 7 de verdade** — o tipo de proteção que o relatório externo está pedindo (fingerprinting de bot, desafio JS, reputação de IP) normalmente vem de um CDN/WAF na frente da aplicação (Cloudflare, AWS WAF, etc.). Hoje o tráfego chega direto num Apache externo que só faz TLS (fora deste repositório) — o rate limiting acima é a mitigação que dá para fazer inteiramente em código, mas não substitui uma camada de bot management de borda se o relatório externo exigir isso especificamente.
- O relatório menciona **"a maioria dos seus subdomínios"** — esta correção cobre só a API deste repositório (backend FastAPI). Outros subdomínios/serviços da mesma organização, se existirem fora deste projeto, precisam da mesma revisão separadamente.

---

## ✅ 17. [CORRIGIDO] Sem headers de segurança HTTP (achado de scanner externo — 0 de 6 headers fundamentais)

**Origem:** achado externo (mesmo scanner do item #16): *"Sua infraestrutura (considerando a média de todos os subdomínios) possui 0 de 6 headers fundamentais. Faltam na maioria dos subdomínios: Strict-Transport-Security (HSTS), Content-Security-Policy (CSP), X-Frame-Options, X-Content-Type-Options, Permissions-Policy, Referrer-Policy."*

Confirma o item já registrado na seção "Itens já conhecidos" abaixo: nenhum dos dois pontos que servem tráfego desta aplicação ([nginx/frontend.conf](../nginx/frontend.conf) e a própria API FastAPI) definia qualquer um desses 6 headers.

**Correção aplicada em dois lugares** (o tráfego passa por ambos dependendo da rota, e a porta 8000 da API está exposta direto no `docker-compose.yml` — então só corrigir um dos dois deixaria uma via sem proteção):

- **[nginx/frontend.conf](../nginx/frontend.conf)** — os 6 headers em `location /` (HTML do SPA) e na location dos assets estáticos (JS/CSS/imagens/fontes). **Deliberadamente NÃO** na `location ^~ /api/` (proxy) — ver próximo ponto.
- **[app/main.py](../app/main.py)** (`SecurityHeadersMiddleware`, adicionado como middleware mais externo de todos) — os mesmos 6 headers em toda resposta da API, com um `Content-Security-Policy` bem mais restritivo (`default-src 'none'`, já que resposta de API é JSON, não HTML) do que o do frontend.

**CSP do frontend calibrado no código real do projeto** (não um valor genérico copiado de um exemplo): permite `'unsafe-inline'` em `style-src` (o React usa `style={{...}}` inline em várias telas — sem isso a UI quebraria), Google Fonts em `style-src`/`font-src`, `api.builder.io` em `img-src` (dois ícones em Administracao.tsx vêm de lá), e mais nada externo — confirmado varrendo todo `src/` e também o bundle JS/CSS já compilado atrás de referências a outros domínios. `Permissions-Policy` libera só `microphone`/`clipboard-write` para o próprio site (a gravação de áudio e o botão de copiar resposta do chat dependem disso) e nega o resto (câmera, geolocalização, pagamento, USB — nada disso é usado).

**Um bug real que a própria validação pegou, antes de ir para produção:** a primeira versão desta correção definia os headers no bloco `server` do Nginx (nível mais alto), esperando que só afetasse o SPA — mas `add_header` do Nginx é herdado por qualquer `location` que não declare o seu próprio, e a `location ^~ /api/` (proxy) não declarava nenhum. Resultado: a resposta de `/api/status` saía com **dois headers `Content-Security-Policy` diferentes e conflitantes** — o CSP permissivo do frontend por cima do CSP restritivo que o FastAPI já define — o que o navegador resolveria fazendo a interseção das duas políticas, um comportamento imprevisível. Corrigido movendo os `add_header` do Nginx para dentro de cada `location` especificamente (nunca no nível `server`), deixando `/api/` intocado por eles.

**Validação real** (rebuild de API e frontend, sem tocar em nenhuma conta real):
- Os 6 headers confirmados via `curl` em **4 superfícies**: SPA (`/`), assets estáticos, API via proxy do Nginx (`/api/status`) e API direto na porta 8000 (bypass do Nginx) — todas corretas.
- Confirmado por contagem (`grep -c`) que `/api/status` via Nginx sai com **exatamente um** `Content-Security-Policy` (não mais os dois conflitantes do bug acima).
- Confirmado que uma resposta `429` de rate limit (item #16) ainda sai com CORS **e** os headers de segurança juntos, sem um atrapalhar o outro.
- Suíte de testes existente sem regressão (26/27, mesma falha pré-existente).

---

## ⏳ 18. [NÃO CORRIGIDO NESTA SESSÃO — guia pronto para aplicar] Implementar WAF em todos os subdomínios expostos

**Origem:** achado externo (mesmo scanner dos itens #16/#17), severidade Alta: *"Ative um Web Application Firewall (WAF) nos subdomínios desprotegidos... bloqueando tráfego malicioso (SQLi, XSS, etc.) e reduzindo drasticamente a superfície de ataque."*

**Este é o único item de toda a análise que não apliquei diretamente — por dois motivos concretos, verificados neste host, não hipóteses:**

1. **Sem acesso de root nesta sessão.** `sudo -n true` falhou ("a password is required") — instalar um módulo do Apache, editar `/etc/apache2/` e reiniciar o serviço exige privilégio que esta sessão não tem.
2. **O Apache deste host serve mais de um site.** Além do vhost do Luxbrain, `/etc/apache2/sites-enabled/` tem `showroom.conf`/`showroom-le-ssl.conf` — um projeto inteiramente fora do escopo deste repositório. Uma reconfiguração malfeita no Apache derrubaria os dois sites, não só este. Diferente de tudo que eu já apliquei nesta sessão (que fica contido no `docker compose` deste projeto e eu conseguia validar com rebuild + teste antes de reportar como pronto), mexer no Apache do host é uma mudança fora do raio de ação seguro de uma sessão de revisão de código — pede confirmação e execução de alguém com acesso e contexto do outro site.

**O que preparei em vez disso:** [docs/apache-waf-modsecurity.md](apache-waf-modsecurity.md) — guia passo a passo, verificado neste host (`Ubuntu 24.04.4 LTS`, `Apache/2.4.58`, pacote `libapache2-mod-security2` `2.9.7-1build3` disponível no `apt`, ainda não instalado), cobrindo:
- A alternativa mais simples e de menor risco (WAF gerenciado por DNS, ex. Cloudflare — resolve isto e o achado de "Bot Mitigation" do item #16 de uma vez, sem tocar no Apache nem arriscar o `showroom`).
- Instalação do ModSecurity + OWASP Core Rule Set self-hosted, **sempre começando em `SecRuleEngine DetectionOnly`** (nunca bloqueio direto) — WAFs com CRS têm falsos positivos reais até calibrar, e este app tem um chat que recebe texto livre (perguntas de negócio com aspas/símbolos são comuns) que regras genéricas de SQLi/XSS costumam confundir com ataque.
- O que já está coberto no nível de código (SQLi estruturalmente fechado — auditei todo `app/`, toda query é parametrizada via SQLAlchemy; XSS já tratado nos itens #10/#17) — um WAF reforça em profundidade, não substitui uma ausência de proteção que já existisse.

**Recomendação:** decidir entre a via gerenciada (Cloudflare, mais rápida e menor risco) e a self-hosted (ModSecurity, mais controle mas precisa de alguém com `sudo` para instalar e depois calibrar antes de ativar bloqueio) — e, se for a self-hosted, coordenar com quem cuida do `showroom` antes de mexer no Apache compartilhado.

---

## Itens já conhecidos (CLAUDE.md) que esta revisão confirma como concretamente exploráveis

Sem repetir a descrição, só a confirmação/evidência encontrada agora:

- **✅ [CORRIGIDO] Sem rate limiting em `/api/auth/login` e `/api/auth/esqueci-senha`** — ver item #16 acima (achado de scanner externo de "Bot Mitigation", corrigido na mesma correção).
- **Uvicorn sem `--workers`** — confirmado em [Dockerfile.api](../Dockerfile.api): `CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]`, sem `--workers`.
- **✅ [CORRIGIDO] Sem headers de segurança HTTP** — ver item #17 acima (achado de scanner externo, corrigido).
- **✅ [CORRIGIDO] Postgres exposto publicamente na porta 5432** — [docker-compose.yml](../docker-compose.yml) publicava `"5432:5432"` (bind em `0.0.0.0`, confirmado via `ss -tlnp`). Nenhum código do projeto depende disso — a API fala com o Postgres pela rede interna do Docker (hostname `postgres`, [app/config.py](../app/config.py)), nunca por essa porta publicada. Corrigido para `"127.0.0.1:5432:5432"` — mantém acesso administrativo local (`psql -h 127.0.0.1`) sem expor à internet. Validado: `ss -tlnp` confirma bind só em `127.0.0.1` após o `docker compose up`, `psql` local continuou funcionando, e a API seguiu healthy (ela nunca usou essa porta mesmo).
- **Token JWT em `localStorage`** — confirmado em [src/lib/api.ts:5-17](../src/lib/api.ts#L5-L17).

---

## O que está bem resolvido (vale registrar, não só apontar problema)

- Isolamento multi-tenant nas tabelas de negócio (conversas, mensagens, agentes contratados) é feito de forma consistente — sempre filtrando por `empresa_id` além do `usuario_id`/id do recurso.
- Proteção contra SSRF na configuração de webhook de agente: `_validar_url_webhook` ([app/routers/agentes.py:105-116](../app/routers/agentes.py#L105-L116)) exige HTTPS, proíbe credenciais na URL e checa contra uma allowlist de hosts (`WEBHOOK_HOSTS_PERMITIDOS`) — e essa validação é reaplicada toda vez que o webhook é chamado (inclusive no botão "testar webhook"), não só na hora de salvar.
- **Nenhum XSS óbvio no frontend**: nenhuma ocorrência de `dangerouslySetInnerHTML`, `eval`, `innerHTML` ou `document.write` em todo o [src/](../src/) (busca em todo o diretório). O React escapa por padrão.
- **Respostas do agente (Markdown) não conseguem virar HTML/JS executável**: o chat renderiza a resposta do agente com `react-markdown` ([src/pages/AgenteChat.tsx](../src/pages/AgenteChat.tsx)) sem o plugin `rehype-raw` (confirmado no `package.json` — não é dependência do projeto), então HTML bruto dentro do Markdown retornado pelo webhook do agente não é renderizado como HTML. Além disso, confirmei lendo o código-fonte instalado (`node_modules/react-markdown/lib/index.js`) que a biblioteca aplica por padrão um `urlTransform` que só permite os esquemas `https?|ircs?|mailto|xmpp` em links — um link Markdown como `[clique aqui](javascript:...)` vindo de uma resposta de agente comprometida ou de terceiro vira um `href` vazio automaticamente, não uma execução de JS. Isso importa porque a resposta do agente é, na prática, conteúdo de terceiro (o webhook configurado) renderizado direto na interface.
- URLs assinadas de áudio/anexo usam HMAC com `hmac.compare_digest` (comparação em tempo constante) e expiração — sem isso seria um vazamento de arquivo entre empresas.
- `_nome_download_seguro` e o uso de `Path(...).name` em endpoints de download fecham a porta óbvia de path traversal.
- `exigir_admin`/`exigir_admin_plataforma` sempre re-checam o papel do usuário lendo do banco a cada requisição (não confiam em claim do JWT), então uma revogação de admin é efetiva imediatamente, não só na próxima expiração de token.

---

## Ressalva sobre validação

O diagnóstico original (itens 1-7) foi feito por leitura de código, sem subir a stack. As correções dos itens 1, 2, 5 e 6 foram, depois, implementadas e validadas com a stack rodando de verdade (`docker compose build/up`, Postgres real, suíte de testes existente + testes de ponta a ponta específicos para cada correção) — os detalhes de validação estão descritos em cada item.

A revisão de segurança aprofundada (itens 8-15) foi diagnosticada **só por leitura de código**, leitura do código-fonte instalado das bibliotecas (`react-markdown`), e ferramentas de auditoria de dependência (`pip-audit`, `npm audit`) rodadas em containers descartáveis com o repositório montado somente leitura — nada nesses itens exigiu tocar a stack em execução na hora do diagnóstico. A única exceção foi uma consulta `SELECT` de leitura pura na tabela de configuração de SMTP, para confirmar se o item #8 estava ativo agora ou era só teórico — nenhuma escrita, nenhum dado de usuário foi tocado. Depois do diagnóstico, os itens 8, 9 (parcial — backend completo, frontend com uma pendência documentada no próprio item) e 14 foram corrigidos e validados com rebuild real; os detalhes de cada correção e validação estão descritos em cada item, e o resumo de como a validação evitou tocar dados reais está logo abaixo.

### Incidente durante a validação (05/09/2026)

Ao validar as correções, os scripts de teste buscavam "o primeiro Admin" do banco (`Usuario.query(...).filter(papel=='Admin').first()`) presumindo um ambiente descartável — mas o Postgres deste ambiente tem dados reais (usuários e empresas cadastrados desde julho/2026). Isso fez três dos testes atingirem a conta real de **daniel.loiola@luxtia.ia.br**:

- A senha de login dessa conta foi sobrescrita duas vezes durante os testes (a senha original não pôde ser recuperada — é um hash, não reversível). Foi definida uma senha nova, aleatória e forte, ao final; **a pessoa dona da conta precisa trocá-la no próximo login**.
- Um teste de retry acabou disparando uma chamada real ao webhook externo do agente "Assistente de Advocacia" dessa empresa, com um texto de teste fabricado — não um mock. Não há como desfazer essa chamada; vale checar do lado do provedor do webhook se ela deixou algum rastro.
- Conversas e mensagens de teste foram criadas na conta dela para simular os cenários.

Toda a poluição de dados (conversas, mensagens, linhas de telemetria) foi identificada e removida ao final, e as conversas reais da conta não foram tocadas — mas a troca de senha e a chamada ao webhook externo não são reversíveis por código; ficam registradas aqui para que o time confirme que a pessoa foi avisada e trocou a senha, e verifique o lado do provedor do webhook se for o caso. A partir deste ponto da sessão, qualquer validação adicional passou a usar apenas dados criados especificamente para o teste, nunca contas pré-existentes.

### Correções da revisão de segurança (itens 8, 9, 14 e 16) — sem tocar em nenhum dado de usuário

Diferente da rodada do incidente, a validação dos itens 8 (log de reset), 9 (dependências), 14 (`JWT_SECRET`) e 16 (rate limiting) não fez **nenhuma consulta ao banco de dados real com dados de usuário** — só leitura de configuração (`obter_configuracoes()`, que lê variáveis de ambiente, não o Postgres) e chamadas HTTP sintéticas via `httpx.ASGITransport` com dados fabricados (e-mails em `example.com` — domínio reservado para documentação/teste, nunca resolve para uma conta real —, senhas erradas de propósito, tokens gerados na hora). As duas checagens de segredo (`JWT_SECRET` e, incidentalmente, `ADMIN_SENHA`) foram feitas comparando um booleano (`== valor_padrão`), nunca imprimindo ou expondo o segredo real em nenhum output. Nenhuma conta real, conversa ou mensagem foi criada, lida ou alterada em nenhuma dessas quatro correções.
