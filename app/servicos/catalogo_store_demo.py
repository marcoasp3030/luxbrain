"""Catálogo ampliado da AI Store — somente homologação, 100% mockado.

Cada item vira uma `ConexaoAgente` com webhook `interno://catalogo-<slug>`,
então nada aqui chama serviço externo. Os que estão `ativo` podem ser
contratados e respondem no chat com dados simulados (ver `responder_catalogo`).
"""

from __future__ import annotations

import re
import unicodedata

EM_DEV = "em_desenvolvimento"
ATIVO = "ativo"

# (nome, categoria, nível, descrição, status)
_ITENS: tuple[tuple[str, str, str, str, str], ...] = (
    # ---------- Analistas ----------
    ("Analista de CRM", "Vendas", "Analista",
     "Assistente inteligente para analisar dados do CRM, acompanhar clientes, oportunidades e etapas do funil "
     "comercial. Ajuda a identificar gargalos, prioridades e oportunidades de melhoria no processo de vendas.", ATIVO),
    ("Analista de Conciliação de Frente", "Financeiro", "Analista",
     "Concilia CT-e e NF-e de frete contra pedidos e tabelas contratadas. Aponta divergências de valor, duplicidades "
     "e documentos faltantes, e prioriza as pendências para o time financeiro. Status: em homologação (v0.1).", EM_DEV),
    ("Analista de Custos", "Financeiro", "Analista",
     "Analisa dados financeiros e operacionais para identificar custos, desvios e oportunidades de eficiência.", EM_DEV),
    ("Analista de DRE", "Financeiro", "Analista",
     "Transforma informações financeiras em uma visão gerencial de resultado, margem e principais desvios.", ATIVO),
    ("Analista de Fluxo de Caixa", "Financeiro", "Analista",
     "Analisa entradas, saídas e compromissos financeiros para aumentar a previsibilidade do caixa e apoiar cenários.", ATIVO),
    ("Analista de KPIs", "BI & Analytics", "Analista",
     "Transforma dados corporativos em indicadores confiáveis, comparáveis e acionáveis para a gestão.", ATIVO),
    ("Analista de LGPD", "Compliance", "Analista",
     "Apoia o monitoramento da conformidade com LGPD e políticas internas de privacidade e proteção de dados.", EM_DEV),
    ("Analista de Logística", "Logística", "Analista",
     "Analisa prazos, custos, volumes e exceções para otimizar a operação logística.", ATIVO),
    ("Analista de Performance", "Operações", "Analista",
     "Diagnostica a performance empresarial e operacional usando métricas, tendências e comparativos.", EM_DEV),
    ("Analista de Pipeline", "Vendas", "Analista",
     "Profissional responsável pelo acompanhamento e gestão do pipeline de vendas, analisando oportunidades e etapas "
     "do processo comercial. Atua na identificação de gargalos e otimização do fluxo para aumentar conversões e "
     "resultados.", ATIVO),
    ("Analista de Produção", "Produção", "Analista",
     "Avalia desempenho produtivo, identificando gargalos, perdas, desvios e oportunidades de melhoria.", EM_DEV),
    ("Analista de Riscos", "Riscos", "Analista",
     "Identifica, classifica e prioriza riscos corporativos utilizando a metodologia oficial da organização.", EM_DEV),
    ("Analista de Supply", "Supply Chain", "Analista",
     "Analisa a cadeia de suprimentos para identificar riscos, gargalos e oportunidades de melhoria.", EM_DEV),
    # ---------- Assistentes ----------
    ("Analista de conversão", "Vendas", "Assistente",
     "Assistente inteligente para analisar conversões, identificar gargalos e acompanhar indicadores de desempenho "
     "comercial. Ajuda a encontrar oportunidades para melhorar resultados e aumentar vendas.", EM_DEV),
    ("Assistente Financeiro", "Financeiro", "Assistente",
     "Apoia rotinas financeiras no ERP, acompanhando contas, vencimentos, pendências e exceções para aumentar o "
     "controle operacional.", EM_DEV),
    ("Assistente Fiscal", "Fiscal", "Assistente",
     "Apoia rotinas fiscais por meio de conferências, organização de documentos e identificação de inconsistências.", ATIVO),
    ("Assistente de Aprovações", "Operações", "Assistente",
     "Orquestra fluxos de aprovação, identificando responsáveis, regras, pendências e histórico das solicitações.", EM_DEV),
    ("Assistente de Auditoria", "Auditoria", "Assistente",
     "Organiza evidências, achados e planos de ação para acelerar a preparação e acompanhamento de auditorias.", EM_DEV),
    ("Assistente de Compliance", "Compliance", "Assistente",
     "Apoia a execução de políticas e controles, acompanhando pendências, evidências e exceções com rastreabilidade.", EM_DEV),
    ("Assistente de Compras", "Compras", "Assistente",
     "Apoia todo o ciclo de compras, acompanhando solicitações, pedidos, fornecedores, prazos e divergências.", ATIVO),
    ("Assistente de Documentação", "Operações", "Assistente",
     "Automatiza a organização, atualização, versionamento e padronização da documentação oficial.", EM_DEV),
    ("Assistente de Estoque", "Estoque", "Assistente",
     "Monitora estoques, identificando riscos de ruptura, excessos e necessidades de reposição.", ATIVO),
    ("Assistente de Operações", "Operações", "Assistente",
     "Apoia a rotina operacional do dia a dia. Consulta status de processos, identifica pendências e gargalos, gera "
     "resumos de ocorrências e encaminha as ações prioritárias ao responsável. Status: em homologação (v0.1).", EM_DEV),
    ("Assistente de PCP", "Produção", "Assistente",
     "Apoia o planejamento e controle da produção, acompanhando ordens, materiais, capacidade e exceções.", EM_DEV),
    # ---------- Especialistas ----------
    ("Especialista Financeiro Multiunidades", "Franquias", "Especialista",
     "Consolida informações financeiras de diferentes unidades e sistemas em uma visão comparável de resultado e caixa.", EM_DEV),
    ("Especialista de API Marketplace", "Marketplace", "Especialista",
     "Apoia integrações externas via APIs, orientando autenticação, endpoints, permissões e diagnóstico de erros.", EM_DEV),
    ("Especialista de Analytics Preditivo", "BI & Analytics", "Especialista",
     "Utiliza dados históricos e operacionais para gerar sinais preditivos que apoiem decisões futuras.", EM_DEV),
    ("Especialista de Anomalias e Alertas", "Franquias", "Especialista",
     "Detecta desvios relevantes antes que se transformem em impactos financeiros ou operacionais significativos.", EM_DEV),
    ("Especialista de Anomalias e Alertas Preditivos", "BI & Analytics", "Especialista",
     "Detecta antecipadamente desvios e eventos relevantes antes que gerem impactos significativos no negócio.", EM_DEV),
    ("Especialista de Análise de Tendências", "BI & Analytics", "Especialista",
     "Identifica tendências emergentes e mudanças persistentes nos dados, traduzindo-as em riscos ou oportunidades.", EM_DEV),
    ("Especialista de App Store de Agentes", "Marketplace", "Especialista",
     "Apoia a curadoria, classificação, publicação e governança do catálogo de agentes.", EM_DEV),
    ("Especialista de BI Executivo", "BI & Analytics", "Especialista",
     "Consolida dados corporativos em uma visão executiva 360º para apoiar decisões da liderança.", EM_DEV),
    ("Especialista de Benchmarking", "Franquias", "Especialista",
     "Compara unidades e marcas para identificar referências de excelência, gaps e boas práticas potencialmente "
     "replicáveis.", EM_DEV),
    ("Especialista de Billing", "Financeiro", "Especialista",
     "Apoia a gestão de assinaturas, consumo, cobrança e utilização de agentes e serviços.", EM_DEV),
    ("Especialista de Board Reporting", "BI & Analytics", "Especialista",
     "Produz relatórios executivos automatizados para conselho e alta liderança com fatos, insights, riscos e decisões.", EM_DEV),
    ("Especialista de Cenários e Simulações", "Franquias", "Especialista",
     "Permite testar decisões antes da execução, simulando possíveis impactos financeiros e operacionais no portfólio.", EM_DEV),
    ("Especialista de Certificação de Agentes", "Marketplace", "Especialista",
     "Valida critérios técnicos, funcionais, de qualidade e segurança antes da certificação e publicação de agentes.", EM_DEV),
    ("Especialista de Cliente & Venda", "Varejo", "Especialista",
     "Analisa comportamento de compra para aumentar frequência, ticket médio, retenção e valor dos clientes.", EM_DEV),
    ("Especialista de Controladoria", "Financeiro", "Especialista",
     "Integra informações financeiras, orçamento, controles e resultados para apoiar a gestão e tomada de decisão.", EM_DEV),
    ("Especialista de Cross-Client Insights", "BI & Analytics", "Especialista",
     "Gera insights agregados e anonimizados a partir de padrões identificados entre diferentes clientes.", EM_DEV),
    ("Especialista de Decisão e Cenários", "Planejamento", "Especialista",
     "Estrutura decisões comparando alternativas, impactos, riscos, premissas e trade-offs.", EM_DEV),
    ("Especialista de Engenharia", "Engenharia", "Especialista",
     "Apoia decisões técnicas complexas por meio de análise estruturada, evidências e conhecimento especializado.", EM_DEV),
    ("Especialista de Estoque & Compras", "Varejo", "Especialista",
     "Identifica riscos de ruptura e excesso e recomenda compras ou transferências para otimizar disponibilidade e "
     "capital.", EM_DEV),
    ("Especialista de Expansão", "Franquias", "Especialista",
     "Apoia decisões de abertura, aquisição e expansão considerando potencial, investimento, riscos e retorno esperado.", EM_DEV),
    ("Especialista de Exportação de Dados", "BI & Analytics", "Especialista",
     "Permite a extração estruturada, segura e governada de dados para sistemas e consumidores externos.", EM_DEV),
    ("Especialista de Financeiro & Estratégico", "Varejo", "Especialista",
     "Conecta operação e finanças para mostrar rentabilidade, geração de caixa e impacto econômico das decisões.", EM_DEV),
    ("Especialista de Forecast e Simulações", "Planejamento", "Especialista",
     "Projeta cenários futuros e realiza simulações para apoiar planejamento e tomada de decisão.", EM_DEV),
    ("Especialista de Gestão de Parceiros", "Parceiros", "Especialista",
     "Analisa performance, oportunidades e riscos do ecossistema de parceiros para orientar ações de desenvolvimento.", EM_DEV),
    ("Especialista de Gestão de Projetos", "Projetos", "Especialista",
     "Apoia a gestão de projetos e portfólio acompanhando prazos, custos, riscos, dependências e entregas.", EM_DEV),
    ("Especialista de Governança Corporativa", "Governança", "Especialista",
     "Apoia decisões relacionadas a governança, políticas, responsabilidades, controles e estruturas corporativas.", EM_DEV),
    ("Especialista de Inteligência Executiva", "BI & Analytics", "Especialista",
     "Transforma dados corporativos em inteligência executiva, destacando resultados, riscos, oportunidades e "
     "prioridades estratégicas.", EM_DEV),
    ("Especialista de Inteligência de Monetização", "Financeiro", "Especialista",
     "Analisa consumo, valor entregue e receita para apoiar estratégias de monetização de agentes e serviços.", EM_DEV),
    ("Especialista de Inteligência do Portfólio", "Franquias", "Especialista",
     "Consolida uma visão executiva 360º de franquias, marcas e unidades para acompanhar performance e prioridades.", EM_DEV),
    ("Especialista de KPI em Tempo Real", "BI & Analytics", "Especialista",
     "Monitora indicadores críticos em tempo real e contextualiza alterações, anomalias e alertas relevantes.", EM_DEV),
    ("Especialista de Manutenção", "Manutenção", "Especialista",
     "Analisa falhas, manutenção e riscos para aumentar a disponibilidade e confiabilidade dos ativos.", EM_DEV),
    ("Especialista de Margem, Pricing & Promoções", "Varejo", "Especialista",
     "Analisa preço, custo, margem, mix e promoções para proteger e ampliar a rentabilidade das vendas.", ATIVO),
    ("Especialista de Marketplace", "Marketplace", "Especialista",
     "Apoia a descoberta, comparação, seleção e utilização dos agentes disponíveis no marketplace.", EM_DEV),
    ("Especialista de Memória de Insights", "BI & Analytics", "Especialista",
     "Preserva e recupera aprendizados e insights anteriores para reutilização em novos contextos e decisões.", EM_DEV),
    ("Especialista de Motor de Recomendações", "BI & Analytics", "Especialista",
     "Gera recomendações personalizadas e acionáveis utilizando contexto, dados disponíveis e objetivos definidos.", EM_DEV),
    ("Especialista de Orquestração Executiva", "Franquias", "Especialista",
     "Coordena os demais especialistas e transforma análises dispersas em uma agenda executiva única e priorizada.", EM_DEV),
    ("Especialista de Performance", "Operações", "Especialista",
     "Transforma indicadores operacionais em diagnósticos de desempenho e ações de melhoria.", EM_DEV),
    ("Especialista de Performance & Oportunidades", "Varejo", "Especialista",
     "Identifica gaps, desvios e oportunidades por loja, categoria e canal para aumentar receita e priorizar ações.", EM_DEV),
    ("Especialista de Performance das Franquias", "Franquias", "Especialista",
     "Compara marcas, unidades e regiões para identificar gaps, tendências e referências de alta performance.", ATIVO),
    ("Especialista de Planejamento", "Planejamento", "Especialista",
     "Apoia o planejamento integrado, equilibrando demanda, capacidade, recursos e restrições operacionais.", EM_DEV),
    ("Especialista de Qualidade", "Qualidade", "Especialista",
     "Identifica causas estruturais de problemas de qualidade e apoia ações de melhoria contínua.", EM_DEV),
    ("Especialista de ROI e Value Tracking", "Financeiro", "Especialista",
     "Mede o valor e o retorno gerados por agentes e pela plataforma, conectando uso e automação a resultados.", EM_DEV),
    ("Especialista de Ratings & Reviews", "Marketplace", "Especialista",
     "Analisa avaliações e feedback dos usuários para identificar tendências e oportunidades de evolução dos agentes.", EM_DEV),
    ("Especialista de Relatórios Customizáveis", "BI & Analytics", "Especialista",
     "Cria relatórios personalizados combinando métricas, fontes, filtros, periodicidade e narrativas.", EM_DEV),
    ("Especialista de Rentabilidade", "Franquias", "Especialista",
     "Avalia quais franquias, marcas e unidades realmente geram valor considerando receita, margem, custos e capital "
     "investido.", EM_DEV),
    ("Especialista de SDK para Desenvolvedores", "Marketplace", "Especialista",
     "Apoia desenvolvedores na integração, utilização e extensão da plataforma e de seus agentes.", EM_DEV),
    ("Especialista de Scenario Builder", "Planejamento", "Especialista",
     "Constrói cenários estratégicos combinando múltiplas variáveis, premissas e hipóteses.", EM_DEV),
    ("Especialista de Segurança da Informação", "Segurança da Informação", "Especialista",
     "Analisa riscos de segurança relacionados a dados, acessos e operações e apoia seu tratamento.", EM_DEV),
)


