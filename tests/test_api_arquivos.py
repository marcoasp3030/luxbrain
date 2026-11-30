"""API de arquivos: tokens, validação de formato, gravação em disco e autenticação.

Unitários (sem banco/rede). O fluxo ponta a ponta contra a stack de
homologação está em scripts/testar-api-arquivos-hmg.sh.
Rodar: docker compose ... run --rm --no-deps -v "$PWD/tests:/app/tests:ro" api python -m unittest tests.test_api_arquivos
"""

import base64
import io
import os
import tempfile
import unittest
import uuid
import zipfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from fastapi import HTTPException

from app.routers import arquivos_api as rota
from app.servicos import arquivos_api as svc

PNG_1X1 = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk"
    "+A8AAQUBAScY42YAAAAASUVORK5CYII="
)
PDF_MINIMO = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"
JPG_CABECALHO = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01" + b"\x00" * 32
WEBP_CABECALHO = b"RIFF\x24\x00\x00\x00WEBPVP8 " + b"\x00" * 32
OLE_CABECALHO = bytes.fromhex("D0CF11E0A1B11AE1") + b"\x00" * 64


def _ooxml(parte: str) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as arquivo_zip:
        arquivo_zip.writestr("[Content_Types].xml", "<Types/>")
        arquivo_zip.writestr(parte, "<x/>")
    return buffer.getvalue()


def _config(**sobrescritas):
    base = dict(
        arquivos_diretorio="/app/data/luxbrain_files",
        arquivos_diretorio_host="",
        arquivos_max_bytes=20 * 1024 * 1024,
        arquivos_extensoes_permitidas="",
    )
    base.update(sobrescritas)
    return SimpleNamespace(**base)


