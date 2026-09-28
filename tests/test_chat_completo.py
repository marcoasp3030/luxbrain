"""Regressões do chat: isolamento, concorrência, webhook, áudio e exclusão."""

import asyncio
import base64
import json
import time
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, call, patch
from urllib.parse import parse_qs, urlparse
from uuid import uuid4

import httpx
from fastapi import HTTPException

from app.routers import chat

# PNG 1x1 válido de verdade (magic bytes reais) — usado nos testes de arquivo
# devolvido pelo agente, porque `_extensao_bate_com_conteudo_real` inspeciona
# o conteúdo, não só o Content-Type declarado.
PNG_1X1 = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk"
    "+A8AAQUBAScY42YAAAAASUVORK5CYII="
)


class ChatMultiTenantTest(unittest.TestCase):
    def test_rejeita_agente_de_outro_tenant(self):
        usuario = SimpleNamespace(empresa_id=uuid4())
        agente = SimpleNamespace(empresa_id=uuid4())
        sessao = MagicMock()
        sessao.get.return_value = agente

        with self.assertRaises(HTTPException) as contexto:
            chat._validar_agente(sessao, uuid4(), usuario)

        self.assertEqual(contexto.exception.status_code, 404)

    def test_aceita_agente_do_mesmo_tenant(self):
        tenant_id = uuid4()
        usuario = SimpleNamespace(empresa_id=tenant_id)
        agente = SimpleNamespace(empresa_id=tenant_id)
        sessao = MagicMock()
        sessao.get.return_value = agente

        self.assertIs(chat._validar_agente(sessao, uuid4(), usuario), agente)

    def test_consulta_de_conversa_filtra_tenant_e_usuario(self):
        usuario = SimpleNamespace(empresa_id=uuid4(), id=uuid4())
        conversa_id = uuid4()
        sessao = MagicMock()
        sessao.scalar.return_value = None

        with self.assertRaises(HTTPException) as contexto:
            chat._obter_conversa(sessao, conversa_id, usuario)

        consulta = str(sessao.scalar.call_args.args[0].compile(compile_kwargs={"literal_binds": True}))
        self.assertIn(conversa_id.hex, consulta)
        self.assertIn(usuario.empresa_id.hex, consulta)
        self.assertIn(usuario.id.hex, consulta)
        self.assertIn("conversas_chat.empresa_id", consulta)
        self.assertIn("conversas_chat.usuario_id", consulta)
        self.assertEqual(contexto.exception.status_code, 404)


class ChatPayloadEAudioTest(unittest.TestCase):
    def setUp(self):
        self.tenant_id = uuid4()
        self.usuario_id = uuid4()
        self.agente_id = uuid4()
        self.conversa_id = uuid4()
        self.usuario = SimpleNamespace(
            id=self.usuario_id,
            empresa_id=self.tenant_id,
            nome_completo="Cliente Teste",
        )
        self.conversa = SimpleNamespace(
            id=self.conversa_id,
            agente_contratado_id=self.agente_id,
        )

    def test_mantem_conversation_id_entre_texto_e_audio(self):
        mensagem_texto = SimpleNamespace(id=uuid4())
        mensagem_audio = SimpleNamespace(id=uuid4())

        texto = chat._payload_skyone(self.conversa, self.usuario, mensagem_texto, "cardápio")
        audio = chat._payload_skyone(
            self.conversa,
            self.usuario,
            mensagem_audio,
            "Mensagem de áudio enviada pelo usuário.",
            "https://app.exemplo/audio.ogg",
        )

        self.assertEqual(texto["conversation_id"], str(self.conversa_id))
        self.assertEqual(audio["conversation_id"], texto["conversation_id"])
        self.assertEqual(texto["tenant_id"], str(self.tenant_id))
        self.assertEqual(audio["agent_id"], str(self.agente_id))
        self.assertNotEqual(texto["message_id"], audio["message_id"])
        self.assertEqual(texto["type"], "text")
        self.assertEqual(audio["type"], "audio")
        self.assertEqual(audio["audio_url"], "https://app.exemplo/audio.ogg")

    def test_assinatura_de_audio_isola_tenant_e_usuario(self):
        expira_em = int(time.time()) + 120
        assinatura = chat._assinatura_audio("mensagem.ogg", self.tenant_id, self.usuario_id, expira_em)

        self.assertEqual(
            assinatura,
            chat._assinatura_audio("mensagem.ogg", self.tenant_id, self.usuario_id, expira_em),
        )
        self.assertNotEqual(
            assinatura,
            chat._assinatura_audio("mensagem.ogg", uuid4(), self.usuario_id, expira_em),
        )
        self.assertNotEqual(
            assinatura,
            chat._assinatura_audio("mensagem.ogg", self.tenant_id, uuid4(), expira_em),
        )

    def test_url_de_audio_tem_assinatura_valida_e_expiracao(self):
        url = chat._url_audio_assinada("mensagem.ogg", self.tenant_id, self.usuario_id)
        parametros = parse_qs(urlparse(url).query)
        expira_em = int(parametros["expires"][0])

        self.assertEqual(parametros["tenant_id"], [str(self.tenant_id)])
        self.assertEqual(parametros["user_id"], [str(self.usuario_id)])
        self.assertGreater(expira_em, int(time.time()))
        self.assertEqual(
            parametros["signature"][0],
            chat._assinatura_audio("mensagem.ogg", self.tenant_id, self.usuario_id, expira_em),
        )

    def test_audio_expirado_e_rejeitado_antes_de_consultar_banco(self):
        sessao = MagicMock()

        with self.assertRaises(HTTPException) as contexto:
            chat.obter_audio(
                "mensagem.ogg",
                self.tenant_id,
                self.usuario_id,
                int(time.time()) - 1,
                "0" * 64,
                sessao,
            )

        self.assertEqual(contexto.exception.status_code, 403)
        sessao.scalar.assert_not_called()

    def test_assinatura_de_outro_tenant_e_rejeitada(self):
        sessao = MagicMock()
        expira_em = int(time.time()) + 120
        assinatura_tenant_a = chat._assinatura_audio(
            "mensagem.ogg", self.tenant_id, self.usuario_id, expira_em
        )

        with self.assertRaises(HTTPException) as contexto:
            chat.obter_audio(
                "mensagem.ogg",
                uuid4(),
                self.usuario_id,
                expira_em,
                assinatura_tenant_a,
                sessao,
            )

        self.assertEqual(contexto.exception.status_code, 403)
        sessao.scalar.assert_not_called()