def slug_catalogo(nome: str) -> str:
    limpo = unicodedata.normalize("NFKD", nome).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", limpo).strip("-")


def url_webhook_catalogo(nome: str) -> str:
    return f"interno://catalogo-{slug_catalogo(nome)}"


CATALOGO_STORE_DEMO: tuple[dict[str, str], ...] = tuple(
    {"nome_agente": n, "categoria": c, "nivel_comercial": nv, "descricao": d, "status": s}
    for n, c, nv, d, s in _ITENS
)
NOMES_CATALOGO_STORE = frozenset(item["nome_agente"] for item in CATALOGO_STORE_DEMO)
_POR_SLUG = {slug_catalogo(item["nome_agente"]): item for item in CATALOGO_STORE_DEMO}


def _norm(texto: str) -> str:
    limpo = unicodedata.normalize("NFKD", (texto or "").casefold())
    return "".join(ch for ch in limpo if not unicodedata.combining(ch))


def _resposta_pipeline(pergunta: str) -> str:
    p = _norm(pergunta)
    if any(t in p for t in ("gargalo", "trav", "parad", "lento")):
        return (
            "**Gargalos do pipeline (últimos 30 dias)**\n\n"
            "• **Proposta → Negociação:** 41% de conversão (meta 55%). 9 propostas paradas há mais de 12 dias.\n"
            "• **Qualificação:** tempo médio subiu de 4 para 7 dias — 3 SDRs com fila acima de 25 leads.\n"
            "• **Fechamento:** 2 contratos aguardando jurídico há 8 dias (R$ 186 mil).\n\n"
            "Sugestão: priorizar follow-up nas 9 propostas e liberar o jurídico nos 2 contratos de maior valor."
        )
    if any(t in p for t in ("previs", "forecast", "fechar", "meta")):
        return (
            "**Forecast do mês**\n\n"
            "• Meta: R$ 1,20 mi · Fechado: R$ 640 mil (53%)\n"
            "• Commit (prob. ≥ 70%): R$ 390 mil · Best case: R$ 520 mil\n"
            "• Projeção ponderada: **R$ 1,08 mi (90% da meta)**\n\n"
            "Para bater a meta faltam ~R$ 120 mil — as 3 maiores oportunidades em negociação cobrem esse gap."
        )
    if any(t in p for t in ("oportunidade", "prioridade", "top", "maior")):
        return (
            "**Top oportunidades em aberto**\n\n"
            "1. Grupo Aurora — R$ 148 mil · Negociação · 75%\n"
            "2. Rede Vértice — R$ 96 mil · Proposta · 60%\n"
            "3. Metalúrgica Sul — R$ 82 mil · Negociação · 70%\n"
            "4. Clínica Horizonte — R$ 54 mil · Qualificação · 35%\n\n"
            "As 3 primeiras somam R$ 326 mil e têm reunião marcada nesta semana."
        )
    if any(t in p for t in ("convers", "taxa", "funil", "etapa")):
        return (
            "**Conversão por etapa**\n\n"
            "• Lead → Qualificado: 38%\n"
            "• Qualificado → Proposta: 52%\n"
            "• Proposta → Negociação: 41% ⚠️\n"
            "• Negociação → Ganho: 63%\n\n"
            "Conversão total do funil: **5,1%** (mês anterior: 5,8%). A queda vem da etapa de proposta."
        )
    return (
        "Olá! Sou o **Analista de Pipeline**. Hoje o funil tem **64 oportunidades abertas** "
        "somando **R$ 2,3 mi**, com projeção de 90% da meta do mês.\n\n"
        "Posso detalhar: **gargalos**, **forecast do mês**, **top oportunidades** ou **conversão por etapa**."
    )


