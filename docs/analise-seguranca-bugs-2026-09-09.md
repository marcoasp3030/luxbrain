**Análise de segurança e bugs — Luxbrain — 09/09/2026**

Foram encontrados oito problemas no código disponível no workspace, incluindo alterações locais ainda não commitadas. Foram revisados autenticação, autorização administrativa, isolamento das conversas, recuperação de senha, uploads, downloads, fila do chat, proxy e frontend. A severidade abaixo é uma classificação de prioridade técnica, sem cálculo CVSS.

A análise não alterou código funcional, configurações ou dados de produção. Este relatório é o único arquivo acrescentado ao projeto. As reproduções usaram uma cópia temporária do código, containers descartáveis sem rede, sessões de banco simuladas e SQLite em memória. O teste do proxy enviou apenas cabeçalhos HTTP sem autenticação ao Nginx local; nenhum arquivo foi gravado.

**1. Alta — administrador de empresa pode assumir a conta da plataforma se pertencer ao mesmo tenant**

Referências: `app/routers/usuarios.py:121`, `app/routers/usuarios.py:130`, `app/routers/usuarios.py:178` e `app/dependencias.py`, função `exigir_admin_plataforma`.

A edição de usuários exige apenas papel Admin e pertencimento à mesma empresa. Ela permite redefinir a senha, trocar o e-mail e alterar o papel da conta configurada como administradora da plataforma. Essa conta recebe permissões globais pelo papel Admin e pelo e-mail configurado.

Reprodução: um Admin comum e uma conta principal fictícios foram colocados no mesmo tenant. A função real `atualizar_usuario` aceitou a troca da senha principal; a nova senha validou contra o hash resultante e a conta alvo passou na dependência de administrador da plataforma. Sessão de banco simulada, sem login em conta real.

Impacto: quem deveria administrar somente a empresa pode assumir a conta com acesso a todas as empresas, configurações e limpeza de armazenamento. A condição necessária é existir outro Admin na empresa da conta principal; não foi verificada a existência atual dessa conta secundária em produção. Não permite que qualquer Admin de outro tenant faça isso diretamente.

Correção recomendada: impedir que administradores comuns alterem qualquer atributo da conta principal e representar o privilégio de plataforma explicitamente, sem depender apenas de um e-mail editável.

**2. Alta — cabeçalho de IP controlável permite contornar limites por IP**

Referências: `app/servicos/rate_limit.py:52`, `nginx/frontend.conf:32`, `docker-compose.yml:52`.

`obter_ip_cliente` aceita o primeiro valor de `X-Forwarded-For` sem validar o remetente. O Nginx usa `$proxy_add_x_forwarded_for`, preservando o cabeçalho recebido, e a API está publicada em `0.0.0.0:8000` e IPv6, confirmado com `docker ps`.

Reprodução: uma requisição fictícia com conexão originada de localhost e cabeçalho com outro endereço fez a função selecionar o endereço informado no cabeçalho. Não foi executado ataque de força bruta nem teste de carga.

Impacto: variar o cabeçalho permite variar a chave dos limitadores por IP, afetando o limite global e os endpoints de autenticação. Os limites por e-mail continuam existindo. A publicação da porta foi confirmada no host; a acessibilidade a partir da internet depende de firewall e não foi testada externamente.

Correção recomendada: restringir a API à rede interna/localhost e derivar o IP somente de proxies confiáveis, tratando corretamente a cadeia Apache → Nginx → API. O proxy de borda deve eliminar valores fornecidos pelo cliente que não sejam confiáveis.

**3. Alta — outros links antigos de recuperação sobrevivem à redefinição da senha**

Referências: `app/routers/auth.py:307`, `app/routers/auth.py:378`, `app/routers/auth.py:403`.

Cada pedido de recuperação cria um token independente. Ao redefinir a senha, somente o token utilizado recebe `usado_em`; os demais tokens da mesma conta continuam válidos até expirar. As trocas de senha pelo perfil e pelo administrador também não revogam esses tokens.

Reprodução: foram simulados dois tokens válidos emitidos antes da troca. Após redefinir a senha com o primeiro, o segundo ainda permitiu substituí-la novamente, executando a função real com banco simulado.

Impacto: quem já possui outro link válido pode retomar a conta depois de o titular trocar a senha. Exige acesso prévio a um token; não significa que os tokens possam ser adivinhados.

Correção recomendada: revogar todos os tokens da conta em qualquer troca de senha e consumir o token de recuperação atomicamente. A leitura e a atualização atuais também não contêm uma condição atômica que garanta uso único sob concorrência; esse caso de corrida não foi reproduzido.

**4. Média — proxy impede uploads válidos acima de aproximadamente 1 MiB**

Referências: `nginx/frontend.conf:27`, `app/routers/chat.py:39`, `app/routers/chat.py:51`, `app/routers/auth.py:210`.

Não há `client_max_body_size` na configuração efetiva exibida por `nginx -T`. A API permite anexos de 20 MiB, áudios de 12 MiB e avatares de 2 MiB.

Reprodução no proxy local: `POST /api/chat/anexos` sem autenticação, com `Content-Length: 1048577` e sem enviar corpo, recebeu HTTP 413. O Nginx recusou o tamanho antes de encaminhar o upload à aplicação.

Impacto: arquivos aceitos pela interface/API falham quando enviados pelo caminho normal do frontend.

