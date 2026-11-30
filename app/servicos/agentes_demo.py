"""Agentes internos da homologação: respostas locais, tom de uso real.

Webhook `interno://demo-*` não aparece na interface. Nomes e textos
são os que o cliente vê no dia a dia.
"""

from __future__ import annotations

import re
import unicodedata
from datetime import date
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select

from app.database import SessionLocal
from app.models import MensagemChat

CATALOGO_DEMO: tuple[dict[str, str], ...] = (
    {
        "chave": "atendimento",
        "nome_agente": "Assistente de Atendimento",
        "categoria": "Atendimento",
        "nivel_comercial": "Assistente",
        "descricao": (
            "Acompanha a fila de chamados, o SLA e o status dos clientes. "
            "Ideal para o time que precisa de um panorama rápido do dia."
        ),
    },
    {
        "chave": "financeiro",
        "nome_agente": "Analista Financeiro",
        "categoria": "Financeiro",
        "nivel_comercial": "Analista",
        "descricao": (
            "Consolida receita, despesas, resultado e inadimplência do mês "
            "para apoiar a rotina do financeiro."
        ),
    },
    {
        "chave": "rh",
        "nome_agente": "Assistente de RH",
        "categoria": "Pessoas",
        "nivel_comercial": "Assistente",
        "descricao": (
            "Traz quadro de pessoas, vagas em aberto e férias previstas "
            "para o dia a dia do RH."
        ),
    },
    {
        "chave": "vendas",
        "nome_agente": "Especialista em Vendas",
        "categoria": "Comercial",
        "nivel_comercial": "Especialista",
        "descricao": (
            "Acompanha funil, conversão e as principais oportunidades "
            "em andamento com o time comercial."
        ),
    },
    {
        "chave": "ti",
        "nome_agente": "Analista de TI",
        "categoria": "Tecnologia",
        "nivel_comercial": "Analista",
        "descricao": (
            "Monitora incidentes, backup e disponibilidade dos serviços "
            "para o suporte interno."
        ),
    },
    {
        "chave": "advocacia",
        "nome_agente": "Assistente de Advocacia",
        "categoria": "Outros",
        "nivel_comercial": "Assistente",
        "descricao": (
            "Consulta clientes, processos, prazos, audiências e carteira dos advogados. "
            "Informa o que está no cadastro — não opina sobre mérito processual."
        ),
    },
    {
        "chave": "pedidos",
        "nome_agente": "Assistente de Pedidos",
        "categoria": "Operações",
        "nivel_comercial": "Assistente",
        "descricao": (
            "Acompanha pedidos, entregas, pendências logísticas e status "
            "de separação para o time operacional."
        ),
    },
    {
        "chave": "vendas-varejo",
        "nome_agente": "Assistente de Vendas Varejo",
        "categoria": "Vendas",
        "nivel_comercial": "Assistente",
        "descricao": (
            "Apoio ao time de vendas no varejo: catálogo, disponibilidade, "
            "condições comerciais, orçamentos e oportunidades no funil."
        ),
    },
)

NOMES_CATALOGO_DEMO = frozenset(item["nome_agente"] for item in CATALOGO_DEMO)
CHAVE_DEMO_POR_NOME = {item["nome_agente"]: item["chave"] for item in CATALOGO_DEMO}

PRECO_MENSAL_DEMO = Decimal("0")


def url_webhook_demo(chave: str) -> str:
    return f"interno://demo-{chave.strip().lower()}"


def _texto_do_payload(payload: dict | None) -> str:
    if not isinstance(payload, dict):
        return ""
    for chave in ("message", "prompt", "mensagem", "texto"):
        valor = payload.get(chave)
        if isinstance(valor, str) and valor.strip():
            return valor.strip()
    return ""


def _contem(texto: str, *termos: str) -> bool:
    baixo = _normalizar(texto)
    return any(_normalizar(termo) in baixo for termo in termos)


