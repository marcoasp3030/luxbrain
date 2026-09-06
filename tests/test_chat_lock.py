import asyncio
import unittest
from uuid import uuid4

from app.routers.chat import _bloquear_conversa


class ChatLockTest(unittest.IsolatedAsyncioTestCase):
    async def test_serializa_tarefas_da_mesma_conversa(self):
        conversa_id = uuid4()
        eventos: list[str] = []

        async def tarefa(nome: str, atraso: float) -> None:
            await asyncio.sleep(atraso)
            async with _bloquear_conversa(conversa_id):
                eventos.append(f"{nome}-inicio")
                await asyncio.sleep(0.05)
                eventos.append(f"{nome}-fim")

        await asyncio.gather(tarefa("a", 0), tarefa("b", 0.01))
        self.assertIn(eventos, [
            ["a-inicio", "a-fim", "b-inicio", "b-fim"],
            ["b-inicio", "b-fim", "a-inicio", "a-fim"],
        ])


if __name__ == "__main__":
    unittest.main()
