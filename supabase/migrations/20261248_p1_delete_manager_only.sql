-- Decisão do usuário (2026-12-15): EXCLUIR só gestor/super_admin.
-- Remove o editor das policies DELETE das ondas F5-01 (20261240-20261243):
-- INSERT/UPDATE seguem com editor; DELETE passa a exigir
-- is_manager_of_org(organization_id) ou is_super_admin() (com org ativa).
-- tenant_settings já era manager-only; ganha a cláusula de org ativa junto.
-- Soft-cancels via RPC (ex.: cancelar cautela) não são DELETE e não mudam.
-- Rollback: recriar as policies *_delete das migrations 20261240-20261243
-- (definições literais em scripts/baseline-onda0.json + arquivos das waves).


DROP POLICY IF EXISTS b1_courses_pessoal_delete ON public.b1_courses;
CREATE POLICY b1_courses_delete_manager ON public.b1_courses FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS b3_solicitacoes_apoio_instrucao_delete ON public.b3_solicitacoes_apoio;
CREATE POLICY b3_solicitacoes_apoio_delete_manager ON public.b3_solicitacoes_apoio FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS b3_whatsapp_cadastros_instrucao_delete ON public.b3_whatsapp_cadastros;
CREATE POLICY b3_whatsapp_cadastros_delete_manager ON public.b3_whatsapp_cadastros FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS b4_relatorios_logistica_delete ON public.b4_relatorios;
CREATE POLICY b4_relatorios_delete_manager ON public.b4_relatorios FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS baixa_patrimonio_logop_delete ON public.baixa_patrimonio;
CREATE POLICY baixa_patrimonio_delete_manager ON public.baixa_patrimonio FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS bc_access_tokens_pessoal_delete ON public.bc_access_tokens;
CREATE POLICY bc_access_tokens_delete_manager ON public.bc_access_tokens FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS bc_ciclos_pessoal_delete ON public.bc_ciclos;
CREATE POLICY bc_ciclos_delete_manager ON public.bc_ciclos FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS bc_config_vagas_pessoal_delete ON public.bc_config_vagas;
CREATE POLICY bc_config_vagas_delete_manager ON public.bc_config_vagas FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS bc_intencoes_pessoal_delete ON public.bc_intencoes;
CREATE POLICY bc_intencoes_delete_manager ON public.bc_intencoes FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS bc_selecionados_pessoal_delete ON public.bc_selecionados;
CREATE POLICY bc_selecionados_delete_manager ON public.bc_selecionados FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS cautelas_logop_delete ON public.cautelas;
CREATE POLICY cautelas_delete_manager ON public.cautelas FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS checklist_items_logop_delete ON public.checklist_items;
CREATE POLICY checklist_items_delete_manager ON public.checklist_items FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS compartimentos_viatura_logop_delete ON public.compartimentos_viatura;
CREATE POLICY compartimentos_viatura_delete_manager ON public.compartimentos_viatura FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS conferencia_itens_logop_delete ON public.conferencia_itens;
CREATE POLICY conferencia_itens_delete_manager ON public.conferencia_itens FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS daily_checklists_logop_delete ON public.daily_checklists;
CREATE POLICY daily_checklists_delete_manager ON public.daily_checklists FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS daily_missions_logop_delete ON public.daily_missions;
CREATE POLICY daily_missions_delete_manager ON public.daily_missions FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS disciplinary_records_pessoal_delete ON public.disciplinary_records;
CREATE POLICY disciplinary_records_delete_manager ON public.disciplinary_records FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS epi_deliveries_pessoal_delete ON public.epi_deliveries;
CREATE POLICY epi_deliveries_delete_manager ON public.epi_deliveries FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS escala_alteracoes_pessoal_delete ON public.escala_alteracoes;
CREATE POLICY escala_alteracoes_delete_manager ON public.escala_alteracoes FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS escalas_pessoal_delete ON public.escalas;
CREATE POLICY escalas_delete_manager ON public.escalas FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS fleet_logop_delete ON public.fleet;
CREATE POLICY fleet_delete_manager ON public.fleet FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS gu_reports_operacional_delete ON public.gu_reports;
CREATE POLICY gu_reports_delete_manager ON public.gu_reports FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS guarnicao_membros_pessoal_delete ON public.guarnicao_membros;
CREATE POLICY guarnicao_membros_delete_manager ON public.guarnicao_membros FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS guarnicoes_pessoal_delete ON public.guarnicoes;
CREATE POLICY guarnicoes_delete_manager ON public.guarnicoes FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS historico_conferencias_b4_logop_delete ON public.historico_conferencias_b4;
CREATE POLICY historico_conferencias_b4_delete_manager ON public.historico_conferencias_b4 FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS historico_graduacao_pessoal_delete ON public.historico_graduacao;
CREATE POLICY historico_graduacao_delete_manager ON public.historico_graduacao FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS internal_notifications_delete ON public.internal_notifications;
CREATE POLICY internal_notifications_delete_manager ON public.internal_notifications FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS locais_equipamento_logop_delete ON public.locais_equipamento;
CREATE POLICY locais_equipamento_delete_manager ON public.locais_equipamento FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS materias_apresentacoes_instrucao_delete ON public.materias_apresentacoes;
CREATE POLICY materias_apresentacoes_delete_manager ON public.materias_apresentacoes FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS materias_instrucao_instrucao_delete ON public.materias_instrucao;
CREATE POLICY materias_instrucao_delete_manager ON public.materias_instrucao FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS materias_videos_instrucao_delete ON public.materias_videos;
CREATE POLICY materias_videos_delete_manager ON public.materias_videos FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS pending_notices_avisos_logistica_delete ON public.pending_notices;
CREATE POLICY pending_notices_delete_manager ON public.pending_notices FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS personnel_pessoal_delete ON public.personnel;
CREATE POLICY personnel_delete_manager ON public.personnel FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS personnel_documents_pessoal_delete ON public.personnel_documents;
CREATE POLICY personnel_documents_delete_manager ON public.personnel_documents FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS personnel_vacations_pessoal_delete ON public.personnel_vacations;
CREATE POLICY personnel_vacations_delete_manager ON public.personnel_vacations FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS product_receipts_logop_delete ON public.product_receipts;
CREATE POLICY product_receipts_delete_manager ON public.product_receipts FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS purchases_logop_delete ON public.purchases;
CREATE POLICY purchases_delete_manager ON public.purchases FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS rank_history_pessoal_delete ON public.rank_history;
CREATE POLICY rank_history_delete_manager ON public.rank_history FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS scale_audit_log_pessoal_delete ON public.scale_audit_log;
CREATE POLICY scale_audit_log_delete_manager ON public.scale_audit_log FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS scale_configs_pessoal_delete ON public.scale_configs;
CREATE POLICY scale_configs_delete_manager ON public.scale_configs FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS scale_exceptions_pessoal_delete ON public.scale_exceptions;
CREATE POLICY scale_exceptions_delete_manager ON public.scale_exceptions FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS service_swaps_pessoal_delete ON public.service_swaps;
CREATE POLICY service_swaps_delete_manager ON public.service_swaps FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS social_posts_social_delete ON public.social_posts;
CREATE POLICY social_posts_delete_manager ON public.social_posts FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS ssci_analyses_ssci_delete ON public.ssci_analyses;
CREATE POLICY ssci_analyses_delete_manager ON public.ssci_analyses FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS ssci_chat_messages_ssci_delete ON public.ssci_chat_messages;
CREATE POLICY ssci_chat_messages_delete_manager ON public.ssci_chat_messages FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS ssci_chat_sessions_ssci_delete ON public.ssci_chat_sessions;
CREATE POLICY ssci_chat_sessions_delete_manager ON public.ssci_chat_sessions FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS ssci_document_usage_ssci_delete ON public.ssci_document_usage;
CREATE POLICY ssci_document_usage_delete_manager ON public.ssci_document_usage FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS ssci_normative_documents_ssci_delete ON public.ssci_normative_documents;
CREATE POLICY ssci_normative_documents_delete_manager ON public.ssci_normative_documents FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS tenant_settings_manager_delete ON public.tenant_settings;
CREATE POLICY tenant_settings_delete_manager ON public.tenant_settings FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));

DROP POLICY IF EXISTS training_schedule_treinamento_delete ON public.training_schedule;
CREATE POLICY training_schedule_delete_manager ON public.training_schedule FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id)));