def _normalizar(texto: str) -> str:
    limpo = unicodedata.normalize("NFKD", texto.strip().casefold())
    return "".join(ch for ch in limpo if not unicodedata.combining(ch))


def _resposta_atendimento(pergunta: str) -> str:
    if _contem(pergunta, "1042", "acme"):
        return (
            "O **T-1042** da ACME está aberto desde ontem, com prioridade alta.\n\n"
            "Eles reclamaram atraso na entrega do pedido 4418. O prazo interno "
            "já passou de 8 horas úteis — hoje está em **11 horas**. A Ana do "
            "atendimento já ligou; o cliente pediu posicionamento até o fim do dia.\n\n"
            "Se quiser, eu monto uma resposta pronta para enviar à ACME ou "
            "escalo para a operação."
        )
    if _contem(pergunta, "sla", "prazo"):
        return (
            "Neste mês o SLA combinado é **95%** em até 8 horas úteis. "
            "Estamos em **92,4%** — 142 de 154 chamados no prazo.\n\n"
            "O que puxou o indicador para baixo foi o **T-1042 da ACME** "
            "(atraso de entrega, 11h). Os demais críticos fecharam dentro do combinado.\n\n"
            "Se a gente resolver esse chamado hoje, o SLA volta para a casa dos 93%."
        )
    if _contem(pergunta, "aberto", "pendente", "fila", "ticket", "chamado"):
        return (
            "Tem **3 chamados abertos** agora:\n\n"
            "| Chamado | Cliente | Assunto | Prioridade |\n"
            "|---|---|---|---|\n"
            "| T-1042 | ACME Ltda | Atraso na entrega | Alta |\n"
            "| T-1101 | Mercado Norte | Troca de nota fiscal | Média |\n"
            "| T-1107 | Clínica Vida | Acesso ao portal | Baixa |\n\n"
            "Eu começaria pelo T-1042: já estourou o SLA. Posso detalhar qualquer um deles."
        )
    return (
        "Oi! Posso te atualizar da fila, do SLA do mês ou de um cliente específico.\n\n"
        "Hoje o ponto de atenção é a **ACME (T-1042)** — chamado de entrega "
        "ainda aberto e fora do prazo. O restante da fila está sob controle.\n\n"
        "Por onde você quer começar?"
    )


def _resposta_financeiro(pergunta: str) -> str:
    if _contem(pergunta, "inadimpl", "atraso", "carteira", "título", "titulo", "boleto"):
        return (
            "A inadimplência está em **4,1%** da carteira, cerca de **R$ 17.540**.\n\n"
            "O título que mais pesa é a **NF 8821 da Indústria Gama**, de R$ 8.900, "
            "com **18 dias** de atraso. Os demais estão abaixo de R$ 3 mil e com "
            "menos de 10 dias.\n\n"
            "Recomendo um contato comercial com a Gama ainda esta semana. "
            "Quer que eu separe os demais títulos em aberto?"
        )
    if _contem(pergunta, "despesa", "custo", "gasto", "folha"):
        return (
            "As despesas de setembro fecharam em **R$ 301.200**:\n\n"
            "- Folha: R$ 148.000\n"
            "- Fornecedores: R$ 96.400\n"
            "- Infraestrutura: R$ 32.800\n"
            "- Marketing: R$ 24.000\n\n"
            "A folha continua sendo o maior item. Marketing ficou estável em "
            "relação a agosto. A margem bruta do mês ficou em **29,7%**.\n\n"
            "Quer cruzar isso com a receita ou olhar um centro de custo?"
        )
    return (
        "Fechei o mês assim:\n\n"
        "| | Valor |\n"
        "|---|---|\n"
        "| Receita | R$ 428.500 |\n"
        "| Despesas | R$ 301.200 |\n"
        "| Resultado | **R$ 127.300** |\n"
        "| Margem | **29,7%** |\n\n"
        "O resultado está saudável. O ponto de atenção é a inadimplência da "
        "Indústria Gama (NF 8821). Posso detalhar despesas ou a carteira em atraso."
    )


