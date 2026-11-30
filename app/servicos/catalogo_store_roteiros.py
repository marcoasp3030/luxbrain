"""Roteiros mockados dos agentes contratáveis da AI Store (somente homologação).

Cada roteiro tem:
- `intro`: apresentação + menu (resposta quando nenhum tema bate);
- `temas`: lista de (palavras-chave sem acento, resposta). O primeiro tema cuja
  palavra-chave aparece na pergunta vence.

Os números são fictícios e coerentes entre si, só para demonstração.
"""

from __future__ import annotations

Roteiro = dict[str, object]

ROTEIROS: dict[str, Roteiro] = {
    # ------------------------------------------------------------------ Vendas
    "analista-de-crm": {
        "intro": (
            "Olá! Sou o **Analista de CRM**. Sua base tem **4.820 clientes ativos** e **312 oportunidades abertas**.\n\n"
            "Posso te mostrar: **clientes em risco**, **follow-ups atrasados**, **saúde da base** ou **origem dos leads**."
        ),
        "temas": [
            (("risco", "churn", "perder", "cancel"),
             "**Clientes com risco de churn**\n\n"
             "• **27 clientes** sem compra há mais de 90 dias (R$ 410 mil/ano em receita)\n"
             "• 9 deles abriram reclamação no último mês\n"
             "• Top 3: Grupo Lume, Rede Alfa e Construtora Pires\n\n"
             "Sugestão: contato do gerente de conta ainda esta semana com os 9 que reclamaram."),
            (("follow", "atrasad", "retorno", "contato", "esquec"),
             "**Follow-ups atrasados**\n\n"
             "• **48 atividades vencidas** — 31 ligações e 17 e-mails\n"
             "• 3 vendedores concentram 60% dos atrasos\n"
             "• 12 delas são de oportunidades acima de R$ 50 mil\n\n"
             "Quer que eu liste as 12 de maior valor?"),
            (("saude", "base", "duplic", "cadastro", "qualidade"),
             "**Saúde da base do CRM**\n\n"
             "• Cadastros completos: **81%** (meta 90%)\n"
             "• **214 contatos duplicados** identificados\n"
             "• 9% dos clientes sem segmento definido\n\n"
             "Corrigir duplicados e segmento melhora a precisão do forecast em ~6%."),
            (("origem", "lead", "canal", "campanha", "marketing"),
             "**Origem dos leads (últimos 90 dias)**\n\n"
             "• Indicação: 32% · conversão 14%\n"
             "• Site/orgânico: 28% · conversão 6%\n"
             "• Mídia paga: 25% · conversão 3%\n"
             "• Eventos: 15% · conversão 9%\n\n"
             "Indicação converte 4× mais que mídia paga — vale um programa de indicação."),
        ],
    },
    # ------------------------------------------------------------- Financeiro
    "analista-de-dre": {
        "intro": (
            "Olá! Sou o **Analista de DRE**. O resultado de outubro já está fechado.\n\n"
            "Pergunte sobre: **resultado do mês**, **margem**, **despesas que fugiram** ou **comparativo com orçamento**."
        ),
        "temas": [
            (("margem", "bruta", "ebitda", "rentab"),
             "**Margens de outubro**\n\n"
             "• Margem bruta: **38,2%** (set: 39,5%)\n"
             "• Margem EBITDA: **14,1%** (set: 15,8%)\n"
             "• Margem líquida: **8,7%**\n\n"
             "A queda veio do custo de frete (+18%) e do mix com mais produtos de linha básica."),
            (("despesa", "custo", "gasto", "fugiu", "desvio"),
             "**Despesas acima do previsto**\n\n"
             "1. Fretes: +R$ 64 mil (+18%)\n"
             "2. Manutenção: +R$ 21 mil (+12%)\n"
             "3. Software e licenças: +R$ 11 mil (+9%)\n\n"
             "Essas 3 linhas explicam 78% do desvio total de despesas."),
            (("orcamento", "orcado", "budget", "previsto", "meta"),
             "**Realizado × Orçado (outubro)**\n\n"
             "• Receita líquida: R$ 4,12 mi × R$ 4,30 mi (**−4,2%**)\n"
             "• Custos: R$ 2,55 mi × R$ 2,49 mi (**+2,4%**)\n"
             "• EBITDA: R$ 581 mil × R$ 720 mil (**−19%**)\n\n"
             "Acumulado do ano segue 3% acima do orçamento, apesar do mês fraco."),
            (("resultado", "lucro", "dre", "fechou", "mes"),
             "**DRE resumida — outubro**\n\n"
             "• Receita líquida: **R$ 4,12 mi**\n"
             "• (−) CMV: R$ 2,55 mi\n"
             "• Lucro bruto: R$ 1,57 mi\n"
             "• (−) Despesas operacionais: R$ 991 mil\n"
             "• **EBITDA: R$ 581 mil** · Lucro líquido: **R$ 358 mil**"),
        ],
    },
    "analista-de-fluxo-de-caixa": {
        "intro": (
            "Olá! Sou o **Analista de Fluxo de Caixa**. Saldo consolidado hoje: **R$ 1,34 mi**.\n\n"
            "Posso projetar: **próximas semanas**, **pagamentos da semana**, **recebíveis em atraso** ou **cenário pessimista**."
        ),
        "temas": [
            (("pessim", "cenario", "simul", "e se", "pior"),
             "**Cenário pessimista (inadimplência +50%, receita −10%)**\n\n"
             "• Saldo mínimo cai para **R$ 64 mil** na semana 3\n"
             "• Não há saldo negativo, mas a folga fica abaixo do caixa mínimo (R$ 150 mil)\n\n"
             "Recomendação: deixar pré-aprovada uma antecipação de R$ 200 mil."),
            (("pagar", "pagamento", "vence", "vencimento", "contas a pagar"),
             "**Pagamentos desta semana — R$ 612 mil**\n\n"
             "• Fornecedores: R$ 348 mil (14 títulos)\n"
             "• Impostos: R$ 171 mil (dia 20)\n"
             "• Aluguel e utilidades: R$ 93 mil\n\n"
             "Tudo coberto pelo saldo atual."),
            (("receb", "atraso", "inadimpl", "cliente devendo"),
             "**Recebíveis em atraso — R$ 287 mil**\n\n"
             "• Até 30 dias: R$ 164 mil (22 títulos)\n"
             "• 31 a 60 dias: R$ 78 mil (7 títulos)\n"
             "• Acima de 60 dias: R$ 45 mil (3 títulos)\n\n"
             "3 clientes somam 52% do atraso — vale acionar a cobrança ainda hoje."),
            (("semana", "projec", "proxim", "previs", "caixa"),
             "**Projeção das próximas 4 semanas**\n\n"
             "• Sem. 1: R$ 1,21 mi\n"
             "• Sem. 2: R$ 1,05 mi\n"
             "• Sem. 3: **R$ 182 mil** ⚠️ (folha + impostos)\n"
             "• Sem. 4: R$ 640 mil\n\n"
             "Antecipar 2 recebíveis de R$ 95 mil deixa a semana 3 confortável."),
        ],
    },
    # ---------------------------------------------------------- BI & Analytics
    "analista-de-kpis": {
        "intro": (
            "Olá! Sou o **Analista de KPIs**. Acompanho **24 indicadores** da empresa.\n\n"
            "Pergunte: **painel geral**, **o que piorou**, **o que melhorou** ou **indicadores comerciais**."
        ),
        "temas": [
            (("piorou", "ruim", "caiu", "alerta", "vermelho"),
             "**Indicadores em alerta**\n\n"
             "• Churn: 1,9% → **2,4%** 🔴\n"
             "• Prazo médio de entrega: 3,1 → **3,8 dias** 🔴\n"
             "• Margem EBITDA: 15,8% → **14,1%** 🟠\n\n"
             "Churn e entrega estão ligados: 40% dos cancelamentos citam atraso."),
            (("melhor", "subiu", "positivo", "verde"),
             "**Indicadores que melhoraram**\n\n"
             "• Ticket médio: **+6%** (R$ 1.840)\n"
             "• NPS: 58 → **62**\n"
             "• Produtividade por vendedor: **+9%**"),
            (("comercial", "venda", "conversao", "ticket"),
             "**KPIs comerciais**\n\n"
             "• Receita: R$ 4,12 mi (96% da meta)\n"
             "• Conversão do funil: 5,1%\n"
             "• Ticket médio: R$ 1.840\n"
             "• CAC: R$ 920 · LTV/CAC: **4,3×**"),
            (("painel", "geral", "resumo", "todos", "visao"),
             "**Painel geral — 24 indicadores**\n\n"
             "🟢 17 dentro da meta · 🟠 4 em atenção · 🔴 3 fora da meta\n\n"
             "Fora da meta: churn, prazo de entrega e custo de frete. "
             "Quer o detalhe de algum deles?"),
        ],
    },
    # --------------------------------------------------------------- Logística
    "analista-de-logistica": {
        "intro": (
            "Olá! Sou o **Analista de Logística**. Hoje temos **1.240 entregas em rota**, com **94,1% no prazo** no mês.\n\n"
            "Posso falar de: **entregas em risco**, **transportadoras**, **custo de frete** ou **devoluções**."
        ),
        "temas": [
            (("risco", "atras", "prazo", "sla"),
             "**Entregas com risco de atraso — 23**\n\n"
             "• 15 na rota SP → PR (Transportadora Rápida Sul)\n"
             "• 5 aguardando coleta há mais de 24h\n"
             "• 3 com endereço a confirmar\n\n"
             "A rota SP → PR piorou 1,8 dia na média — vale abrir chamado com a transportadora."),
            (("transportador", "parceiro", "ranking", "melhor"),
             "**Ranking de transportadoras (mês)**\n\n"
             "1. TransLog Brasil — 97,8% no prazo · R$ 18,40/kg\n"
             "2. ViaExpress — 95,2% · R$ 16,90/kg\n"
             "3. Rápida Sul — **88,4%** · R$ 15,10/kg ⚠️\n\n"
             "A Rápida Sul é a mais barata, mas responde por 61% dos atrasos."),
            (("custo", "frete", "economi", "reduz"),
             "**Custo de frete**\n\n"
             "• Mês: **R$ 418 mil** (+18% contra a média)\n"
             "• 4 rotas com tabela vencida pagando valor spot\n"
             "• Cargas fracionadas no Nordeste: potencial de **−R$ 38 mil/mês** se consolidadas"),
            (("devolu", "avaria", "reentreg"),
             "**Devoluções e avarias**\n\n"
             "• Devoluções: 2,1% das entregas (meta 1,5%)\n"
             "• Principal motivo: cliente ausente (44%)\n"
             "• Avarias: 0,6%, concentradas em 2 CDs"),
        ],
    },
    # ----------------------------------------------------------------- Estoque
    "assistente-de-estoque": {
        "intro": (
            "Olá! Sou o **Assistente de Estoque**. Você tem **3.210 SKUs** ativos, com cobertura média de **38 dias**.\n\n"
            "Posso mostrar: **risco de ruptura**, **excesso de estoque**, **itens parados** ou **sugestão de reposição**."
        ),
        "temas": [
            (("ruptur", "faltar", "acabar", "falta"),
             "**Risco de ruptura (cobertura < 5 dias) — 8 itens**\n\n"
             "• Resina R-210 — 3 dias · pedido chega em 7 ⚠️\n"
             "• Embalagem cx-40 — 4 dias · sem pedido aberto ⚠️\n"
             "• Parafuso M8 inox — 4 dias · pedido chega em 2\n\n"
             "2 itens vão faltar antes do pedido chegar — recomendo compra emergencial."),
            (("excesso", "sobra", "muito", "capital"),
             "**Excesso de estoque**\n\n"
             "• **146 SKUs** com cobertura acima de 120 dias\n"
             "• Capital parado: **R$ 1,1 mi**\n"
             "• 62% concentrado na linha de acessórios"),
            (("parad", "obsolet", "sem giro", "encalh"),
             "**Itens sem giro há 180+ dias**\n\n"
             "• 89 SKUs · R$ 312 mil em estoque\n"
             "• 23 deles já fora de linha\n\n"
             "Sugestão: promoção de liquidação ou devolução negociada ao fornecedor."),
            (("repor", "reposic", "compra", "pedido"),
             "**Sugestão de reposição desta semana**\n\n"
             "• 34 itens abaixo do ponto de pedido\n"
             "• Valor sugerido: **R$ 186 mil**\n"
             "• 6 itens com prioridade alta (ruptura em até 7 dias)\n\n"
             "Posso enviar a lista para Compras."),
        ],
    },
    # ----------------------------------------------------------------- Compras
    "assistente-de-compras": {
        "intro": (
            "Olá! Sou o **Assistente de Compras**. Há **57 pedidos em aberto** somando **R$ 2,4 mi**.\n\n"
            "Posso ajudar com: **pedidos atrasados**, **cotações em andamento**, **divergências** ou **fornecedores**."
        ),
        "temas": [
            (("atras", "prazo", "entrega"),
             "**Pedidos atrasados — 14**\n\n"
             "• 6 críticos para a produção\n"
             "• Fornecedor Beta concentra 7 atrasos\n"
             "• Maior atraso: PC-10482 (9 dias, R$ 84 mil)"),
            (("cotac", "orcamento", "propost", "comparar"),
             "**Cotações em andamento — 9**\n\n"
             "• Chapas de aço: 3 propostas · melhor preço **Fornecedor Gama** (−7%)\n"
             "• Embalagens: 2 propostas · aguardando 1 fornecedor\n"
             "• Serviço de manutenção: 4 propostas · prazo de decisão amanhã"),
            (("diverg", "nota", "recebimento", "diferen"),
             "**Divergências pedido × nota × recebimento**\n\n"
             "• **11 notas** com preço acima do pedido (total +R$ 18,6 mil)\n"
             "• 4 recebimentos com quantidade menor\n"
             "• 2 notas sem pedido vinculado\n\n"
             "Recomendo bloquear o pagamento das 11 até a correção."),
            (("fornecedor", "avalia", "desempenho", "ranking"),
             "**Avaliação de fornecedores (trimestre)**\n\n"
             "• Melhor: Fornecedor Alfa — 98% no prazo, 0 divergências\n"
             "• Pior: Fornecedor Beta — **79% no prazo**, 6 divergências\n\n"
             "Vale buscar alternativa homologada para os itens do Beta."),
        ],
    },
    # ------------------------------------------------------------------ Fiscal
    "assistente-fiscal": {
        "intro": (
            "Olá! Sou o **Assistente Fiscal**. Conferi **1.932 notas** neste mês.\n\n"
            "Posso mostrar: **notas com erro**, **próximos prazos**, **notas canceladas** ou **resumo de impostos**."
        ),
        "temas": [
            (("erro", "problema", "inconsist", "diverg", "ncm", "cfop"),
             "**Notas com inconsistência — 12**\n\n"
             "• 8 com NCM diferente do cadastro\n"
             "• 4 com alíquota de ICMS incorreta\n"
             "• Impacto estimado: **R$ 9,4 mil**\n\n"
             "As 4 de ICMS precisam de carta de correção até sexta."),
            (("prazo", "obrigac", "sped", "entrega", "venc"),
             "**Próximos prazos fiscais**\n\n"
             "• 15/11 — EFD-Contribuições\n"
             "• 20/11 — ICMS e DIFAL\n"
             "• 25/11 — DCTFWeb\n\n"
             "Tudo em dia, exceto a EFD: faltam 3 notas de entrada para escriturar."),
            (("cancel", "denegad", "inutiliz"),
             "**Notas canceladas/denegadas no mês**\n\n"
             "• 17 canceladas (dentro do prazo)\n"
             "• 2 denegadas por irregularidade do destinatário\n"
             "• 1 faixa de numeração a inutilizar"),
            (("imposto", "tributo", "resumo", "apura"),
             "**Resumo de impostos (prévia de novembro)**\n\n"
             "• ICMS: R$ 214 mil\n"
             "• PIS/COFINS: R$ 152 mil\n"
             "• IPI: R$ 38 mil\n"
             "• **Total: R$ 404 mil** (+3% contra outubro)"),
        ],
    },
    # ------------------------------------------------------------------ Varejo
    "especialista-de-margem-pricing-promocoes": {
        "intro": (
            "Olá! Sou o **Especialista de Margem, Pricing & Promoções**. Margem média do mês: **29,4%**.\n\n"
            "Pergunte sobre: **promoções**, **produtos com margem baixa**, **preço da concorrência** ou **mix**."
        ),
        "temas": [
            (("promo", "desconto", "oferta", "campanha"),
             "**Resultado das promoções do mês**\n\n"
             "• \"Leve 3 pague 2\" bebidas: volume +22%, margem 31% → 19% · **−R$ 14 mil** 🔴\n"
             "• 15% off em higiene: volume +35%, margem 24% → 21% · **+R$ 22 mil** 🟢\n"
             "• Frete grátis acima de R$ 199: ticket +11% · **+R$ 31 mil** 🟢\n\n"
             "Recomendo encerrar a de bebidas e repetir a de frete grátis."),
            (("margem", "baixa", "prejuizo", "negativa"),
             "**Produtos com margem abaixo de 10% — 42 SKUs**\n\n"
             "• 18 com custo reajustado sem reajuste de preço\n"
             "• 9 vendidos abaixo do custo em 2 lojas\n\n"
             "Reajustar os 18 recupera cerca de **R$ 47 mil/mês** de margem."),
            (("concorr", "mercado", "preco", "caro", "barato"),
             "**Posicionamento de preço**\n\n"
             "• 64% dos itens alinhados ao mercado (±3%)\n"
             "• 21% acima — concentrados em mercearia\n"
             "• 15% abaixo — oportunidade de subir preço sem perder competitividade"),
            (("mix", "categoria", "participa"),
             "**Mix de vendas × margem**\n\n"
             "• Mercearia: 41% da receita · margem 22%\n"
             "• Higiene: 18% · margem 34%\n"
             "• Bebidas: 16% · margem 27%\n"
             "• Hortifrúti: 12% · margem 38%\n\n"
             "Aumentar exposição de higiene e hortifrúti eleva a margem média."),
        ],
    },
    # --------------------------------------------------------------- Franquias
    "especialista-de-performance-das-franquias": {
        "intro": (
            "Olá! Sou o **Especialista de Performance das Franquias**. A rede tem **42 unidades** em **4 regiões**.\n\n"
            "Posso comparar: **ranking das unidades**, **unidades abaixo da média**, **regiões** ou **boas práticas**."
        ),
        "temas": [
            (("abaixo", "pior", "atencao", "problema", "fraca"),
             "**Unidades abaixo da média — 6**\n\n"
             "• Margem média da rede: 14% · essas 6: entre 4% e 8%\n"
             "• 4 delas na região Sul, com o mesmo fornecedor de insumos\n"
             "• 2 com turnover de equipe acima de 8%/mês\n\n"
             "Sugestão: renegociar o fornecedor do Sul e acompanhar as 2 de turnover."),
            (("ranking", "melhor", "top", "destaque"),
             "**Top 5 unidades (margem)**\n\n"
             "1. Centro-BH — 21%\n"
             "2. Savassi — 19%\n"
             "3. Campinas Norte — 18%\n"
             "4. Moema — 18%\n"
             "5. Batel-Curitiba — 17%"),
            (("regiao", "regioes", "estado", "comparar"),
             "**Comparativo por região**\n\n"
             "• Sudeste: 18 unidades · margem 16%\n"
             "• Sul: 10 · margem **10%** ⚠️\n"
             "• Centro-Oeste: 8 · margem 15%\n"
             "• Nordeste: 6 · margem 13%"),
            (("pratica", "replic", "aprender", "referencia"),
             "**Boas práticas da Centro-BH (referência)**\n\n"
             "• Escala de equipe ajustada ao fluxo por hora (−9% em folha)\n"
             "• Compras em lote com 2 unidades vizinhas (−6% em insumos)\n"
             "• Ritual diário de 10 min com metas do dia\n\n"
             "Replicar nas 6 unidades fracas pode adicionar ~R$ 95 mil/mês."),
        ],
    },
}

TEMAS_DE_SAUDACAO = ("oi", "ola", "bom dia", "boa tarde", "boa noite", "ajuda", "menu", "o que voce faz")