Correção recomendada: configurar o limite no proxy com folga para o multipart do maior upload permitido, mantendo os limites específicos na API e verificando também o proxy Apache.

**5. Média — nova tentativa de mensagem antiga pode falhar imediatamente**

Referências: `app/routers/chat.py:272`, `app/routers/chat.py:290`, `app/routers/chat.py:977`, `app/routers/chat.py:1264`.

O retry restaura `processando` e reinicia os controles do worker, mas mantém `criado_em`. A leitura do histórico chama `_liberar_mensagens_travadas`, que decide a expiração por essa data original, sem considerar quando a tentativa atual começou ou se há um worker ativo. Com os valores padrão, o limite calculado é 604 segundos.

Reprodução: a função real foi executada com SQLite em memória sobre mensagem criada uma hora antes, `tentativas=2`, status `processando` e `bloqueado_em` atual. Mesmo assim, ela mudou para `falhou` imediatamente.

Impacto: tentar novamente uma mensagem antiga pode falhar no próximo polling; mensagens legítimas em filas demoradas também podem ser afetadas.

Correção recomendada: registrar a data da tentativa atual e decidir abandono usando essa data e a atividade do worker, com atualização condicional que evite interferir em processamento ativo.

**6. Média — limite de download não protege contra consumo excessivo de memória**

Referências: `app/routers/chat.py:590`, `app/routers/chat.py:605`, `app/routers/chat.py:608` e `app/routers/chat.py:646`.

O download do arquivo retornado pelo agente usa `await client.get(url)` e só verifica o tamanho depois de receber o conteúdo inteiro. A resposta do webhook também é carregada integralmente antes de interpretar JSON/base64.

Reprodução: um transporte HTTP simulado entregou 22 blocos de 1 MiB. Todos foram lidos antes de a função rejeitar o arquivo por exceder 20 MiB. Nenhuma conexão externa foi feita.

Impacto: respostas grandes de um agente ou servidor de arquivos podem consumir memória muito acima do limite anunciado; simultaneidade agrava o risco de derrubar o worker. A hipótese depende do conteúdo retornado pela integração, não de upload direto de qualquer usuário.

Correção recomendada: ler respostas em streaming e interromper ao ultrapassar um teto de bytes, incluindo o corpo do webhook e o tratamento de base64.

**7. Média — senhas longas aceitas pelo sistema têm sufixo ignorado**

Referências: `app/seguranca.py:12`, `app/seguranca.py:16`, `app/schemas/auth.py:53`.

A aplicação aceita senhas de até 128 caracteres, mas usa bcrypt sem rejeitar truncamento.

Reprodução com a função real de hash/verificação: duas senhas distintas com os mesmos primeiros 72 bytes e sufixos diferentes validaram contra o mesmo hash. O limite é em bytes, portanto caracteres multibyte antecipam o problema.

Impacto: parte da senha escolhida pode não participar da autenticação; alterar somente o sufixo não muda a credencial efetiva.

Correção recomendada: adotar um esquema que preserve toda a senha, com migração compatível dos hashes existentes, ou rejeitar explicitamente entradas além do limite em bytes enquanto a migração não ocorrer.

**8. Média — limitador acumula chaves expiradas indefinidamente**

Referência: `app/servicos/rate_limit.py:28`.

O histórico remove timestamps somente quando a mesma chave volta a ser usada. Não remove chaves antigas do dicionário nem estabelece teto de cardinalidade.

Reprodução: após registrar 1.000 chaves, avançar o relógio simulado além da janela e registrar uma nova chave, todas as 1.001 entradas permaneceram no histórico.

Impacto: crescimento persistente de memória por IPs/e-mails distintos. O problema do cabeçalho forjável facilita gerar novas chaves. Não foi realizado teste de esgotamento de memória em produção.

Correção recomendada: expiração efetiva de entradas, limpeza periódica e limite de cardinalidade, ou armazenamento compartilhado com TTL e limites adequados.

**Validação e limites**

- Passaram 29 testes unitários existentes de regras de acesso, telemetria e chat, executados via `unittest` na cópia isolada. A falta de pytest não impede executar esses testes.
- A descoberta inicial completa foi interrompida porque os dois testes de trava/exclusão dependem de PostgreSQL e um deles espera um evento sem timeout quando a conexão não acontece. Eles não foram considerados aprovados nem executados contra produção.
- A verificação TypeScript passou: imagem local `node:20-alpine`, `tsc --noEmit -p tsconfig.json`, rede desabilitada e workspace somente leitura. Não equivale a testes de navegador ou build/deploy completo.
- Cinco reproduções de autenticação/limitação passaram com objetos fictícios; outras duas passaram com SQLite e transporte HTTP simulado; o problema de upload foi observado no Nginx local.
- Não houve auditoria de CVEs das dependências, teste externo de firewall, teste de carga ou validação completa da fila com múltiplos workers. O relatório não certifica ausência de outras falhas.
- As configurações globais já exigem administrador da plataforma para escrita, e as consultas examinadas de conversas filtram empresa e usuário. Suspeitas iniciais contrárias a essas proteções foram descartadas.

Prioridade sugerida: corrigir a proteção da conta principal, a confiança no IP e a revogação de tokens; depois alinhar uploads e corrigir retry, limites de download, hash de senhas e expiração do limitador.