def _primeiro_nome(payload: dict | None) -> str:
    if not isinstance(payload, dict):
        return "colaborador"
    nome = payload.get("user_name") or payload.get("nome_usuario")
    if isinstance(nome, str) and nome.strip():
        return nome.strip().split()[0]
    return "colaborador"


def _ultima_resposta_agente(conversa_id: str | None) -> str | None:
    if not conversa_id:
        return None
    try:
        cid = UUID(conversa_id)
    except (ValueError, TypeError):
        return None
    with SessionLocal() as sessao:
        return sessao.scalar(
            select(MensagemChat.texto)
            .where(
                MensagemChat.conversa_id == cid,
                MensagemChat.remetente == "agente",
            )
            .order_by(MensagemChat.criado_em.desc(), MensagemChat.id.desc())
            .limit(1)
        )


def _menu_rh() -> str:
    return (
        "Como posso ajudar hoje?\n\n"
        "1️⃣ **Panorama do time** — headcount, turnover e alertas\n"
        "2️⃣ **Vagas abertas** — status das seleções\n"
        "3️⃣ **Férias** — quem sai e cobertura\n"
        "4️⃣ **Registrar atestado** — fluxo rápido\n"
        "5️⃣ **Benefícios** — plano, VR/VT e dúvidas\n\n"
        "Digite o **número** ou escreva o tema (ex.: *vagas*, *férias*, *atestado*)."
    )


