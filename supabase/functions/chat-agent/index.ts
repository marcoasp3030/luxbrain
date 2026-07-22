import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]
const LOCALHOST_ORIGIN_REGEX = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i

const baseCorsHeaders = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
}
const rateLimitStore = new Map<string, { count: number; resetAt: number }>()

function getAllowedOrigins(): string[] {
  const configured = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0)

  return configured.length > 0 ? configured : DEFAULT_ALLOWED_ORIGINS
}

function getCorsContext(req: Request) {
  const origin = req.headers.get('origin') ?? ''
  const allowedOrigins = getAllowedOrigins()
  const isAllowed =
    origin.length === 0 || allowedOrigins.includes(origin) || LOCALHOST_ORIGIN_REGEX.test(origin)
  const allowOrigin = origin.length === 0 ? allowedOrigins[0] : isAllowed ? origin : allowedOrigins[0]

  return {
    isAllowed,
    headers: {
      ...baseCorsHeaders,
      'Access-Control-Allow-Origin': allowOrigin,
    },
  }
}

function sanitizeTextInput(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return ''
  const normalized = value.trim().replace(/\s+/g, ' ')
  return normalized.slice(0, maxLength)
}

function sanitizeLimit(value: unknown, fallback: number, max: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) return fallback
  return Math.min(Math.max(Math.trunc(value), 1), max)
}

function isRateLimited(key: string, maxRequests: number, windowMs: number) {
  const now = Date.now()
  const current = rateLimitStore.get(key)
  if (!current || current.resetAt <= now) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs })
    return false
  }

  if (current.count >= maxRequests) return true
  current.count += 1
  rateLimitStore.set(key, current)
  return false
}

interface ProductRow {
  name: string
  unit: string
  cost: number
  price: number
  status: 'Ativo' | 'Inativo'
  categories: { name: string } | null
}

interface ProductWithMetrics {
  name: string
  category: string
  unit: string
  cost: number
  price: number
  margin: number
  lossValue: number
  breakEven: number
  target10: number
  target15: number
}

function toGeminiFunctionResponse(result: any): Record<string, any> {
  // Gemini espera um objeto em functionResponse.response.
  // Quando a consulta retorna lista, encapsulamos em { items: [...] }.
  if (Array.isArray(result)) {
    return { items: result }
  }
  if (result !== null && typeof result === 'object') {
    return result
  }
  if (result === undefined) {
    return {}
  }
  return { value: result }
}

// Funções de consulta ao banco de dados
async function queryProductByName(supabase: any, productName: string): Promise<ProductWithMetrics[]> {
  const { data, error } = await supabase
    .from('products')
    .select('name, unit, cost, price, status, categories(name)')
    .ilike('name', `%${productName}%`)
    .eq('status', 'Ativo')
    .limit(20)

  if (error || !data) return []

  return data.map((p: ProductRow) => {
    const margin = p.price > 0 ? ((p.price - p.cost) / p.price) * 100 : 0
    const lossValue = p.cost > p.price ? p.cost - p.price : 0
    return {
      name: p.name,
      category: p.categories?.name ?? 'SEM CATEGORIA',
      unit: p.unit,
      cost: p.cost,
      price: p.price,
      margin,
      lossValue,
      breakEven: p.cost,
      target10: p.cost / 0.9,
      target15: p.cost / 0.85,
    }
  })
}

async function queryProductsInLoss(supabase: any, limit: number = 20): Promise<ProductWithMetrics[]> {
  const { data, error } = await supabase
    .from('products')
    .select('name, unit, cost, price, status, categories(name)')
    .eq('status', 'Ativo')
    .limit(500)

  if (error || !data) return []

  const products = data
    .map((p: ProductRow) => {
      const margin = p.price > 0 ? ((p.price - p.cost) / p.price) * 100 : 0
      const lossValue = p.cost > p.price ? p.cost - p.price : 0
      return {
        name: p.name,
        category: p.categories?.name ?? 'SEM CATEGORIA',
        unit: p.unit,
        cost: p.cost,
        price: p.price,
        margin,
        lossValue,
        breakEven: p.cost,
        target10: p.cost / 0.9,
        target15: p.cost / 0.85,
      }
    })
    .filter((p: ProductWithMetrics) => p.lossValue > 0)
    .sort((a: ProductWithMetrics, b: ProductWithMetrics) => b.lossValue - a.lossValue)
    .slice(0, limit)

  return products
}

async function queryProductsByCategory(supabase: any, categoryName: string): Promise<ProductWithMetrics[]> {
  // Primeiro buscar a categoria pelo nome
  const { data: categories, error: catError } = await supabase
    .from('categories')
    .select('id, name')
    .ilike('name', `%${categoryName}%`)

  if (catError || !categories || categories.length === 0) return []

  const categoryIds = categories.map((c) => c.id)

  const { data, error } = await supabase
    .from('products')
    .select('name, unit, cost, price, status, categories(name)')
    .eq('status', 'Ativo')
    .in('category_id', categoryIds)
    .limit(100)

  if (error || !data) return []

  return data.map((p: ProductRow) => {
    const margin = p.price > 0 ? ((p.price - p.cost) / p.price) * 100 : 0
    const lossValue = p.cost > p.price ? p.cost - p.price : 0
    return {
      name: p.name,
      category: p.categories?.name ?? 'SEM CATEGORIA',
      unit: p.unit,
      cost: p.cost,
      price: p.price,
      margin,
      lossValue,
      breakEven: p.cost,
      target10: p.cost / 0.9,
      target15: p.cost / 0.85,
    }
  })
}

async function queryCategoryStats(supabase: any): Promise<Array<{ name: string; avgMargin: number; count: number }>> {
  const { data, error } = await supabase
    .from('products')
    .select('cost, price, status, categories(name)')
    .eq('status', 'Ativo')

  if (error || !data) return []

  const categoryStats = (data as ProductRow[]).reduce((acc: Record<string, { marginTotal: number; count: number }>, p: ProductRow) => {
    const category = p.categories?.name ?? 'SEM CATEGORIA'
    const margin = p.price > 0 ? ((p.price - p.cost) / p.price) * 100 : 0

    if (!acc[category]) {
      acc[category] = { marginTotal: 0, count: 0 }
    }
    acc[category].marginTotal += margin
    acc[category].count += 1
    return acc
  }, {})

  return Object.entries(categoryStats).map(([name, value]) => ({
    name,
    avgMargin: value.count > 0 ? value.marginTotal / value.count : 0,
    count: value.count,
  }))
}

async function queryAllCategories(supabase: any): Promise<Array<{ name: string }>> {
  const { data, error } = await supabase.from('categories').select('name').order('name', { ascending: true })

  if (error || !data) return []
  return data
}

async function queryProductsByMarginRange(
  supabase: any,
  minMargin?: number,
  maxMargin?: number,
  limit: number = 50,
): Promise<ProductWithMetrics[]> {
  const { data, error } = await supabase
    .from('products')
    .select('name, unit, cost, price, status, categories(name)')
    .eq('status', 'Ativo')
    .limit(500)

  if (error || !data) return []

  let products = data.map((p: ProductRow) => {
    const margin = p.price > 0 ? ((p.price - p.cost) / p.price) * 100 : 0
    const lossValue = p.cost > p.price ? p.cost - p.price : 0
    return {
      name: p.name,
      category: p.categories?.name ?? 'SEM CATEGORIA',
      unit: p.unit,
      cost: p.cost,
      price: p.price,
      margin,
      lossValue,
      breakEven: p.cost,
      target10: p.cost / 0.9,
      target15: p.cost / 0.85,
    }
  })

  if (minMargin !== undefined) {
    products = products.filter((p: ProductWithMetrics) => p.margin >= minMargin)
  }
  if (maxMargin !== undefined) {
    products = products.filter((p: ProductWithMetrics) => p.margin <= maxMargin)
  }

  return products.slice(0, limit)
}

async function queryTotalProducts(supabase: any): Promise<{ total: number; active: number; inactive: number }> {
  const { count: totalCount, error: totalError } = await supabase
    .from('products')
    .select('*', { count: 'exact', head: true })

  const { count: activeCount, error: activeError } = await supabase
    .from('products')
    .select('*', { count: 'exact', head: true })
    .eq('status', 'Ativo')

  const { count: inactiveCount, error: inactiveError } = await supabase
    .from('products')
    .select('*', { count: 'exact', head: true })
    .eq('status', 'Inativo')

  if (totalError || activeError || inactiveError) {
    console.error('Erro ao contar produtos:', { totalError, activeError, inactiveError })
    return { total: 0, active: 0, inactive: 0 }
  }

  return {
    total: totalCount || 0,
    active: activeCount || 0,
    inactive: inactiveCount || 0,
  }
}

async function queryMostExpensiveProduct(supabase: any): Promise<ProductWithMetrics | null> {
  const { data, error } = await supabase
    .from('products')
    .select('name, unit, cost, price, status, categories(name)')
    .eq('status', 'Ativo')
    .order('price', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error || !data) return null

  const margin = data.price > 0 ? ((data.price - data.cost) / data.price) * 100 : 0
  const lossValue = data.cost > data.price ? data.cost - data.price : 0

  return {
    name: data.name,
    category: data.categories?.name ?? 'SEM CATEGORIA',
    unit: data.unit,
    cost: data.cost,
    price: data.price,
    margin,
    lossValue,
    breakEven: data.cost,
    target10: data.cost / 0.9,
    target15: data.cost / 0.85,
  }
}

