-- P0 (F2-04): helper que exige profile status='ativo' + migração das policies
-- que usam o helper antigo (que ignorava profiles.status).
-- Rollback: recriar as policies trocando get_auth_user_organization_id_active()
-- por get_auth_user_organization_id() e dropar a função _active.
-- O helper antigo permanece (defaults de organization_id e RPCs ainda o usam);
-- aposentar exige auditoria de defaults/RPCs em onda própria.

CREATE OR REPLACE FUNCTION public.get_auth_user_organization_id_active()
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT organization_id FROM public.profiles
  WHERE id = auth.uid() AND status = 'ativo'
  LIMIT 1;
$$;

DO $$
DECLARE
  pol record;
  v_cmd text;
  v_using text;
  v_check text;
  v_roles text;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check
    FROM pg_policies
    WHERE schemaname IN ('public', 'storage')
      AND (
        COALESCE(qual, '') LIKE '%get_auth_user_organization_id()%'
        OR COALESCE(with_check, '') LIKE '%get_auth_user_organization_id()%'
      )
  LOOP
    v_cmd := CASE WHEN pol.cmd = '*' THEN 'ALL' ELSE pol.cmd END;
    v_roles := array_to_string(pol.roles, ', ');
    v_using := replace(pol.qual, 'get_auth_user_organization_id()', 'get_auth_user_organization_id_active()');
    v_check := replace(pol.with_check, 'get_auth_user_organization_id()', 'get_auth_user_organization_id_active()');

    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I;', pol.policyname, pol.schemaname, pol.tablename);

    IF v_cmd = 'INSERT' THEN
      EXECUTE format('CREATE POLICY %I ON %I.%I FOR INSERT TO %s WITH CHECK (%s);',
        pol.policyname, pol.schemaname, pol.tablename, v_roles, v_check);
    ELSIF v_cmd IN ('SELECT', 'DELETE') THEN
      EXECUTE format('CREATE POLICY %I ON %I.%I FOR %s TO %s USING (%s);',
        pol.policyname, pol.schemaname, pol.tablename, v_cmd, v_roles, v_using);
    ELSE
      EXECUTE format('CREATE POLICY %I ON %I.%I FOR %s TO %s USING (%s) WITH CHECK (%s);',
        pol.policyname, pol.schemaname, pol.tablename, v_cmd, v_roles, v_using, v_check);
    END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