def _resposta_rh(pergunta: str, payload: dict | None = None) -> str:
    nome = _primeiro_nome(payload)
    conversa_id = payload.get("conversation_id") if isinstance(payload, dict) else None
    ultima = (_ultima_resposta_agente(conversa_id) or "").casefold()
    limpa = pergunta.strip()

    if _contem(limpa, "obrigad", "valeu", "agrade"):
        return "Por nada! Se precisar de algo mais, é só chamar. Digite *oi* para ver o menu."

    if _contem(limpa, "menu", "voltar", "inicio", "início", "opcoes", "opções"):
        return f"Claro, {nome}! {_menu_rh()}"

    if _contem(limpa, "ola", "oi", "oie", "opa", "bom dia", "boa tarde", "boa noite", "hey", "e ai", "salve"):
        return (
            f"Oi, {nome}! Sou o **Assistente de RH**. "
            "Consigo conduzir as rotinas mais comuns do RH.\n\n"
            f"{_menu_rh()}"
        )

    # Fluxo de atestado em etapas (usa a última resposta do agente na conversa).
    if "informe a data de início do afastamento" in ultima:
        if re.fullmatch(r"\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}", limpa):
            return (
                f"Data registrada: **{limpa}**.\n\n"
                "Quantos **dias de afastamento** constam no atestado? (informe só o número)"
            )
        return "Use o formato **DD/MM/AAAA** (ex.: 15/10/2026) ou digite *menu*."

    if "quantos **dias de afastamento**" in ultima:
        dias = re.search(r"\d+", limpa)
        if dias:
            seq = 4821
            if conversa_id:
                try:
                    seq = int(UUID(conversa_id).hex[:4], 16) % 9000 + 1000
                except (ValueError, TypeError):
                    pass
            return (
                f"✅ Atestado registrado!\n\n"
                f"• Protocolo: **RH-{date.today().year}-{seq}**\n"
                f"• Dias informados: **{dias.group()}**\n"
                f"• Situação: aguardando validação do RH\n\n"
                "Anexe a foto/PDF do atestado pelo clipe 📎 se ainda não enviou.\n"
                "Digite *oi* para voltar ao menu."
            )
        return "Informe apenas o número de dias (ex.: 3) ou digite *menu*."

    if limpa in {"1", "1️⃣"} or _contem(limpa, "panorama", "headcount", "quadro", "turnover", "pessoas"):
        return (
            "O quadro hoje está em **47 pessoas**, com turnover de **8%** nos últimos "
            "12 meses — dentro do que combinamos.\n\n"
            "Tem **3 vagas** abertas e duas saídas de férias já marcadas (Ana Souza e "
            "Bruno Lima). O gargalo é a vaga de desenvolvedor, aberta há 21 dias.\n\n"
            "Quer detalhar **vagas (2)** ou **férias (3)**?"
        )

    if limpa in {"2", "2️⃣"} or _contem(limpa, "vaga", "contrata", "abertura", "seleção", "selecao"):
        return (
            "Estão abertas **3 vagas**:\n\n"
            "1. **Analista Fiscal** — São Paulo, há 12 dias. Poucos currículos seniores.\n"
            "2. **Vendedor interno** — Campinas, há 5 dias. Já tem 8 candidatos em triagem.\n"
            "3. **Desenvolvedor pleno** — remoto, há 21 dias. Essa é a mais crítica.\n\n"
            "Se for priorizar, eu aceleraria o desenvolvedor: já passou de três semanas. "
            "Quer o status da triagem de alguma delas?"
        )

    if limpa in {"3", "3️⃣"} or _contem(limpa, "férias", "ferias", "ausência", "ausencia"):
        return (
            "Nas próximas duas semanas saem:\n\n"
            "- **Ana Souza**, 06/10 a 20/10\n"
            "- **Bruno Lima**, 13/10 a 27/10\n\n"
            "No recorte delas o time fica com 45 pessoas. Vale alinhar cobertura "
            "do fiscal com a Ana antes do dia 6.\n\n"
            "Quer que eu veja se tem mais alguém com saldo alto neste trimestre?"
        )

    if limpa in {"4", "4️⃣"} or _contem(limpa, "atestado", "afastamento", "medico", "médico"):
        return (
            "📄 **Registro de atestado médico**\n\n"
            "Informe a **data de início do afastamento** (DD/MM/AAAA)."
        )

    if limpa in {"5", "5️⃣"} or _contem(limpa, "beneficio", "benefícios", "plano", "vale", "vr", "vt"):
        return (
            "🏥 **Benefícios disponíveis**\n\n"
            "• Plano de saúde: Unimed — coparticipação 20%\n"
            "• Plano odontológico: titular + 2 dependentes\n"
            "• Vale-refeição: R$ 35,00/dia útil\n"
            "• Vale-transporte: conforme rota cadastrada\n"
            "• Seguro de vida: 24x salário base\n\n"
            "Quer detalhes de algum item? Escreva o nome ou digite *menu*."
        )

    return (
        f"Não captei direito, {nome}. Veja as opções:\n\n"
        "1️⃣ Panorama  •  2️⃣ Vagas  •  3️⃣ Férias  •  4️⃣ Atestado  •  5️⃣ Benefícios\n\n"
        "Digite o número, um tema ou *oi* para recomeçar."
    )


def _resposta_vendas(pergunta: str) -> str:
    if _contem(pergunta, "gama"):
        return (
            "A **Indústria Gama** está em proposta, **R$ 340 mil**, ciclo de 41 dias.\n\n"
            "Eles pediram desconto de 8% no último alinhamento. O contato é o "
            "Ricardo, diretor comercial. A proposta vence na sexta.\n\n"
            "Eu manteria o desconto no máximo em 5% e ofereceria prazo de "
            "pagamento melhor. Quer um rascunho da mensagem para o Ricardo?"
        )
    if _contem(pergunta, "pipeline", "funil", "oportunidade"):
        return (
            "O funil está em **R$ 1,2 milhão**, em 12 oportunidades:\n\n"
            "| Fase | Qtde | Valor |\n"
            "|---|---|---|\n"
            "| Prospecção | 5 | R$ 210.000 |\n"
            "| Proposta | 4 | R$ 640.000 |\n"
            "| Negociação | 3 | R$ 350.000 |\n\n"
            "A maior bola da vez é a **Indústria Gama**, R$ 340 mil em proposta. "
            "Se ela fechar, o trimestre já fica acima da meta.\n\n"
            "Quer que eu abra o detalhe da Gama ou das que estão em negociação?"
        )
    if _contem(pergunta, "conversão", "conversao", "ganho", "fech", "ticket"):
        return (
            "No trimestre a conversão está em **18%**, com ticket médio de "
            "**R$ 42 mil** e ciclo de **37 dias**.\n\n"
            "O último ganho foi a **Loja Beta**, R$ 28.500, no dia 12/09. "
            "Está um pouco abaixo do ticket médio, mas entrou rápido.\n\n"
            "Se o time encurtar o ciclo das propostas (hoje 4 contas, R$ 640 mil), "
            "a conversão sobe com folga. Posso listar essas quatro."
        )
    return (
        "O comercial fecha o momento com **R$ 1,2 milhão** em 12 oportunidades "
        "e conversão de **18%** no trimestre.\n\n"
        "O que mais merece olho agora é a proposta da **Indústria Gama** "
        "(R$ 340 mil). Posso abrir o funil completo ou só essa conta."
    )