class TokenTest(unittest.TestCase):
    def test_token_e_imprevisivel_e_com_prefixo(self):
        tokens = {svc.gerar_token() for _ in range(200)}
        self.assertEqual(len(tokens), 200)
        for token in tokens:
            self.assertTrue(token.startswith("lbf_"))
            self.assertGreaterEqual(len(token), 4 + 43)

    def test_hash_nao_contem_token_e_confere(self):
        token = svc.gerar_token()
        hash_salvo = svc.hash_token(token)
        self.assertNotIn(token, hash_salvo)
        self.assertEqual(len(hash_salvo), 64)
        self.assertTrue(svc.hash_confere(token, hash_salvo))
        self.assertFalse(svc.hash_confere(token + "x", hash_salvo))

    def test_prefixo_visivel_nao_revela_o_token(self):
        token = svc.gerar_token()
        self.assertEqual(len(svc.prefixo_visivel(token)), 12)
        self.assertLess(len(svc.prefixo_visivel(token)), len(token) // 3)


class ValidacaoFormatoTest(unittest.TestCase):
    def setUp(self):
        patcher = patch.object(svc, "obter_configuracoes", return_value=_config())
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_aceita_formatos_validos(self):
        casos = {
            "doc.pdf": (PDF_MINIMO, "application/pdf"),
            "img.png": (PNG_1X1, "image/png"),
            "foto.jpg": (JPG_CABECALHO, "image/jpeg"),
            "foto.JPEG": (JPG_CABECALHO, "image/jpeg"),
            "img.webp": (WEBP_CABECALHO, "image/webp"),
            "nota.txt": ("Olá, mundo".encode(), "text/plain"),
            "dados.csv": (b"a,b\n1,2\n", "text/csv"),
            "dados.json": (b'{"ok": true}', "application/json"),
            "antigo.doc": (OLE_CABECALHO, "application/msword"),
            "antigo.xls": (OLE_CABECALHO, "application/vnd.ms-excel"),
            "novo.docx": (_ooxml("word/document.xml"), svc.FORMATOS_SUPORTADOS[".docx"].mime_type),
            "novo.xlsx": (_ooxml("xl/workbook.xml"), svc.FORMATOS_SUPORTADOS[".xlsx"].mime_type),
        }
        for nome, (conteudo, mime) in casos.items():
            with self.subTest(nome=nome):
                _, formato = svc.validar_conteudo(nome, conteudo)
                self.assertEqual(formato.mime_type, mime)

    def test_recusa_extensao_nao_permitida(self):
        for nome in ("script.sh", "app.exe", "pagina.html", "sem_extensao", "x.php", "x.svg"):
            with self.subTest(nome=nome), self.assertRaises(svc.FormatoNaoPermitido):
                svc.validar_conteudo(nome, b"qualquer coisa")

    def test_recusa_conteudo_que_nao_bate_com_extensao(self):
        casos = {
            "falso.pdf": PNG_1X1,
            "falso.png": PDF_MINIMO,
            "falso.jpg": b"MZ\x90\x00executavel",
            "falso.txt": PNG_1X1,
            "binario.csv": b"a,b\x00\x01",
            "quebrado.json": b"{nao e json",
            "falso.docx": _ooxml("xl/workbook.xml"),
            "zip.xlsx": b"PK\x03\x04lixo",
            "falso.doc": PDF_MINIMO,
        }
        for nome, conteudo in casos.items():
            with self.subTest(nome=nome), self.assertRaises(svc.FormatoNaoPermitido):
                svc.validar_conteudo(nome, conteudo)

    def test_lista_configuravel_restringe_formatos(self):
        with patch.object(svc, "obter_configuracoes", return_value=_config(arquivos_extensoes_permitidas="pdf, .PNG")):
            self.assertEqual(set(svc.extensoes_permitidas()), {".pdf", ".png"})
            with self.assertRaises(svc.FormatoNaoPermitido):
                svc.validar_conteudo("nota.txt", b"texto")

    def test_configuracao_nao_libera_formato_sem_validador(self):
        with patch.object(svc, "obter_configuracoes", return_value=_config(arquivos_extensoes_permitidas="exe,pdf")):
            self.assertEqual(set(svc.extensoes_permitidas()), {".pdf"})


class NomeOriginalTest(unittest.TestCase):
    def test_remove_diretorios_e_traversal(self):
        self.assertEqual(svc.nome_original_seguro("../../etc/passwd.pdf"), "passwd.pdf")
        self.assertEqual(svc.nome_original_seguro("..\\..\\windows\\win.ini"), "win.ini")
        self.assertEqual(svc.nome_original_seguro("/abs/caminho/a.png"), "a.png")

    def test_caracteres_especiais_e_vazio(self):
        self.assertEqual(svc.nome_original_seguro('relatório <final>:"v2"?.pdf'), "relatório finalv2.pdf")
        self.assertEqual(svc.nome_original_seguro("a\x00b\n.pdf"), "ab.pdf")
        self.assertEqual(svc.nome_original_seguro(""), "arquivo")
        self.assertEqual(svc.nome_original_seguro(".."), "arquivo")
        self.assertEqual(svc.nome_original_seguro(None), "arquivo")

    def test_limita_tamanho_preservando_extensao(self):
        nome = svc.nome_original_seguro("a" * 500 + ".pdf")
        self.assertEqual(len(nome), 200)
        self.assertTrue(nome.endswith(".pdf"))


class GravacaoTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name) / "luxbrain_files"
        patcher = patch.object(svc, "obter_configuracoes", return_value=_config(
            arquivos_diretorio=str(self.base), arquivos_diretorio_host="/srv/hmg/data/luxbrain_files",
        ))
        patcher.start()
        self.addCleanup(patcher.stop)
        self.empresa = str(uuid.uuid4())

    def test_grava_dentro_do_diretorio_autorizado_com_caminho_absoluto(self):
        arquivo_id, caminho = svc.gravar_arquivo(self.empresa, ".pdf", PDF_MINIMO)
        self.assertTrue(caminho.is_absolute())
        self.assertTrue(caminho.is_relative_to(self.base.resolve()))
        self.assertEqual(caminho.parent.name, self.empresa)
        self.assertEqual(caminho.name, f"{arquivo_id.hex}.pdf")
        self.assertEqual(caminho.read_bytes(), PDF_MINIMO)
        self.assertEqual(oct(caminho.stat().st_mode & 0o777), "0o640")
        self.assertEqual(
            svc.caminho_no_host(caminho), f"/srv/hmg/data/luxbrain_files/{self.empresa}/{caminho.name}"
        )

    def test_nunca_sobrescreve_arquivo_existente(self):
        fixo = uuid.uuid4()
        with patch.object(svc.uuid, "uuid4", return_value=fixo):
            _, caminho = svc.gravar_arquivo(self.empresa, ".txt", b"original")
            with self.assertRaises(FileExistsError):
                svc.gravar_arquivo(self.empresa, ".txt", b"invasor")
        self.assertEqual(caminho.read_bytes(), b"original")

    def test_empresa_id_invalido_nao_vira_caminho(self):
        for tentativa in ("../../etc", "/tmp", "x/../.."):
            with self.subTest(tentativa=tentativa), self.assertRaises(ValueError):
                svc.gravar_arquivo(tentativa, ".txt", b"x")

    def test_falha_de_escrita_remove_arquivo_parcial(self):
        def falhar(*_args, **_kwargs):
            raise OSError("disco cheio")

        with patch.object(svc.os, "fsync", side_effect=falhar):
            with self.assertRaises(OSError):
                svc.gravar_arquivo(self.empresa, ".txt", b"conteudo")
        pasta = self.base / self.empresa
        self.assertEqual(list(pasta.iterdir()), [])

    def test_remover_arquivo_ignora_caminho_fora_do_diretorio(self):
        externo = Path(self.tmp.name) / "outro_modulo.txt"
        externo.write_bytes(b"nao mexer")
        svc.remover_arquivo(externo)
        self.assertTrue(externo.exists())


