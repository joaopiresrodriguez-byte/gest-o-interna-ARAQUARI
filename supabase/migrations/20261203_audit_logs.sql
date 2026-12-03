-- Migration: Trilha de Auditoria Global (LGPD & Enterprise)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  actor_user_id uuid,
  table_name text NOT NULL,
  action text NOT NULL,
  record_id text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_org_created
  ON public.audit_logs (organization_id, created_at DESC);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_read_audit_logs" ON public.audit_logs;
CREATE POLICY "tenant_read_audit_logs"
  ON public.audit_logs
  FOR SELECT
  USING (organization_id = public.get_auth_user_organization_id());

CREATE OR REPLACE FUNCTION public.log_audit_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_id uuid;
  v_record_id text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_org_id := OLD.organization_id;
    v_record_id := OLD.id::text;
    INSERT INTO public.audit_logs (organization_id, actor_user_id, table_name, action, record_id, old_data)
    VALUES (v_org_id, auth.uid(), TG_TABLE_NAME, TG_OP, v_record_id, to_jsonb(OLD));
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    v_org_id := NEW.organization_id;
    v_record_id := NEW.id::text;
    INSERT INTO public.audit_logs (organization_id, actor_user_id, table_name, action, record_id, old_data, new_data)
    VALUES (v_org_id, auth.uid(), TG_TABLE_NAME, TG_OP, v_record_id, to_jsonb(OLD), to_jsonb(NEW));
    RETURN NEW;
  ELSE
    v_org_id := NEW.organization_id;
    v_record_id := NEW.id::text;
    INSERT INTO public.audit_logs (organization_id, actor_user_id, table_name, action, record_id, new_data)
    VALUES (v_org_id, auth.uid(), TG_TABLE_NAME, TG_OP, v_record_id, to_jsonb(NEW));
    RETURN NEW;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_personnel ON public.personnel;
CREATE TRIGGER trg_audit_personnel
  AFTER INSERT OR UPDATE OR DELETE ON public.personnel
  FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

DROP TRIGGER IF EXISTS trg_audit_escalas ON public.escalas;
CREATE TRIGGER trg_audit_escalas
  AFTER INSERT OR UPDATE OR DELETE ON public.escalas
  FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

DROP TRIGGER IF EXISTS trg_audit_fleet ON public.fleet;
CREATE TRIGGER trg_audit_fleet
  AFTER INSERT OR UPDATE OR DELETE ON public.fleet
  FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();