def _resposta_ti(pergunta: str) -> str:
    if _contem(pergunta, "backup", "cópia", "copia", "restore"):
        return (
            "O backup da madrugada rodou bem: **01/10 às 02:14**, 184 GB, status ok. "
            "A retenção segue em 14 dias.\n\n"
            "Não houve falha na janela. O restore de teste da semana passada "
            "também concluiu em menos de 40 minutos.\n\n"
            "Quer o horário da próxima janela ou o status de um servidor específico?"
        )
    if _contem(pergunta, "incidente", "queda", "chamado", "ticket", "vpn", "331"):
        return (
            "Temos **5 incidentes** abertos. Os que mais incomodam:\n\n"
            "| Chamado | Serviço | Prioridade | Tempo |\n"
            "|---|---|---|---|\n"
            "| INC-331 | VPN da filial | Alta | 2 h |\n"
            "| INC-328 | Impressão das notas | Média | 6 h |\n"
            "| INC-319 | E-mail de marketing | Baixa | 1 dia |\n\n"
            "O **INC-331** é o que trava gente na rua. O provedor já foi acionado; "
            "previsão de retorno em cerca de uma hora.\n\n"
            "Posso te passar o texto para avisar a filial."
        )
    return (
        "Os serviços principais estão estáveis: **uptime de 99,6%** no mês. "
        "O backup da madrugada concluiu certo (01/10, 02:14).\n\n"
        "O único chamado urgente é a **VPN da filial (INC-331)**, aberto há 2 horas. "
        "O restante pode esperar.\n\n"
        "Quer a lista completa de incidentes ou só esse da VPN?"
    )


def _resposta_custos(pergunta: str) -> str:
    if _contem(pergunta, "prejuízo", "prejuizo", "abaixo"):
        return (
            "Encontrei **2 produtos vendendo abaixo do custo**:\n\n"
            "| Produto | Custo | Preço hoje | Margem |\n"
            "|---|---|---|---|\n"
            "| Café 500g | R$ 18,90 | R$ 17,50 | **-7,4%** |\n"
            "| Filtro de linha | R$ 42,00 | R$ 39,90 | **-5,0%** |\n\n"
            "Para voltar a uma margem de 15%, o café precisaria ir a **R$ 22,90** "
            "e o filtro a **R$ 48,00**. Posso montar a lista de reajuste para o comercial."
        )
    if _contem(pergunta, "categoria", "margem"):
        return (
            "A margem média por categoria ficou assim:\n\n"
            "- Bebidas: **31%**\n"
            "- Limpeza: **18%**\n"
            "- Elétrica: **9%**\n"
            "- Perecíveis: **-2%** — essa precisa de ação\n\n"
            "Perecíveis está comendo o resultado. Vale revisar validade e preço "
            "de 3 a 4 SKUs dessa curva. Quer que eu liste os piores itens?"
        )
    return (
        "Olhando o sortimento, são 48 SKUs com margem média de **14,2%**. "
        "Dois itens estão no vermelho (café 500g e filtro de linha).\n\n"
        "Posso listar o prejuízo, quebrar por categoria ou sugerir o preço de equilíbrio."
    )


