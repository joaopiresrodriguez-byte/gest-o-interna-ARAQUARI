-- Onda 1 (F5-01) Avisos + tabelas especiais de uso geral:
-- - helpers has_avisos_* (nao existiam; mesmo padrao dos demais modulos).
-- - pending_notices: mural de Avisos le; Logistica (estoque critico) e
--   Avisos editor gravam o aviso.
-- - internal_notifications: sino global do sidebar le/marca-lido p/ qualquer
--   usuario ativo da org; criar/apagar so B1 editor/manager/super (telas B1).
-- - user_access_logs: qualquer usuario ativo insere o proprio acesso
--   (user_id = auth.uid()); leitura so B1 reader+/manager/super (RankingAcesso).
-- - ai_usage_logs: leitura p/ qualquer usuario ativo (contador no AuthContext);
--   escrita segue so service_role (ai-gateway) - sem policy de escrita.
-- Rollback: restaurar tenant_isolation_policy (e conferencia_itens_tenant em
-- conferencia_itens) literais de scripts/baseline-onda0.json.
-- Desenho validado em transacao com rollback simulando JWTs por papel/org
-- (2026-12-14): reader le e nao grava, editor grava, inativo = 0 linhas,
-- manager da org le/grava; tabelas compartilhadas aceitam os dois modulos.

CREATE OR REPLACE FUNCTION public.has_avisos_access() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$ BEGIN RETURN EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND p_avisos IN ('editor','reader')); END $f$;
CREATE OR REPLACE FUNCTION public.has_avisos_editor() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$ BEGIN RETURN EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND p_avisos = 'editor'); END $f$;

DROP POLICY IF EXISTS tenant_isolation_policy ON public.pending_notices;
DROP POLICY IF EXISTS conferencia_itens_tenant ON public.pending_notices;
CREATE POLICY pending_notices_avisos_logistica_select ON public.pending_notices FOR SELECT TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_avisos_access() OR public.has_logistica_access()));
CREATE POLICY pending_notices_avisos_logistica_insert ON public.pending_notices FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_avisos_editor() OR public.has_logistica_editor()));
CREATE POLICY pending_notices_avisos_logistica_update ON public.pending_notices FOR UPDATE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_avisos_editor() OR public.has_logistica_editor())) WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_avisos_editor() OR public.has_logistica_editor()));
CREATE POLICY pending_notices_avisos_logistica_delete ON public.pending_notices FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_avisos_editor() OR public.has_logistica_editor()));

DROP POLICY IF EXISTS tenant_isolation_policy ON public.internal_notifications;
CREATE POLICY internal_notifications_select ON public.internal_notifications FOR SELECT TO authenticated USING (organization_id = public.get_auth_user_organization_id_active());
CREATE POLICY internal_notifications_update ON public.internal_notifications FOR UPDATE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active()) WITH CHECK (organization_id = public.get_auth_user_organization_id_active());
CREATE POLICY internal_notifications_insert ON public.internal_notifications FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_pessoal_editor()));
CREATE POLICY internal_notifications_delete ON public.internal_notifications FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_pessoal_editor()));

DROP POLICY IF EXISTS tenant_isolation_policy ON public.user_access_logs;
CREATE POLICY user_access_logs_select ON public.user_access_logs FOR SELECT TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_pessoal_access()));
CREATE POLICY user_access_logs_insert ON public.user_access_logs FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND user_id = auth.uid());

DROP POLICY IF EXISTS tenant_isolation_policy ON public.ai_usage_logs;
CREATE POLICY ai_usage_logs_select ON public.ai_usage_logs FOR SELECT TO authenticated USING (organization_id = public.get_auth_user_organization_id_active());

NOTIFY pgrst, 'reload schema';