def _responder_roteiro(roteiro: dict, pergunta: str) -> str:
    from app.servicos.catalogo_store_roteiros import TEMAS_DE_SAUDACAO

    p = _norm(pergunta).strip()
    palavras = set(re.findall(r"[a-z0-9]+", p))
    if not p or any((t in palavras) if " " not in t else (t in p) for t in TEMAS_DE_SAUDACAO):
        return str(roteiro["intro"])
    for termos, resposta in roteiro["temas"]:  # type: ignore[union-attr]
        if any(t in p for t in termos):
            return resposta
    return (
        "Ainda não tenho essa visão na demonstração, mas posso te ajudar com outros temas.\n\n"
        + str(roteiro["intro"]).split("\n\n", 1)[-1]
    )


def responder_catalogo(slug: str, pergunta: str) -> str:
    """Resposta simulada para agentes `interno://catalogo-*`."""
    from app.servicos.catalogo_store_roteiros import ROTEIROS

    chave = slug.removeprefix("catalogo-")
    if chave == "analista-de-pipeline":
        return _resposta_pipeline(pergunta)
    if chave in ROTEIROS:
        return _responder_roteiro(ROTEIROS[chave], pergunta)
    item = _POR_SLUG.get(chave)
    if not item:
        return "Este agente está em preparação. Em breve ele responderá com os dados da sua empresa."
    return (
        f"Olá! Sou o **{item['nome_agente']}** ({item['categoria']}).\n\n"
        f"{item['descricao']}\n\n"
        "Esta é uma versão de demonstração: me diga o tema e eu monto a análise com dados simulados."
    )
