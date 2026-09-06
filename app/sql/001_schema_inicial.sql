-- =============================================================================
-- Luxbrain — Schema inicial (PostgreSQL)
-- Fuso: America/Sao_Paulo (TIMESTAMPTZ)
-- Executado automaticamente no primeiro start do container postgres.
-- =============================================================================

SET TIME ZONE 'America/Sao_Paulo';

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- -----------------------------------------------------------------------------
-- Empresas (tenant)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS empresas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'Ativa' CHECK (status IN ('Ativa', 'Inativa')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO empresas (nome, slug, status)
VALUES ('Luxbrain', 'luxbrain', 'Ativa')
ON CONFLICT (slug) DO NOTHING;

-- -----------------------------------------------------------------------------
-- Usuários (substitui auth.users + profiles do Supabase)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS usuarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE RESTRICT,
  email TEXT NOT NULL UNIQUE,
  senha_hash TEXT NOT NULL,
  nome_completo TEXT NOT NULL,
  papel TEXT NOT NULL DEFAULT 'Operacional'
    CHECK (papel IN ('Admin', 'Operacional')),
  status TEXT NOT NULL DEFAULT 'Ativo'
    CHECK (status IN ('Ativo', 'Inativo')),
  avatar_url TEXT,
  politica_hash_aceita TEXT,
  politica_aceita_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_usuarios_empresa_id ON usuarios (empresa_id);
CREATE INDEX IF NOT EXISTS idx_usuarios_email ON usuarios (email);
CREATE INDEX IF NOT EXISTS idx_usuarios_papel ON usuarios (papel);

-- -----------------------------------------------------------------------------
-- Tokens de redefinição de senha
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tokens_redefinicao_senha (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  expira_em TIMESTAMPTZ NOT NULL,
  usado_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tokens_redefinicao_usuario
  ON tokens_redefinicao_senha (usuario_id);

-- -----------------------------------------------------------------------------
-- Mensagens do chat
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS mensagens_chat (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE RESTRICT,
  usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  agente_id TEXT NOT NULL,
  texto TEXT NOT NULL,
  remetente TEXT NOT NULL CHECK (remetente IN ('usuario', 'agente')),
  status_processamento TEXT NOT NULL DEFAULT 'concluida'
    CHECK (status_processamento IN ('processando', 'concluida', 'falhou')),
  erro_processamento TEXT,
  tentativas INTEGER NOT NULL DEFAULT 0,
  processado_em TIMESTAMPTZ,
  mensagem_origem_id UUID REFERENCES mensagens_chat(id) ON DELETE CASCADE UNIQUE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mensagens_chat_empresa_id ON mensagens_chat (empresa_id);
CREATE INDEX IF NOT EXISTS idx_mensagens_chat_usuario_agente
  ON mensagens_chat (usuario_id, agente_id);
CREATE INDEX IF NOT EXISTS idx_mensagens_chat_criado
  ON mensagens_chat (criado_em);

-- -----------------------------------------------------------------------------
-- Catálogo de agentes (marketplace) — ex: agents_connection
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS conexoes_agentes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome_agente TEXT NOT NULL,
  url_webhook TEXT NOT NULL,
  descricao TEXT NOT NULL DEFAULT '',
  categoria TEXT NOT NULL DEFAULT 'Geral',
  nivel_comercial TEXT NOT NULL DEFAULT 'Assistente' CHECK (nivel_comercial IN ('Assistente', 'Analista', 'Especialista')),
  avatar_url TEXT,
  preco_mensal NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (preco_mensal >= 0),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- Agentes contratados pela empresa
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS agentes_contratados (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE RESTRICT,
  agente_id UUID NOT NULL REFERENCES conexoes_agentes(id) ON DELETE RESTRICT,
  nome_agente TEXT NOT NULL,
  url_webhook TEXT NOT NULL,
  descricao TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  preco_mensal NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (preco_mensal >= 0),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_agente_contratado_empresa_agente
  ON agentes_contratados (empresa_id, agente_id);
CREATE INDEX IF NOT EXISTS idx_agentes_contratados_empresa_id ON agentes_contratados (empresa_id);
CREATE INDEX IF NOT EXISTS idx_agentes_contratados_agente_id
  ON agentes_contratados (agente_id);

-- -----------------------------------------------------------------------------
-- Perguntas predefinidas por usuário e agente
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS perguntas_predefinidas_agente (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE RESTRICT,
  usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  agente_contratado_id UUID NOT NULL REFERENCES agentes_contratados(id) ON DELETE CASCADE,
  rotulo TEXT NOT NULL,
  pergunta TEXT NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (usuario_id, agente_contratado_id, rotulo)
);

CREATE INDEX IF NOT EXISTS idx_perguntas_predefinidas_empresa_id
  ON perguntas_predefinidas_agente (empresa_id);
CREATE INDEX IF NOT EXISTS idx_perguntas_predefinidas_usuario_agente
  ON perguntas_predefinidas_agente (usuario_id, agente_contratado_id, criado_em);

-- -----------------------------------------------------------------------------
-- Categorias e produtos (custos x preços)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS categorias (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL UNIQUE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS produtos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  categoria_id UUID REFERENCES categorias(id) ON DELETE RESTRICT,
  unidade TEXT NOT NULL DEFAULT 'un',
  custo NUMERIC(12, 2) NOT NULL CHECK (custo >= 0),
  preco NUMERIC(12, 2) NOT NULL CHECK (preco >= 0),
  status TEXT NOT NULL DEFAULT 'Ativo' CHECK (status IN ('Ativo', 'Inativo')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_produtos_categoria_id ON produtos (categoria_id);
CREATE INDEX IF NOT EXISTS idx_produtos_status ON produtos (status);

-- -----------------------------------------------------------------------------
-- Trigger updated_at genérico
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION atualizar_coluna_atualizado_em()
RETURNS TRIGGER AS $$
BEGIN
  NEW.atualizado_em = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_empresas_atualizado_em ON empresas;
CREATE TRIGGER trg_empresas_atualizado_em
  BEFORE UPDATE ON empresas
  FOR EACH ROW EXECUTE FUNCTION atualizar_coluna_atualizado_em();

DROP TRIGGER IF EXISTS trg_usuarios_atualizado_em ON usuarios;
CREATE TRIGGER trg_usuarios_atualizado_em
  BEFORE UPDATE ON usuarios
  FOR EACH ROW EXECUTE FUNCTION atualizar_coluna_atualizado_em();

DROP TRIGGER IF EXISTS trg_categorias_atualizado_em ON categorias;
CREATE TRIGGER trg_categorias_atualizado_em
  BEFORE UPDATE ON categorias
  FOR EACH ROW EXECUTE FUNCTION atualizar_coluna_atualizado_em();

DROP TRIGGER IF EXISTS trg_produtos_atualizado_em ON produtos;
CREATE TRIGGER trg_produtos_atualizado_em
  BEFORE UPDATE ON produtos
  FOR EACH ROW EXECUTE FUNCTION atualizar_coluna_atualizado_em();

DROP TRIGGER IF EXISTS trg_conexoes_agentes_atualizado_em ON conexoes_agentes;
CREATE TRIGGER trg_conexoes_agentes_atualizado_em
  BEFORE UPDATE ON conexoes_agentes
  FOR EACH ROW EXECUTE FUNCTION atualizar_coluna_atualizado_em();

DROP TRIGGER IF EXISTS trg_agentes_contratados_atualizado_em ON agentes_contratados;
CREATE TRIGGER trg_agentes_contratados_atualizado_em
  BEFORE UPDATE ON agentes_contratados
  FOR EACH ROW EXECUTE FUNCTION atualizar_coluna_atualizado_em();

-- Impede alteração de preço mensal após criação (mesmo comportamento da migration 018)
CREATE OR REPLACE FUNCTION impedir_atualizacao_preco_mensal()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.preco_mensal IS DISTINCT FROM OLD.preco_mensal THEN
    RAISE EXCEPTION 'preco_mensal não pode ser alterado após a criação';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_impedir_preco_conexoes_agentes ON conexoes_agentes;
CREATE TRIGGER trg_impedir_preco_conexoes_agentes
  BEFORE UPDATE ON conexoes_agentes
  FOR EACH ROW EXECUTE FUNCTION impedir_atualizacao_preco_mensal();

DROP TRIGGER IF EXISTS trg_impedir_preco_agentes_contratados ON agentes_contratados;
CREATE TRIGGER trg_impedir_preco_agentes_contratados
  BEFORE UPDATE ON agentes_contratados
  FOR EACH ROW EXECUTE FUNCTION impedir_atualizacao_preco_mensal();
