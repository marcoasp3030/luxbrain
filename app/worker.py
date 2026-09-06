"""Worker de fila do chat — Fase 2.

Substitui o processamento via `BackgroundTasks` (que rodava no mesmo
processo da API) por um loop dedicado, num processo/container separado, que
reivindica mensagens `'processando'` via `SELECT ... FOR UPDATE SKIP LOCKED`
e as processa reaproveitando exatamente a mesma lógica de sempre
(`_bloquear_conversa` → `_processar_fila_ate` → `_processar_execucao`, em
app/routers/chat.py, nenhuma alteração nelas) — o advisory lock por conversa
já é a nível de banco, então múltiplas réplicas deste worker coordenam entre
si sem nenhum código extra de coordenação.

Rodar via `python -m app.worker` (ver docker-compose.yml, serviço `worker`).
Ver docs/analise-seguranca-escala-2026-09-05.md e CLAUDE.md (Fase 2) para o
contexto completo da decisão.
"""

import asyncio
import os
import signal
import socket
from uuid import UUID

from sqlalchemy import text

from app.config import obter_configuracoes
from app.database import engine
from app.routers import chat
from app.servicos.telemetria_chat import garantir_estrutura_telemetria_chat

config = obter_configuracoes()

WORKER_ID = f"{socket.gethostname()}:{os.getpid()}"

# Tempo além do qual uma reivindicação (bloqueado_em) é considerada morta —
# tanto para o reclaim automático (query de claim) quanto para o janitor
# (mensagens que já esgotaram tentativas_automaticas). Derivado do timeout
# de webhook, não hardcoded: longo o bastante para nunca reclamar uma
# tentativa realmente em andamento, curto o bastante para reagir rápido a
# uma queda de verdade.
LIVENESS_SEGUNDOS = config.webhook_timeout_segundos + 60

# A query trava o lote candidato PRIMEIRO (sem função de janela — Postgres
# não permite FOR UPDATE junto com window function na mesma consulta), só
# DEPOIS ranqueia dentro do conjunto já travado. Isso evita tanto a restrição
# do Postgres quanto um problema conhecido de fairness em filas multi-tenant
# (ranquear antes de travar deixa linhas escolhidas serem roubadas por
# SKIP LOCKED de outro worker antes de travar de verdade). tentativas_
# automaticas só incrementa quando bloqueado_em já não era nulo — ou seja,
# só em reclaim de verdade, nunca na primeira vez que uma mensagem é pega.
SQL_CLAIM = text(
    """
    WITH candidatos AS MATERIALIZED (
        SELECT id, conversa_id, empresa_id, criado_em
        FROM mensagens_chat
        WHERE remetente = 'usuario'
          AND status_processamento = 'processando'
          AND tentativas_automaticas < :max_reclaims_automaticos
          AND (bloqueado_em IS NULL OR bloqueado_em < now() - (:liveness_segundos * INTERVAL '1 second'))
        ORDER BY criado_em, id
        LIMIT :limite_bruto
        FOR UPDATE SKIP LOCKED
    ),
    ranqueados AS (
        SELECT id, conversa_id,
               ROW_NUMBER() OVER (PARTITION BY empresa_id ORDER BY criado_em, id) AS posicao
        FROM candidatos
    ),
    selecionados AS (
        SELECT id, conversa_id FROM ranqueados
        WHERE posicao <= :max_por_empresa
        ORDER BY posicao LIMIT :tamanho_lote
    ),
    marcados AS (
        UPDATE mensagens_chat AS m
        SET bloqueado_em = now(),
            worker_id = :worker_id,
            tentativas_automaticas = CASE WHEN m.bloqueado_em IS NOT NULL
                THEN m.tentativas_automaticas + 1 ELSE m.tentativas_automaticas END
        FROM selecionados s
        WHERE m.id = s.id
        RETURNING m.id AS mensagem_id, m.conversa_id, m.usuario_id
    )
    SELECT marcados.mensagem_id, marcados.conversa_id, marcados.usuario_id, c.agente_contratado_id
    FROM marcados
    JOIN conversas_chat c ON c.id = marcados.conversa_id
    """
)

# Mensagens que já esgotaram as tentativas automáticas de reclaim: desistir
# de vez (usuário ainda pode clicar "tentar novamente" manualmente — ver
# reset de bloqueado_em/tentativas_automaticas em tentar_novamente, chat.py).
SQL_JANITOR = text(
    """
    WITH excedentes AS MATERIALIZED (
        SELECT id FROM mensagens_chat
        WHERE remetente = 'usuario' AND status_processamento = 'processando'
          AND bloqueado_em IS NOT NULL
          AND bloqueado_em < now() - (:liveness_segundos * INTERVAL '1 second')
          AND tentativas_automaticas >= :max_reclaims_automaticos
        FOR UPDATE SKIP LOCKED
    ),
    falhadas AS (
        UPDATE mensagens_chat AS m
        SET status_processamento = 'falhou',
            erro_processamento = 'Falha ao processar automaticamente após múltiplas tentativas. Tente novamente.',
            processado_em = now()
        FROM excedentes e
        WHERE m.id = e.id
        RETURNING m.id
    )
    UPDATE telemetria_chat t
    SET status_processamento = 'falhou', processado_em = now()
    FROM falhadas f
    WHERE t.mensagem_id = f.id AND t.status_processamento = 'processando'
    """
)


