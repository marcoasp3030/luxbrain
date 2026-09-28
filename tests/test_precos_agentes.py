"""Regressão: trocar o nível deve atualizar catálogo e contratações existentes."""
import json
import os
import unittest
from decimal import Decimal
from types import SimpleNamespace
from uuid import uuid4

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.models import AgenteContratado, ConexaoAgente, ConfiguracaoSistema, Empresa
from app.routers.agentes import atualizar_conexao_agente, publicar_agente, listar_agentes_contratados
from app.schemas.agentes import AtualizarConexaoAgenteRequisicao, PublicarAgenteRequisicao


class PrecosAgentesTest(unittest.TestCase):
    def setUp(self):
        self.conexao = None
        if os.environ.get('PRECOS_TEST_POSTGRES') == '1':
            from app.database import engine
            self.conexao = engine.connect()
            self.transacao = self.conexao.begin()
            self.sessao = Session(self.conexao, join_transaction_mode='create_savepoint')
            self.admin = SimpleNamespace(empresa_id=self.sessao.scalar(select(Empresa.id)))
            self.assertIsNotNone(self.admin.empresa_id)
            config = self.sessao.get(ConfiguracaoSistema, 'precos')
            config.valor = json.dumps({'agente_assistente': 1200, 'agente_analista': 2400, 'agente_especialista': 3600})
            self.sessao.commit()
            return
        self.engine = create_engine('sqlite://')
        for model in (ConfiguracaoSistema, ConexaoAgente, AgenteContratado):
            model.__table__.create(self.engine)
        self.sessao = Session(self.engine)
        self.admin = SimpleNamespace(empresa_id=uuid4())
        self.sessao.add(ConfiguracaoSistema(chave='precos', valor=json.dumps({
            'agente_assistente': 1200, 'agente_analista': 2400, 'agente_especialista': 3600,
        })))
        self.sessao.commit()

    def tearDown(self):
        self.sessao.close()
        if self.conexao is not None:
            self.transacao.rollback()
            self.conexao.close()
        else:
            self.engine.dispose()

    def publicar(self, nivel):
        return publicar_agente(PublicarAgenteRequisicao(
            nome_agente='Especialista em Custos e Preços', url_webhook='interno://teste',
            nivel_comercial=nivel, preco_mensal=99,
        ), self.admin, self.sessao)

    def test_publicacao_usa_preco_do_financeiro_para_cada_nivel(self):
        for nivel, preco in [('Assistente', 1200), ('Analista', 2400), ('Especialista', 3600)]:
            with self.subTest(nivel=nivel):
                resposta = self.publicar(nivel)
                self.assertEqual(resposta['conexao']['preco_mensal'], preco)
                self.assertEqual(resposta['agente_contratado']['preco_mensal'], preco)

    def test_edicao_sincroniza_preco_no_catalogo_e_contratacoes(self):
        from uuid import UUID
        resposta = self.publicar('Assistente')
        agente_id = UUID(resposta['conexao']['id'])
        for nivel, preco in [('Especialista', 3600), ('Analista', 2400), ('Assistente', 1200)]:
            with self.subTest(nivel=nivel):
                atualizar_conexao_agente(agente_id, AtualizarConexaoAgenteRequisicao(
                    nome_agente='Especialista em Custos e Preços',
                    url_webhook='interno://teste', nivel_comercial=nivel,
                ), self.admin, self.sessao)
                self.sessao.expire_all()
                contratado = next(a for a in listar_agentes_contratados(self.admin, self.sessao) if a.agente_id == agente_id)
                self.assertEqual(contratado.nivel_comercial, nivel)
                self.assertEqual(contratado.preco_mensal, Decimal(preco))
                self.assertEqual(self.sessao.get(ConexaoAgente, agente_id).preco_mensal, Decimal(preco))


if __name__ == '__main__':
    unittest.main()
