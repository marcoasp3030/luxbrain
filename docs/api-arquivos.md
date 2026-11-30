# API de armazenamento de arquivos — Luxbrain (HOMOLOGAÇÃO)

> **Ambiente:** tudo neste documento (URL, caminhos, configurações) se refere
> **exclusivamente à homologação** — `https://luxbrain-hmg.luxtia.ia.br`, stack
> Docker `luxbrain-hmg` em `/home/twadmin/luxbrain-hmg`. A funcionalidade não
> foi publicada em produção.

## 1. Objetivo

Permitir que sistemas externos, agentes de IA e integrações enviem arquivos ao
servidor por uma requisição HTTP `POST` autenticada e recebam de volta um
identificador e o caminho absoluto onde o arquivo foi gravado.

A API **só recebe e grava** arquivos. Não existe rota pública de leitura,
listagem ou download, e o diretório de armazenamento não é servido pela web.

## 2. Endpoint

| Item | Valor |
|---|---|
| URL-base (homologação) | `https://luxbrain-hmg.luxtia.ia.br` |
| Endpoint | `/api/files/upload` |
| Método | `POST` |
| Content-Type | `multipart/form-data` |
| Campo do arquivo | `file` (um arquivo por requisição) |
| Autenticação | `Authorization: Bearer <token da aba Token>` |
| Sucesso | `201 Created` |

## 3. Como gerar um token

1. Entre no Luxbrain de homologação como **administrador da plataforma**
   (mesma permissão das demais abas de Configurações).
2. Vá em **Configurações → Token** (`/configuracoes/token`).
3. Informe um nome/descrição (ex.: "Integração do agente financeiro") e clique
   em **Gerar token**.
4. Copie o valor exibido (botão **Copiar**). **Ele aparece uma única vez**: o
   Luxbrain guarda só o hash SHA-256 do token e não consegue mostrá-lo de novo.
   Se perder, revogue e gere outro.

A listagem mostra nome, início do token (`lbf_xxxxxxxx…`, só para
identificação), status (Ativo/Revogado), data de criação e último uso.

## 4. Como revogar um token

Em **Configurações → Token → Tokens cadastrados**, clique em **Revogar** na
linha do token e depois em **Confirmar**. A revogação vale imediatamente (a
próxima requisição com aquele token recebe `401`) e não pode ser desfeita.

## 5. Exemplos

Os valores `SEU_TOKEN_DE_ACESSO` abaixo são marcadores — nunca coloque um
token real em código versionado; use variável de ambiente ou cofre de segredos.

### cURL

```bash
curl -X POST "https://luxbrain-hmg.luxtia.ia.br/api/files/upload" \
  -H "Authorization: Bearer SEU_TOKEN_DE_ACESSO" \
  -F "file=@documento.pdf"
```

### PHP (cURL)

```php
<?php
$token = getenv('LUXBRAIN_FILES_TOKEN'); // nunca deixe o token fixo no código

$ch = curl_init('https://luxbrain-hmg.luxtia.ia.br/api/files/upload');
curl_setopt_array($ch, [
    CURLOPT_POST           => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER     => ['Authorization: Bearer ' . $token],
    CURLOPT_POSTFIELDS     => [
        'file' => new CURLFile('/caminho/local/documento.pdf', 'application/pdf', 'documento.pdf'),
    ],
]);
$corpo  = curl_exec($ch);
$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

$resposta = json_decode($corpo, true);
if ($status === 201) {
    echo $resposta['file']['id'] . ' => ' . $resposta['file']['storage_path'] . PHP_EOL;
} else {
    echo "Erro $status: " . ($resposta['detail'] ?? $corpo) . PHP_EOL;
}
```

### Python (httpx)

```python
import os, httpx

with open("documento.pdf", "rb") as f:
    r = httpx.post(
        "https://luxbrain-hmg.luxtia.ia.br/api/files/upload",
        headers={"Authorization": f"Bearer {os.environ['LUXBRAIN_FILES_TOKEN']}"},
        files={"file": ("documento.pdf", f)},
    )
r.raise_for_status()
print(r.json()["file"]["storage_path"])
```

## 6. Resposta de sucesso (`201 Created`)