async function queryBestMarginProduct(supabase: any): Promise<ProductWithMetrics | null> {
  const { items } = await queryProductsControlled(supabase, {
    status: 'Ativo',
    sortBy: 'margin',
    sortOrder: 'desc',
    limit: 1,
    offset: 0,
  })
  return items[0] ?? null
}

function parseMonthToNumber(monthName?: string): number | undefined {
  if (!monthName) return undefined
  const normalized = monthName.trim().toLowerCase()
  const map: Record<string, number> = {
    janeiro: 1,
    fevereiro: 2,
    marco: 3,
    março: 3,
    abril: 4,
    maio: 5,
    junho: 6,
    julho: 7,
    agosto: 8,
    setembro: 9,
    outubro: 10,
    novembro: 11,
    dezembro: 12,
  }
  return map[normalized]
}

async function resolveCompanyScopeUserId(supabase: any): Promise<string | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle()

  if (error || !data?.id) return null
  return data.id as string
}

type PeriodPreset = 'today' | 'yesterday' | 'week' | 'month'

function sanitizePeriodPreset(value: unknown): PeriodPreset | undefined {
  if (typeof value !== 'string') return undefined
  const normalized = value.trim().toLowerCase()
  if (normalized === 'today' || normalized === 'yesterday' || normalized === 'week' || normalized === 'month') {
    return normalized
  }
  return undefined
}

function resolveRangeFromPreset(preset?: PeriodPreset): { startDate: Date; endDate: Date } | null {
  if (!preset) return null

  const now = new Date()
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0))

  if (preset === 'today') {
    return {
      startDate: todayStart,
      endDate: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0)),
    }
  }

  if (preset === 'yesterday') {
    return {
      startDate: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1, 0, 0, 0)),
      endDate: todayStart,
    }
  }

  if (preset === 'week') {
    const dayOfWeek = todayStart.getUTCDay() === 0 ? 7 : todayStart.getUTCDay()
    const startDate = new Date(todayStart)
    startDate.setUTCDate(startDate.getUTCDate() - (dayOfWeek - 1))
    return {
      startDate,
      endDate: new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), startDate.getUTCDate() + 7, 0, 0, 0)),
    }
  }

  return {
    startDate: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0)),
    endDate: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0)),
  }
}

function resolvePeriodRange(options: {
  periodPreset?: PeriodPreset
  startDate?: string
  endDate?: string
  exactDate?: string
  month?: number
  monthName?: string
  year?: number
}): { startDate: Date; endDate: Date } {
  const presetRange = resolveRangeFromPreset(options.periodPreset)
  if (presetRange) return presetRange

  const now = new Date()
  const year = options.year ?? now.getUTCFullYear()
  const monthFromName = parseMonthToNumber(options.monthName)
  const month = options.month ?? monthFromName

  if (options.startDate && options.endDate) {
    return {
      startDate: new Date(options.startDate),
      endDate: new Date(options.endDate),
    }
  }

  if (options.exactDate) {
    const base = new Date(options.exactDate)
    const startDate = new Date(
      Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), 0, 0, 0),
    )
    const endDate = new Date(
      Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + 1, 0, 0, 0),
    )
    return { startDate, endDate }
  }

  if (month && month >= 1 && month <= 12) {
    return {
      startDate: new Date(Date.UTC(year, month - 1, 1, 0, 0, 0)),
      endDate: new Date(Date.UTC(year, month, 1, 0, 0, 0)),
    }
  }

  return {
    startDate: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0)),
    endDate: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0)),
  }
}

function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value)
}

interface DeterministicMetricPayload {
  metricSource: string
  period: { startDate: string; endDate: string; label: string }
  values: Record<string, number>
}

function extractMonthYearFromMessage(message: string): { month: number; year: number } | null {
  const normalized = message.trim().toLowerCase()

  const months = [
    'janeiro',
    'fevereiro',
    'marco',
    'março',
    'abril',
    'maio',
    'junho',
    'julho',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'dezembro',
  ]

  let month: number | undefined
  for (const monthName of months) {
    if (normalized.includes(monthName)) {
      month = parseMonthToNumber(monthName)
      break
    }
  }

  const yearMatch = normalized.match(/\b(20\d{2})\b/)
  const year = yearMatch ? Number(yearMatch[1]) : undefined

  if (!month || !year) return null
  return { month, year }
}

function detectCompanyRevenueQuestion(message: string): { month: number; year: number } | null {
  const normalized = message.trim().toLowerCase()
  const asksRevenue =
    (normalized.includes('total') || normalized.includes('faturamento') || normalized.includes('valor')) &&
    normalized.includes('venda')

  if (!asksRevenue) return null
  return extractMonthYearFromMessage(message)
}

function detectCompanyProfitQuestion(message: string): { month: number; year: number } | null {
  const normalized = message.trim().toLowerCase()
  const asksProfit = normalized.includes('lucro')

  if (!asksProfit) return null
  return extractMonthYearFromMessage(message)
}

function detectCompanyItemsQuestion(message: string): { month: number; year: number } | null {
  const normalized = message.trim().toLowerCase()
  const asksItemsByItemsKeyword =
    normalized.includes('itens') &&
    (normalized.includes('vendidos') || normalized.includes('vendas') || normalized.includes('total'))
  const asksItemsByProductsKeyword =
    normalized.includes('produto') &&
    (normalized.includes('vendi') || normalized.includes('vendidos') || normalized.includes('vendas')) &&
    (normalized.includes('quantos') || normalized.includes('total'))
  const asksItems = asksItemsByItemsKeyword || asksItemsByProductsKeyword

  if (!asksItems) return null
  return extractMonthYearFromMessage(message)
}

function detectCompanyTopProductsQuestion(message: string): { month: number; year: number; limit: number } | null {
  const normalized = message.trim().toLowerCase()
  const asksTopProducts =
    normalized.includes('mais vendido') ||
    normalized.includes('top produtos') ||
    (normalized.includes('ranking') && normalized.includes('produto'))

  if (!asksTopProducts) return null
  const period = extractMonthYearFromMessage(message)
  if (!period) return null

  const parsedLimit = normalized.match(/\btop\s*(\d{1,2})\b/)
  const limit = parsedLimit ? Math.min(Math.max(Number(parsedLimit[1]), 1), 20) : 5
  return { ...period, limit }
}

function isMetricQuestion(message: string): boolean {
  const normalized = message.trim().toLowerCase()
  return ['faturamento', 'venda', 'lucro', 'itens', 'ticket', 'margem', 'receita'].some((keyword) =>
    normalized.includes(keyword),
  )
}

function deterministicMetricResponse(answer: string, payload: DeterministicMetricPayload) {
  return {
    answer,
    responseType: 'deterministic_metric',
    deterministic: true,
    metricSource: payload.metricSource,
    period: payload.period,
    values: payload.values,
  }
}

async function queryCompanySalesSummaryByPeriod(
  supabase: any,
  options: { month: number; year: number },
): Promise<{ revenue: number; cost: number; profit: number; marginPct: number; startDate: string; endDate: string }> {
  const { startDate, endDate } = resolvePeriodRange({
    month: options.month,
    year: options.year,
  })

  const { data, error } = await supabase.rpc('company_sales_summary', {
    p_start_date: startDate.toISOString(),
    p_end_date: endDate.toISOString(),
  })

  if (error) {
    throw new Error(`Erro ao consultar resumo de vendas da empresa: ${error.message}`)
  }

  const revenue = Number(data?.revenue ?? 0)
  const cost = Number(data?.cost ?? 0)
  const profit = Number(data?.profit ?? 0)
  const marginPct = Number(data?.marginPct ?? 0)

  return {
    revenue: Number(revenue.toFixed(2)),
    cost: Number(cost.toFixed(2)),
    profit: Number(profit.toFixed(2)),
    marginPct: Number(marginPct.toFixed(2)),
    startDate: startDate.toISOString(),
    endDate: endDate.toISOString(),
  }
}

async function queryCompanyItemsSummaryByPeriod(
  supabase: any,
  options: { month: number; year: number },
): Promise<{ itemsSold: number; ordersCount: number; productsDistinct: number; startDate: string; endDate: string }> {
  const { startDate, endDate } = resolvePeriodRange({
    month: options.month,
    year: options.year,
  })

  const { data, error } = await supabase.rpc('company_items_summary', {
    p_start_date: startDate.toISOString(),
    p_end_date: endDate.toISOString(),
  })

  if (error) {
    throw new Error(`Erro ao consultar itens vendidos da empresa: ${error.message}`)
  }

  return {
    itemsSold: Number(data?.itemsSold ?? 0),
    ordersCount: Number(data?.ordersCount ?? 0),
    productsDistinct: Number(data?.productsDistinct ?? 0),
    startDate: startDate.toISOString(),
    endDate: endDate.toISOString(),
  }
}

