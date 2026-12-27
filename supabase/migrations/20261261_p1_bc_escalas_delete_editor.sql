DROP POLICY IF EXISTS bc_access_tokens_delete_manager ON public.bc_access_tokens;
DROP POLICY IF EXISTS bc_access_tokens_pessoal_delete ON public.bc_access_tokens;
CREATE POLICY bc_access_tokens_pessoal_delete ON public.bc_access_tokens FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_pessoal_editor()));

DROP POLICY IF EXISTS bc_ciclos_delete_manager ON public.bc_ciclos;
DROP POLICY IF EXISTS bc_ciclos_pessoal_delete ON public.bc_ciclos;
CREATE POLICY bc_ciclos_pessoal_delete ON public.bc_ciclos FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_pessoal_editor()));

DROP POLICY IF EXISTS bc_config_vagas_delete_manager ON public.bc_config_vagas;
DROP POLICY IF EXISTS bc_config_vagas_pessoal_delete ON public.bc_config_vagas;
CREATE POLICY bc_config_vagas_pessoal_delete ON public.bc_config_vagas FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_pessoal_editor()));

DROP POLICY IF EXISTS bc_intencoes_delete_manager ON public.bc_intencoes;
DROP POLICY IF EXISTS bc_intencoes_pessoal_delete ON public.bc_intencoes;
CREATE POLICY bc_intencoes_pessoal_delete ON public.bc_intencoes FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_pessoal_editor()));

DROP POLICY IF EXISTS bc_selecionados_delete_manager ON public.bc_selecionados;
DROP POLICY IF EXISTS bc_selecionados_pessoal_delete ON public.bc_selecionados;
CREATE POLICY bc_selecionados_pessoal_delete ON public.bc_selecionados FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_pessoal_editor()));
