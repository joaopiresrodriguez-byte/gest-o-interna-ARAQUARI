-- Onda 1 lote A (F2-08): SET search_path nas 28 SECURITY DEFINER sem search_path.
-- Levantado na Onda 0 (scripts/baseline-onda0.json): 42 definer no total, 28 sem proconfig de search_path.
-- Rollback: ALTER FUNCTION ... RESET search_path para as mesmas assinaturas (ou SET search_path = '').
ALTER FUNCTION public.check_is_manager() SET search_path = public;
ALTER FUNCTION public.check_user_is_workspace_admin(uuid, uuid) SET search_path = public;
ALTER FUNCTION public.deactivate_checklist_on_fleet_delete() SET search_path = public;
ALTER FUNCTION public.fn_check_org_plan_limit() SET search_path = public;
ALTER FUNCTION public.fn_set_solicitacao_apoio_org() SET search_path = public;
ALTER FUNCTION public.get_auth_user_organization_id() SET search_path = public;
ALTER FUNCTION public.get_colaborador_portal_by_token(text) SET search_path = public;
ALTER FUNCTION public.get_org_public_summary_by_slug(text) SET search_path = public;
ALTER FUNCTION public.get_public_extrato(text, text) SET search_path = public;
ALTER FUNCTION public.get_super_admin_overview() SET search_path = public;
ALTER FUNCTION public.handle_new_user() SET search_path = public;
ALTER FUNCTION public.has_instrucao_access() SET search_path = public;
ALTER FUNCTION public.has_instrucao_editor() SET search_path = public;
ALTER FUNCTION public.has_logistica_access() SET search_path = public;
ALTER FUNCTION public.has_logistica_editor() SET search_path = public;
ALTER FUNCTION public.has_operacional_access() SET search_path = public;
ALTER FUNCTION public.has_operacional_editor() SET search_path = public;
ALTER FUNCTION public.has_pessoal_access() SET search_path = public;
ALTER FUNCTION public.has_pessoal_editor() SET search_path = public;
ALTER FUNCTION public.has_social_access() SET search_path = public;
ALTER FUNCTION public.has_social_editor() SET search_path = public;
ALTER FUNCTION public.has_ssci_access() SET search_path = public;
ALTER FUNCTION public.has_ssci_editor() SET search_path = public;
ALTER FUNCTION public.is_manager_of_org(uuid) SET search_path = public;
ALTER FUNCTION public.is_super_admin() SET search_path = public;
ALTER FUNCTION public.seed_onboarding_template(uuid, text) SET search_path = public;
ALTER FUNCTION public.super_admin_update_org(uuid, text, text, boolean) SET search_path = public;
ALTER FUNCTION public.sync_fleet_to_checklist() SET search_path = public;

NOTIFY pgrst, 'reload schema';
