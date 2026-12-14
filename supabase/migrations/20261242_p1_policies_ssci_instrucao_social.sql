-- Onda 1 (F5-01) SSCI + Instrucao + Social: policies por comando.
-- training_schedule e compartilhada (cronograma B3 na Instrucao e na tela
-- Operacional), por isso aceita editor/leitor dos dois modulos.
-- Rollback: restaurar tenant_isolation_policy (e conferencia_itens_tenant em
-- conferencia_itens) literais de scripts/baseline-onda0.json.
-- Desenho validado em transacao com rollback simulando JWTs por papel/org
-- (2026-12-14): reader le e nao grava, editor grava, inativo = 0 linhas,
-- manager da org le/grava; tabelas compartilhadas aceitam os dois modulos.

DROP POLICY IF EXISTS tenant_isolation_policy ON public.ssci_analyses;
DROP POLICY IF EXISTS conferencia_itens_tenant ON public.ssci_analyses;
CREATE POLICY ssci_analyses_ssci_select ON public.ssci_analyses FOR SELECT TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_access()));
CREATE POLICY ssci_analyses_ssci_insert ON public.ssci_analyses FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_editor()));
CREATE POLICY ssci_analyses_ssci_update ON public.ssci_analyses FOR UPDATE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_editor())) WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_editor()));
CREATE POLICY ssci_analyses_ssci_delete ON public.ssci_analyses FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_editor()));

DROP POLICY IF EXISTS tenant_isolation_policy ON public.ssci_chat_messages;
DROP POLICY IF EXISTS conferencia_itens_tenant ON public.ssci_chat_messages;

DROP POLICY IF EXISTS tenant_isolation_policy ON public.ssci_chat_sessions;
DROP POLICY IF EXISTS conferencia_itens_tenant ON public.ssci_chat_sessions;

DROP POLICY IF EXISTS tenant_isolation_policy ON public.ssci_document_usage;
DROP POLICY IF EXISTS conferencia_itens_tenant ON public.ssci_document_usage;

DROP POLICY IF EXISTS tenant_isolation_policy ON public.ssci_normative_documents;
DROP POLICY IF EXISTS conferencia_itens_tenant ON public.ssci_normative_documents;
CREATE POLICY ssci_normative_documents_ssci_select ON public.ssci_normative_documents FOR SELECT TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_access()));
CREATE POLICY ssci_normative_documents_ssci_insert ON public.ssci_normative_documents FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_editor()));
CREATE POLICY ssci_normative_documents_ssci_update ON public.ssci_normative_documents FOR UPDATE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_editor())) WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_editor()));
CREATE POLICY ssci_normative_documents_ssci_delete ON public.ssci_normative_documents FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_editor()));

DROP POLICY IF EXISTS tenant_isolation_policy ON public.materias_instrucao;
DROP POLICY IF EXISTS conferencia_itens_tenant ON public.materias_instrucao;
CREATE POLICY materias_instrucao_instrucao_select ON public.materias_instrucao FOR SELECT TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_access()));
CREATE POLICY materias_instrucao_instrucao_insert ON public.materias_instrucao FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor()));
CREATE POLICY materias_instrucao_instrucao_update ON public.materias_instrucao FOR UPDATE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor())) WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor()));
CREATE POLICY materias_instrucao_instrucao_delete ON public.materias_instrucao FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor()));

DROP POLICY IF EXISTS tenant_isolation_policy ON public.materias_apresentacoes;
DROP POLICY IF EXISTS conferencia_itens_tenant ON public.materias_apresentacoes;
CREATE POLICY materias_apresentacoes_instrucao_select ON public.materias_apresentacoes FOR SELECT TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_access()));
CREATE POLICY materias_apresentacoes_instrucao_insert ON public.materias_apresentacoes FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor()));
CREATE POLICY materias_apresentacoes_instrucao_update ON public.materias_apresentacoes FOR UPDATE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor())) WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor()));
CREATE POLICY materias_apresentacoes_instrucao_delete ON public.materias_apresentacoes FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor()));

DROP POLICY IF EXISTS tenant_isolation_policy ON public.materias_videos;
DROP POLICY IF EXISTS conferencia_itens_tenant ON public.materias_videos;
CREATE POLICY materias_videos_instrucao_select ON public.materias_videos FOR SELECT TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_access()));
CREATE POLICY materias_videos_instrucao_insert ON public.materias_videos FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor()));
CREATE POLICY materias_videos_instrucao_update ON public.materias_videos FOR UPDATE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor())) WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor()));
CREATE POLICY materias_videos_instrucao_delete ON public.materias_videos FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor()));