def _reivindicar_lote() -> list[dict]:
    """Transação curta: trava, marca e já comita — nunca segura o lock de
    linha nem a conexão pelo tempo de espera do webhook, que só acontece
    depois, fora desta transação (ver `_processar_conversa`)."""
    with engine.begin() as conexao:
        linhas = conexao.execute(
            SQL_CLAIM,
            {
                "max_reclaims_automaticos": config.worker_max_reclaims_automaticos,
                "liveness_segundos": LIVENESS_SEGUNDOS,
                "limite_bruto": config.worker_limite_bruto,
                "max_por_empresa": config.worker_max_por_empresa,
                "tamanho_lote": config.worker_tamanho_lote,
                "worker_id": WORKER_ID,
            },
        ).mappings().all()
    return [dict(linha) for linha in linhas]


def _rodar_janitor() -> None:
    with engine.begin() as conexao:
        conexao.execute(
            SQL_JANITOR,
            {
                "liveness_segundos": LIVENESS_SEGUNDOS,
                "max_reclaims_automaticos": config.worker_max_reclaims_automaticos,
            },
        )


async def _loop_principal() -> None:
    semaforo = asyncio.Semaphore(config.worker_concorrencia_maxima)
    # Só evita este worker agendar 2 tasks pra mesma conversa — a segurança
    # de verdade entre processos/réplicas continua sendo o pg_advisory_lock
    # dentro de _processar_em_segundo_plano (chat.py), que já coordena
    # corretamente mesmo se 2 réplicas diferentes pegarem mensagens da
    # mesma conversa no mesmo ciclo (a segunda só espera a primeira liberar
    # o lock).
    em_andamento: set[UUID] = set()
    tasks: set[asyncio.Task] = set()
    parar = asyncio.Event()

    def _pedir_parada(*_args: object) -> None:
        print(f"[worker {WORKER_ID}] sinal de parada recebido, não reivindica mais trabalho novo...")
        parar.set()

    loop = asyncio.get_running_loop()
    for sinal in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sinal, _pedir_parada)

    async def _processar_conversa(conversa_id: UUID, agente_id: UUID | None, usuario_id: UUID, mensagem_id: UUID) -> None:
        async with semaforo:
            try:
                if agente_id is None:
                    print(f"[worker {WORKER_ID}] conversa {conversa_id} sem agente_contratado_id — pulando")
                    return
                await chat._processar_em_segundo_plano(conversa_id, agente_id, usuario_id, mensagem_id)
            except Exception as exc:
                print(f"[worker {WORKER_ID}] erro inesperado processando conversa {conversa_id}: {exc}")
            finally:
                em_andamento.discard(conversa_id)

    print(
        f"[worker {WORKER_ID}] iniciado — poll a cada {config.worker_poll_intervalo_segundos}s, "
        f"concorrência máxima {config.worker_concorrencia_maxima}, liveness {LIVENESS_SEGUNDOS}s"
    )
    while not parar.is_set():
        try:
            linhas = await asyncio.to_thread(_reivindicar_lote)
            await asyncio.to_thread(_rodar_janitor)
        except Exception as exc:
            print(f"[worker {WORKER_ID}] erro no ciclo de claim/janitor: {exc}")
            linhas = []

        # Uma task por CONVERSA, nunca por mensagem — _processar_fila_ate já
        # processa todo o backlog pendente daquela conversa de uma vez
        # quando pega o lock; se um burst de mensagens da mesma conversa
        # virasse várias tasks, elas brigariam pelo mesmo advisory lock
        # desperdiçando conexão do pool enquanto esperam.
        por_conversa: dict[UUID, dict] = {}
        for linha in linhas:
            por_conversa.setdefault(linha["conversa_id"], linha)

        for conversa_id, linha in por_conversa.items():
            if conversa_id in em_andamento:
                continue
            em_andamento.add(conversa_id)
            tarefa = asyncio.create_task(
                _processar_conversa(
                    conversa_id, linha["agente_contratado_id"], linha["usuario_id"], linha["mensagem_id"]
                )
            )
            tasks.add(tarefa)
            tarefa.add_done_callback(tasks.discard)

        try:
            await asyncio.wait_for(parar.wait(), timeout=config.worker_poll_intervalo_segundos)
        except asyncio.TimeoutError:
            pass

    limite_espera = config.webhook_timeout_segundos + 30
    print(f"[worker {WORKER_ID}] esperando {len(tasks)} tarefa(s) em andamento terminar (limite {limite_espera}s)...")
    if tasks:
        await asyncio.wait(tasks, timeout=limite_espera)
    print(f"[worker {WORKER_ID}] encerrado")


def main() -> None:
    chat.garantir_estrutura_conversas()
    garantir_estrutura_telemetria_chat()
    chat.garantir_colunas_fila_chat()
    asyncio.run(_loop_principal())


if __name__ == "__main__":
    main()