def _menu_advocacia() -> str:
    return (
        "Como posso ajudar?\n\n"
        "1️⃣ **Clientes** — carteira e contatos\n"
        "2️⃣ **Processos** — andamento e números\n"
        "3️⃣ **Prazos e audiências** — o que vence esta semana\n"
        "4️⃣ **Carteira por advogado** — distribuição de casos\n\n"
        "Digite o número ou descreva (ex.: *prazos*, *cliente Silva*)."
    )


def _resposta_advocacia(pergunta: str, payload: dict | None = None) -> str:
    nome = _primeiro_nome(payload)
    limpa = pergunta.strip()
    if _contem(limpa, "ola", "oi", "oie", "bom dia", "boa tarde", "hey"):
        return f"Oi, {nome}! Sou o **Assistente de Advocacia**.\n\n{_menu_advocacia()}"
    if _contem(limpa, "menu", "voltar", "inicio", "início"):
        return _menu_advocacia()
    if limpa in {"1", "1️⃣"} or _contem(limpa, "cliente", "carteira"):
        return (
            "Hoje a carteira tem **84 clientes ativos**. Destaques:\n\n"
            "- **Silva & Filhos** — 3 processos trabalhistas\n"
            "- **Construtora Horizonte** — contrato societário em revisão\n"
            "- **Dra. Mariana Costa** — pessoa física, inventário\n\n"
            "Quer abrir algum cliente específico ou ver processos (2)?"
        )
    if limpa in {"2", "2️⃣"} or _contem(limpa, "processo", "andamento"):
        return (
            "Processos com movimentação recente:\n\n"
            "| Processo | Cliente | Situação |\n"
            "|---|---|---|\n"
            "| 1020345-88 | Silva & Filhos | Aguardando perícia |\n"
            "| 5001234-12 | Horizonte | Petição protocolada |\n"
            "| 7009876-34 | Mariana Costa | Audiência marcada |\n\n"
            "Posso detalhar prazos (3) ou a carga de algum advogado (4)."
        )
    if limpa in {"3", "3️⃣"} or _contem(limpa, "prazo", "audiencia", "audiência"):
        return (
            "Compromissos desta semana:\n\n"
            "- **07/10** — Audiência trabalhista (Silva & Filhos), 14h\n"
            "- **08/10** — Prazo para contestação (Horizonte)\n"
            "- **09/10** — Entrega de laudo pericial (processo 1020345-88)\n\n"
            "Lembro que prazos processuais precisam de conferência nos autos."
        )
    if limpa in {"4", "4️⃣"} or _contem(limpa, "advogado", "distribui"):
        return (
            "Carteira por responsável:\n\n"
            "- **Dr. Paulo** — 28 processos (12 cíveis, 16 trabalhistas)\n"
            "- **Dra. Fernanda** — 19 processos (societário e contratos)\n"
            "- **Dr. Lucas** — 15 processos (inventários e família)\n\n"
            "O Dr. Paulo concentra os prazos mais urgentes desta semana."
        )
    return (
        f"Não captei, {nome}. Escolha uma opção:\n\n"
        "1️⃣ Clientes  •  2️⃣ Processos  •  3️⃣ Prazos  •  4️⃣ Carteira\n\n"
        "Ou digite *oi* para recomeçar."
    )


def _menu_pedidos() -> str:
    return (
        "O que você precisa?\n\n"
        "1️⃣ **Pedidos do dia** — fila e status\n"
        "2️⃣ **Entregas atrasadas** — pendências críticas\n"
        "3️⃣ **Separacao** — o que está na expedição\n"
        "4️⃣ **Rastrear pedido** — informe o número\n\n"
        "Digite o número ou escreva o tema."
    )


