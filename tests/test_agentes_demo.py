"""Respostas dos agentes internos da homologação."""

import unittest

from app.servicos.agentes_demo import responder_agente_interno

_PROIBIDO = (
    "demo",
    "demonstração",
    "demonstracao",
    "mocado",
    "simulad",
    "fictíc",
    "fictic",
    "homologação",
    "homologacao",
    "token",
)


def _sem_marca_interna(texto: str) -> None:
    baixo = texto.casefold()
    for termo in _PROIBIDO:
        if termo in baixo:
            raise AssertionError(f"resposta ainda cita {termo!r}: {texto[:180]}")


class AgentesInternosTest(unittest.TestCase):
    def test_atendimento_sla(self):
        texto = responder_agente_interno(
            "interno://demo-atendimento", {"message": "Como está o SLA deste mês?"}
        )
        self.assertIn("92,4%", texto)
        self.assertIn("ACME", texto)
        _sem_marca_interna(texto)

    def test_financeiro_inadimplencia(self):
        texto = responder_agente_interno(
            "interno://demo-financeiro", {"prompt": "inadimplência da carteira"}
        )
        self.assertIn("4,1%", texto)
        self.assertIn("Gama", texto)
        _sem_marca_interna(texto)

    def test_slug_desconhecido_nao_expoe_mecanismo(self):
        texto = responder_agente_interno("interno://teste", {"message": "ping"})
        self.assertNotIn("interno://", texto)
        _sem_marca_interna(texto)

    def test_custos_prejuizo(self):
        texto = responder_agente_interno("interno://chat-agente-custos", {"message": "prejuízo"})
        self.assertIn("Café 500g", texto)
        _sem_marca_interna(texto)

    def test_advocacia_oi(self):
        texto = responder_agente_interno(
            "interno://demo-advocacia",
            {"message": "oi", "user_name": "Paulo"},
        )
        self.assertIn("Advocacia", texto)
        self.assertIn("Paulo", texto)
        _sem_marca_interna(texto)

    def test_vendas_varejo_catalogo(self):
        texto = responder_agente_interno(
            "interno://demo-vendas-varejo",
            {"message": "catálogo", "user_name": "Ana"},
        )
        self.assertIn("Kit churrasco", texto)
        _sem_marca_interna(texto)


if __name__ == "__main__":
    unittest.main()
