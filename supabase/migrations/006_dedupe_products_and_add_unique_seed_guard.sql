-- =============================================================================
-- Migration: remover duplicados de produtos e proteger reexecução de seed
-- =============================================================================

-- Remove duplicados exatos do seed mantendo 1 registro por combinação.
WITH ranked AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY name, category_id, unit, cost, price, status
      ORDER BY created_at ASC, id ASC
    ) AS rn
  FROM public.products
)
DELETE FROM public.products p
USING ranked r
WHERE p.id = r.id
  AND r.rn > 1;

-- Evita novas duplicações exatas em reexecuções de seed.
CREATE UNIQUE INDEX IF NOT EXISTS uq_products_seed_signature
  ON public.products (name, category_id, unit, cost, price, status);
