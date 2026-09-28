"""Schemas do Dashboard."""

from pydantic import BaseModel, Field


class PontoSemana(BaseModel):
    dia: str
    mensagens_usuario: int = 0
    mensagens_agente: int = 0


class UsoAgente(BaseModel):
    agente_id: str | None = None
    nome: str
    percentual: float = 0
    total_mensagens: int = 0


class AtividadeRecente(BaseModel):
    id: str
    texto: str
    tempo_relativo: str
    remetente: str


class DashboardKpisResposta(BaseModel):
    status_api: str
    banco_conectado: bool
    agentes_ativos: int = 0
    agentes_catalogo: int = 0
    mensagens_hoje: int = 0
    mensagens_7_dias: int = 0
    conversas_total: int = 0
    conversas_ativas_7_dias: int = 0
    solicitacoes_7_dias: int = 0
    respostas_sucesso_7_dias: int = 0
    mensagens_falhas_7_dias: int = 0
    mensagens_processando: int = 0
    taxa_sucesso_7_dias: float | None = None
    tempo_medio_resposta_ms: int | None = Field(
        default=None,
        description="Tempo medio real do webhook para solicitacoes concluidas no periodo",
    )
    investimento_mensal: float = Field(
        default=0,
        description="Soma dos precos mensais dos agentes contratados",
    )
    serie_semana: list[PontoSemana] = Field(default_factory=list)
    uso_por_agente: list[UsoAgente] = Field(default_factory=list)
    atividades_recentes: list[AtividadeRecente] = Field(default_factory=list)
    pontos_atencao: list[str] = Field(default_factory=list)
