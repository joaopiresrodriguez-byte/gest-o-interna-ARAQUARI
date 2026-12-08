-- Proteção de colunas sensíveis contra escalação de privilégio (profiles) e bypass de paywall (organizations)

CREATE OR REPLACE FUNCTION public.guard_profiles_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_admin boolean := false;
BEGIN
  -- Permite alterações via service_role / migrations / triggers internos
  IF current_setting('role', true) = 'service_role' OR auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(is_manager, false) OR COALESCE(is_super_admin, false)
    INTO v_is_admin
    FROM public.profiles
   WHERE id = auth.uid();

  -- Usuário comum editando a própria linha não pode alterar permissões, status ou organização
  IF NOT COALESCE(v_is_admin, false) THEN
    NEW.is_manager := OLD.is_manager;
    NEW.is_super_admin := OLD.is_super_admin;
    NEW.status := OLD.status;
    NEW.organization_id := OLD.organization_id;
    NEW.p_avisos := OLD.p_avisos;
    NEW.p_operacional := OLD.p_operacional;
    NEW.p_ssci := OLD.p_ssci;
    NEW.p_pessoal := OLD.p_pessoal;
    NEW.p_instrucao := OLD.p_instrucao;
    NEW.p_logistica := OLD.p_logistica;
    NEW.p_social := OLD.p_social;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profiles_sensitive_columns ON public.profiles;
CREATE TRIGGER trg_guard_profiles_sensitive_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profiles_sensitive_columns();

CREATE OR REPLACE FUNCTION public.guard_organizations_billing_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_super_admin boolean := false;
BEGIN
  -- Permite alterações via service_role (billing-webhook) ou super_admin
  IF current_setting('role', true) = 'service_role' OR auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(is_super_admin, false)
    INTO v_is_super_admin
    FROM public.profiles
   WHERE id = auth.uid();

  IF NOT COALESCE(v_is_super_admin, false) THEN
    NEW.plan_tier := OLD.plan_tier;
    NEW.subscription_status := OLD.subscription_status;
    NEW.trial_ends_at := OLD.trial_ends_at;
    NEW.current_period_end := OLD.current_period_end;
    NEW.is_active := OLD.is_active;
    NEW.billing_cycle := OLD.billing_cycle;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_organizations_billing_columns ON public.organizations;
CREATE TRIGGER trg_guard_organizations_billing_columns
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_organizations_billing_columns();
