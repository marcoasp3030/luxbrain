-- =============================================================================
-- Migration: normalizar categorias e proteger unicidade por nome normalizado
-- =============================================================================

-- Normaliza nome atual para UPPER + TRIM.
UPDATE public.categories
SET name = UPPER(TRIM(name));

-- Remove duplicados considerando nome normalizado.
WITH ranked AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY UPPER(TRIM(name))
      ORDER BY created_at ASC, id ASC
    ) AS rn
  FROM public.categories
)
DELETE FROM public.categories c
USING ranked r
WHERE c.id = r.id
  AND r.rn > 1;

-- Garante unicidade por nome normalizado.
CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_name_normalized
  ON public.categories ((UPPER(TRIM(name))));