async function queryCompanyTopProductsByPeriod(
  supabase: any,
  options: { month: number; year: number; limit: number },
): Promise<{ items: Array<{ productId: string; productName: string; totalQuantity: number; totalRevenue: number; totalProfit: number }>; startDate: string; endDate: string }> {
  const { startDate, endDate } = resolvePeriodRange({
    month: options.month,
    year: options.year,
  })

  const { data, error } = await supabase.rpc('company_top_products', {
    p_start_date: startDate.toISOString(),
    p_end_date: endDate.toISOString(),
    p_limit: options.limit,
  })

  if (error) {
    throw new Error(`Erro ao consultar top produtos da empresa: ${error.message}`)
  }

  return {
    items: Array.isArray(data) ? data : [],
    startDate: startDate.toISOString(),
    endDate: endDate.toISOString(),
  }
}

async function queryTopSellingProductByPeriod(
  supabase: any,
  options: {
    startDate?: string
    endDate?: string
    exactDate?: string
    month?: number
    monthName?: string
    year?: number
  } = {},
): Promise<{
  productId: string
  productName: string
  totalQuantity: number
  totalRevenue: number
  period: { startDate: string; endDate: string }
} | { message: string; period: { startDate: string; endDate: string } }> {
  const { startDate, endDate } = resolvePeriodRange(options)

  const { data, error } = await supabase
    .from('sales')
    .select('id, sold_at, sale_items(quantity, unit_price, product_id, products(name))')
    .gte('sold_at', startDate.toISOString())
    .lt('sold_at', endDate.toISOString())

  if (error || !data) {
    return {
      message: 'Não foi possível consultar as vendas no período informado.',
      period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
    }
  }

  const totals = new Map<string, { productId: string; productName: string; totalQuantity: number; totalRevenue: number }>()

  for (const sale of data as any[]) {
    const items = sale.sale_items || []
    for (const item of items) {
      const productId = item.product_id as string
      const productName = item.products?.name || 'PRODUTO SEM NOME'
      const quantity = Number(item.quantity || 0)
      const unitPrice = Number(item.unit_price || 0)
      const revenue = quantity * unitPrice

      if (!totals.has(productId)) {
        totals.set(productId, { productId, productName, totalQuantity: 0, totalRevenue: 0 })
      }
      const current = totals.get(productId)!
      current.totalQuantity += quantity
      current.totalRevenue += revenue
    }
  }

  const ranked = Array.from(totals.values()).sort((a, b) => b.totalQuantity - a.totalQuantity)
  const top = ranked[0]

  if (!top) {
    return {
      message: 'Não há vendas no período informado.',
      period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
    }
  }

  return {
    productId: top.productId,
    productName: top.productName,
    totalQuantity: Number(top.totalQuantity.toFixed(3)),
    totalRevenue: Number(top.totalRevenue.toFixed(2)),
    period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
  }
}

async function querySalesControlled(
  supabase: any,
  options: {
    startDate?: string
    endDate?: string
    exactDate?: string
    month?: number
    monthName?: string
    year?: number
    productName?: string
    categoryName?: string
    minQuantity?: number
    maxQuantity?: number
    minRevenue?: number
    maxRevenue?: number
    minProfit?: number
    maxProfit?: number
    sortBy?: 'quantity' | 'revenue' | 'profit' | 'name'
    sortOrder?: 'asc' | 'desc'
    limit?: number
    offset?: number
  } = {},
): Promise<{
  total: number
  items: Array<{
    productId: string
    productName: string
    totalQuantity: number
    totalRevenue: number
    totalCost: number
    totalProfit: number
    profitMargin: number
    avgUnitPrice: number
  }>
  period: { startDate: string; endDate: string }
  applied: {
    sortBy: string
    sortOrder: string
    limit: number
    offset: number
    productName?: string
    categoryName?: string
  }
}> {
  const { startDate, endDate } = resolvePeriodRange(options)
  const sortBy = options.sortBy ?? 'quantity'
  const sortOrder = options.sortOrder ?? 'desc'
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 50)
  const offset = Math.max(options.offset ?? 0, 0)

  let allowedProductIds: Set<string> | null = null

  if (options.productName) {
    const { data: productsByName, error: productNameError } = await supabase
      .from('products')
      .select('id')
      .ilike('name', `%${options.productName}%`)
      .limit(500)

    if (productNameError || !productsByName || productsByName.length === 0) {
      return {
        total: 0,
        items: [],
        period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
        applied: { sortBy, sortOrder, limit, offset, productName: options.productName, categoryName: options.categoryName },
      }
    }

    allowedProductIds = new Set(productsByName.map((p: any) => p.id as string))
  }

  if (options.categoryName) {
    const { data: categories, error: catError } = await supabase
      .from('categories')
      .select('id')
      .ilike('name', `%${options.categoryName}%`)
      .limit(100)

    if (catError || !categories || categories.length === 0) {
      return {
        total: 0,
        items: [],
        period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
        applied: { sortBy, sortOrder, limit, offset, productName: options.productName, categoryName: options.categoryName },
      }
    }

    const categoryIds = categories.map((c: any) => c.id)
    const { data: productsByCategory, error: productsByCategoryError } = await supabase
      .from('products')
      .select('id')
      .in('category_id', categoryIds)
      .limit(500)

    if (productsByCategoryError || !productsByCategory || productsByCategory.length === 0) {
      return {
        total: 0,
        items: [],
        period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
        applied: { sortBy, sortOrder, limit, offset, productName: options.productName, categoryName: options.categoryName },
      }
    }

  const categoryProductIds: Set<string> = new Set(productsByCategory.map((p: any) => p.id as string))
    if (!allowedProductIds) {
      allowedProductIds = categoryProductIds
    } else {
      allowedProductIds = new Set(Array.from(allowedProductIds).filter((id) => categoryProductIds.has(id)))
    }

  if (allowedProductIds && allowedProductIds.size === 0) {
      return {
        total: 0,
        items: [],
        period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
        applied: { sortBy, sortOrder, limit, offset, productName: options.productName, categoryName: options.categoryName },
      }
    }
  }

  const { data: sales, error: salesError } = await supabase
    .from('sales')
    .select('id, sold_at, sale_items(quantity, unit_price, product_id, products(name, cost))')
    .gte('sold_at', startDate.toISOString())
    .lt('sold_at', endDate.toISOString())
    .limit(1000)

  if (salesError || !sales) {
    return {
      total: 0,
      items: [],
      period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
      applied: { sortBy, sortOrder, limit, offset, productName: options.productName, categoryName: options.categoryName },
    }
  }

  const totals = new Map<
    string,
    {
      productId: string
      productName: string
      totalQuantity: number
      totalRevenue: number
      totalCost: number
      totalProfit: number
    }
  >()

  for (const sale of sales as any[]) {
    const items = sale.sale_items || []
    for (const item of items) {
      const productId = item.product_id as string
      if (allowedProductIds && !allowedProductIds.has(productId)) continue

      const productName = item.products?.name || 'PRODUTO SEM NOME'
      const quantity = Number(item.quantity || 0)
      const unitPrice = Number(item.unit_price || 0)
      const revenue = quantity * unitPrice
      const unitCost = Number(item.products?.cost || 0)
      const cost = quantity * unitCost
      const profit = revenue - cost

      if (!totals.has(productId)) {
        totals.set(productId, {
          productId,
          productName,
          totalQuantity: 0,
          totalRevenue: 0,
          totalCost: 0,
          totalProfit: 0,
        })
      }

      const current = totals.get(productId)!
      current.totalQuantity += quantity
      current.totalRevenue += revenue
      current.totalCost += cost
      current.totalProfit += profit
    }
  }

  let items = Array.from(totals.values()).map((row) => ({
    productId: row.productId,
    productName: row.productName,
    totalQuantity: Number(row.totalQuantity.toFixed(3)),
    totalRevenue: Number(row.totalRevenue.toFixed(2)),
    totalCost: Number(row.totalCost.toFixed(2)),
    totalProfit: Number(row.totalProfit.toFixed(2)),
    profitMargin: row.totalRevenue > 0 ? Number(((row.totalProfit / row.totalRevenue) * 100).toFixed(2)) : 0,
    avgUnitPrice: row.totalQuantity > 0 ? Number((row.totalRevenue / row.totalQuantity).toFixed(2)) : 0,
  }))

  if (options.minQuantity !== undefined) {
    items = items.filter((i) => i.totalQuantity >= options.minQuantity!)
  }
  if (options.maxQuantity !== undefined) {
    items = items.filter((i) => i.totalQuantity <= options.maxQuantity!)
  }
  if (options.minRevenue !== undefined) {
    items = items.filter((i) => i.totalRevenue >= options.minRevenue!)
  }
  if (options.maxRevenue !== undefined) {
    items = items.filter((i) => i.totalRevenue <= options.maxRevenue!)
  }
  if (options.minProfit !== undefined) {
    items = items.filter((i) => i.totalProfit >= options.minProfit!)
  }
  if (options.maxProfit !== undefined) {
    items = items.filter((i) => i.totalProfit <= options.maxProfit!)
  }

  items.sort((a, b) => {
    const dir = sortOrder === 'asc' ? 1 : -1
    if (sortBy === 'name') return a.productName.localeCompare(b.productName) * dir
    if (sortBy === 'revenue') return (a.totalRevenue - b.totalRevenue) * dir
    if (sortBy === 'profit') return (a.totalProfit - b.totalProfit) * dir
    return (a.totalQuantity - b.totalQuantity) * dir
  })

  const total = items.length
  const paged = items.slice(offset, offset + limit)

  return {
    total,
    items: paged,
    period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
    applied: { sortBy, sortOrder, limit, offset, productName: options.productName, categoryName: options.categoryName },
  }
}

