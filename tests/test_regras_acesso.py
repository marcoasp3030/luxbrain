"""Testes das regras de liberação aplicadas no login."""

import json
import unittest
from datetime import datetime
from types import SimpleNamespace
from zoneinfo import ZoneInfo

from app.servicos.regras_acesso import motivo_bloqueio_login


class SessaoFake:
    def __init__(self, regras: dict):
        self.linha = SimpleNamespace(valor=json.dumps(regras))

    def get(self, _model, _key):
        return self.linha


class RegrasAcessoTest(unittest.TestCase):
    def usuario(self, *, papel: str = "Operacional", status: str = "Ativo"):
        return SimpleNamespace(papel=papel, status=status)

    def regras(self, **mudancas):
        base = {
            "bloquear_usuarios_inativos": True,
            "exigir_aprovacao_admin": True,
            "bloquear_acesso_fora_horario": True,
            "horario_inicio": "08:00",
            "horario_fim": "18:00",
            "dias_uteis_apenas": True,
            "mensagem_bloqueio": "Acesso bloqueado.",
        }
        base.update(mudancas)
        return SessaoFake(base)

    def momento(self, iso: str):
        return datetime.fromisoformat(iso).replace(tzinfo=ZoneInfo("America/Sao_Paulo"))

    def test_permite_operacional_em_dia_e_horario_validos(self):
        motivo = motivo_bloqueio_login(
            self.usuario(),
            self.regras(),
            self.momento("2026-08-04T10:00:00"),
        )
        self.assertIsNone(motivo)

    def test_bloqueia_fora_do_horario_com_mensagem_configurada(self):
        motivo = motivo_bloqueio_login(
            self.usuario(),
            self.regras(),
            self.momento("2026-08-04T19:00:00"),
        )
        self.assertEqual(motivo, "Acesso bloqueado.")

    def test_bloqueia_final_de_semana(self):
        motivo = motivo_bloqueio_login(
            self.usuario(),
            self.regras(bloquear_acesso_fora_horario=False),
            self.momento("2026-08-08T10:00:00"),
        )
        self.assertEqual(motivo, "Acesso bloqueado.")

    def test_admin_ignora_restricao_de_dia_e_horario(self):
        motivo = motivo_bloqueio_login(
            self.usuario(papel="Admin"),
            self.regras(),
            self.momento("2026-08-08T23:00:00"),
        )
        self.assertIsNone(motivo)

    def test_bloqueia_inativo_quando_regra_ativa(self):
        motivo = motivo_bloqueio_login(
            self.usuario(status="Inativo"),
            self.regras(),
            self.momento("2026-08-04T10:00:00"),
        )
        self.assertEqual(motivo, "Acesso bloqueado.")

    def test_permite_inativo_quando_regra_desativada(self):
        motivo = motivo_bloqueio_login(
            self.usuario(status="Inativo"),
            self.regras(
                bloquear_usuarios_inativos=False,
                bloquear_acesso_fora_horario=False,
                dias_uteis_apenas=False,
            ),
            self.momento("2026-08-04T10:00:00"),
        )
        self.assertIsNone(motivo)

    def test_suporta_jornada_que_cruza_meia_noite(self):
        sessao = self.regras(
            horario_inicio="22:00",
            horario_fim="06:00",
            dias_uteis_apenas=False,
        )
        self.assertIsNone(
            motivo_bloqueio_login(
                self.usuario(),
                sessao,
                self.momento("2026-08-04T23:00:00"),
            )
        )
        self.assertEqual(
            motivo_bloqueio_login(
                self.usuario(),
                sessao,
                self.momento("2026-08-04T12:00:00"),
            ),
            "Acesso bloqueado.",
        )


if __name__ == "__main__":
    unittest.main()
