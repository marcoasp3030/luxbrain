"""Migração inicial da identidade multitenant."""

from sqlalchemy import text

from app.config import obter_configuracoes
from app.database import engine


def garantir_estrutura_multitenant() -> None:
    """Cria empresas e vincula usuários legados ao tenant padrão sem perder dados."""
    config = obter_configuracoes()
    nome = (config.empresa_padrao_nome or "Luxbrain").strip()
    slug = (config.empresa_padrao_slug or "luxbrain").strip().lower()

    with engine.begin() as conexao:
        conexao.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS empresas (
                  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                  nome TEXT NOT NULL,
                  slug TEXT NOT NULL UNIQUE,
                  status TEXT NOT NULL DEFAULT 'Ativa'
                    CHECK (status IN ('Ativa', 'Inativa')),
                  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
                """
            )
        )
        conexao.execute(
            text(
                """
                INSERT INTO empresas (nome, slug, status)
                VALUES (:nome, :slug, 'Ativa')
                ON CONFLICT (slug) DO UPDATE SET nome = EXCLUDED.nome
                """
            ),
            {"nome": nome, "slug": slug},
        )
        conexao.execute(text("ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS empresa_id UUID"))
        conexao.execute(
            text(
                """
                UPDATE usuarios
                SET empresa_id = (SELECT id FROM empresas WHERE slug = :slug)
                WHERE empresa_id IS NULL
                """
            ),
            {"slug": slug},
        )
        conexao.execute(text("ALTER TABLE usuarios ALTER COLUMN empresa_id SET NOT NULL"))
        conexao.execute(
            text(
                """
                DO $$
                BEGIN
                  IF NOT EXISTS (
                    SELECT 1
                    FROM pg_constraint
                    WHERE conname = 'fk_usuarios_empresa'
                  ) THEN
                    ALTER TABLE usuarios
                      ADD CONSTRAINT fk_usuarios_empresa
                      FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT;
                  END IF;
                END
                $$
                """
            )
        )
        conexao.execute(
            text("CREATE INDEX IF NOT EXISTS idx_usuarios_empresa_id ON usuarios (empresa_id)")
        )

        conexao.execute(text("ALTER TABLE agentes_contratados ADD COLUMN IF NOT EXISTS empresa_id UUID"))
        conexao.execute(
            text(
                """
                UPDATE agentes_contratados
                SET empresa_id = (SELECT id FROM empresas WHERE slug = :slug)
                WHERE empresa_id IS NULL
                """
            ),
            {"slug": slug},
        )
        conexao.execute(text("ALTER TABLE agentes_contratados ALTER COLUMN empresa_id SET NOT NULL"))

        conexao.execute(text("ALTER TABLE mensagens_chat ADD COLUMN IF NOT EXISTS empresa_id UUID"))
        conexao.execute(
            text(
                """
                UPDATE mensagens_chat m
                SET empresa_id = u.empresa_id
                FROM usuarios u
                WHERE m.usuario_id = u.id AND m.empresa_id IS NULL
                """
            )
        )
        conexao.execute(text("ALTER TABLE mensagens_chat ALTER COLUMN empresa_id SET NOT NULL"))

        conexao.execute(
            text("ALTER TABLE perguntas_predefinidas_agente ADD COLUMN IF NOT EXISTS empresa_id UUID")
        )
        conexao.execute(
            text(
                """
                UPDATE perguntas_predefinidas_agente p
                SET empresa_id = u.empresa_id
                FROM usuarios u
                WHERE p.usuario_id = u.id AND p.empresa_id IS NULL
                """
            )
        )
        conexao.execute(
            text("ALTER TABLE perguntas_predefinidas_agente ALTER COLUMN empresa_id SET NOT NULL")
        )

        # DDL estático, sem dado externo. Não usar f-string aqui: o scanner
        # trata text() interpolado como SQL injection, e estes nomes são fixos.
        for sql in (
            """
            DO $$
            BEGIN
              IF NOT EXISTS (
                SELECT 1 FROM pg_constraint WHERE conname = 'fk_agentes_contratados_empresa'
              ) THEN
                ALTER TABLE agentes_contratados
                  ADD CONSTRAINT fk_agentes_contratados_empresa
                  FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT;
              END IF;
            END
            $$
            """,
            """
            DO $$
            BEGIN
              IF NOT EXISTS (
                SELECT 1 FROM pg_constraint WHERE conname = 'fk_mensagens_chat_empresa'
              ) THEN
                ALTER TABLE mensagens_chat
                  ADD CONSTRAINT fk_mensagens_chat_empresa
                  FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT;
              END IF;
            END
            $$
            """,
            """
            DO $$
            BEGIN
              IF NOT EXISTS (
                SELECT 1 FROM pg_constraint WHERE conname = 'fk_perguntas_predefinidas_empresa'
              ) THEN
                ALTER TABLE perguntas_predefinidas_agente
                  ADD CONSTRAINT fk_perguntas_predefinidas_empresa
                  FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON DELETE RESTRICT;
              END IF;
            END
            $$
            """,
        ):
            conexao.execute(text(sql))

        conexao.execute(
            text(
                "CREATE INDEX IF NOT EXISTS idx_agentes_contratados_empresa_id "
                "ON agentes_contratados (empresa_id)"
            )
        )
        conexao.execute(
            text("CREATE INDEX IF NOT EXISTS idx_mensagens_chat_empresa_id ON mensagens_chat (empresa_id)")
        )
        conexao.execute(
            text(
                "CREATE INDEX IF NOT EXISTS idx_perguntas_predefinidas_empresa_id "
                "ON perguntas_predefinidas_agente (empresa_id)"
            )
        )
        conexao.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_agente_contratado_empresa_agente "
                "ON agentes_contratados (empresa_id, agente_id)"
            )
        )