async function queryProductProfitByPeriod(
  supabase: any,
  options: {
    productName: string
    startDate?: string
    endDate?: string
    exactDate?: string
    month?: number
    monthName?: string
    year?: number
  },
): Promise<{
  productId: string
  productName: string
  totalQuantity: number
  totalRevenue: number
  totalCost: number
  totalProfit: number
  profitMargin: number
  avgUnitPrice: number
  period: { startDate: string; endDate: string }
} | { message: string; period: { startDate: string; endDate: string } }> {
  const name = options.productName?.trim()
  const { startDate, endDate } = resolvePeriodRange(options)

  if (!name) {
    return {
      message: 'Informe o nome do produto para calcular o lucro no período.',
      period: { startDate: startDate.toISOString(), endDate: endDate.toISOString() },
    }
  }

  const data = await querySalesControlled(supabase, {
    startDate: options.startDate,
    endDate: options.endDate,
    exactDate: options.exactDate,
    month: options.month,
    monthName: options.monthName,
    year: options.year,
    productName: name,
    sortBy: 'quantity',
    sortOrder: 'desc',
    limit: 1,
    offset: 0,
  })

  const item = data.items[0]
  if (!item) {
    return {
      message: `Não encontrei vendas para "${name}" no período informado.`,
      period: data.period,
    }
  }

  return {
    productId: item.productId,
    productName: item.productName,
    totalQuantity: item.totalQuantity,
    totalRevenue: item.totalRevenue,
    totalCost: item.totalCost,
    totalProfit: item.totalProfit,
    profitMargin: item.profitMargin,
    avgUnitPrice: item.avgUnitPrice,
    period: data.period,
  }
}

interface KpiPeriodOptions {
  periodPreset?: PeriodPreset
  startDate?: string
  endDate?: string
  exactDate?: string
  month?: number
  monthName?: string
  year?: number
}

function buildPeriodArgs(options: KpiPeriodOptions = {}): { startDateIso: string; endDateIso: string } {
  const { startDate, endDate } = resolvePeriodRange(options)
  return {
    startDateIso: startDate.toISOString(),
    endDateIso: endDate.toISOString(),
  }
}

function normalizeKpiOptions(args: any): KpiPeriodOptions {
  return {
    periodPreset: sanitizePeriodPreset(args?.periodPreset),
    startDate: sanitizeTextInput(args?.startDate, 40) || undefined,
    endDate: sanitizeTextInput(args?.endDate, 40) || undefined,
    exactDate: sanitizeTextInput(args?.exactDate, 40) || undefined,
    month: typeof args?.month === 'number' ? args.month : undefined,
    monthName: sanitizeTextInput(args?.monthName, 30) || undefined,
    year: typeof args?.year === 'number' ? args.year : undefined,
  }
}

async function queryStoreSalesKpis(supabase: any, userId: string, options: KpiPeriodOptions = {}): Promise<any> {
  const { startDateIso, endDateIso } = buildPeriodArgs(options)
  const { data, error } = await supabase.rpc('ai_sales_kpis', {
    p_user_id: userId,
    p_start_date: startDateIso,
    p_end_date: endDateIso,
  })
  if (error) {
    return { error: 'Nao foi possivel consultar os KPIs de vendas.', details: error.message }
  }
  return data ?? {}
}

async function queryMarginKpis(supabase: any, userId: string, options: KpiPeriodOptions = {}): Promise<any> {
  const { startDateIso, endDateIso } = buildPeriodArgs(options)
  const { data, error } = await supabase.rpc('ai_margin_kpis', {
    p_user_id: userId,
    p_start_date: startDateIso,
    p_end_date: endDateIso,
  })
  if (error) {
    return { error: 'Nao foi possivel consultar os KPIs de margem.', details: error.message }
  }
  return data ?? {}
}

async function queryInventoryKpis(supabase: any, userId: string, options: KpiPeriodOptions = {}): Promise<any> {
  const { endDateIso } = buildPeriodArgs(options)
  const { data, error } = await supabase.rpc('ai_inventory_kpis', {
    p_user_id: userId,
    p_reference_date: endDateIso.slice(0, 10),
  })
  if (error) {
    return { error: 'Nao foi possivel consultar os KPIs de estoque.', details: error.message }
  }
  return data ?? {}
}

async function queryLossKpis(supabase: any, userId: string, options: KpiPeriodOptions = {}): Promise<any> {
  const { startDateIso, endDateIso } = buildPeriodArgs(options)
  const { data, error } = await supabase.rpc('ai_loss_kpis', {
    p_user_id: userId,
    p_start_date: startDateIso.slice(0, 10),
    p_end_date: endDateIso.slice(0, 10),
  })
  if (error) {
    return { error: 'Nao foi possivel consultar os KPIs de perdas.', details: error.message }
  }
  return data ?? {}
}

async function queryExpenseKpis(supabase: any, userId: string, options: KpiPeriodOptions = {}): Promise<any> {
  const { startDateIso, endDateIso } = buildPeriodArgs(options)
  const { data, error } = await supabase.rpc('ai_expense_kpis', {
    p_user_id: userId,
    p_start_date: startDateIso.slice(0, 10),
    p_end_date: endDateIso.slice(0, 10),
  })
  if (error) {
    return { error: 'Nao foi possivel consultar os KPIs de despesas.', details: error.message }
  }
  return data ?? {}
}

async function queryCustomerKpis(supabase: any, userId: string, options: KpiPeriodOptions = {}): Promise<any> {
  const { startDateIso, endDateIso } = buildPeriodArgs(options)
  const { data, error } = await supabase.rpc('ai_customer_kpis', {
    p_user_id: userId,
    p_start_date: startDateIso,
    p_end_date: endDateIso,
  })
  if (error) {
    return { error: 'Nao foi possivel consultar os KPIs de clientes.', details: error.message }
  }
  return data ?? {}
}

async function queryYoYComparison(supabase: any, userId: string, options: KpiPeriodOptions = {}): Promise<any> {
  const sales = await queryStoreSalesKpis(supabase, userId, options)
  const margin = await queryMarginKpis(supabase, userId, options)

  return {
    period: sales?.period ?? margin?.period ?? null,
    yearOverYearRevenuePct: sales?.yearOverYearRevenuePct ?? null,
    grossMarginPct: margin?.grossMarginPct ?? null,
    isGrowth: typeof sales?.yearOverYearRevenuePct === 'number' ? sales.yearOverYearRevenuePct > 0 : null,
  }
}

async function queryProductsControlled(
  supabase: any,
  options: {
    nameContains?: string
    categoryName?: string
    status?: 'Ativo' | 'Inativo' | 'Todos'
    minPrice?: number
    maxPrice?: number
    minCost?: number
    maxCost?: number
    minMargin?: number
    maxMargin?: number
    onlyLoss?: boolean
    sortBy?: 'price' | 'cost' | 'name' | 'margin' | 'lossValue'
    sortOrder?: 'asc' | 'desc'
    limit?: number
    offset?: number
  } = {},
): Promise<{
  total: number
  items: ProductWithMetrics[]
  applied: {
    status: string
    limit: number
    offset: number
    sortBy: string
    sortOrder: string
  }
}> {
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 50)
  const offset = Math.max(options.offset ?? 0, 0)
  const sortBy = options.sortBy ?? 'price'
  const sortOrder = options.sortOrder ?? 'desc'
  const status = options.status ?? 'Ativo'

  let query = supabase.from('products').select('name, unit, cost, price, status, categories(name), category_id')

  if (status !== 'Todos') {
    query = query.eq('status', status)
  }

  if (options.nameContains) {
    query = query.ilike('name', `%${options.nameContains}%`)
  }

  if (options.minPrice !== undefined) {
    query = query.gte('price', options.minPrice)
  }
  if (options.maxPrice !== undefined) {
    query = query.lte('price', options.maxPrice)
  }
  if (options.minCost !== undefined) {
    query = query.gte('cost', options.minCost)
  }
  if (options.maxCost !== undefined) {
    query = query.lte('cost', options.maxCost)
  }

  if (options.categoryName) {
    const { data: categories, error: catError } = await supabase
      .from('categories')
      .select('id')
      .ilike('name', `%${options.categoryName}%`)
      .limit(50)

    if (catError || !categories || categories.length === 0) {
      return {
        total: 0,
        items: [],
        applied: { status, limit, offset, sortBy, sortOrder },
      }
    }

    const categoryIds = categories.map((c: any) => c.id)
    query = query.in('category_id', categoryIds)
  }

  // Limite interno para evitar consultas muito pesadas.
  query = query.limit(500)

  const { data, error } = await query
  if (error || !data) {
    return {
      total: 0,
      items: [],
      applied: { status, limit, offset, sortBy, sortOrder },
    }
  }

  let items = data.map((p: ProductRow) => {
    const margin = p.price > 0 ? ((p.price - p.cost) / p.price) * 100 : 0
    const lossValue = p.cost > p.price ? p.cost - p.price : 0
    return {
      name: p.name,
      category: p.categories?.name ?? 'SEM CATEGORIA',
      unit: p.unit,
      cost: p.cost,
      price: p.price,
      margin,
      lossValue,
      breakEven: p.cost,
      target10: p.cost / 0.9,
      target15: p.cost / 0.85,
    }
  })

  if (options.minMargin !== undefined) {
    items = items.filter((p) => p.margin >= options.minMargin!)
  }
  if (options.maxMargin !== undefined) {
    items = items.filter((p) => p.margin <= options.maxMargin!)
  }
  if (options.onlyLoss) {
    items = items.filter((p) => p.lossValue > 0)
  }

  items.sort((a, b) => {
    const dir = sortOrder === 'asc' ? 1 : -1
    if (sortBy === 'name') {
      return a.name.localeCompare(b.name) * dir
    }
    return ((a as any)[sortBy] - (b as any)[sortBy]) * dir
  })

  const total = items.length
  const paged = items.slice(offset, offset + limit)

  return {
    total,
    items: paged,
    applied: { status, limit, offset, sortBy, sortOrder },
  }
}