def _resposta_pedidos(pergunta: str, payload: dict | None = None) -> str:
    nome = _primeiro_nome(payload)
    limpa = pergunta.strip()
    if _contem(limpa, "ola", "oi", "oie", "bom dia", "hey"):
        return f"Oi, {nome}! Sou o **Assistente de Pedidos**.\n\n{_menu_pedidos()}"
    if _contem(limpa, "menu", "voltar", "inicio", "início"):
        return _menu_pedidos()
    if limpa in {"1", "1️⃣"} or _contem(limpa, "pedido do dia", "fila", "hoje"):
        return (
            "Hoje entraram **47 pedidos**; **39** já liberados para separação.\n\n"
            "| Status | Qtde |\n"
            "|---|---|\n"
            "| Aguardando pagamento | 3 |\n"
            "| Em separação | 18 |\n"
            "| Expedido | 21 |\n"
            "| Entregue | 5 |\n\n"
            "Quer ver atrasados (2) ou rastrear um número (4)?"
        )
    if limpa in {"2", "2️⃣"} or _contem(limpa, "atrasad", "pendente", "critico", "crítico"):
        return (
            "**4 entregas** estão fora do prazo:\n\n"
            "- **PED-8841** — Campinas, 2 dias (transportadora)\n"
            "- **PED-8835** — São Paulo, 1 dia (falta NF)\n"
            "- **PED-8829** — Ribeirão, 3 dias (endereço incompleto)\n"
            "- **PED-8821** — Curitiba, 1 dia (aguardando coleta)\n\n"
            "O PED-8835 depende do fiscal liberar a nota."
        )
    if limpa in {"3", "3️⃣"} or _contem(limpa, "separacao", "separação", "expedicao", "expedição"):
        return (
            "Na expedição agora:\n\n"
            "- **18 pedidos** em separação\n"
            "- **6** aguardando conferência\n"
            "- Gargalo na linha B (itens frágeis)\n\n"
            "Previsão de liberar mais 12 pedidos até 18h se a conferência fluir."
        )
    if _contem(limpa, "ped-", "rastrear", "8841", "8835") or limpa in {"4", "4️⃣"}:
        numero = next((t.upper() for t in limpa.split() if t.upper().startswith("PED-")), "PED-8841")
        return (
            f"**{numero}**\n\n"
            "- Cliente: Mercado Norte\n"
            "- Status: **Em trânsito** (saiu ontem às 16h)\n"
            "- Previsão de entrega: amanhã até 14h\n"
            "- Transportadora: Rápido Sul\n\n"
            "Quer que eu avise o cliente ou escale para a transportadora?"
        )
    return (
        f"Veja as opções, {nome}:\n\n"
        "1️⃣ Pedidos do dia  •  2️⃣ Atrasados  •  3️⃣ Separação  •  4️⃣ Rastrear\n\n"
        "Digite *oi* para o menu."
    )


def _menu_vendas_varejo() -> str:
    return (
        "Como posso ajudar nas vendas?\n\n"
        "1️⃣ **Catálogo** — produtos e disponibilidade\n"
        "2️⃣ **Orçamento** — montar proposta rápida\n"
        "3️⃣ **Condições comerciais** — prazo e desconto\n"
        "4️⃣ **Oportunidades** — funil do varejo\n\n"
        "Digite o número ou escreva (ex.: *estoque*, *orçamento*)."
    )


