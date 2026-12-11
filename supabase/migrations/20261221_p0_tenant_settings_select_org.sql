-- P0 (F2-02): tenant_settings legível só pela própria organização (authenticated).
-- Páginas públicas continuam recebendo branding via RPCs SECURITY DEFINER
-- (Portal/Escala/Extrato), que não dependem desta policy.
-- Rollback: recriar "tenant_settings_select_all" FOR SELECT USING (true).

DROP POLICY IF EXISTS "tenant_settings_select_all" ON public.tenant_settings;

DROP POLICY IF EXISTS "tenant_settings_select_own_org" ON public.tenant_settings;
CREATE POLICY "tenant_settings_select_own_org" ON public.tenant_settings
  FOR SELECT TO authenticated
  USING (organization_id = public.get_auth_user_organization_id_active());

NOTIFY pgrst, 'reload schema';