```json
{
  "success": true,
  "message": "Arquivo armazenado com sucesso.",
  "file": {
    "id": "18a496b0-f847-4153-ace1-4cb4c466e7a6",
    "original_name": "documento.pdf",
    "stored_name": "18a496b0f8474153ace14cb4c466e7a6.pdf",
    "mime_type": "application/pdf",
    "size": 245760,
    "sha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
    "storage_path": "/app/data/luxbrain_files/a7bcd6df-2f1a-4b5d-9e35-907eab6f9d08/18a496b0f8474153ace14cb4c466e7a6.pdf",
    "host_path": "/home/twadmin/luxbrain-hmg/data/luxbrain_files/a7bcd6df-2f1a-4b5d-9e35-907eab6f9d08/18a496b0f8474153ace14cb4c466e7a6.pdf",
    "created_at": "2026-10-09T00:52:10.123456-03:00",
    "download_url": "https://luxbrain-hmg.luxtia.ia.br/api/files/18a496b0-f847-4153-ace1-4cb4c466e7a6/download?key=8gp4DHbe9Hg3Zr4z…"
  }
}
```

| Campo | Significado |
|---|---|
| `id` | Identificador estável do arquivo (UUID). Chave do registro em `arquivos_api`. |
| `original_name` | Nome enviado pelo cliente, **tratado** (sem diretórios/caracteres de controle). Só metadado. |
| `stored_name` | Nome físico interno (`<id sem hífens>.<extensão>`). Nunca derivado do nome enviado. |
| `mime_type` | Tipo identificado pelo **conteúdo real** do arquivo, não pelo header do cliente. |
| `size` | Tamanho em bytes. |
| `sha256` | Hash do conteúdo — permite conferir integridade. |
| `storage_path` | Caminho absoluto real do arquivo **como o processo da API o enxerga** (dentro do container). É o caminho que outros serviços do mesmo stack (API, worker) usam, pois todos montam `./data` em `/app/data`. |
| `host_path` | O mesmo arquivo visto **no sistema de arquivos do servidor** (fora do Docker). Preenchido porque `ARQUIVOS_DIRETORIO_HOST` está configurado na homologação; `null` se não estiver. |
| `created_at` | Data/hora do recebimento (fuso America/Sao_Paulo). |
| `download_url` | Link **permanente** (não expira) que abre o arquivo direto no navegador, sem token. PDF, imagens, TXT/CSV/JSON abrem na aba; DOC(X)/XLS(X) baixam com o nome original. Pode ser guardado e usado por anos (§6.1). |

> **Caminho absoluto ≠ URL.** `storage_path`/`host_path` servem para localizar
> o arquivo dentro do servidor e não são acessíveis pela internet. Para abrir
> pelo navegador (ou um agente baixar remotamente), use `download_url`.

### 6.1 Acessar o arquivo depois (link permanente)

`GET /api/files/{id}/download?key=…` — é a URL de `download_url`. Não usa
token e **não expira**: quem tem o link abre o arquivo, então trate o link
como segredo. Chave errada ou de outro arquivo → `403`.

- A chave (`key`) é aleatória por arquivo (256 bits) e fica no banco
  (`arquivos_api.chave_acesso`) — não é derivada de `JWT_SECRET` nem de
  outro segredo da aplicação, de propósito: trocar segredos não quebra
  links já distribuídos.
- **Revogar um link vazado:** trocar a chave daquele arquivo no banco
  (`UPDATE arquivos_api SET chave_acesso = '<nova>' WHERE id = '<id>'`); o
  link antigo para de funcionar e `GET /link` passa a devolver o novo.
  Ainda não há botão/endpoint para isso.

Para consultar o link de um arquivo de que só se guardou o `id`:

```bash
curl -H "Authorization: Bearer lbf_SEU_TOKEN" \
  https://luxbrain-hmg.luxtia.ia.br/api/files/<id>/link
# → {"id": "...", "download_url": "https://..."}
```

Exige o token da API de arquivos e só funciona para arquivos da mesma
empresa do token (outra empresa → `404`).

## 7. Erros

Os erros seguem o padrão do restante da API do Luxbrain: corpo JSON com
`detail`.

```json
{ "detail": "Token de acesso inválido ou revogado." }
```

