-- Onda 2A (F6-10) parte 1: UNIQUEs por organizacao em escalas/b4_relatorios/bc_config_vagas.
-- As constraints globais (escalas_data_key, b4_relatorios_mes_ano_tipo_key,
-- bc_config_vagas_mes_referencia_dia_key) continuam ativas ate o frontend trocar
-- o onConflict (mesma onda, deploy entre as partes 1 e 2).
-- Contagens pre-migration (Onda 0): duplicidade por (org,data,coalesce(equipe,'')) = 0;
-- por (org,mes,ano,tipo) em b4_relatorios = 0 (a global impedia qualquer duplicidade).
-- Rollback: DROP INDEX das tres novas + da uq_escalas... recriada como parcial
-- (WHERE equipe IS NOT NULL), trigger/drop NOT NULL de equipe.

UPDATE public.escalas SET equipe = '' WHERE equipe IS NULL;

CREATE OR REPLACE FUNCTION public.normalize_escalas_equipe()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.equipe := COALESCE(NEW.equipe, '');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_normalize_escalas_equipe ON public.escalas;
CREATE TRIGGER trg_normalize_escalas_equipe
  BEFORE INSERT OR UPDATE OF equipe ON public.escalas
  FOR EACH ROW EXECUTE FUNCTION public.normalize_escalas_equipe();

ALTER TABLE public.escalas ALTER COLUMN equipe SET DEFAULT '';
ALTER TABLE public.escalas ALTER COLUMN equipe SET NOT NULL;

DROP INDEX IF EXISTS public.uq_escalas_org_data_equipe;
CREATE UNIQUE INDEX uq_escalas_org_data_equipe
  ON public.escalas (organization_id, data, equipe);

CREATE UNIQUE INDEX uq_b4_relatorios_org_mes_ano_tipo
  ON public.b4_relatorios (organization_id, mes, ano, tipo);

CREATE UNIQUE INDEX uq_bc_config_vagas_org_mes_dia
  ON public.bc_config_vagas (organization_id, mes_referencia, dia);

NOTIFY pgrst, 'reload schema';
