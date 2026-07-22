# Checklist de validacao da IA gerencial

## Vendas
- "Quanto vendi hoje?" -> `queryStoreSalesKpis` com `periodPreset=today`
- "Quanto vendi ontem?" -> `queryStoreSalesKpis` com `periodPreset=yesterday`
- "Quanto vendi esta semana?" -> `queryStoreSalesKpis` com `periodPreset=week`
- "Quanto vendi este mes?" -> `queryStoreSalesKpis` com `periodPreset=month`
- "As vendas estao maiores que no mesmo periodo do ano passado?" -> `queryYoYComparison`
- "Qual o ticket medio por cliente?" -> `queryStoreSalesKpis` (`avgTicket`)
- "Quantos clientes passaram no caixa hoje?" -> `queryStoreSalesKpis` (`customersCount`)
- "Quais categorias estao vendendo mais?" -> `queryStoreSalesKpis` (`topCategories`)

## Margem e lucro
- "Qual foi a margem bruta hoje/mes?" -> `queryMarginKpis` (`grossMarginPct`)
- "Quais produtos estou vendendo com pouca margem?" -> `queryMarginKpis` (`lowMarginProducts`)
- "Quais produtos dao mais lucro?" -> `queryMarginKpis` (`highProfitProducts`)
- "Estou ganhando dinheiro ou so girando mercadoria?" -> `queryMarginKpis` (`isProfitable`)

## Estoque
- "Quantos dias de estoque eu tenho?" -> `queryInventoryKpis` (`avgDaysOfStock`)
- "Quais produtos estao parados no estoque?" -> `queryInventoryKpis` (`staleProducts`)
- "O que esta faltando na gondola?" -> `queryInventoryKpis` (`outOfStockProducts`)
- "Qual produto venceu ou vai vencer?" -> `queryInventoryKpis` (`expiredOrExpiringProducts`)

## Perdas
- "Quanto perdi hoje em quebra ou vencimento?" -> `queryLossKpis` (`totalLoss`)
- "Quanto estou perdendo no hortifruti?" -> `queryLossKpis` (`hortifrutiLoss`)
- "Existe desvio ou erro de estoque?" -> `queryLossKpis` (`lossByType`)
- "Qual setor tem mais perda?" -> `queryLossKpis` (`lossBySector`)

## Despesas
- "Quanto estou gastando com folha de pagamento?" -> `queryExpenseKpis` (`payrollCost`)
- "Energia esta dentro do normal?" -> `queryExpenseKpis` (`energyCost` + tendencia)
- "Qual o custo operacional da loja?" -> `queryExpenseKpis` (`totalOperationalCost`)
- "Minha despesa esta subindo mais que as vendas?" -> `queryExpenseKpis` (`expensesRisingFasterThanSales`)

## Clientes
- "Os clientes estao comprando mais ou menos itens?" -> `queryCustomerKpis` (`avgItemsPerOrderTrendPct`)
- "O ticket medio esta aumentando ou caindo?" -> `queryCustomerKpis` (`avgTicketTrendPct`)
- "O que os clientes mais reclamam?" -> `queryCustomerKpis` (`topComplaints`)
- "Estou perdendo clientes para concorrentes?" -> `queryCustomerKpis` (`possibleCompetitorLoss`, `competitorSignalCount`)

## Execucao sugerida
1. Rodar migracoes no banco.
2. Popular tabelas novas (`sales`, `sale_items`, `inventory_snapshots`, `loss_events`, `operational_expenses`, `customer_feedback`).
3. Testar cada pergunta no chat e confirmar se a ferramenta correta foi chamada.
4. Validar valores com query SQL direta para um periodo de amostra.