| HTTP | Quando |
|---|---|
| `401 Unauthorized` | Token ausente, mal formatado, inexistente ou revogado. JWT de login da plataforma também cai aqui — não serve como token de arquivos. |
| `403 Forbidden` | Token sem o escopo `arquivos:upload` ou empresa do token inativa. |
| `411 Length Required` | Requisição sem `Content-Length` (curl, PHP e bibliotecas HTTP comuns enviam automaticamente). |
| `413 Content Too Large` | Arquivo acima de 20 MB (a API ou o Nginx recusam antes de gravar). |
| `415 Unsupported Media Type` | Corpo não é `multipart/form-data`, extensão não permitida, ou conteúdo que não corresponde à extensão (ex.: PNG renomeado para `.pdf`). |
| `422 Unprocessable Content` | Campo `file` ausente, arquivo vazio ou multipart malformado. |
| `429 Too Many Requests` | Limite de frequência excedido (ver §9). Respeite o header `Retry-After`. |
| `500 Internal Server Error` | Falha de gravação em disco ou no banco. Nada fica pela metade (ver §10). |

O token nunca é ecoado em mensagens de erro nem em logs.

## 8. Formatos permitidos e limites

| Extensão | Validação do conteúdo |
|---|---|
| `.pdf` | assinatura `%PDF` |
| `.png`, `.jpg`/`.jpeg`, `.webp` | assinatura binária da imagem |
| `.txt`, `.csv` | texto UTF-8 válido, sem bytes nulos e sem assinatura de binário conhecido |
| `.json` | UTF-8 e JSON sintaticamente válido |
| `.doc`, `.xls` | assinatura OLE2 (formato legado do Office) |
| `.docx`, `.xlsx` | ZIP com `[Content_Types].xml` e `word/document.xml` / `xl/workbook.xml` |

- **Limite por arquivo:** 20 MB (`ARQUIVOS_MAX_BYTES`).
- **Limite da requisição:** 20 MB + 64 KB de folga para o multipart (API) e
  `client_max_body_size 21m` (Nginx, só em `/api/files/`).
- **Um arquivo por requisição**.
- O `Content-Type` declarado pelo cliente para o arquivo é **ignorado**; vale
  a extensão do nome + o conteúdo real.

A lista é centralizada em `FORMATOS_SUPORTADOS`
([app/servicos/arquivos_api.py](../app/servicos/arquivos_api.py)). Para
**restringir**, use `ARQUIVOS_EXTENSOES_PERMITIDAS` (subconjunto). Para
**adicionar** um formato novo é preciso incluí-lo no código com um validador
de conteúdo — de propósito não é possível liberar uma extensão só por
configuração. Executáveis, scripts, HTML e SVG não são aceitos.

## 9. Segurança

- **Tokens exclusivos:** formato `lbf_` + 256 bits aleatórios (`secrets`).
  No banco fica só o SHA-256 (comparação com `hmac.compare_digest`). O token
  não é aceito em nenhuma outra rota da plataforma (testado) e não concede
  qualquer permissão administrativa. A autenticação fica em um componente
  próprio da rota, sem alterar a autenticação global.
- **Autenticação antes do corpo:** o token é validado antes de qualquer byte
  do arquivo ser lido ou gravado.
- **Gerenciamento** (criar/listar/revogar): só administrador da plataforma
  (`exigir_admin_plataforma`), como as demais abas de Configurações.
- **Limites de frequência** (em memória, por processo): 60 uploads/min por
  token; 20 falhas de autenticação a cada 5 min por IP; além do teto global da
  API (300 req/min por IP).
- **Nomes e caminhos:** o nome enviado nunca vira caminho físico. O arquivo é
  gravado como `<uuid>.<ext>` em `<base>/<empresa_id>/`, com verificação de que
  o destino resolvido está dentro do diretório autorizado.
- **Sem sobrescrita:** gravação com `O_CREAT | O_EXCL | O_NOFOLLOW` — se o
  nome já existir, falha em vez de substituir.
- **Sem execução:** arquivos com permissão `0640`, pastas `0750`. O diretório
  não é servido pelo Nginx (o container do frontend nem monta `./data`), e não
  há rota de download.
- **Auditoria:** stdout da API (`docker logs luxbrain-hmg-api | grep '\[arquivos\]'`)
  registra `token_criado`, `token_revogado`, `upload_ok`, `upload_recusado`,
  `upload_falhou`, `auth_recusada` — sempre com id do token, nunca o valor.