def _request(authorization: str | None):
    headers = {"authorization": authorization} if authorization is not None else {}
    return SimpleNamespace(headers=headers, client=SimpleNamespace(host=f"10.0.0.{uuid.uuid4().int % 250}"))


class AutenticacaoTokenTest(unittest.TestCase):
    def setUp(self):
        self.valor = svc.gerar_token()
        self.token = SimpleNamespace(
            id=uuid.uuid4(), empresa_id=uuid.uuid4(), token_hash=svc.hash_token(self.valor),
            status="ativo", escopo=svc.ESCOPO_UPLOAD,
        )
        self.sessao = MagicMock()
        self.sessao.scalar.return_value = self.token
        self.sessao.get.return_value = SimpleNamespace(status="Ativa")

    def _status(self, request) -> int:
        with self.assertRaises(HTTPException) as contexto:
            rota.autenticar_token_arquivos(request, self.sessao)
        return contexto.exception.status_code

    def test_sem_token(self):
        self.assertEqual(self._status(_request(None)), 401)
        self.assertEqual(self._status(_request("Bearer ")), 401)
        self.assertEqual(self._status(_request(f"Basic {self.valor}")), 401)
        self.sessao.scalar.assert_not_called()

    def test_token_invalido(self):
        self.sessao.scalar.return_value = None
        self.assertEqual(self._status(_request(f"Bearer {svc.gerar_token()}")), 401)

    def test_jwt_de_sessao_nao_serve_como_token_de_arquivos(self):
        jwt_falso = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.assinatura"
        self.assertEqual(self._status(_request(f"Bearer {jwt_falso}")), 401)
        self.sessao.scalar.assert_not_called()

    def test_token_revogado(self):
        self.token.status = "revogado"
        self.assertEqual(self._status(_request(f"Bearer {self.valor}")), 401)

    def test_token_sem_escopo(self):
        self.token.escopo = "outro:escopo"
        self.assertEqual(self._status(_request(f"Bearer {self.valor}")), 403)

    def test_empresa_inativa(self):
        self.sessao.get.return_value = SimpleNamespace(status="Inativa")
        self.assertEqual(self._status(_request(f"Bearer {self.valor}")), 403)

    def test_token_valido(self):
        self.assertIs(rota.autenticar_token_arquivos(_request(f"Bearer {self.valor}"), self.sessao), self.token)

    def test_mensagem_de_erro_nao_ecoa_o_token(self):
        self.token.status = "revogado"
        with self.assertRaises(HTTPException) as contexto:
            rota.autenticar_token_arquivos(_request(f"Bearer {self.valor}"), self.sessao)
        self.assertNotIn(self.valor, str(contexto.exception.detail))


class IsolamentoTest(unittest.TestCase):
    def test_token_de_arquivos_nao_e_jwt_valido_da_plataforma(self):
        from app.seguranca import decodificar_token

        self.assertIsNone(decodificar_token(svc.gerar_token()))


if __name__ == "__main__":
    os.environ.setdefault("AMBIENTE", "homologacao")
    unittest.main()



class LinkDownloadTest(unittest.TestCase):
    def test_chave_imprevisivel(self):
        chaves = {svc.gerar_chave_acesso() for _ in range(200)}
        self.assertEqual(len(chaves), 200)
        self.assertTrue(all(len(chave) >= 43 for chave in chaves))

    def test_url_permanente_sem_expiracao(self):
        arquivo, chave = uuid.uuid4(), svc.gerar_chave_acesso()
        with patch.object(svc, "obter_configuracoes", return_value=_config(url_publica="https://hmg.exemplo/")):
            url = svc.url_download(arquivo, chave)
        self.assertEqual(url, f"https://hmg.exemplo/api/files/{arquivo}/download?key={chave}")
        self.assertNotIn("expires", url)

    def test_confere_chave(self):
        chave = svc.gerar_chave_acesso()
        self.assertTrue(svc.chave_acesso_confere(chave, chave))
        self.assertFalse(svc.chave_acesso_confere(chave[:-1] + ("A" if chave[-1] != "A" else "B"), chave))
        self.assertFalse(svc.chave_acesso_confere(svc.gerar_chave_acesso(), chave))