DROP POLICY IF EXISTS tenant_isolation_policy ON public.b3_solicitacoes_apoio;
DROP POLICY IF EXISTS conferencia_itens_tenant ON public.b3_solicitacoes_apoio;
CREATE POLICY b3_solicitacoes_apoio_instrucao_select ON public.b3_solicitacoes_apoio FOR SELECT TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_access()));
CREATE POLICY b3_solicitacoes_apoio_instrucao_insert ON public.b3_solicitacoes_apoio FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor()));
CREATE POLICY b3_solicitacoes_apoio_instrucao_update ON public.b3_solicitacoes_apoio FOR UPDATE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor())) WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor()));
CREATE POLICY b3_solicitacoes_apoio_instrucao_delete ON public.b3_solicitacoes_apoio FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor()));

DROP POLICY IF EXISTS tenant_isolation_policy ON public.b3_whatsapp_cadastros;
DROP POLICY IF EXISTS conferencia_itens_tenant ON public.b3_whatsapp_cadastros;
CREATE POLICY b3_whatsapp_cadastros_instrucao_select ON public.b3_whatsapp_cadastros FOR SELECT TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_access()));
CREATE POLICY b3_whatsapp_cadastros_instrucao_insert ON public.b3_whatsapp_cadastros FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor()));
CREATE POLICY b3_whatsapp_cadastros_instrucao_update ON public.b3_whatsapp_cadastros FOR UPDATE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor())) WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor()));
CREATE POLICY b3_whatsapp_cadastros_instrucao_delete ON public.b3_whatsapp_cadastros FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor()));

DROP POLICY IF EXISTS tenant_isolation_policy ON public.training_schedule;
DROP POLICY IF EXISTS conferencia_itens_tenant ON public.training_schedule;
CREATE POLICY training_schedule_treinamento_select ON public.training_schedule FOR SELECT TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_access() OR public.has_operacional_access()));
CREATE POLICY training_schedule_treinamento_insert ON public.training_schedule FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor() OR public.has_operacional_editor()));
CREATE POLICY training_schedule_treinamento_update ON public.training_schedule FOR UPDATE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor() OR public.has_operacional_editor())) WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor() OR public.has_operacional_editor()));
CREATE POLICY training_schedule_treinamento_delete ON public.training_schedule FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_instrucao_editor() OR public.has_operacional_editor()));

DROP POLICY IF EXISTS tenant_isolation_policy ON public.social_posts;
DROP POLICY IF EXISTS conferencia_itens_tenant ON public.social_posts;
CREATE POLICY social_posts_social_select ON public.social_posts FOR SELECT TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_social_access()));
CREATE POLICY social_posts_social_insert ON public.social_posts FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_social_editor()));
CREATE POLICY social_posts_social_update ON public.social_posts FOR UPDATE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_social_editor())) WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_social_editor()));
CREATE POLICY social_posts_social_delete ON public.social_posts FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_social_editor()));

-- Chat SSCI: consulta (reader) cria sessao/mensagem pela tela, entao
-- INSERT/UPDATE = ssci reader+; apagar sessao segue editor (botao gated).
CREATE POLICY ssci_chat_sessions_ssci_select ON public.ssci_chat_sessions FOR SELECT TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_access()));
CREATE POLICY ssci_chat_sessions_ssci_insert ON public.ssci_chat_sessions FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_access()));
CREATE POLICY ssci_chat_sessions_ssci_update ON public.ssci_chat_sessions FOR UPDATE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_access())) WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_access()));
CREATE POLICY ssci_chat_sessions_ssci_delete ON public.ssci_chat_sessions FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_editor()));
CREATE POLICY ssci_chat_messages_ssci_select ON public.ssci_chat_messages FOR SELECT TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_access()));
CREATE POLICY ssci_chat_messages_ssci_insert ON public.ssci_chat_messages FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_access()));
CREATE POLICY ssci_chat_messages_ssci_update ON public.ssci_chat_messages FOR UPDATE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_access())) WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_access()));
CREATE POLICY ssci_chat_messages_ssci_delete ON public.ssci_chat_messages FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_editor()));
-- Registro de uso de documento: quem consulta registra o uso.
CREATE POLICY ssci_document_usage_ssci_select ON public.ssci_document_usage FOR SELECT TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_access()));
CREATE POLICY ssci_document_usage_ssci_insert ON public.ssci_document_usage FOR INSERT TO authenticated WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_access()));
CREATE POLICY ssci_document_usage_ssci_update ON public.ssci_document_usage FOR UPDATE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_editor())) WITH CHECK (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_editor()));
CREATE POLICY ssci_document_usage_ssci_delete ON public.ssci_document_usage FOR DELETE TO authenticated USING (organization_id = public.get_auth_user_organization_id_active() AND (public.is_super_admin() OR public.is_manager_of_org(organization_id) OR public.has_ssci_editor()));

NOTIFY pgrst, 'reload schema';
