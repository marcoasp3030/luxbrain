-- Configurações do sistema (Admin) — Políticas, perfis e regras
SET TIME ZONE 'America/Sao_Paulo';

CREATE TABLE IF NOT EXISTS configuracoes_sistema (
  chave TEXT PRIMARY KEY,
  valor TEXT NOT NULL DEFAULT '',
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
