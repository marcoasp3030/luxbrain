CREATE OR REPLACE FUNCTION public.prevent_monthly_price_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.monthly_price IS DISTINCT FROM OLD.monthly_price THEN
    RAISE EXCEPTION 'Não é permitido alterar o valor mensal após o cadastro.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_agents_connection_monthly_price_update ON public.agents_connection;
CREATE TRIGGER trg_prevent_agents_connection_monthly_price_update
  BEFORE UPDATE ON public.agents_connection
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_monthly_price_update();

DROP TRIGGER IF EXISTS trg_prevent_contracted_agents_monthly_price_update ON public.contracted_agents;
CREATE TRIGGER trg_prevent_contracted_agents_monthly_price_update
  BEFORE UPDATE ON public.contracted_agents
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_monthly_price_update();