class ClienteComTimeout:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return False

    async def post(self, *_args, **_kwargs):
        raise httpx.ReadTimeout("tempo excedido")


class RespostaHTTPFake:
    text = '{"success": true, "type": "text", "reply": "Resposta organizada"}'
    is_success = True
    status_code = 200

    def json(self):
        return {"success": True, "type": "text", "reply": "Resposta organizada"}


class ClienteComResposta:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return False

    async def post(self, *_args, **_kwargs):
        return RespostaHTTPFake()


class RespostaHTTPComArquivoUrlFake:
    is_success = True
    status_code = 200
    _corpo = {"reply": "Aqui está o gráfico.", "file_url": "https://files.exemplo/grafico.png"}
    text = json.dumps(_corpo)

    def json(self):
        return self._corpo


class RespostaDownloadArquivoFake:
    is_success = True
    status_code = 200
    content = PNG_1X1
    headers = {"content-type": "image/png"}


class ClienteComArquivoPorUrl:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return False

    async def post(self, *_args, **_kwargs):
        return RespostaHTTPComArquivoUrlFake()

    async def get(self, *_args, **_kwargs):
        return RespostaDownloadArquivoFake()


class RespostaHTTPComArquivoBase64Fake:
    is_success = True
    status_code = 200
    _corpo = {
        "reply": "Segue a planilha.",
        "file_base64": base64.b64encode(PNG_1X1).decode(),
        "file_name": "grafico.png",
        "file_type": "image/png",
    }
    text = json.dumps(_corpo)

    def json(self):
        return self._corpo


class ClienteComArquivoPorBase64:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return False

    async def post(self, *_args, **_kwargs):
        return RespostaHTTPComArquivoBase64Fake()