def _resposta_vendas_varejo(pergunta: str, payload: dict | None = None) -> str:
    nome = _primeiro_nome(payload)
    limpa = pergunta.strip()
    if _contem(limpa, "ola", "oi", "oie", "bom dia", "hey"):
        return (
            f"Oi, {nome}! Sou o **Assistente de Vendas Varejo**.\n\n"
            f"{_menu_vendas_varejo()}"
        )
    if _contem(limpa, "menu", "voltar", "inicio", "início"):
        return _menu_vendas_varejo()
    if limpa in {"1", "1️⃣"} or _contem(limpa, "catalogo", "catálogo", "estoque", "produto", "disponib"):
        return (
            "Consultas frequentes hoje:\n\n"
            "- **Kit churrasco premium** — 142 un. (todas as lojas)\n"
            "- **Smart TV 55\"** — 8 un. (só CD central)\n"
            "- **Fone bluetooth X200** — ruptura em 3 lojas\n\n"
            "Informe SKU ou nome do produto para detalhar preço e estoque por loja."
        )
    if limpa in {"2", "2️⃣"} or _contem(limpa, "orcamento", "orçamento", "proposta"):
        return (
            "Para montar um orçamento, me passe:\n\n"
            "1. **Cliente** (nome ou CNPJ)\n"
            "2. **Itens** (SKU ou descrição)\n"
            "3. **Quantidade** e **loja** de retirada/entrega\n\n"
            "Exemplo: *Orçamento Loja Beta — 10x Kit churrasco — retirada Campinas*."
        )
    if limpa in {"3", "3️⃣"} or _contem(limpa, "condicao", "condição", "desconto", "prazo", "pagamento"):
        return (
            "Condições padrão do varejo:\n\n"
            "- Até **5%** de desconto à vista (gerente aprova)\n"
            "- **30/60** para clientes cadastrados (análise de crédito)\n"
            "- Frete grátis acima de **R$ 499** na região metropolitana\n\n"
            "Descontos acima de 5% exigem alçada comercial."
        )
    if limpa in {"4", "4️⃣"} or _contem(limpa, "oportunidade", "funil", "pipeline"):
        return (
            "Funil varejo — **R$ 218 mil** em 9 oportunidades abertas:\n\n"
            "- **Loja Beta** — R$ 28,5 mil (orçamento enviado)\n"
            "- **Rede Mercado Sul** — R$ 64 mil (negociação)\n"
            "- **3 leads** novos da campanha de outubro\n\n"
            "Quer detalhar a Rede Mercado Sul ou registrar follow-up?"
        )
    if _contem(limpa, "kit churrasco", "smart tv", "x200"):
        return (
            "**Kit churrasco premium** — R$ 189,90 | 142 un. no CD\n"
            "Margem estimada: **22%** | Promoção vigente até domingo.\n\n"
            "Posso incluir no orçamento ou verificar outra loja."
        )
    return (
        f"Escolha uma opção, {nome}:\n\n"
        "1️⃣ Catálogo  •  2️⃣ Orçamento  •  3️⃣ Condições  •  4️⃣ Oportunidades\n\n"
        "Digite *oi* para recomeçar."
    )


def _resposta_generica(_pergunta: str) -> str:
    return (
        "Consigo te ajudar com o que estiver em aberto no time. "
        "Me diga o tema — fila, números do mês, pessoas, pipeline ou sistemas — "
        "que eu organizo a resposta."
    )


_DESPACHANTES = {
    "demo-atendimento": _resposta_atendimento,
    "demo-financeiro": _resposta_financeiro,
    "demo-vendas": _resposta_vendas,
    "demo-ti": _resposta_ti,
    "chat-agente-custos": _resposta_custos,
}


def responder_agente_interno(url_webhook: str, payload: dict | None = None) -> str:
    """Responde no processo, sem HTTP externo."""
    slug = url_webhook.strip()
    prefixo = "interno://"
    if slug.startswith(prefixo):
        slug = slug[len(prefixo) :]
    slug = slug.strip().lower() or "desconhecido"
    pergunta = _texto_do_payload(payload)
    if slug in {"demo-rh", "assistente-rh"}:
        return _resposta_rh(pergunta, payload)
    if slug == "demo-advocacia":
        return _resposta_advocacia(pergunta, payload)
    if slug == "demo-pedidos":
        return _resposta_pedidos(pergunta, payload)
    if slug == "demo-vendas-varejo":
        return _resposta_vendas_varejo(pergunta, payload)
    if slug.startswith("catalogo-"):
        from app.servicos.catalogo_store_demo import responder_catalogo

        return responder_catalogo(slug, pergunta)
    gerador = _DESPACHANTES.get(slug, _resposta_generica)
    return gerador(pergunta)