- **Limitação — antivírus:** não há antivírus/sandbox no servidor. A validação
  confere que o arquivo **é do formato declarado**, não que ele é inofensivo
  (um PDF ou DOCX válido pode conter conteúdo malicioso). Quem consumir os
  arquivos deve tratá-los como não confiáveis.

## 10. Armazenamento e rastreabilidade

- **Diretório (container):** `/app/data/luxbrain_files/<empresa_id>/`
- **Diretório (servidor):** `/home/twadmin/luxbrain-hmg/data/luxbrain_files/<empresa_id>/`
  (bind mount `./data:/app/data` do `docker-compose.hmg.yml`).
- Separado de `data/audios` e `data/anexos` (chat); a API de arquivos não lê,
  move nem apaga nada fora do próprio diretório.
- **Tabelas novas** (criadas no boot da API, idempotente; nenhuma tabela
  existente foi alterada):
  - `tokens_api_arquivos` — id, empresa, nome, prefixo visível, `token_hash`,
    escopo, status, criado por/em, revogado por/em, último uso.
  - `arquivos_api` — id, empresa, token usado (id), nome original, nome
    armazenado, caminho absoluto, MIME, tamanho, SHA-256, status, data.
- **Consistência:** se a gravação em disco falhar, o arquivo parcial é
  removido; se o registro no banco falhar depois da gravação, o arquivo é
  apagado (compensação) — não ficam arquivos órfãos nem registros sem arquivo.

## 11. Configurações ajustáveis (homologação)

| Variável | Padrão | Onde | Efeito |
|---|---|---|---|
| `ARQUIVOS_DIRETORIO` | `/app/data/luxbrain_files` | `.env` | Diretório base dentro do container. Mantenha dentro de `/app/data` para persistir no volume. |
| `ARQUIVOS_DIRETORIO_HOST` | *(vazio)* — na hmg: `/home/twadmin/luxbrain-hmg/data/luxbrain_files` | `docker-compose.hmg.yml` | Só informa `host_path` na resposta. |
| `ARQUIVOS_MAX_BYTES` | `20971520` (20 MB) | `.env` | Limite por arquivo. **Ao aumentar, ajuste também** `client_max_body_size` em `nginx/frontend.hmg.conf` (location `/api/files/`). |
| `ARQUIVOS_EXTENSOES_PERMITIDAS` | *(vazio = todas da §8)* | `.env` | Ex.: `pdf,png,jpg` para restringir. |

Depois de alterar: `scripts/deploy-hmg.sh api` (ou `frontend`, se mexeu no Nginx).

## 12. Testes

**Unitários** (sem banco/rede — container isolado com `--network none`):

```bash
cd /home/twadmin/luxbrain-hmg
docker run --rm --network none -e AMBIENTE=homologacao \
  -v "$PWD/app:/app/app:ro" -v "$PWD/tests:/app/tests:ro" \
  luxbrain-hmg-api python -m unittest tests.test_api_arquivos -v
```

**Ponta a ponta** contra a homologação (Apache → Nginx → API), com limpeza
automática dos dados de teste. O script recusa rodar fora da homologação:

```bash
/home/twadmin/luxbrain-hmg/scripts/testar-api-arquivos-hmg.sh
```

**Interface** (Playwright, API real de homologação). Exige JWTs de teste
emitidos por `app.seguranca.criar_token_acesso` dentro de `luxbrain-hmg-api`
(mesma função do login; ver a função `jwt()` em
`scripts/testar-api-arquivos-hmg.sh`):

```bash
docker run --rm --ipc=host \
  -e E2E_BASE_URL=https://luxbrain-hmg.luxtia.ia.br \
  -e E2E_JWT_PLATAFORMA="<jwt admin plataforma>" -e E2E_JWT_COLABORADOR="<jwt colaborador>" \
  -v "$PWD:/work" -w /work mcr.microsoft.com/playwright:v1.56.1-noble \
  npx playwright test tests/e2e/token-arquivos.spec.ts tests/e2e/configuracoes-rotas.spec.ts \
  --project=mobile-375 --project=tablet-1024 --output=/tmp/pw-results
# depois: remover os tokens de teste criados pela UI
docker exec luxbrain-hmg-postgres psql -U luxbrain_hmg -d luxbrain_hmg \
  -c "delete from tokens_api_arquivos where nome like 'teste-e2e-%'"
```
