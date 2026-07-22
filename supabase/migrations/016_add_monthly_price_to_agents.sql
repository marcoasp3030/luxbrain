ALTER TABLE public.agents_connection
  ADD COLUMN IF NOT EXISTS monthly_price NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (monthly_price >= 0);

ALTER TABLE public.contracted_agents
  ADD COLUMN IF NOT EXISTS monthly_price NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (monthly_price >= 0);

UPDATE public.contracted_agents AS ca
SET monthly_price = ac.monthly_price
FROM public.agents_connection AS ac
WHERE ca.agent_id::TEXT = ac.id::TEXT
  AND COALESCE(ca.monthly_price, 0) = 0;
