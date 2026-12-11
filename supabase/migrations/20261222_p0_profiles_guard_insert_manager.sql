-- P0 (F2-05/F2-06): guard de profiles separando manager de super_admin e
-- cobrindo INSERT.
--  UPDATE: is_super_admin só muda por super_admin; manager da org mantém
--          status/p_* de membros (GestaoUsuarios), mas nunca is_super_admin,
--          nunca a própria is_manager/organization_id.
--  INSERT: caller autenticado não-super só cria linha com
--          is_super_admin=false, is_manager=false, status='pendente'
--          (o trigger de signup já grava esses defaults).
-- Rollback: restaurar guard_profiles_sensitive_columns de
-- 20261208_protect_profiles_and_orgs_columns.sql e dropar o trigger de INSERT.

CREATE OR REPLACE FUNCTION public.guard_profiles_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_super boolean := false;
  v_is_manager_of_row_org boolean := false;
BEGIN
  IF current_setting('role', true) = 'service_role' OR auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(is_super_admin, false)
    INTO v_is_super
    FROM public.profiles
   WHERE id = auth.uid();

  IF COALESCE(v_is_super, false) THEN
    RETURN NEW; -- super_admin: sem reversão
  END IF;

  -- Ninguém além de super_admin altera is_super_admin (mata manager→super_admin).
  NEW.is_super_admin := OLD.is_super_admin;

  SELECT public.is_manager_of_org(OLD.organization_id) INTO v_is_manager_of_row_org;

  IF NOT COALESCE(v_is_manager_of_row_org, false) THEN
    -- Usuário comum: comportamento anterior integral.
    NEW.is_manager := OLD.is_manager;
    NEW.status := OLD.status;
    NEW.organization_id := OLD.organization_id;
    NEW.p_avisos := OLD.p_avisos;
    NEW.p_operacional := OLD.p_operacional;
    NEW.p_ssci := OLD.p_ssci;
    NEW.p_pessoal := OLD.p_pessoal;
    NEW.p_instrucao := OLD.p_instrucao;
    NEW.p_logistica := OLD.p_logistica;
    NEW.p_social := OLD.p_social;
  ELSIF auth.uid() = OLD.id THEN
    -- Manager editando a própria linha: não muda o próprio papel/org.
    NEW.is_manager := OLD.is_manager;
    NEW.organization_id := OLD.organization_id;
    NEW.status := OLD.status;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_profiles_insert_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_super boolean := false;
BEGIN
  IF current_setting('role', true) = 'service_role' OR auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(is_super_admin, false)
    INTO v_is_super
    FROM public.profiles
   WHERE id = auth.uid();

  IF NOT COALESCE(v_is_super, false) THEN
    NEW.is_super_admin := false;
    NEW.is_manager := false;
    NEW.status := 'pendente';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profiles_insert_columns ON public.profiles;
CREATE TRIGGER trg_guard_profiles_insert_columns
  BEFORE INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profiles_insert_columns();

NOTIFY pgrst, 'reload schema';
