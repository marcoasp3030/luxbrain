-- =============================================================================
-- Seed: Categorias e produtos fictícios para análise de custos e margens
-- =============================================================================

-- 1) Categorias fornecidas
INSERT INTO public.categories (name)
VALUES
  ('LACTEOS E ACHOCOLATADOS'),
  ('GRAOS E FARINACEOS'),
  ('LEGUMES'),
  ('BOVINOS'),
  ('QUEIJO MANIPULADOS'),
  ('AVES'),
  ('ARROZ'),
  ('FRUTAS'),
  ('DESCARTAVEIS HIGIENICO'),
  ('LEITE LONGA VIDA'),
  ('OLEOS'),
  ('CAFE'),
  ('CERVEJA LATA')
ON CONFLICT (name) DO NOTHING;

-- 2) Produtos fictícios (com cenários de lucro, equilíbrio e prejuízo)
INSERT INTO public.products (name, category_id, unit, cost, price, status)
VALUES
  ('LEITE EM PO 400G', (SELECT id FROM public.categories WHERE name = 'LACTEOS E ACHOCOLATADOS'), 'pct', 18.90, 22.50, 'Ativo'),
  ('ACHOCOLATADO 800G', (SELECT id FROM public.categories WHERE name = 'LACTEOS E ACHOCOLATADOS'), 'und', 11.30, 10.99, 'Ativo'),
  ('FARINHA DE TRIGO 1KG', (SELECT id FROM public.categories WHERE name = 'GRAOS E FARINACEOS'), 'pct', 4.40, 5.90, 'Ativo'),
  ('FEIJAO CARIOCA 1KG', (SELECT id FROM public.categories WHERE name = 'GRAOS E FARINACEOS'), 'pct', 8.20, 7.79, 'Ativo'),
  ('BATATA INGLESA', (SELECT id FROM public.categories WHERE name = 'LEGUMES'), 'kg', 5.80, 6.40, 'Ativo'),
  ('TOMATE SALADA', (SELECT id FROM public.categories WHERE name = 'LEGUMES'), 'kg', 7.40, 7.10, 'Ativo'),
  ('PATINHO BOVINO', (SELECT id FROM public.categories WHERE name = 'BOVINOS'), 'kg', 33.50, 39.90, 'Ativo'),
  ('ACEM BOVINO', (SELECT id FROM public.categories WHERE name = 'BOVINOS'), 'kg', 27.40, 25.99, 'Ativo'),
  ('MUCARELA FATIADA', (SELECT id FROM public.categories WHERE name = 'QUEIJO MANIPULADOS'), 'kg', 42.00, 48.50, 'Ativo'),
  ('QUEIJO PRATO FATIADO', (SELECT id FROM public.categories WHERE name = 'QUEIJO MANIPULADOS'), 'kg', 39.20, 38.90, 'Ativo'),
  ('PEITO DE FRANGO', (SELECT id FROM public.categories WHERE name = 'AVES'), 'kg', 15.30, 18.90, 'Ativo'),
  ('COXA E SOBRECOXA', (SELECT id FROM public.categories WHERE name = 'AVES'), 'kg', 12.50, 12.30, 'Ativo'),
  ('ARROZ TIPO 1 5KG', (SELECT id FROM public.categories WHERE name = 'ARROZ'), 'pct', 19.90, 24.90, 'Ativo'),
  ('ARROZ PARBOILIZADO 5KG', (SELECT id FROM public.categories WHERE name = 'ARROZ'), 'pct', 20.80, 20.99, 'Ativo'),
  ('BANANA PRATA', (SELECT id FROM public.categories WHERE name = 'FRUTAS'), 'kg', 4.10, 5.20, 'Ativo'),
  ('MACA GALA', (SELECT id FROM public.categories WHERE name = 'FRUTAS'), 'kg', 8.30, 7.95, 'Ativo'),
  ('PAPEL HIGIENICO 12RL', (SELECT id FROM public.categories WHERE name = 'DESCARTAVEIS HIGIENICO'), 'pct', 18.50, 24.90, 'Ativo'),
  ('GUARDANAPO 50UN', (SELECT id FROM public.categories WHERE name = 'DESCARTAVEIS HIGIENICO'), 'pct', 2.60, 2.50, 'Ativo'),
  ('LEITE UHT INTEGRAL 1L', (SELECT id FROM public.categories WHERE name = 'LEITE LONGA VIDA'), 'cx', 4.20, 5.29, 'Ativo'),
  ('LEITE UHT DESNATADO 1L', (SELECT id FROM public.categories WHERE name = 'LEITE LONGA VIDA'), 'cx', 4.35, 4.19, 'Ativo'),
  ('OLEO DE SOJA 900ML', (SELECT id FROM public.categories WHERE name = 'OLEOS'), 'und', 6.10, 7.70, 'Ativo'),
  ('OLEO DE GIRASSOL 900ML', (SELECT id FROM public.categories WHERE name = 'OLEOS'), 'und', 9.20, 9.10, 'Ativo'),
  ('CAFE TORRADO 500G', (SELECT id FROM public.categories WHERE name = 'CAFE'), 'pct', 12.80, 16.90, 'Ativo'),
  ('CAFE ESPECIAL 250G', (SELECT id FROM public.categories WHERE name = 'CAFE'), 'pct', 17.50, 17.30, 'Ativo'),
  ('CERVEJA PILSEN 350ML', (SELECT id FROM public.categories WHERE name = 'CERVEJA LATA'), 'lata', 2.65, 3.89, 'Ativo'),
  ('CERVEJA PURO MALTE 350ML', (SELECT id FROM public.categories WHERE name = 'CERVEJA LATA'), 'lata', 3.05, 2.99, 'Ativo')
ON CONFLICT DO NOTHING;
