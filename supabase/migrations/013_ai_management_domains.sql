-- =============================================================================
-- Migration: base gerencial para IA (vendas, margem, estoque, perdas, despesas)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Tabelas núcleo
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.customers (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  status TEXT NOT NULL DEFAULT 'Ativo' CHECK (status IN ('Ativo', 'Inativo')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sales (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  sold_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  total_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  discount_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  payment_method TEXT NOT NULL DEFAULT 'Outro',
  status TEXT NOT NULL DEFAULT 'Concluida' CHECK (status IN ('Concluida', 'Cancelada')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS total_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'Outro',
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'Concluida',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.sales
  DROP CONSTRAINT IF EXISTS sales_status_check;
ALTER TABLE public.sales
  ADD CONSTRAINT sales_status_check CHECK (status IN ('Concluida', 'Cancelada'));

CREATE TABLE IF NOT EXISTS public.sale_items (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  quantity NUMERIC(14, 3) NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(14, 2) NOT NULL CHECK (unit_price >= 0),
  unit_cost NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.sale_items
  ADD COLUMN IF NOT EXISTS unit_cost NUMERIC(14, 2) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.inventory_snapshots (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  snapshot_date DATE NOT NULL,
  stock_quantity NUMERIC(14, 3) NOT NULL DEFAULT 0,
  avg_cost NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (avg_cost >= 0),
  stock_value NUMERIC(14, 2) GENERATED ALWAYS AS (stock_quantity * avg_cost) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, product_id, snapshot_date)
);

CREATE TABLE IF NOT EXISTS public.stock_movements (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('entrada', 'saida', 'ajuste', 'perda', 'vencimento')),
  quantity NUMERIC(14, 3) NOT NULL,
  unit_cost NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reference_type TEXT,
  reference_id UUID,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.inventory_batches (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  batch_code TEXT,
  quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  expiry_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.loss_events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  sector TEXT NOT NULL,
  loss_type TEXT NOT NULL CHECK (loss_type IN ('quebra', 'vencimento', 'avaria', 'desvio', 'erro_estoque', 'outro')),
  quantity NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  unit_cost NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  total_loss NUMERIC(14, 2) GENERATED ALWAYS AS (quantity * unit_cost) STORED,
  event_date DATE NOT NULL DEFAULT CURRENT_DATE,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.operational_expenses (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expense_date DATE NOT NULL,
  competence_month DATE NOT NULL,
  expense_type TEXT NOT NULL CHECK (expense_type IN ('folha_pagamento', 'energia', 'aluguel', 'impostos', 'logistica', 'marketing', 'manutencao', 'outro')),
  sector TEXT NOT NULL DEFAULT 'Geral',
  description TEXT,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount >= 0),
  is_recurring BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.customer_feedback (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  feedback_date DATE NOT NULL DEFAULT CURRENT_DATE,
  channel TEXT NOT NULL DEFAULT 'balcao',
  topic TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'resolvido')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 2) Índices
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_customers_user_id ON public.customers(user_id);
CREATE INDEX IF NOT EXISTS idx_sales_user_id_sold_at ON public.sales(user_id, sold_at);
CREATE INDEX IF NOT EXISTS idx_sales_customer_id ON public.sales(customer_id);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id ON public.sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_sale_items_product_id ON public.sale_items(product_id);
CREATE INDEX IF NOT EXISTS idx_inventory_snapshots_user_date ON public.inventory_snapshots(user_id, snapshot_date);
CREATE INDEX IF NOT EXISTS idx_inventory_snapshots_product ON public.inventory_snapshots(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_user_occurred ON public.stock_movements(user_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_stock_movements_product ON public.stock_movements(product_id);
CREATE INDEX IF NOT EXISTS idx_inventory_batches_user_expiry ON public.inventory_batches(user_id, expiry_date);
CREATE INDEX IF NOT EXISTS idx_loss_events_user_event_date ON public.loss_events(user_id, event_date);
CREATE INDEX IF NOT EXISTS idx_loss_events_category_id ON public.loss_events(category_id);
CREATE INDEX IF NOT EXISTS idx_operational_expenses_user_date ON public.operational_expenses(user_id, expense_date);
CREATE INDEX IF NOT EXISTS idx_operational_expenses_type ON public.operational_expenses(expense_type);
CREATE INDEX IF NOT EXISTS idx_customer_feedback_user_date ON public.customer_feedback(user_id, feedback_date);
CREATE INDEX IF NOT EXISTS idx_customer_feedback_topic ON public.customer_feedback(topic);

-- -----------------------------------------------------------------------------
-- 3) Triggers de updated_at
-- -----------------------------------------------------------------------------

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_sales_updated_at ON public.sales;
CREATE TRIGGER trg_sales_updated_at
  BEFORE UPDATE ON public.sales
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_inventory_batches_updated_at ON public.inventory_batches;
CREATE TRIGGER trg_inventory_batches_updated_at
  BEFORE UPDATE ON public.inventory_batches
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- -----------------------------------------------------------------------------
-- 4) RLS e policies
-- -----------------------------------------------------------------------------

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loss_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operational_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users can view own customers" ON public.customers;
CREATE POLICY "users can view own customers" ON public.customers
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "users can manage own customers" ON public.customers;
CREATE POLICY "users can manage own customers" ON public.customers
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "users can view own sales" ON public.sales;
CREATE POLICY "users can view own sales" ON public.sales
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "users can manage own sales" ON public.sales;
CREATE POLICY "users can manage own sales" ON public.sales
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "users can view own sale_items" ON public.sale_items;
CREATE POLICY "users can view own sale_items" ON public.sale_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.sales s
      WHERE s.id = sale_items.sale_id
        AND s.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "users can manage own sale_items" ON public.sale_items;
CREATE POLICY "users can manage own sale_items" ON public.sale_items
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.sales s
      WHERE s.id = sale_items.sale_id
        AND s.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.sales s
      WHERE s.id = sale_items.sale_id
        AND s.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "users can view own inventory_snapshots" ON public.inventory_snapshots;
CREATE POLICY "users can view own inventory_snapshots" ON public.inventory_snapshots
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "users can manage own inventory_snapshots" ON public.inventory_snapshots;
CREATE POLICY "users can manage own inventory_snapshots" ON public.inventory_snapshots
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "users can view own stock_movements" ON public.stock_movements;
CREATE POLICY "users can view own stock_movements" ON public.stock_movements
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "users can manage own stock_movements" ON public.stock_movements;
CREATE POLICY "users can manage own stock_movements" ON public.stock_movements
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "users can view own inventory_batches" ON public.inventory_batches;
CREATE POLICY "users can view own inventory_batches" ON public.inventory_batches
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "users can manage own inventory_batches" ON public.inventory_batches;
CREATE POLICY "users can manage own inventory_batches" ON public.inventory_batches
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "users can view own loss_events" ON public.loss_events;
CREATE POLICY "users can view own loss_events" ON public.loss_events
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "users can manage own loss_events" ON public.loss_events;
CREATE POLICY "users can manage own loss_events" ON public.loss_events
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "users can view own operational_expenses" ON public.operational_expenses;
CREATE POLICY "users can view own operational_expenses" ON public.operational_expenses
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "users can manage own operational_expenses" ON public.operational_expenses;
CREATE POLICY "users can manage own operational_expenses" ON public.operational_expenses
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "users can view own customer_feedback" ON public.customer_feedback;
CREATE POLICY "users can view own customer_feedback" ON public.customer_feedback
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "users can manage own customer_feedback" ON public.customer_feedback;
CREATE POLICY "users can manage own customer_feedback" ON public.customer_feedback
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 5) RPCs para KPIs gerenciais
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.ai_sales_kpis(
  p_user_id UUID,
  p_start_date TIMESTAMPTZ,
  p_end_date TIMESTAMPTZ
) RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
AS $$
WITH scoped_sales AS (
  SELECT s.id, s.customer_id, s.sold_at
  FROM public.sales s
  WHERE s.user_id = p_user_id
    AND s.status = 'Concluida'
    AND s.sold_at >= p_start_date
    AND s.sold_at < p_end_date
),
items AS (
  SELECT
    ss.id AS sale_id,
    ss.customer_id,
    COALESCE(si.quantity, 0) AS quantity,
    COALESCE(si.unit_price, 0) AS unit_price,
    COALESCE(si.unit_cost, 0) AS unit_cost,
    p.id AS product_id,
    p.name AS product_name,
    c.name AS category_name
  FROM scoped_sales ss
  LEFT JOIN public.sale_items si ON si.sale_id = ss.id
  LEFT JOIN public.products p ON p.id = si.product_id
  LEFT JOIN public.categories c ON c.id = p.category_id
),
sales_totals AS (
  SELECT
    COUNT(DISTINCT sale_id) AS orders_count,
    COUNT(DISTINCT customer_id) FILTER (WHERE customer_id IS NOT NULL) AS customers_count,
    COALESCE(SUM(quantity), 0) AS items_count,
    COALESCE(SUM(quantity * unit_price), 0) AS gross_revenue,
    COALESCE(SUM(quantity * unit_cost), 0) AS gross_cost
  FROM items
),
category_rank AS (
  SELECT
    COALESCE(category_name, 'SEM CATEGORIA') AS category_name,
    COALESCE(SUM(quantity * unit_price), 0) AS revenue
  FROM items
  GROUP BY 1
  ORDER BY revenue DESC
  LIMIT 8
),
prev_period AS (
  SELECT
    (p_start_date - (p_end_date - p_start_date)) AS prev_start,
    p_start_date AS prev_end
),
last_year_period AS (
  SELECT
    (p_start_date - INTERVAL '1 year') AS ly_start,
    (p_end_date - INTERVAL '1 year') AS ly_end
),
last_year_sales AS (
  SELECT COALESCE(SUM(si.quantity * si.unit_price), 0) AS ly_revenue
  FROM public.sales s
  JOIN public.sale_items si ON si.sale_id = s.id
  JOIN last_year_period lp ON true
  WHERE s.user_id = p_user_id
    AND s.status = 'Concluida'
    AND s.sold_at >= lp.ly_start
    AND s.sold_at < lp.ly_end
)
SELECT jsonb_build_object(
  'period', jsonb_build_object('startDate', p_start_date, 'endDate', p_end_date),
  'grossRevenue', COALESCE(st.gross_revenue, 0),
  'grossCost', COALESCE(st.gross_cost, 0),
  'grossProfit', COALESCE(st.gross_revenue, 0) - COALESCE(st.gross_cost, 0),
  'grossMarginPct', CASE
    WHEN COALESCE(st.gross_revenue, 0) > 0
      THEN ROUND((((COALESCE(st.gross_revenue, 0) - COALESCE(st.gross_cost, 0)) / COALESCE(st.gross_revenue, 1)) * 100)::numeric, 2)
    ELSE 0
  END,
  'ordersCount', COALESCE(st.orders_count, 0),
  'customersCount', COALESCE(st.customers_count, 0),
  'itemsCount', COALESCE(st.items_count, 0),
  'avgTicket', CASE
    WHEN COALESCE(st.orders_count, 0) > 0
      THEN ROUND((COALESCE(st.gross_revenue, 0) / st.orders_count)::numeric, 2)
    ELSE 0
  END,
  'avgItemsPerOrder', CASE
    WHEN COALESCE(st.orders_count, 0) > 0
      THEN ROUND((COALESCE(st.items_count, 0) / st.orders_count)::numeric, 2)
    ELSE 0
  END,
  'topCategories', (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('category', cr.category_name, 'revenue', ROUND(cr.revenue::numeric, 2))), '[]'::jsonb)
    FROM category_rank cr
  ),
  'yearOverYearRevenuePct', CASE
    WHEN COALESCE(ly.ly_revenue, 0) > 0
      THEN ROUND((((COALESCE(st.gross_revenue, 0) - ly.ly_revenue) / ly.ly_revenue) * 100)::numeric, 2)
    ELSE NULL
  END
)
FROM sales_totals st
CROSS JOIN last_year_sales ly;
$$;

CREATE OR REPLACE FUNCTION public.ai_margin_kpis(
  p_user_id UUID,
  p_start_date TIMESTAMPTZ,
  p_end_date TIMESTAMPTZ
) RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
AS $$
WITH scoped AS (
  SELECT
    p.id AS product_id,
    p.name AS product_name,
    COALESCE(c.name, 'SEM CATEGORIA') AS category_name,
    COALESCE(SUM(si.quantity * si.unit_price), 0) AS revenue,
    COALESCE(SUM(si.quantity * COALESCE(NULLIF(si.unit_cost, 0), p.cost)), 0) AS cost_value
  FROM public.sales s
  JOIN public.sale_items si ON si.sale_id = s.id
  JOIN public.products p ON p.id = si.product_id
  LEFT JOIN public.categories c ON c.id = p.category_id
  WHERE s.user_id = p_user_id
    AND s.status = 'Concluida'
    AND s.sold_at >= p_start_date
    AND s.sold_at < p_end_date
  GROUP BY p.id, p.name, c.name
),
totals AS (
  SELECT
    COALESCE(SUM(revenue), 0) AS revenue,
    COALESCE(SUM(cost_value), 0) AS cost_value
  FROM scoped
),
low_margin AS (
  SELECT
    product_name,
    category_name,
    revenue,
    cost_value,
    (revenue - cost_value) AS profit,
    CASE WHEN revenue > 0 THEN ROUND((((revenue - cost_value) / revenue) * 100)::numeric, 2) ELSE 0 END AS margin_pct
  FROM scoped
  ORDER BY margin_pct ASC, revenue DESC
  LIMIT 10
),
high_profit AS (
  SELECT
    product_name,
    category_name,
    revenue,
    cost_value,
    (revenue - cost_value) AS profit,
    CASE WHEN revenue > 0 THEN ROUND((((revenue - cost_value) / revenue) * 100)::numeric, 2) ELSE 0 END AS margin_pct
  FROM scoped
  ORDER BY profit DESC
  LIMIT 10
)
SELECT jsonb_build_object(
  'period', jsonb_build_object('startDate', p_start_date, 'endDate', p_end_date),
  'revenue', ROUND(t.revenue::numeric, 2),
  'cost', ROUND(t.cost_value::numeric, 2),
  'grossProfit', ROUND((t.revenue - t.cost_value)::numeric, 2),
  'grossMarginPct', CASE WHEN t.revenue > 0 THEN ROUND((((t.revenue - t.cost_value) / t.revenue) * 100)::numeric, 2) ELSE 0 END,
  'isProfitable', (t.revenue - t.cost_value) > 0,
  'lowMarginProducts', (
    SELECT COALESCE(jsonb_agg(to_jsonb(lm)), '[]'::jsonb)
    FROM low_margin lm
  ),
  'highProfitProducts', (
    SELECT COALESCE(jsonb_agg(to_jsonb(hp)), '[]'::jsonb)
    FROM high_profit hp
  )
)
FROM totals t;
$$;

CREATE OR REPLACE FUNCTION public.ai_inventory_kpis(
  p_user_id UUID,
  p_reference_date DATE
) RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
AS $$
WITH latest_snapshot AS (
  SELECT DISTINCT ON (i.product_id)
    i.product_id,
    i.stock_quantity,
    i.avg_cost,
    i.snapshot_date
  FROM public.inventory_snapshots i
  WHERE i.user_id = p_user_id
    AND i.snapshot_date <= p_reference_date
  ORDER BY i.product_id, i.snapshot_date DESC
),
daily_sales_30d AS (
  SELECT
    si.product_id,
    COALESCE(SUM(si.quantity), 0) / 30.0 AS avg_daily_qty
  FROM public.sales s
  JOIN public.sale_items si ON si.sale_id = s.id
  WHERE s.user_id = p_user_id
    AND s.status = 'Concluida'
    AND s.sold_at >= (p_reference_date::timestamptz - INTERVAL '30 day')
    AND s.sold_at < (p_reference_date::timestamptz + INTERVAL '1 day')
  GROUP BY si.product_id
),
coverage AS (
  SELECT
    ls.product_id,
    p.name AS product_name,
    COALESCE(c.name, 'SEM CATEGORIA') AS category_name,
    ls.stock_quantity,
    COALESCE(ds.avg_daily_qty, 0) AS avg_daily_qty,
    CASE
      WHEN COALESCE(ds.avg_daily_qty, 0) > 0 THEN ROUND((ls.stock_quantity / ds.avg_daily_qty)::numeric, 1)
      ELSE NULL
    END AS days_of_stock
  FROM latest_snapshot ls
  JOIN public.products p ON p.id = ls.product_id
  LEFT JOIN public.categories c ON c.id = p.category_id
  LEFT JOIN daily_sales_30d ds ON ds.product_id = ls.product_id
),
stale_products AS (
  SELECT
    cv.product_name,
    cv.category_name,
    cv.stock_quantity,
    cv.days_of_stock
  FROM coverage cv
  WHERE cv.stock_quantity > 0
    AND (cv.avg_daily_qty = 0 OR cv.days_of_stock > 45)
  ORDER BY cv.days_of_stock DESC NULLS LAST, cv.stock_quantity DESC
  LIMIT 15
),
out_of_stock AS (
  SELECT
    p.name AS product_name,
    COALESCE(c.name, 'SEM CATEGORIA') AS category_name
  FROM latest_snapshot ls
  JOIN public.products p ON p.id = ls.product_id
  LEFT JOIN public.categories c ON c.id = p.category_id
  WHERE ls.stock_quantity <= 0
  ORDER BY p.name
  LIMIT 20
),
expiry AS (
  SELECT
    p.name AS product_name,
    COALESCE(c.name, 'SEM CATEGORIA') AS category_name,
    b.batch_code,
    b.expiry_date,
    b.quantity
  FROM public.inventory_batches b
  JOIN public.products p ON p.id = b.product_id
  LEFT JOIN public.categories c ON c.id = p.category_id
  WHERE b.user_id = p_user_id
    AND b.quantity > 0
    AND b.expiry_date <= (p_reference_date + INTERVAL '15 day')::date
  ORDER BY b.expiry_date ASC
  LIMIT 20
)
SELECT jsonb_build_object(
  'referenceDate', p_reference_date,
  'avgDaysOfStock', (
    SELECT ROUND(AVG(days_of_stock)::numeric, 1)
    FROM coverage
    WHERE days_of_stock IS NOT NULL
  ),
  'staleProducts', (SELECT COALESCE(jsonb_agg(to_jsonb(sp)), '[]'::jsonb) FROM stale_products sp),
  'outOfStockProducts', (SELECT COALESCE(jsonb_agg(to_jsonb(os)), '[]'::jsonb) FROM out_of_stock os),
  'expiredOrExpiringProducts', (SELECT COALESCE(jsonb_agg(to_jsonb(ex)), '[]'::jsonb) FROM expiry ex)
);
$$;

CREATE OR REPLACE FUNCTION public.ai_loss_kpis(
  p_user_id UUID,
  p_start_date DATE,
  p_end_date DATE
) RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
AS $$
WITH scoped AS (
  SELECT
    le.*,
    COALESCE(c.name, 'SEM CATEGORIA') AS category_name
  FROM public.loss_events le
  LEFT JOIN public.categories c ON c.id = le.category_id
  WHERE le.user_id = p_user_id
    AND le.event_date >= p_start_date
    AND le.event_date < p_end_date
),
totals AS (
  SELECT COALESCE(SUM(total_loss), 0) AS total_loss
  FROM scoped
),
by_sector AS (
  SELECT sector, ROUND(SUM(total_loss)::numeric, 2) AS total_loss
  FROM scoped
  GROUP BY sector
  ORDER BY total_loss DESC
),
by_type AS (
  SELECT loss_type, ROUND(SUM(total_loss)::numeric, 2) AS total_loss
  FROM scoped
  GROUP BY loss_type
  ORDER BY total_loss DESC
),
by_category AS (
  SELECT category_name, ROUND(SUM(total_loss)::numeric, 2) AS total_loss
  FROM scoped
  GROUP BY category_name
  ORDER BY total_loss DESC
),
hortifruti AS (
  SELECT COALESCE(SUM(total_loss), 0) AS total_loss
  FROM scoped
  WHERE category_name ILIKE '%hortifruti%'
)
SELECT jsonb_build_object(
  'period', jsonb_build_object('startDate', p_start_date, 'endDate', p_end_date),
  'totalLoss', ROUND(t.total_loss::numeric, 2),
  'hortifrutiLoss', ROUND(h.total_loss::numeric, 2),
  'lossBySector', (SELECT COALESCE(jsonb_agg(to_jsonb(bs)), '[]'::jsonb) FROM by_sector bs),
  'lossByType', (SELECT COALESCE(jsonb_agg(to_jsonb(bt)), '[]'::jsonb) FROM by_type bt),
  'lossByCategory', (SELECT COALESCE(jsonb_agg(to_jsonb(bc)), '[]'::jsonb) FROM by_category bc)
)
FROM totals t
CROSS JOIN hortifruti h;
$$;

CREATE OR REPLACE FUNCTION public.ai_expense_kpis(
  p_user_id UUID,
  p_start_date DATE,
  p_end_date DATE
) RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
AS $$
WITH scoped_expenses AS (
  SELECT *
  FROM public.operational_expenses oe
  WHERE oe.user_id = p_user_id
    AND oe.expense_date >= p_start_date
    AND oe.expense_date < p_end_date
),
totals AS (
  SELECT
    COALESCE(SUM(amount), 0) AS total_expense,
    COALESCE(SUM(CASE WHEN expense_type = 'folha_pagamento' THEN amount ELSE 0 END), 0) AS payroll_expense,
    COALESCE(SUM(CASE WHEN expense_type = 'energia' THEN amount ELSE 0 END), 0) AS energy_expense
  FROM scoped_expenses
),
sales_period AS (
  SELECT COALESCE(SUM(si.quantity * si.unit_price), 0) AS revenue
  FROM public.sales s
  JOIN public.sale_items si ON si.sale_id = s.id
  WHERE s.user_id = p_user_id
    AND s.status = 'Concluida'
    AND s.sold_at >= p_start_date::timestamptz
    AND s.sold_at < p_end_date::timestamptz
),
prev_period AS (
  SELECT
    (p_start_date - (p_end_date - p_start_date))::date AS prev_start,
    p_start_date AS prev_end
),
prev_expenses AS (
  SELECT COALESCE(SUM(oe.amount), 0) AS value
  FROM public.operational_expenses oe
  JOIN prev_period pp ON true
  WHERE oe.user_id = p_user_id
    AND oe.expense_date >= pp.prev_start
    AND oe.expense_date < pp.prev_end
),
prev_sales AS (
  SELECT COALESCE(SUM(si.quantity * si.unit_price), 0) AS value
  FROM public.sales s
  JOIN public.sale_items si ON si.sale_id = s.id
  JOIN prev_period pp ON true
  WHERE s.user_id = p_user_id
    AND s.status = 'Concluida'
    AND s.sold_at >= pp.prev_start::timestamptz
    AND s.sold_at < pp.prev_end::timestamptz
)
SELECT jsonb_build_object(
  'period', jsonb_build_object('startDate', p_start_date, 'endDate', p_end_date),
  'totalOperationalCost', ROUND(t.total_expense::numeric, 2),
  'payrollCost', ROUND(t.payroll_expense::numeric, 2),
  'energyCost', ROUND(t.energy_expense::numeric, 2),
  'revenue', ROUND(sp.revenue::numeric, 2),
  'expenseToRevenuePct', CASE WHEN sp.revenue > 0 THEN ROUND(((t.total_expense / sp.revenue) * 100)::numeric, 2) ELSE NULL END,
  'expenseGrowthPct', CASE WHEN pe.value > 0 THEN ROUND((((t.total_expense - pe.value) / pe.value) * 100)::numeric, 2) ELSE NULL END,
  'salesGrowthPct', CASE WHEN ps.value > 0 THEN ROUND((((sp.revenue - ps.value) / ps.value) * 100)::numeric, 2) ELSE NULL END,
  'expensesRisingFasterThanSales', CASE
    WHEN pe.value > 0 AND ps.value > 0
      THEN (((t.total_expense - pe.value) / pe.value) > ((sp.revenue - ps.value) / ps.value))
    ELSE NULL
  END
)
FROM totals t
CROSS JOIN sales_period sp
CROSS JOIN prev_expenses pe
CROSS JOIN prev_sales ps;
$$;

CREATE OR REPLACE FUNCTION public.ai_customer_kpis(
  p_user_id UUID,
  p_start_date TIMESTAMPTZ,
  p_end_date TIMESTAMPTZ
) RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
AS $$
WITH scoped_sales AS (
  SELECT s.id, s.customer_id
  FROM public.sales s
  WHERE s.user_id = p_user_id
    AND s.status = 'Concluida'
    AND s.sold_at >= p_start_date
    AND s.sold_at < p_end_date
),
totals AS (
  SELECT
    COUNT(DISTINCT ss.id) AS orders_count,
    COUNT(DISTINCT ss.customer_id) FILTER (WHERE ss.customer_id IS NOT NULL) AS customers_count,
    COALESCE(SUM(si.quantity), 0) AS items_count,
    COALESCE(SUM(si.quantity * si.unit_price), 0) AS revenue
  FROM scoped_sales ss
  LEFT JOIN public.sale_items si ON si.sale_id = ss.id
),
prev_period AS (
  SELECT (p_start_date - (p_end_date - p_start_date)) AS prev_start, p_start_date AS prev_end
),
prev_totals AS (
  SELECT
    COUNT(DISTINCT s.id) AS orders_count,
    COALESCE(SUM(si.quantity), 0) AS items_count,
    COALESCE(SUM(si.quantity * si.unit_price), 0) AS revenue
  FROM public.sales s
  LEFT JOIN public.sale_items si ON si.sale_id = s.id
  JOIN prev_period pp ON true
  WHERE s.user_id = p_user_id
    AND s.status = 'Concluida'
    AND s.sold_at >= pp.prev_start
    AND s.sold_at < pp.prev_end
),
feedback_rank AS (
  SELECT
    LOWER(TRIM(topic)) AS topic,
    COUNT(*) AS qty
  FROM public.customer_feedback cf
  WHERE cf.user_id = p_user_id
    AND cf.feedback_date >= p_start_date::date
    AND cf.feedback_date < p_end_date::date
  GROUP BY 1
  ORDER BY qty DESC
  LIMIT 8
),
competitor_signals AS (
  SELECT COUNT(*) AS qty
  FROM public.customer_feedback cf
  WHERE cf.user_id = p_user_id
    AND cf.feedback_date >= p_start_date::date
    AND cf.feedback_date < p_end_date::date
    AND (
      LOWER(cf.topic) LIKE '%concorrenc%'
      OR LOWER(COALESCE(cf.description, '')) LIKE '%concorrenc%'
      OR LOWER(COALESCE(cf.description, '')) LIKE '%mais barato%'
    )
)
SELECT jsonb_build_object(
  'period', jsonb_build_object('startDate', p_start_date, 'endDate', p_end_date),
  'customersCount', COALESCE(t.customers_count, 0),
  'ordersCount', COALESCE(t.orders_count, 0),
  'avgItemsPerOrder', CASE WHEN COALESCE(t.orders_count, 0) > 0 THEN ROUND((t.items_count / t.orders_count)::numeric, 2) ELSE 0 END,
  'avgTicket', CASE WHEN COALESCE(t.orders_count, 0) > 0 THEN ROUND((t.revenue / t.orders_count)::numeric, 2) ELSE 0 END,
  'avgItemsPerOrderTrendPct', CASE
    WHEN COALESCE(pt.orders_count, 0) > 0 AND COALESCE(pt.items_count, 0) > 0
      THEN ROUND(((((t.items_count / NULLIF(t.orders_count, 0)) - (pt.items_count / NULLIF(pt.orders_count, 0))) / NULLIF((pt.items_count / NULLIF(pt.orders_count, 0)), 0)) * 100)::numeric, 2)
    ELSE NULL
  END,
  'avgTicketTrendPct', CASE
    WHEN COALESCE(pt.orders_count, 0) > 0 AND COALESCE(pt.revenue, 0) > 0
      THEN ROUND(((((t.revenue / NULLIF(t.orders_count, 0)) - (pt.revenue / NULLIF(pt.orders_count, 0))) / NULLIF((pt.revenue / NULLIF(pt.orders_count, 0)), 0)) * 100)::numeric, 2)
    ELSE NULL
  END,
  'topComplaints', (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('topic', fr.topic, 'count', fr.qty)), '[]'::jsonb)
    FROM feedback_rank fr
  ),
  'competitorSignalCount', COALESCE(cs.qty, 0),
  'possibleCompetitorLoss', COALESCE(cs.qty, 0) > 0
)
FROM totals t
CROSS JOIN prev_totals pt
CROSS JOIN competitor_signals cs;
$$;

REVOKE ALL ON FUNCTION public.ai_sales_kpis(UUID, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ai_margin_kpis(UUID, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ai_inventory_kpis(UUID, DATE) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ai_loss_kpis(UUID, DATE, DATE) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ai_expense_kpis(UUID, DATE, DATE) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ai_customer_kpis(UUID, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.ai_sales_kpis(UUID, TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ai_margin_kpis(UUID, TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ai_inventory_kpis(UUID, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ai_loss_kpis(UUID, DATE, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ai_expense_kpis(UUID, DATE, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ai_customer_kpis(UUID, TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated;