// Lista de modelos Gemini para tentar em ordem de preferência
const GEMINI_MODELS = [
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  // Compatibilidade para projetos/chaves que ainda não têm 2.5 disponível.
  'gemini-1.5-flash-002',
]

const GEMINI_429_RETRY_DELAYS_MS = [1200, 2500]

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isModelUnsupportedError(status: number, errorText: string): boolean {
  const lower = errorText.toLowerCase()
  return (
    status === 404 ||
    lower.includes('is not found') ||
    lower.includes('not supported for generatecontent') ||
    lower.includes('unknown name "tools"')
  )
}

// Função para fazer chamada ao Gemini tentando diferentes modelos
async function callGeminiWithFallback(
  geminiApiKey: string,
  payload: any,
  modelList: string[] = GEMINI_MODELS,
): Promise<{ response: Response; modelUsed: string }> {
  let lastError: Error | null = null
  
  for (const model of modelList) {
    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiApiKey}`

    for (let attempt = 0; attempt <= GEMINI_429_RETRY_DELAYS_MS.length; attempt++) {
      try {
        const response = await fetch(geminiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        })

        if (response.ok) {
          console.log(`✅ Modelo ${model} funcionou!`)
          return { response, modelUsed: model }
        }

        const errorText = await response.text()
        console.warn(`⚠️ Modelo ${model} falhou (tentativa ${attempt + 1}): ${errorText.substring(0, 200)}`)

        // 429: faz retry com backoff no mesmo modelo antes de desistir.
        if (response.status === 429) {
          if (attempt < GEMINI_429_RETRY_DELAYS_MS.length) {
            await sleep(GEMINI_429_RETRY_DELAYS_MS[attempt])
            continue
          }
          throw new Error(
            'Limite de uso da API do Gemini atingido (429). Aguarde alguns segundos e tente novamente.'
          )
        }

        // Só tenta próximo modelo quando o erro for de modelo não suportado.
        if (isModelUnsupportedError(response.status, errorText)) {
          lastError = new Error(`Modelo ${model} não suportado: ${errorText.substring(0, 200)}`)
          break
        }

        // Para outros erros, interrompe para evitar cascata de tentativas.
        throw new Error(`Falha no Gemini (status ${response.status}): ${errorText.substring(0, 200)}`)
      } catch (error) {
        console.warn(`⚠️ Erro ao tentar modelo ${model} (tentativa ${attempt + 1}):`, error)
        lastError = error as Error

        // Se for erro de quota após retries, retorna imediatamente.
        if (lastError.message.includes('429')) {
          throw lastError
        }

        // Se for erro de rede transitório durante tentativa 429, reexecuta até acabar o backoff.
        if (attempt < GEMINI_429_RETRY_DELAYS_MS.length && lastError.message.toLowerCase().includes('fetch')) {
          await sleep(GEMINI_429_RETRY_DELAYS_MS[attempt])
          continue
        }

        break
      }
    }
  }
  
  // Se nenhum modelo funcionou, lançar erro
  throw new Error(`Nenhum modelo Gemini funcionou. Último erro: ${lastError?.message || 'Desconhecido'}`)
}

Deno.serve(async (req) => {
  const { headers: corsHeaders, isAllowed } = getCorsContext(req)

  if (req.method === 'OPTIONS') {
    if (!isAllowed) {
      return new Response(JSON.stringify({ error: 'Origem não permitida' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    return new Response('ok', { headers: corsHeaders })
  }

  if (!isAllowed) {
    return new Response(JSON.stringify({ error: 'Origem não permitida' }), {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Método não permitido' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')
    const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const geminiApiKey = Deno.env.get('GEMINI_API_KEY')

    if (!supabaseUrl || !supabaseAnonKey) {
      console.error('Configuração do Supabase ausente')
      return new Response(JSON.stringify({ error: 'Configuração do Supabase ausente. Contate o administrador do sistema.' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (!supabaseServiceRoleKey) {
      console.error('SUPABASE_SERVICE_ROLE_KEY não configurada')
      return new Response(JSON.stringify({ error: 'Configuração de dados da empresa ausente. Contate o administrador do sistema.' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (!geminiApiKey) {
      console.error('GEMINI_API_KEY não configurada')
      return new Response(JSON.stringify({ error: 'Serviço de IA indisponível no momento.' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Verificar header de autorização (agora que JWT verification está desabilitada, fazemos manualmente)
    const authHeader = req.headers.get('Authorization')
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      console.error('Usuário não autenticado - header Authorization ausente ou inválido')
      return new Response(JSON.stringify({ error: 'Usuário não autenticado. Por favor, faça login novamente.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Criar cliente Supabase com o token de autenticação
    const supabaseAuth = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    })

    // Cliente com service role para consultas no escopo da empresa (sem RLS por usuário)
    const supabaseData = createClient(supabaseUrl, supabaseServiceRoleKey)

    // Validar o token e obter o usuário (validação manual já que verify_jwt está desabilitado)
    const {
      data: { user },
      error: authError,
    } = await supabaseAuth.auth.getUser()

    if (authError) {
      console.error('Falha ao validar sessão:', {
        error: authError.message,
        code: authError.status,
        name: authError.name,
      })
      
      // Mensagens específicas baseadas no tipo de erro
      let errorMessage = 'Falha ao validar sessão. Por favor, faça logout e login novamente.'
      if (authError.message.includes('expired') || authError.message.includes('JWT')) {
        errorMessage = 'Token expirado ou inválido. Por favor, faça logout e login novamente.'
      } else if (authError.message.includes('invalid')) {
        errorMessage = 'Token de autenticação inválido. Por favor, faça logout e login novamente.'
      }
      
      return new Response(JSON.stringify({ error: errorMessage }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (!user) {
      console.error('Usuário não encontrado após validação do token')
      return new Response(JSON.stringify({ error: 'Usuário não encontrado. Por favor, faça login novamente.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (isRateLimited(`chat-agent:${user.id}`, 30, 60_000)) {
      return new Response(JSON.stringify({ error: 'Muitas mensagens enviadas. Aguarde alguns segundos e tente novamente.' }), {
        status: 429,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const body = await req.json()
    const message = sanitizeTextInput(body?.message, 1200)

    if (!message) {
      return new Response(JSON.stringify({ error: 'Mensagem é obrigatória. Por favor, digite uma pergunta.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const directRevenueQuestion = detectCompanyRevenueQuestion(message)
    if (directRevenueQuestion) {
      const summary = await queryCompanySalesSummaryByPeriod(supabaseAuth, directRevenueQuestion)
      const monthLabel = new Date(Date.UTC(directRevenueQuestion.year, directRevenueQuestion.month - 1, 1))
        .toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
      const answer = `Em ${monthLabel}, o faturamento total de vendas (soma dos itens) foi de ${formatCurrencyBRL(summary.revenue)}.`

      return new Response(JSON.stringify(deterministicMetricResponse(answer, {
        metricSource: 'public.company_sales_summary',
        period: { startDate: summary.startDate, endDate: summary.endDate, label: monthLabel },
        values: { revenue: summary.revenue, cost: summary.cost, profit: summary.profit, marginPct: summary.marginPct },
      })), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const directProfitQuestion = detectCompanyProfitQuestion(message)
    if (directProfitQuestion) {
      const summary = await queryCompanySalesSummaryByPeriod(supabaseAuth, directProfitQuestion)
      const monthLabel = new Date(Date.UTC(directProfitQuestion.year, directProfitQuestion.month - 1, 1))
        .toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
      const answer = `Em ${monthLabel}, o lucro total foi de ${formatCurrencyBRL(summary.profit)} (receita ${formatCurrencyBRL(summary.revenue)} e custo ${formatCurrencyBRL(summary.cost)}).`

      return new Response(JSON.stringify(deterministicMetricResponse(answer, {
        metricSource: 'public.company_sales_summary',
        period: { startDate: summary.startDate, endDate: summary.endDate, label: monthLabel },
        values: { revenue: summary.revenue, cost: summary.cost, profit: summary.profit, marginPct: summary.marginPct },
      })), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const directItemsQuestion = detectCompanyItemsQuestion(message)
    if (directItemsQuestion) {
      const items = await queryCompanyItemsSummaryByPeriod(supabaseAuth, directItemsQuestion)
      const monthLabel = new Date(Date.UTC(directItemsQuestion.year, directItemsQuestion.month - 1, 1))
        .toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
      const answer = `Em ${monthLabel}, foram vendidos ${items.itemsSold.toLocaleString('pt-BR')} itens em ${items.ordersCount.toLocaleString('pt-BR')} vendas concluídas, distribuídos em ${items.productsDistinct.toLocaleString('pt-BR')} produtos distintos.`

      return new Response(JSON.stringify(deterministicMetricResponse(answer, {
        metricSource: 'public.company_items_summary',
        period: { startDate: items.startDate, endDate: items.endDate, label: monthLabel },
        values: { itemsSold: items.itemsSold, ordersCount: items.ordersCount, productsDistinct: items.productsDistinct },
      })), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const directTopProductsQuestion = detectCompanyTopProductsQuestion(message)
    if (directTopProductsQuestion) {
      const top = await queryCompanyTopProductsByPeriod(supabaseAuth, directTopProductsQuestion)
      const monthLabel = new Date(Date.UTC(directTopProductsQuestion.year, directTopProductsQuestion.month - 1, 1))
        .toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })

      if (top.items.length === 0) {
        return new Response(JSON.stringify(deterministicMetricResponse(
          `Nao encontrei vendas para montar o ranking de produtos em ${monthLabel}.`,
          {
            metricSource: 'public.company_top_products',
            period: { startDate: top.startDate, endDate: top.endDate, label: monthLabel },
            values: { count: 0 },
          },
        )), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      const summary = top.items
        .slice(0, 3)
        .map((item, index) => `${index + 1}. ${item.productName} (${item.totalQuantity.toLocaleString('pt-BR')} un)`)
        .join(' | ')
      const answer = `Top produtos de ${monthLabel}: ${summary}.`

      return new Response(JSON.stringify(deterministicMetricResponse(answer, {
        metricSource: 'public.company_top_products',
        period: { startDate: top.startDate, endDate: top.endDate, label: monthLabel },
        values: { count: top.items.length },
      })), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const companyScopeUserId = (await resolveCompanyScopeUserId(supabaseData)) ?? user.id

    // Definir funções disponíveis para consulta ao banco (formato Gemini)
    const functionDeclarations = [
      {
        name: 'queryProductByName',
        description: 'Busca produtos específicos pelo nome. Use quando o usuário perguntar sobre um produto específico.',
        parameters: {
          type: 'object',
          properties: {
            productName: {
              type: 'string',
              description: 'Nome do produto a buscar (pode ser parcial)',
            },
          },
          required: ['productName'],
        },
      },
      {
        name: 'queryProductsInLoss',
        description: 'Lista produtos que estão vendendo abaixo do custo (em prejuízo). Use quando o usuário perguntar sobre produtos em prejuízo, com margem negativa ou vendendo abaixo do custo.',
        parameters: {
          type: 'object',
          properties: {
            limit: {
              type: 'number',
              description: 'Número máximo de produtos a retornar (padrão: 20)',
            },
          },
        },
      },
      {
        name: 'queryProductsByCategory',
        description: 'Busca produtos de uma categoria específica. Use quando o usuário perguntar sobre produtos de uma categoria.',
        parameters: {
          type: 'object',
          properties: {
            categoryName: {
              type: 'string',
              description: 'Nome da categoria a buscar',
            },
          },
          required: ['categoryName'],
        },
      },
      {
        name: 'queryCategoryStats',
        description: 'Retorna estatísticas de margem média por categoria. Use quando o usuário perguntar sobre análise de categorias, margem média ou performance por categoria.',
        parameters: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'queryAllCategories',
        description: 'Lista todas as categorias disponíveis. Use quando o usuário perguntar quais categorias existem.',
        parameters: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'queryProductsByMarginRange',
        description: 'Busca produtos dentro de uma faixa de margem específica. Use quando o usuário perguntar sobre produtos com margem baixa, alta ou dentro de uma faixa específica.',
        parameters: {
          type: 'object',
          properties: {
            minMargin: {
              type: 'number',
              description: 'Margem mínima em percentual (ex: 10 para 10%)',
            },
            maxMargin: {
              type: 'number',
              description: 'Margem máxima em percentual (ex: 15 para 15%)',
            },
            limit: {
              type: 'number',
              description: 'Número máximo de produtos a retornar (padrão: 50)',
            },
          },
        },
      },
      {
        name: 'queryTotalProducts',
        description: 'Conta o total de produtos cadastrados no sistema. Use quando o usuário perguntar quantos produtos existem, total de produtos cadastrados, ou quantidade de produtos.',
        parameters: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'queryMostExpensiveProduct',
        description: 'Retorna o produto ativo com maior preço de venda. Use quando o usuário perguntar sobre produto mais caro, maior preço, ou topo de preço.',
        parameters: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'queryBestMarginProduct',
        description: 'Retorna o produto ativo com maior margem de venda. Use quando o usuário perguntar sobre produto com melhor margem.',
        parameters: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'queryProductsControlled',
        description: 'Consulta flexível e controlada de produtos com filtros, ordenação e paginação. Use para perguntas abertas como listagens, top N, faixas de preço/custo/margem e filtros combinados.',
        parameters: {
          type: 'object',
          properties: {
            nameContains: { type: 'string', description: 'Trecho do nome do produto' },
            categoryName: { type: 'string', description: 'Nome da categoria (parcial)' },
            status: { type: 'string', enum: ['Ativo', 'Inativo', 'Todos'], description: 'Status dos produtos' },
            minPrice: { type: 'number', description: 'Preço mínimo' },
            maxPrice: { type: 'number', description: 'Preço máximo' },
            minCost: { type: 'number', description: 'Custo mínimo' },
            maxCost: { type: 'number', description: 'Custo máximo' },
            minMargin: { type: 'number', description: 'Margem mínima (%)' },
            maxMargin: { type: 'number', description: 'Margem máxima (%)' },
            onlyLoss: { type: 'boolean', description: 'Retornar apenas itens com prejuízo' },
            sortBy: { type: 'string', enum: ['price', 'cost', 'name', 'margin', 'lossValue'], description: 'Campo de ordenação' },
            sortOrder: { type: 'string', enum: ['asc', 'desc'], description: 'Direção da ordenação' },
            limit: { type: 'number', description: 'Quantidade por página (1..50)' },
            offset: { type: 'number', description: 'Deslocamento para paginação' },
          },
        },
      },
      {
        name: 'queryTopSellingProductByPeriod',
        description: 'Retorna o produto mais vendido em um período, com total de quantidade e faturamento. Use para perguntas como "mais vendido em janeiro".',
        parameters: {
          type: 'object',
          properties: {
            startDate: { type: 'string', description: 'Data inicial ISO (opcional)' },
            endDate: { type: 'string', description: 'Data final ISO exclusiva (opcional)' },
            exactDate: { type: 'string', description: 'Data exata ISO (YYYY-MM-DD ou ISO completo)' },
            month: { type: 'number', description: 'Mês numérico (1-12)' },
            monthName: { type: 'string', description: 'Nome do mês em português (ex: janeiro)' },
            year: { type: 'number', description: 'Ano (ex: 2026)' },
          },
        },
      },
      {
        name: 'querySalesControlled',
        description: 'Consulta flexível e controlada de vendas por período com filtros, ranking e paginação. Use para top produtos vendidos, comparação de faturamento e análises abertas de vendas.',
        parameters: {
          type: 'object',
          properties: {
            startDate: { type: 'string', description: 'Data inicial ISO (opcional)' },
            endDate: { type: 'string', description: 'Data final ISO exclusiva (opcional)' },
            exactDate: { type: 'string', description: 'Data exata ISO (YYYY-MM-DD ou ISO completo)' },
            month: { type: 'number', description: 'Mês numérico (1-12)' },
            monthName: { type: 'string', description: 'Nome do mês em português (ex: janeiro)' },
            year: { type: 'number', description: 'Ano (ex: 2026)' },
            productName: { type: 'string', description: 'Filtro por nome do produto (parcial)' },
            categoryName: { type: 'string', description: 'Filtro por categoria (parcial)' },
            minQuantity: { type: 'number', description: 'Quantidade mínima vendida no período' },
            maxQuantity: { type: 'number', description: 'Quantidade máxima vendida no período' },
            minRevenue: { type: 'number', description: 'Faturamento mínimo no período' },
            maxRevenue: { type: 'number', description: 'Faturamento máximo no período' },
            minProfit: { type: 'number', description: 'Lucro mínimo no período' },
            maxProfit: { type: 'number', description: 'Lucro máximo no período' },
            sortBy: { type: 'string', enum: ['quantity', 'revenue', 'profit', 'name'], description: 'Campo de ordenação' },
            sortOrder: { type: 'string', enum: ['asc', 'desc'], description: 'Direção da ordenação' },
            limit: { type: 'number', description: 'Quantidade por página (1..50)' },
            offset: { type: 'number', description: 'Deslocamento para paginação' },
          },
        },
      },
      {
        name: 'queryProductProfitByPeriod',
        description: 'Calcula lucro de um produto em um período (quantidade, faturamento, custo e lucro). Use para perguntas como "qual foi o lucro das vendas do arroz tipo 1 5kg?".',
        parameters: {
          type: 'object',
          properties: {
            productName: { type: 'string', description: 'Nome do produto (parcial ou completo)' },
            startDate: { type: 'string', description: 'Data inicial ISO (opcional)' },
            endDate: { type: 'string', description: 'Data final ISO exclusiva (opcional)' },
            exactDate: { type: 'string', description: 'Data exata ISO (YYYY-MM-DD ou ISO completo)' },
            month: { type: 'number', description: 'Mês numérico (1-12)' },
            monthName: { type: 'string', description: 'Nome do mês em português (ex: janeiro)' },
            year: { type: 'number', description: 'Ano (ex: 2026)' },
          },
          required: ['productName'],
        },
      },
      {
        name: 'queryStoreSalesKpis',
        description: 'Retorna KPIs de vendas da loja (faturamento, ticket médio, clientes no caixa, itens por pedido, categorias com maior venda e comparação ano a ano).',
        parameters: {
          type: 'object',
          properties: {
            periodPreset: { type: 'string', enum: ['today', 'yesterday', 'week', 'month'], description: 'Atalho de período' },
            startDate: { type: 'string', description: 'Data inicial ISO (opcional)' },
            endDate: { type: 'string', description: 'Data final ISO exclusiva (opcional)' },
            exactDate: { type: 'string', description: 'Data exata ISO (opcional)' },
            month: { type: 'number', description: 'Mês numérico (1-12)' },
            monthName: { type: 'string', description: 'Nome do mês em português' },
            year: { type: 'number', description: 'Ano (ex: 2026)' },
          },
        },
      },
      {
        name: 'queryMarginKpis',
        description: 'Retorna KPIs de margem e lucro da loja no período, incluindo produtos com baixa margem e produtos com maior lucro.',
        parameters: {
          type: 'object',
          properties: {
            periodPreset: { type: 'string', enum: ['today', 'yesterday', 'week', 'month'], description: 'Atalho de período' },
            startDate: { type: 'string', description: 'Data inicial ISO (opcional)' },
            endDate: { type: 'string', description: 'Data final ISO exclusiva (opcional)' },
            exactDate: { type: 'string', description: 'Data exata ISO (opcional)' },
            month: { type: 'number', description: 'Mês numérico (1-12)' },
            monthName: { type: 'string', description: 'Nome do mês em português' },
            year: { type: 'number', description: 'Ano (ex: 2026)' },
          },
        },
      },
      {
        name: 'queryInventoryKpis',
        description: 'Retorna KPIs de estoque: dias de cobertura, produtos parados, ruptura e produtos vencidos/a vencer.',
        parameters: {
          type: 'object',
          properties: {
            periodPreset: { type: 'string', enum: ['today', 'yesterday', 'week', 'month'], description: 'Atalho de período' },
            startDate: { type: 'string', description: 'Data inicial ISO (opcional)' },
            endDate: { type: 'string', description: 'Data final ISO exclusiva (opcional)' },
            exactDate: { type: 'string', description: 'Data exata ISO (opcional)' },
            month: { type: 'number', description: 'Mês numérico (1-12)' },
            monthName: { type: 'string', description: 'Nome do mês em português' },
            year: { type: 'number', description: 'Ano (ex: 2026)' },
          },
        },
      },
      {
        name: 'queryLossKpis',
        description: 'Retorna KPIs de perdas por setor, tipo e categoria, com destaque para hortifruti.',
        parameters: {
          type: 'object',
          properties: {
            periodPreset: { type: 'string', enum: ['today', 'yesterday', 'week', 'month'], description: 'Atalho de período' },
            startDate: { type: 'string', description: 'Data inicial ISO (opcional)' },
            endDate: { type: 'string', description: 'Data final ISO exclusiva (opcional)' },
            exactDate: { type: 'string', description: 'Data exata ISO (opcional)' },
            month: { type: 'number', description: 'Mês numérico (1-12)' },
            monthName: { type: 'string', description: 'Nome do mês em português' },
            year: { type: 'number', description: 'Ano (ex: 2026)' },
          },
        },
      },
      {
        name: 'queryExpenseKpis',
        description: 'Retorna KPIs de despesas operacionais (folha, energia, custo operacional e relação despesa x vendas).',
        parameters: {
          type: 'object',
          properties: {
            periodPreset: { type: 'string', enum: ['today', 'yesterday', 'week', 'month'], description: 'Atalho de período' },
            startDate: { type: 'string', description: 'Data inicial ISO (opcional)' },
            endDate: { type: 'string', description: 'Data final ISO exclusiva (opcional)' },
            exactDate: { type: 'string', description: 'Data exata ISO (opcional)' },
            month: { type: 'number', description: 'Mês numérico (1-12)' },
            monthName: { type: 'string', description: 'Nome do mês em português' },
            year: { type: 'number', description: 'Ano (ex: 2026)' },
          },
        },
      },
      {
        name: 'queryCustomerKpis',
        description: 'Retorna KPIs de clientes (itens por compra, ticket médio, reclamações e sinais de perda para concorrentes).',
        parameters: {
          type: 'object',
          properties: {
            periodPreset: { type: 'string', enum: ['today', 'yesterday', 'week', 'month'], description: 'Atalho de período' },
            startDate: { type: 'string', description: 'Data inicial ISO (opcional)' },
            endDate: { type: 'string', description: 'Data final ISO exclusiva (opcional)' },
            exactDate: { type: 'string', description: 'Data exata ISO (opcional)' },
            month: { type: 'number', description: 'Mês numérico (1-12)' },
            monthName: { type: 'string', description: 'Nome do mês em português' },
            year: { type: 'number', description: 'Ano (ex: 2026)' },
          },
        },
      },
      {
        name: 'queryYoYComparison',
        description: 'Compara o período atual com o mesmo período do ano anterior usando faturamento e margem.',
        parameters: {
          type: 'object',
          properties: {
            periodPreset: { type: 'string', enum: ['today', 'yesterday', 'week', 'month'], description: 'Atalho de período' },
            startDate: { type: 'string', description: 'Data inicial ISO (opcional)' },
            endDate: { type: 'string', description: 'Data final ISO exclusiva (opcional)' },
            exactDate: { type: 'string', description: 'Data exata ISO (opcional)' },
            month: { type: 'number', description: 'Mês numérico (1-12)' },
            monthName: { type: 'string', description: 'Nome do mês em português' },
            year: { type: 'number', description: 'Ano (ex: 2026)' },
          },
        },
      },
    ]

    const systemPrompt = `
Você é um agente especialista em gestão de supermercado.
Seu papel é:
- responder perguntas de vendas, margem/lucro, estoque, perdas, despesas e clientes;
- mostrar variações por período e comparação com ano anterior quando possível;
- explicar objetivamente se a loja está ganhando dinheiro ou apenas girando mercadoria;
- manter foco em ação prática para operação da loja.

Regras:
1) Responda sempre em português.
2) Use as funções disponíveis para consultar o banco de dados quando necessário.
3) Quando possível, mostre números objetivos (custo, preço, margem, prejuízo, quantidade).
4) Se faltar dado, diga explicitamente.
5) Seja direto, organizado e acionável.
6) Use as funções para buscar dados específicos ao invés de assumir informações.
7) Para perguntas sobre quantidade de produtos, use a função queryTotalProducts.
8) Para perguntas sobre produto mais caro/maior preço de venda, use a função queryMostExpensiveProduct.
9) Para pedidos de listagem, ranking, filtros combinados ou consultas abertas de produtos, use queryProductsControlled.
10) Para perguntas sobre produto mais vendido por mês/período, use queryTopSellingProductByPeriod.
11) Para análises abertas de vendas (ranking, faturamento, filtros por período/produto/categoria), use querySalesControlled.
12) Para perguntas de lucro de um produto no período, use queryProductProfitByPeriod.
13) Nunca peça para o usuário "usar função", "chamar query" ou qualquer detalhe técnico interno. Faça você mesmo as consultas necessárias.
14) Para perguntas sobre vendas, lucro, faturamento e prejuízo por período, priorize querySalesControlled com filtros de data.
15) Se o usuário pedir por data exata (ex: 2026-01-15), use exactDate; se pedir intervalo, use startDate e endDate.
16) Para perguntas de total de vendas/faturamento em um período, priorize querySalesControlled com filtros de data.
17) Para perguntas de margem bruta, produtos de baixa margem, maior lucro e rentabilidade, use queryMarginKpis.
18) Para perguntas de estoque (dias de cobertura, itens parados, ruptura, vencidos/a vencer), use queryInventoryKpis.
19) Para perguntas de perdas (quebra, vencimento, desvio, setor com mais perda), use queryLossKpis.
20) Para perguntas de despesas operacionais (folha, energia, custo operacional e despesa x venda), use queryExpenseKpis.
21) Para perguntas de clientes (itens por compra, ticket em alta/queda, reclamações e perda para concorrente), use queryCustomerKpis.
22) Para comparação explícita com mesmo período do ano passado, use queryYoYComparison.
23) Prefira periodPreset=today/yesterday/week/month quando o usuário pedir hoje, ontem, semana ou mês.
24) Sempre responda com número + interpretação curta + próximo passo recomendado.
25) Nunca invente números. Se não houver dado validado por função/RPC, responda que não foi possível validar.
`.trim()

    // Primeira chamada: identificar qual função usar (Gemini API)
    let firstResponse: Response
    let modelUsed: string = ''
    try {
      const firstPayload = {
        contents: [
          {
            role: 'user',
            parts: [
              { text: `${systemPrompt}\n\nUsuário: ${message}` },
            ],
          },
        ],
        tools: [
          {
            functionDeclarations: functionDeclarations,
          },
        ],
        toolConfig: {
          functionCallingConfig: {
            mode: 'ANY',
          },
        },
        generationConfig: {
          temperature: 0,
        },
      }
      
      const result = await callGeminiWithFallback(geminiApiKey, firstPayload)
      firstResponse = result.response
      modelUsed = result.modelUsed
    } catch (fetchError) {
      console.error('Erro ao fazer fetch para Gemini:', fetchError)
      return new Response(
        JSON.stringify({ error: 'Não foi possível processar a solicitação com a IA no momento.' }),
        {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        },
      )
    }

    const firstData = await firstResponse.json()
    const firstCandidate = firstData?.candidates?.[0]
    const functionCalls = firstCandidate?.content?.parts?.filter((part: any) => part.functionCall) || []

    // Coletar dados do banco baseado nas funções chamadas
    let queryResults: any = {}

    for (const functionCall of functionCalls) {
      const functionName = functionCall.functionCall.name
      const args = functionCall.functionCall.args || {}

      try {
        switch (functionName) {
          case 'queryProductByName':
            queryResults[functionName] = await queryProductByName(supabaseData, sanitizeTextInput(args.productName, 120))
            break
          case 'queryProductsInLoss':
            queryResults[functionName] = await queryProductsInLoss(supabaseData, sanitizeLimit(args.limit, 20, 50))
            break
          case 'queryProductsByCategory':
            queryResults[functionName] = await queryProductsByCategory(supabaseData, sanitizeTextInput(args.categoryName, 120))
            break
          case 'queryCategoryStats':
            queryResults[functionName] = await queryCategoryStats(supabaseData)
            break
          case 'queryAllCategories':
            queryResults[functionName] = await queryAllCategories(supabaseData)
            break
          case 'queryProductsByMarginRange':
            queryResults[functionName] = await queryProductsByMarginRange(
              supabaseData,
              args.minMargin,
              args.maxMargin,
              sanitizeLimit(args.limit, 50, 50),
            )
            break
          case 'queryTotalProducts':
            queryResults[functionName] = await queryTotalProducts(supabaseData)
            break
          case 'queryMostExpensiveProduct':
            queryResults[functionName] = await queryMostExpensiveProduct(supabaseData)
            break
          case 'queryBestMarginProduct':
            queryResults[functionName] = await queryBestMarginProduct(supabaseData)
            break
          case 'queryProductsControlled':
            queryResults[functionName] = await queryProductsControlled(supabaseData, args)
            break
          case 'queryTopSellingProductByPeriod':
            queryResults[functionName] = await queryTopSellingProductByPeriod(supabaseData, args)
            break
          case 'querySalesControlled':
            queryResults[functionName] = await querySalesControlled(supabaseData, args)
            break
          case 'queryProductProfitByPeriod':
            queryResults[functionName] = await queryProductProfitByPeriod(supabaseData, args)
            break
          case 'queryStoreSalesKpis':
            queryResults[functionName] = await queryStoreSalesKpis(
              supabaseData,
              companyScopeUserId,
              normalizeKpiOptions(args),
            )
            break
          case 'queryMarginKpis':
            queryResults[functionName] = await queryMarginKpis(
              supabaseData,
              companyScopeUserId,
              normalizeKpiOptions(args),
            )
            break
          case 'queryInventoryKpis':
            queryResults[functionName] = await queryInventoryKpis(
              supabaseData,
              companyScopeUserId,
              normalizeKpiOptions(args),
            )
            break
          case 'queryLossKpis':
            queryResults[functionName] = await queryLossKpis(
              supabaseData,
              companyScopeUserId,
              normalizeKpiOptions(args),
            )
            break
          case 'queryExpenseKpis':
            queryResults[functionName] = await queryExpenseKpis(
              supabaseData,
              companyScopeUserId,
              normalizeKpiOptions(args),
            )
            break
          case 'queryCustomerKpis':
            queryResults[functionName] = await queryCustomerKpis(
              supabaseData,
              companyScopeUserId,
              normalizeKpiOptions(args),
            )
            break
          case 'queryYoYComparison':
            queryResults[functionName] = await queryYoYComparison(
              supabaseData,
              companyScopeUserId,
              normalizeKpiOptions(args),
            )
            break
        }
      } catch (error) {
        console.error(`Erro ao executar ${functionName}:`, error)
        queryResults[functionName] = { error: 'Erro ao consultar dados para esta função.' }
      }
    }

    const metricQuestion = isMetricQuestion(message)
    const calledFunctionNames = functionCalls.map((item: any) => String(item?.functionCall?.name ?? ''))
    const metricSafeFunctions = new Set([
      'querySalesControlled',
      'queryProductProfitByPeriod',
      'queryStoreSalesKpis',
      'queryMarginKpis',
      'queryTopSellingProductByPeriod',
    ])
    const usedMetricSafeFunction = calledFunctionNames.some((name) => metricSafeFunctions.has(name))

    // Se nenhuma função foi chamada, não responder com estimativas.
    if (functionCalls.length === 0) {
      return new Response(
        JSON.stringify({
          error:
            'Nao consegui consultar os dados da sua pergunta com seguranca. Tente novamente com mais contexto (periodo, produto ou categoria).',
        }),
        {
          status: 422,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        },
      )
    }

    if (metricQuestion && !usedMetricSafeFunction) {
      return new Response(
        JSON.stringify({
          error:
            'Nao consegui validar os numeros com fontes confiaveis para essa pergunta. Reformule informando periodo e metrica desejada.',
        }),
        {
          status: 422,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        },
      )
    }

    // Segunda chamada: gerar resposta final com os dados consultados (Gemini API)
    const contentsForFinalResponse: any[] = []

    if (functionCalls.length > 0) {
      // Primeiro content: mensagem do usuário com system prompt
      contentsForFinalResponse.push({
        role: 'user',
        parts: [
          { text: `${systemPrompt}\n\nUsuário: ${message}` },
        ],
      })

      // Segundo content: function calls retornadas pelo modelo
      const functionCallParts = functionCalls.map((fc: any) => ({
        functionCall: {
          name: fc.functionCall.name,
          args: fc.functionCall.args || {},
        },
      }))
      contentsForFinalResponse.push({
        role: 'model',
        parts: functionCallParts,
      })

      // Terceiro content: respostas das funções executadas
      const functionResponseParts = functionCalls.map((fc: any) => {
        const functionName = fc.functionCall.name
        const result = queryResults[functionName]
        return {
          functionResponse: {
            name: functionName,
            response: toGeminiFunctionResponse(result),
          },
        }
      })
      contentsForFinalResponse.push({
        role: 'user',
        parts: functionResponseParts,
      })
    }

    let finalResponse: Response
    try {
      const finalPayload = {
        contents: contentsForFinalResponse,
        generationConfig: {
          temperature: 0,
        },
      }
      
      // Usar o mesmo modelo que funcionou na primeira chamada
      const result = await callGeminiWithFallback(geminiApiKey, finalPayload, modelUsed ? [modelUsed] : GEMINI_MODELS)
      finalResponse = result.response
    } catch (fetchError) {
      console.error('Erro ao fazer fetch final para Gemini:', fetchError)
      return new Response(
        JSON.stringify({ error: 'Não foi possível gerar a resposta final da IA no momento.' }),
        {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        },
      )
    }

    let finalData: any
    try {
      finalData = await finalResponse.json()
    } catch (parseError) {
      console.error('Erro ao fazer parse da resposta Gemini:', parseError)
      return new Response(JSON.stringify({ error: 'Resposta inválida do Gemini. Tente novamente.' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const answer = finalData?.candidates?.[0]?.content?.parts?.[0]?.text

    if (!answer || typeof answer !== 'string') {
      console.error('Resposta do Gemini sem conteúdo:', finalData)
      return new Response(JSON.stringify({ error: 'O Gemini não retornou uma resposta válida. Tente novamente.' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    return new Response(JSON.stringify({
      answer,
      responseType: 'ai_analysis',
      deterministic: false,
      sourceFunctions: calledFunctionNames.filter(Boolean),
    }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (error) {
    console.error('Erro geral na função chat-agent:', error)
    
    return new Response(
      JSON.stringify({ error: 'Erro interno ao processar a solicitação.' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    )
  }
})
