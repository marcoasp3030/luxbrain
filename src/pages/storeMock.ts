/**
 * Conteúdo mockado da AI Store (homologação): capacidades, integrações e uma
 * prévia de conversa por categoria. Nada aqui chama a API — é só vitrine.
 */

export type PerguntaPrevia = { pergunta: string; resposta: string }

export type DetalheCategoria = {
  capacidades: string[]
  integracoes: string[]
  perguntas: PerguntaPrevia[]
}

const D: Record<string, DetalheCategoria> = {
  Vendas: {
    capacidades: [
      'Lê o funil do CRM e aponta etapas com queda de conversão',
      'Prioriza oportunidades por valor, probabilidade e prazo',
      'Alerta sobre negócios parados e follow-ups atrasados',
      'Projeta o fechamento do mês contra a meta',
    ],
    integracoes: ['Salesforce', 'HubSpot', 'Pipedrive', 'RD Station'],
    perguntas: [
      {
        pergunta: 'Onde estou perdendo mais negócios?',
        resposta:
          'A maior perda está em **Proposta → Negociação**: 41% de conversão (meta 55%). São 9 propostas sem retorno há mais de 12 dias, somando **R$ 312 mil**.',
      },
      {
        pergunta: 'Vamos bater a meta do mês?',
        resposta:
          'Projeção ponderada de **R$ 1,08 mi (90% da meta)**. Fechar as 3 maiores negociações em andamento cobre o gap de R$ 120 mil.',
      },
    ],
  },
  Financeiro: {
    capacidades: [
      'Consolida receitas, despesas e resultado por centro de custo',
      'Detecta desvios contra orçamento e mês anterior',
      'Concilia documentos e aponta divergências de valor',
      'Projeta caixa e compromissos das próximas semanas',
    ],
    integracoes: ['SAP', 'TOTVS Protheus', 'Omie', 'Conta Azul', 'Bancos (OFX)'],
    perguntas: [
      {
        pergunta: 'Quais custos mais fugiram do orçamento?',
        resposta:
          'Três linhas concentram 78% do desvio: **Fretes** (+18%, R$ 64 mil), **Manutenção** (+12%, R$ 21 mil) e **Software** (+9%, R$ 11 mil). Fretes subiu por 4 rotas com tabela vencida.',
      },
      {
        pergunta: 'Como fica o caixa nas próximas 4 semanas?',
        resposta:
          'Saldo projetado positivo nas 4 semanas, com ponto mais baixo na **semana 3 (R$ 182 mil)** por causa da folha + impostos. Recomendo antecipar 2 recebíveis de R$ 95 mil.',
      },
    ],
  },
  'BI & Analytics': {
    capacidades: [
      'Unifica indicadores de várias fontes em uma visão única',
      'Explica variações: o que mudou, onde e por quê',
      'Detecta anomalias e tendências antes de virarem problema',
      'Gera resumos executivos automáticos',
    ],
    integracoes: ['Power BI', 'Looker', 'BigQuery', 'Snowflake', 'Planilhas'],
    perguntas: [
      {
        pergunta: 'O que mudou nos indicadores esta semana?',
        resposta:
          '3 movimentos relevantes: **ticket médio +6%**, **churn 1,9% → 2,4%** (concentrado no plano básico) e **NPS estável em 62**. O churn é o ponto de atenção.',
      },
      {
        pergunta: 'Tem alguma anomalia que eu deveria ver?',
        resposta:
          'Sim: o volume de pedidos da região Sul caiu **27% em 3 dias**, fora do padrão sazonal. Correlaciona com a mudança de transportadora no dia 4.',
      },
    ],
  },
  Compliance: {
    capacidades: [
      'Acompanha políticas, controles e evidências pendentes',
      'Mapeia tratamento de dados pessoais (LGPD)',
      'Aponta exceções e responsáveis com rastreabilidade',
      'Prepara relatórios para auditoria e comitês',
    ],
    integracoes: ['OneTrust', 'SharePoint', 'Google Drive', 'Jira'],
    perguntas: [
      {
        pergunta: 'Quais controles estão pendentes?',
        resposta:
          '**7 controles** sem evidência no trimestre — 3 de acesso a sistemas, 2 de retenção de dados e 2 de treinamento. O mais antigo vence em 5 dias.',
      },
      {
        pergunta: 'Estamos aderentes à LGPD?',
        resposta:
          'Aderência estimada de **84%**. Gaps: 2 sistemas sem base legal registrada e 14 solicitações de titulares fora do prazo de 15 dias.',
      },
    ],
  },
  Operações: {
    capacidades: [
      'Mostra o status dos processos em tempo real',
      'Identifica pendências, gargalos e responsáveis',
      'Resume ocorrências do dia em linguagem simples',
      'Encaminha ações prioritárias para quem resolve',
    ],
    integracoes: ['ERP', 'Jira', 'Microsoft Teams', 'Slack', 'E-mail'],
    perguntas: [
      {
        pergunta: 'Como está a operação agora?',
        resposta:
          '**92% dos processos no prazo.** 4 pendências críticas: 2 aprovações paradas há 3 dias e 2 ordens aguardando material. Já sinalizei os responsáveis.',
      },
      {
        pergunta: 'Qual o maior gargalo da semana?',
        resposta:
          'A etapa de **aprovação financeira**: tempo médio subiu de 1,2 para 3,4 dias por acúmulo em um único aprovador. Sugestão: definir um substituto.',
      },
    ],
  },
  Logística: {
    capacidades: [
      'Acompanha prazos de entrega e SLA por transportadora',
      'Compara custos de frete por rota e volume',
      'Sinaliza exceções: atrasos, avarias e devoluções',
      'Sugere ajustes de malha e consolidação de cargas',
    ],
    integracoes: ['TMS', 'WMS', 'Rastreamento de transportadoras', 'ERP'],
    perguntas: [
      {
        pergunta: 'Quais entregas estão em risco?',
        resposta:
          '**23 entregas** com risco de atraso, 15 delas na mesma transportadora (rota SP → PR). Prazo médio dessa rota subiu 1,8 dia.',
      },
      {
        pergunta: 'Onde posso reduzir custo de frete?',
        resposta:
          'Consolidar as cargas fracionadas da região Nordeste economizaria cerca de **R$ 38 mil/mês** (−14%).',
      },
    ],
  },
  Produção: {
    capacidades: [
      'Acompanha ordens de produção, capacidade e materiais',
      'Calcula OEE e identifica perdas por linha',
      'Antecipa falta de insumos para as próximas ordens',
      'Sugere reprogramação quando há exceções',
    ],
    integracoes: ['MES', 'ERP', 'Sensores IoT', 'Planilhas de PCP'],
    perguntas: [
      {
        pergunta: 'Qual linha está com pior desempenho?',
        resposta:
          'A **Linha 3**: OEE de 61% (meta 75%). 70% da perda vem de setup acima do padrão — média de 48 min contra 30 min previstos.',
      },
      {
        pergunta: 'Falta material para as próximas ordens?',
        resposta: '2 ordens da semana que vem dependem da **resina R-210**, com estoque para 3 dias. Recomendo antecipar o pedido.',
      },
    ],
  },
  Riscos: {
    capacidades: [
      'Classifica riscos por probabilidade e impacto',
      'Mantém a matriz de riscos atualizada',
      'Acompanha planos de mitigação e responsáveis',
      'Gera relatório para comitê de riscos',
    ],
    integracoes: ['GRC', 'SharePoint', 'Jira', 'Planilhas'],
    perguntas: [
      {
        pergunta: 'Quais são os riscos mais críticos hoje?',
        resposta:
          '3 riscos em **nível alto**: dependência de fornecedor único (insumo A), concentração de 34% da receita em 2 clientes e backup sem teste há 90 dias.',
      },
    ],
  },
  'Supply Chain': {
    capacidades: [
      'Mapeia fornecedores críticos e dependências',
      'Acompanha lead time e confiabilidade de entrega',
      'Antecipa rupturas na cadeia',
      'Sugere fornecedores alternativos',
    ],
    integracoes: ['ERP', 'Portal de fornecedores', 'WMS'],
    perguntas: [
      {
        pergunta: 'Algum fornecedor está colocando a operação em risco?',
        resposta:
          'O **Fornecedor Delta** caiu de 96% para 81% de entregas no prazo em 60 dias e atende 3 itens sem alternativa homologada.',
      },
    ],
  },
  Fiscal: {
    capacidades: [
      'Confere notas fiscais contra pedidos e cadastros',
      'Identifica inconsistências de CFOP, NCM e alíquotas',
      'Organiza documentos para obrigações acessórias',
      'Alerta sobre prazos fiscais',
    ],
    integracoes: ['SEFAZ', 'ERP', 'SPED', 'Portal NF-e'],
    perguntas: [
      {
        pergunta: 'Tem nota com problema este mês?',
        resposta: '**12 notas** com divergência: 8 com NCM diferente do cadastro e 4 com alíquota de ICMS incorreta. Impacto estimado: R$ 9,4 mil.',
      },
    ],
  },
  Auditoria: {
    capacidades: [
      'Organiza evidências por controle e período',
      'Acompanha achados e planos de ação',
      'Prepara o pacote de documentos da auditoria',
      'Lembra responsáveis de prazos',
    ],
    integracoes: ['SharePoint', 'Google Drive', 'GRC', 'E-mail'],
    perguntas: [
      {
        pergunta: 'Estamos prontos para a auditoria?',
        resposta: '**86% das evidências** coletadas. Faltam 9 itens, 5 deles com a área de TI. Planos de ação: 11 concluídos e 3 em atraso.',
      },
    ],
  },
  Compras: {
    capacidades: [
      'Acompanha solicitações, cotações e pedidos',
      'Compara propostas de fornecedores',
      'Sinaliza divergências entre pedido, nota e recebimento',
      'Monitora prazos de entrega',
    ],
    integracoes: ['ERP', 'Portal de compras', 'E-mail'],
    perguntas: [
      {
        pergunta: 'Quais pedidos estão atrasados?',
        resposta: '**14 pedidos** em atraso, 6 deles críticos para a produção. O Fornecedor Beta concentra metade dos atrasos.',
      },
    ],
  },
  Estoque: {
    capacidades: [
      'Monitora níveis de estoque por item e local',
      'Antecipa ruptura e excesso',
      'Sugere reposição com base no consumo',
      'Aponta itens parados há muito tempo',
    ],
    integracoes: ['WMS', 'ERP', 'Leitores de código de barras'],
    perguntas: [
      {
        pergunta: 'O que vai faltar nos próximos dias?',
        resposta: '**8 itens** com cobertura abaixo de 5 dias. Os 3 mais críticos têm pedido em aberto, mas com entrega prevista depois da ruptura.',
      },
    ],
  },
  Franquias: {
    capacidades: [
      'Compara unidades, marcas e regiões lado a lado',
      'Consolida resultado e caixa de toda a rede',
      'Identifica unidades de referência e as que precisam de apoio',
      'Simula impacto de decisões no portfólio',
    ],
    integracoes: ['ERPs das unidades', 'PDV', 'Power BI', 'Planilhas'],
    perguntas: [
      {
        pergunta: 'Quais unidades estão abaixo da média?',
        resposta:
          '**6 de 42 unidades** estão com margem abaixo de 8% (média da rede: 14%). 4 delas estão na mesma região e compartilham o mesmo fornecedor de insumos.',
      },
      {
        pergunta: 'Qual a melhor unidade da rede?',
        resposta: 'A **Unidade Centro-BH**: margem de 21% e ticket 18% acima da média. As práticas de escala de equipe dela podem ser replicadas.',
      },
    ],
  },
  Marketplace: {
    capacidades: [
      'Ajuda a encontrar o agente certo para cada desafio',
      'Orienta integrações, autenticação e endpoints',
      'Valida critérios de qualidade e segurança',
      'Analisa avaliações e uso do catálogo',
    ],
    integracoes: ['API REST', 'Webhooks', 'SDK JavaScript', 'SDK Python'],
    perguntas: [
      {
        pergunta: 'Qual agente resolve análise de margem?',
        resposta:
          'Para margem recomendo o **Especialista de Margem, Pricing & Promoções**. Para custos internos, o **Analista de Custos** complementa bem.',
      },
    ],
  },
  Varejo: {
    capacidades: [
      'Analisa vendas por loja, categoria e canal',
      'Mede ticket médio, frequência e retenção',
      'Avalia preço, margem e efeito das promoções',
      'Recomenda compras e transferências entre lojas',
    ],
    integracoes: ['PDV', 'E-commerce', 'ERP', 'CRM de varejo'],
    perguntas: [
      {
        pergunta: 'Qual promoção deu prejuízo?',
        resposta: 'A **"Leve 3 pague 2" de bebidas** aumentou volume em 22%, mas reduziu a margem da categoria de 31% para 19%. Resultado líquido: −R$ 14 mil.',
      },
      {
        pergunta: 'Quais lojas têm mais oportunidade?',
        resposta: '3 lojas com fluxo alto e conversão baixa (abaixo de 18%): **Shopping Norte, Centro e Av. Brasil**. Potencial de +R$ 210 mil/mês.',
      },
    ],
  },
  Planejamento: {
    capacidades: [
      'Monta cenários com diferentes premissas',
      'Projeta demanda, receita e capacidade',
      'Compara alternativas com prós, contras e riscos',
      'Mostra a sensibilidade das variáveis-chave',
    ],
    integracoes: ['ERP', 'Planilhas', 'Power BI'],
    perguntas: [
      {
        pergunta: 'E se a demanda cair 10%?',
        resposta: 'No cenário de −10%, a receita do trimestre cai **R$ 1,4 mi** e a margem vai de 18% para 13%. O ponto de equilíbrio fica em −23% de demanda.',
      },
    ],
  },
  Engenharia: {
    capacidades: [
      'Estrutura problemas técnicos complexos',
      'Compara alternativas com critérios objetivos',
      'Consulta normas e documentação técnica',
      'Registra decisões e justificativas',
    ],
    integracoes: ['Documentação técnica', 'PLM', 'Jira'],
    perguntas: [
      {
        pergunta: 'Qual alternativa técnica é mais segura?',
        resposta: 'Comparando as 3 opções, a **B** tem menor risco (2 pontos de falha contra 5) com custo 8% maior. Recomendo a B, com revisão do fornecedor do item 4.',
      },
    ],
  },
  Parceiros: {
    capacidades: [
      'Mede performance de cada parceiro',
      'Identifica parceiros com potencial de crescimento',
      'Sinaliza riscos de churn no ecossistema',
      'Sugere ações de desenvolvimento',
    ],
    integracoes: ['CRM de parceiros', 'Portal do parceiro', 'ERP'],
    perguntas: [
      {
        pergunta: 'Quais parceiros merecem mais atenção?',
        resposta: '**4 parceiros** caíram mais de 30% em indicações no trimestre e 2 deles não acessam o portal há 45 dias.',
      },
    ],
  },
  Projetos: {
    capacidades: [
      'Acompanha prazo, custo e escopo de cada projeto',
      'Mapeia dependências e caminho crítico',
      'Antecipa riscos de atraso',
      'Gera status report automático',
    ],
    integracoes: ['Jira', 'MS Project', 'Asana', 'Monday'],
    perguntas: [
      {
        pergunta: 'Quais projetos estão em risco?',
        resposta: '**3 de 18 projetos** em vermelho. O mais crítico é a "Migração ERP": 3 semanas de atraso no caminho crítico e 12% acima do orçamento.',
      },
    ],
  },
  Governança: {
    capacidades: [
      'Organiza políticas, alçadas e responsabilidades',
      'Acompanha deliberações e pendências de comitês',
      'Verifica aderência às regras de governança',
      'Prepara materiais para conselho',
    ],
    integracoes: ['Portal de governança', 'SharePoint', 'E-mail'],
    perguntas: [
      {
        pergunta: 'O que está pendente dos comitês?',
        resposta: '**11 deliberações** em aberto: 4 do comitê de auditoria e 7 do executivo. 3 estão vencidas há mais de 30 dias.',
      },
    ],
  },
  Manutenção: {
    capacidades: [
      'Analisa histórico de falhas por ativo',
      'Calcula MTBF e MTTR',
      'Prioriza manutenção preventiva',
      'Antecipa falhas com base em sinais de uso',
    ],
    integracoes: ['CMMS', 'Sensores IoT', 'ERP'],
    perguntas: [
      {
        pergunta: 'Qual equipamento mais quebra?',
        resposta: 'A **Prensa P-04**: 9 paradas em 60 dias (MTBF de 6,6 dias). 6 delas foram no sistema hidráulico — recomendo revisão completa.',
      },
    ],
  },
  Qualidade: {
    capacidades: [
      'Analisa não conformidades e reclamações',
      'Encontra causas raiz recorrentes',
      'Acompanha planos de ação (CAPA)',
      'Monitora indicadores de qualidade',
    ],
    integracoes: ['Sistema de qualidade', 'MES', 'SAC'],
    perguntas: [
      {
        pergunta: 'Qual a principal causa de defeito?',
        resposta: '**43% das não conformidades** do trimestre vêm de variação dimensional na usinagem, concentrada no turno da noite.',
      },
    ],
  },
  'Segurança da Informação': {
    capacidades: [
      'Revisa acessos e privilégios excessivos',
      'Monitora incidentes e vulnerabilidades',
      'Prioriza riscos de segurança',
      'Apoia resposta a incidentes',
    ],
    integracoes: ['Active Directory', 'SIEM', 'Antivírus / EDR', 'Cloud'],
    perguntas: [
      {
        pergunta: 'Tem acesso indevido no ambiente?',
        resposta: '**17 contas** de ex-colaboradores ainda ativas e 5 usuários com perfil de administrador sem necessidade. Recomendo revogar hoje.',
      },
    ],
  },
  Atendimento: {
    capacidades: ['Acompanha fila e SLA', 'Mostra status de clientes', 'Prioriza chamados críticos', 'Resume o dia do time'],
    integracoes: ['Zendesk', 'Freshdesk', 'WhatsApp Business'],
    perguntas: [{ pergunta: 'Como está a fila?', resposta: '**38 chamados** abertos, 4 fora do SLA. Tempo médio de primeira resposta: 22 min.' }],
  },
  Pessoas: {
    capacidades: ['Mostra o quadro de pessoas', 'Acompanha vagas abertas', 'Controla férias e ausências', 'Responde dúvidas de RH'],
    integracoes: ['Sistema de folha', 'Gupy', 'Ponto eletrônico'],
    perguntas: [{ pergunta: 'Quantas vagas estão abertas?', resposta: '**12 vagas** abertas, 5 delas há mais de 30 dias — a maioria em tecnologia.' }],
  },
  Tecnologia: {
    capacidades: ['Monitora incidentes', 'Acompanha backups', 'Mostra disponibilidade dos serviços', 'Prioriza chamados de TI'],
    integracoes: ['Zabbix', 'GLPI', 'Cloud', 'Active Directory'],
    perguntas: [{ pergunta: 'Algum serviço fora do ar?', resposta: 'Todos os serviços estão no ar. Disponibilidade do mês: **99,7%**. 1 backup falhou ontem e foi refeito.' }],
  },
}

const PADRAO: DetalheCategoria = {
  capacidades: [
    'Responde em linguagem natural com os dados da sua empresa',
    'Organiza informações dispersas em uma visão clara',
    'Aponta prioridades e próximos passos',
    'Aprende com o contexto do seu time',
  ],
  integracoes: ['ERP', 'Planilhas', 'E-mail'],
  perguntas: [],
}

export function detalheDoAgente(nome: string, categoria: string, descricao: string): DetalheCategoria {
  const base = D[categoria] ?? PADRAO
  const apresentacao: PerguntaPrevia = {
    pergunta: 'O que você faz?',
    resposta: `Sou o **${nome}**. ${descricao || 'Ajudo seu time com análises e respostas rápidas.'}`,
  }
  return { ...base, perguntas: [apresentacao, ...base.perguntas] }
}