class ChatWebhookTest(unittest.IsolatedAsyncioTestCase):
    async def test_timeout_retorna_erro_controlado(self):
        with patch.object(chat.httpx, "AsyncClient", return_value=ClienteComTimeout()):
            resposta, arquivo, erro = await chat._responder_webhook(
                "https://skyone.exemplo/webhook", {"prompt": "olá"}, None
            )

        self.assertIsNone(resposta)
        self.assertIsNone(arquivo)
        self.assertEqual(erro, "O agente demorou mais que o limite configurado para responder")

    async def test_extrai_reply_do_formato_skyone(self):
        with patch.object(chat.httpx, "AsyncClient", return_value=ClienteComResposta()):
            resposta, arquivo, erro = await chat._responder_webhook(
                "https://skyone.exemplo/webhook", {"prompt": "olá"}, None
            )

        self.assertEqual(resposta, "Resposta organizada")
        self.assertIsNone(arquivo)
        self.assertIsNone(erro)

    async def test_extrai_arquivo_por_url_e_baixa_como_anexo(self):
        with (
            patch.object(chat.httpx, "AsyncClient", return_value=ClienteComArquivoPorUrl()),
            patch.object(chat, "_url_arquivo_e_segura", return_value=True),
            patch.object(chat.anexo_storage, "salvar", MagicMock()) as salvar_mock,
        ):
            resposta, arquivo, erro = await chat._responder_webhook(
                "https://skyone.exemplo/webhook", {"prompt": "olá"}, None, uuid4()
            )

        self.assertEqual(resposta, "Aqui está o gráfico.")
        self.assertIsNone(erro)
        self.assertIsNotNone(arquivo)
        self.assertEqual(arquivo["tipo"], "image/png")
        self.assertEqual(arquivo["tamanho"], len(PNG_1X1))
        salvar_mock.assert_called_once()

    async def test_arquivo_por_url_insegura_e_recusado_sem_derrubar_o_texto(self):
        with (
            patch.object(chat.httpx, "AsyncClient", return_value=ClienteComArquivoPorUrl()),
            patch.object(chat, "_url_arquivo_e_segura", return_value=False),
        ):
            resposta, arquivo, erro = await chat._responder_webhook(
                "https://skyone.exemplo/webhook", {"prompt": "olá"}, None, uuid4()
            )

        # Arquivo recusado (ex.: URL apontando pra rede interna) não pode
        # derrubar a resposta de texto que já veio junto.
        self.assertEqual(resposta, "Aqui está o gráfico.")
        self.assertIsNone(arquivo)
        self.assertIsNone(erro)

    async def test_extrai_arquivo_por_base64(self):
        with (
            patch.object(chat.httpx, "AsyncClient", return_value=ClienteComArquivoPorBase64()),
            patch.object(chat.anexo_storage, "salvar", MagicMock()) as salvar_mock,
        ):
            resposta, arquivo, erro = await chat._responder_webhook(
                "https://skyone.exemplo/webhook", {"prompt": "olá"}, None, uuid4()
            )

        self.assertEqual(resposta, "Segue a planilha.")
        self.assertIsNone(erro)
        self.assertIsNotNone(arquivo)
        self.assertEqual(arquivo["nome_original"], "grafico.png")
        self.assertEqual(arquivo["tipo"], "image/png")
        salvar_mock.assert_called_once()

    async def test_arquivo_sem_tenant_id_e_ignorado(self):
        """_processar_execucao sempre passa tenant_id — mas se por algum
        motivo não vier (ex.: chamada direta em teste), o arquivo é
        silenciosamente ignorado em vez de estourar exceção."""
        with patch.object(chat.httpx, "AsyncClient", return_value=ClienteComArquivoPorBase64()):
            resposta, arquivo, erro = await chat._responder_webhook(
                "https://skyone.exemplo/webhook", {"prompt": "olá"}, None
            )

        self.assertEqual(resposta, "Segue a planilha.")
        self.assertIsNone(arquivo)
        self.assertIsNone(erro)


class ChatConcorrenciaTest(unittest.IsolatedAsyncioTestCase):
    async def test_fila_processa_mensagens_na_ordem_persistida(self):
        primeira = SimpleNamespace(id=uuid4())
        segunda = SimpleNamespace(id=uuid4())
        sessao = MagicMock()
        sessao.scalars.return_value.all.return_value = [primeira, segunda]
        conversa = SimpleNamespace(id=uuid4())
        agente = SimpleNamespace(id=uuid4())
        usuario = SimpleNamespace(id=uuid4())

        processar = AsyncMock(
            side_effect=[(SimpleNamespace(id=uuid4()), None), (SimpleNamespace(id=uuid4()), None)]
        )
        with patch.object(chat, "_processar_execucao", processar):
            await chat._processar_fila_ate(sessao, conversa, agente, usuario, segunda)

        self.assertEqual(
            processar.await_args_list,
            [
                call(sessao, conversa, agente, usuario, primeira),
                call(sessao, conversa, agente, usuario, segunda),
            ],
        )

    async def test_exclusao_aguarda_processamento_da_mesma_conversa(self):
        conversa_id = uuid4()
        conversa = SimpleNamespace(id=conversa_id)
        usuario = SimpleNamespace(id=uuid4(), empresa_id=uuid4())
        sessao = MagicMock()
        processamento_entrou = asyncio.Event()
        liberar_processamento = asyncio.Event()

        async def processamento():
            async with chat._bloquear_conversa(conversa_id):
                processamento_entrou.set()
                await liberar_processamento.wait()

        with (
            patch.object(chat, "_obter_conversa", return_value=conversa),
            patch.object(chat, "_arquivos_audio_das_conversas", return_value=[]),
            patch.object(chat, "_remover_arquivos"),
        ):
            tarefa_processamento = asyncio.create_task(processamento())
            await processamento_entrou.wait()
            tarefa_exclusao = asyncio.create_task(
                chat.excluir_conversa(conversa_id, usuario, sessao)
            )
            await asyncio.sleep(0.05)

            sessao.delete.assert_not_called()
            liberar_processamento.set()
            await asyncio.gather(tarefa_processamento, tarefa_exclusao)

        sessao.delete.assert_called_once_with(conversa)
        sessao.commit.assert_called_once_with()


if __name__ == "__main__":
    unittest.main()
