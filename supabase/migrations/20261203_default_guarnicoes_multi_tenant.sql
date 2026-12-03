-- Migration: Garantir guarnições padrão para todas as organizações existentes e futuras
INSERT INTO public.guarnicoes (organization_id, nome, cor, cor_hex, data_ancora)
SELECT o.id, g.nome, g.cor, g.cor_hex, CURRENT_DATE + g.offset_days
FROM public.organizations o
CROSS JOIN (
  VALUES
    ('Guarnição A', 'green', '#16a34a', 0),
    ('Guarnição B', 'blue', '#2563eb', 1),
    ('Guarnição C', 'yellow', '#ca8a04', 2),
    ('Guarnição D', 'red', '#dc2626', 3)
) AS g(nome, cor, cor_hex, offset_days)
WHERE NOT EXISTS (
  SELECT 1 FROM public.guarnicoes existing
  WHERE existing.organization_id = o.id
);

CREATE OR REPLACE FUNCTION public.seed_default_guarnicoes_for_org()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.guarnicoes (organization_id, nome, cor, cor_hex, data_ancora)
  VALUES
    (NEW.id, 'Guarnição A', 'green', '#16a34a', CURRENT_DATE),
    (NEW.id, 'Guarnição B', 'blue', '#2563eb', CURRENT_DATE + 1),
    (NEW.id, 'Guarnição C', 'yellow', '#ca8a04', CURRENT_DATE + 2),
    (NEW.id, 'Guarnição D', 'red', '#dc2626', CURRENT_DATE + 3);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_seed_default_guarnicoes ON public.organizations;
CREATE TRIGGER trg_seed_default_guarnicoes
AFTER INSERT ON public.organizations
FOR EACH ROW
EXECUTE FUNCTION public.seed_default_guarnicoes_for_org();
