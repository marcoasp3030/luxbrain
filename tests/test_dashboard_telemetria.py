"""Testes da telemetria independente e das agregacoes do Dashboard."""

import unittest
from datetime import datetime
from types import SimpleNamespace
from unittest.mock import MagicMock
from uuid import uuid4

from app.models import TelemetriaChat
from app.routers.dashboard import _serie_periodo, _uso_por_agente
from app.schemas.dashboard import DashboardKpisResposta
from app.servicos.telemetria_chat import finalizar_solicitacao, registrar_solicitacao


class TelemetriaEstruturaTest(unittest.TestCase):
    def test_nao_armazena_conteudo_e_nao_depende_da_conversa(self):
        colunas = TelemetriaChat.__table__.columns
        self.assertNotIn("texto", colunas)
        self.assertNotIn("audio_url", colunas)
        self.assertEqual(len(colunas["conversa_id"].foreign_keys), 0)
        self.assertEqual(len(colunas["mensagem_id"].foreign_keys), 0)

    def test_registra_metadados_sem_conteudo(self):
        agora = datetime.now().astimezone()
        sessao = MagicMock()
        usuario = SimpleNamespace(id=uuid4(), empresa_id=uuid4())
        agente = SimpleNamespace(id=uuid4(), nome_agente="Agente Comercial")
        conversa = SimpleNamespace(id=uuid4())
        mensagem = SimpleNamespace(id=uuid4(), tentativas=1, criado_em=agora, texto="segredo")

        registro = registrar_solicitacao(
            sessao, conversa, agente, usuario, mensagem, "text"
        )

        self.assertEqual(registro.empresa_id, usuario.empresa_id)
        self.assertEqual(registro.agente_contratado_id, agente.id)
        self.assertEqual(registro.agente_nome, "Agente Comercial")
        self.assertEqual(registro.status_processamento, "processando")
        self.assertFalse(hasattr(registro, "texto"))
        sessao.add.assert_called_once_with(registro)

    def test_finaliza_com_status_e_duracao_real(self):
        registro = SimpleNamespace(
            status_processamento="processando",
            tentativas=1,
            duracao_ms=None,
            processado_em=None,
        )
        sessao = MagicMock()
        sessao.scalar.return_value = registro
        mensagem = SimpleNamespace(id=uuid4(), tentativas=2)
        contexto = SimpleNamespace(id=uuid4())

        finalizar_solicitacao(
            sessao,
            contexto,
            SimpleNamespace(id=uuid4()),
            SimpleNamespace(id=uuid4()),
            mensagem,
            concluida=False,
            duracao_ms=1530,
        )

        self.assertEqual(registro.status_processamento, "falhou")
        self.assertEqual(registro.tentativas, 2)
        self.assertEqual(registro.duracao_ms, 1530)
        self.assertIsNotNone(registro.processado_em)


class ResultadoFake:
    def __init__(self, rows):
        self._rows = rows

    def all(self):
        return self._rows


class DashboardAgregacaoTest(unittest.TestCase):
    def test_serie_de_30_dias_usa_uma_unica_consulta(self):
        inicio = datetime(2026, 7, 25).astimezone()
        sessao = MagicMock()
        sessao.execute.return_value = ResultadoFake([
            SimpleNamespace(
                dia=datetime(2026, 7, 25),
                solicitacoes=4,
                respostas=3,
            )
        ])

        serie = _serie_periodo(sessao, uuid4(), inicio, 30)

        self.assertEqual(len(serie), 30)
        self.assertEqual(serie[0].mensagens_usuario, 4)
        self.assertEqual(serie[0].mensagens_agente, 3)
        self.assertEqual(sum(item.mensagens_usuario for item in serie[1:]), 0)
        sessao.execute.assert_called_once()
        self.assertIn("telemetria_chat", str(sessao.execute.call_args.args[0]))

    def test_top_cinco_inclui_outros_e_fecha_cem_porcento(self):
        sessao = MagicMock()
        rows = [
            SimpleNamespace(agente_contratado_id=uuid4(), agente_nome=f"Agente {i}", total=total)
            for i, total in enumerate([40, 25, 15, 10, 5, 5], start=1)
        ]
        sessao.execute.return_value = ResultadoFake(rows)

        uso = _uso_por_agente(sessao, uuid4(), datetime.now().astimezone())

        self.assertEqual(len(uso), 5)
        self.assertEqual(uso[-1].nome, "Outros")
        self.assertEqual(uso[-1].total_mensagens, 10)
        self.assertAlmostEqual(sum(item.percentual for item in uso), 100.0, places=1)

    def test_sem_uso_retorna_lista_vazia(self):
        sessao = MagicMock()
        sessao.execute.return_value = ResultadoFake([])
        self.assertEqual(
            _uso_por_agente(sessao, uuid4(), datetime.now().astimezone()),
            [],
        )

    def test_contrato_nao_expoe_variacoes_historicas_irrecuperaveis(self):
        campos = DashboardKpisResposta.model_fields
        self.assertNotIn("variacao_investimento", campos)
        self.assertNotIn("variacao_agentes_ativos", campos)
        self.assertIn("tempo_medio_resposta_ms", campos)


if __name__ == "__main__":
    unittest.main()
