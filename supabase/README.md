# Luxtia AI - Banco de Dados Supabase

## Como criar as tabelas

1. Acesse o [Supabase Dashboard](https://supabase.com/dashboard)
2. Selecione seu projeto
3. Vá em **SQL Editor** → **New query**
4. Cole o conteúdo do arquivo `schema.sql`
5. Clique em **Run** (ou Ctrl+Enter)

### Migrations (projetos existentes)

Execute as migrations em ordem:

1. `migrations/001_add_email_to_profiles.sql` — garante coluna de email em `profiles`
2. `migrations/002_get_admin_users_function.sql` — função para listar usuários na Administração
3. `migrations/003_admin_operacional_roles.sql` — roles Admin e Operacional
4. `migrations/004_products_and_categories.sql` — tabelas e RLS de categorias/produtos
5. `migrations/005_seed_fictitious_products.sql` — seed com dados fictícios para dashboard e chat

## Edge Function de chat (GPT)

O agente único do sistema usa a função:

- `supabase/functions/chat-agent/index.ts`

Ela recebe a mensagem do usuário, consulta os dados de `products/categories` e chama a API da OpenAI para responder com foco em:

- auditoria de preços e custos;
- detecção de prejuízos;
- análise de margem por categoria;
- preço de equilíbrio e metas de margem (10% e 15%).

### Deploy da função

1. Supabase CLI autenticado no projeto correto.
2. Executar:
   - `supabase functions deploy chat-agent`
3. Configurar secret obrigatório:
   - `GEMINI_API_KEY` (chave da API do Google Gemini)

**Como obter a chave do Gemini:**
1. Acesse: https://aistudio.google.com/app/apikey
2. Crie uma nova chave de API ou use uma existente
3. Configure no Supabase:
   ```bash
   supabase secrets set GEMINI_API_KEY=sua-chave-gemini-aqui
   ```

## Tabelas criadas

| Tabela | Descrição |
|--------|-----------|
| `profiles` | Perfis dos usuários (nome, email, role, status, avatar). Criada automaticamente ao cadastrar usuário. |
| `chat_messages` | Mensagens do chat com os agentes. |
| `categories` | Categorias de produtos monitoradas no dashboard. |
| `products` | Produtos com custo e preço para análise de margem/prejuízo. |

## Configuração de Auth

Em **Authentication** → **URL Configuration** → **Redirect URLs**, adicione:

- `http://localhost:5173/redefinir-senha` (desenvolvimento)
- `https://seu-dominio.com/redefinir-senha` (produção)

## Fluxo de dados

- **Login / Reset de senha**: usa `auth.users` (Supabase Auth)
- **Perfis**: `profiles` é preenchido automaticamente via trigger ao criar usuário
- **Chat**: mensagens salvas em `chat_messages` com RLS por usuário
- **Dashboard**: consulta `products` + `categories` e calcula KPIs de margem/prejuízo

## Segurança de chaves (obrigatório)

- Nunca colocar token de IA no frontend (`VITE_*`), pois fica público.
- Definir token de IA apenas em **Supabase Secrets** (backend/Edge Functions).
- Após qualquer exposição de chave em chat, issue ou commit, faça rotação imediata.

### Checklist de rotação de token

1. Revogar a chave exposta no provedor (OpenAI/Gemini).
2. Gerar nova chave.
3. Atualizar a secret no Supabase.
4. Testar `chat-agent` com a nova chave.
5. Verificar logs para confirmar ausência de erros 401/403.
