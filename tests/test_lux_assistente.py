"""Assistente LUX com base mocada (homologação)."""

import unittest
from unittest.mock import MagicMock
from uuid import uuid4

from app.servicos import lux_assistente as lux


class LuxAssistenteBaseTest(unittest.TestCase):
    def setUp(self) -> None:
        lux._TEMA_POR_USUARIO.clear()
        self.sessao = MagicMock()
        self.sessao.scalar.return_value = 0
        self.sessao.execute.return_value.all.return_value = []
        self.empresa = uuid4()
        self.usuario = uuid4()

    def _perguntar(self, texto: str, chave: str | None = None, historico=None) -> str:
        return lux.responder_lux_assistente(
            self.sessao,
            self.empresa,
            texto,
            "Marco Antonio",
            chave,
            historico,
            self.usuario,
        )

    def test_fila_usa_base_de_atendimento(self):
        texto = self._perguntar("Como está a fila de atendimento?")
        self.assertIn("T-1042", texto)
        self.assertNotIn("demo", texto.casefold())

    def test_followup_curto_mantem_tema(self):
        self._perguntar("Como está a fila de atendimento?")
        texto = self._perguntar("e a ACME?")
        self.assertIn("T-1042", texto)
        self.assertIn("ACME", texto)

    def test_financeiro(self):
        texto = self._perguntar("Como está a inadimplência?")
        self.assertIn("4,1%", texto)

    def test_oi_nao_cita_homologacao(self):
        texto = self._perguntar("oi")
        self.assertIn("Brain", texto)
        self.assertNotIn("Sou o **LUX**", texto)
        self.assertNotIn("homolog", texto.casefold())
        self.assertNotIn("token", texto.casefold())


if __name__ == "__main__":
    unittest.main()
