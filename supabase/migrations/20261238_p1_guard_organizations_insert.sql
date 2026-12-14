-- Onda 1 complementar (F2-03): INSERT em organizations nao escolhe plano/status.
-- Usuario anon/autenticado comum (incl. o INSERT do handle_new_user no signup)
-- sempre grava a CONDICAO PADRAO de teste: pro/trialing 14 dias/mensal, sem
-- assinatura paga e sem ids de gateway. Bypass: service_role, sessoes internas
-- (postgres/supabase_admin, ex.: seeds via SQL Editor) e super_admin autenticado.
-- Rollback: DROP TRIGGER/FUNCTION abaixo.

CREATE OR REPLACE FUNCTION public.guard_organizations_insert_billing()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text := current_setting('role', true);
  v_session text := session_user::text;
BEGIN
  IF v_session IN ('postgres', 'supabase_admin') OR v_role = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NOT NULL AND public.is_super_admin() THEN
    RETURN NEW;
  END IF;

  NEW.plan_tier := 'pro';
  NEW.subscription_status := 'trialing';
  NEW.billing_cycle := 'monthly';
  NEW.trial_ends_at := now() + interval '14 days';
  NEW.current_period_end := NULL;
  NEW.is_active := true;
  NEW.gateway_customer_id := NULL;
  NEW.gateway_provider := NULL;
  NEW.gateway_subscription_id := NULL;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_organizations_insert_billing ON public.organizations;
CREATE TRIGGER trg_guard_organizations_insert_billing
  BEFORE INSERT ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.guard_organizations_insert_billing();
