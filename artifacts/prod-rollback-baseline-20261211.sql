-- Baseline de rollback (producao, pre-janela) gerado em 2026-12-11, somente-leitura.
-- Reveste as migrations 20261209/20261210/20261211: para reverter, rode este arquivo.

-- RLS por tabela:
-- ai_usage_logs: relrowsecurity=true
-- audit_logs: relrowsecurity=true
-- b1_courses: relrowsecurity=true
-- b3_solicitacoes_apoio: relrowsecurity=true
-- b3_whatsapp_cadastros: relrowsecurity=true
-- b4_relatorios: relrowsecurity=true
-- baixa_patrimonio: relrowsecurity=true
-- bc_ciclos: relrowsecurity=true
-- bc_config_vagas: relrowsecurity=true
-- bc_intencoes: relrowsecurity=true
-- bc_selecionados: relrowsecurity=true
-- cautelas: relrowsecurity=true
-- checklist_items: relrowsecurity=true
-- compartimentos_viatura: relrowsecurity=true
-- daily_checklists: relrowsecurity=true
-- daily_missions: relrowsecurity=true
-- disciplinary_records: relrowsecurity=true
-- epi_deliveries: relrowsecurity=true
-- escala_alteracoes: relrowsecurity=true
-- escalas: relrowsecurity=true
-- fleet: relrowsecurity=true
-- gu_reports: relrowsecurity=true
-- guarnicao_membros: relrowsecurity=true
-- guarnicoes: relrowsecurity=true
-- historico_conferencias_b4: relrowsecurity=true
-- historico_graduacao: relrowsecurity=true
-- internal_notifications: relrowsecurity=true
-- locais_equipamento: relrowsecurity=true
-- materias_apresentacoes: relrowsecurity=true
-- materias_instrucao: relrowsecurity=true
-- materias_videos: relrowsecurity=true
-- organizations: relrowsecurity=true
-- pending_notices: relrowsecurity=true
-- personnel: relrowsecurity=true
-- personnel_documents: relrowsecurity=true
-- personnel_vacations: relrowsecurity=true
-- product_receipts: relrowsecurity=true
-- profiles: relrowsecurity=true
-- purchases: relrowsecurity=true
-- rank_history: relrowsecurity=true
-- saas_plans: relrowsecurity=true
-- scale_audit_log: relrowsecurity=true
-- scale_configs: relrowsecurity=true
-- scale_exceptions: relrowsecurity=true
-- service_swaps: relrowsecurity=true
-- social_posts: relrowsecurity=true
-- ssci_analyses: relrowsecurity=true
-- ssci_chat_messages: relrowsecurity=true
-- ssci_chat_sessions: relrowsecurity=true
-- ssci_document_usage: relrowsecurity=true
-- ssci_normative_documents: relrowsecurity=true
-- tenant_settings: relrowsecurity=true
-- training_schedule: relrowsecurity=true
-- user_access_logs: relrowsecurity=true

-- Policies anon_* (recriar):
DROP POLICY IF EXISTS "anon_insert_b3_solicitacoes" ON public.b3_solicitacoes_apoio;
CREATE POLICY "anon_insert_b3_solicitacoes" ON public.b3_solicitacoes_apoio AS PERMISSIVE FOR INSERT TO anon WITH CHECK (true);
DROP POLICY IF EXISTS "anon_select_b3_whatsapp" ON public.b3_whatsapp_cadastros;
CREATE POLICY "anon_select_b3_whatsapp" ON public.b3_whatsapp_cadastros AS PERMISSIVE FOR SELECT TO anon USING ((ativo = true));
DROP POLICY IF EXISTS "anon_select_bc_ciclos" ON public.bc_ciclos;
CREATE POLICY "anon_select_bc_ciclos" ON public.bc_ciclos AS PERMISSIVE FOR SELECT TO anon USING ((organization_id = '00000000-0000-0000-0000-000000000001'::uuid));
DROP POLICY IF EXISTS "anon_select_bc_config_vagas" ON public.bc_config_vagas;
CREATE POLICY "anon_select_bc_config_vagas" ON public.bc_config_vagas AS PERMISSIVE FOR SELECT TO anon USING ((organization_id = '00000000-0000-0000-0000-000000000001'::uuid));
DROP POLICY IF EXISTS "anon_delete_bc_intencoes" ON public.bc_intencoes;
CREATE POLICY "anon_delete_bc_intencoes" ON public.bc_intencoes AS PERMISSIVE FOR DELETE TO anon USING ((organization_id = '00000000-0000-0000-0000-000000000001'::uuid));
DROP POLICY IF EXISTS "anon_insert_bc_intencoes" ON public.bc_intencoes;
CREATE POLICY "anon_insert_bc_intencoes" ON public.bc_intencoes AS PERMISSIVE FOR INSERT TO anon WITH CHECK (true);
DROP POLICY IF EXISTS "anon_select_bc_intencoes" ON public.bc_intencoes;
CREATE POLICY "anon_select_bc_intencoes" ON public.bc_intencoes AS PERMISSIVE FOR SELECT TO anon USING ((organization_id = '00000000-0000-0000-0000-000000000001'::uuid));
DROP POLICY IF EXISTS "anon_select_bc_selecionados" ON public.bc_selecionados;
CREATE POLICY "anon_select_bc_selecionados" ON public.bc_selecionados AS PERMISSIVE FOR SELECT TO anon USING ((organization_id = '00000000-0000-0000-0000-000000000001'::uuid));
DROP POLICY IF EXISTS "anon_select_cautelas" ON public.cautelas;
CREATE POLICY "anon_select_cautelas" ON public.cautelas AS PERMISSIVE FOR SELECT TO anon USING ((organization_id = '00000000-0000-0000-0000-000000000001'::uuid));
DROP POLICY IF EXISTS "anon_select_checklist_items" ON public.checklist_items;
CREATE POLICY "anon_select_checklist_items" ON public.checklist_items AS PERMISSIVE FOR SELECT TO anon USING ((organization_id = '00000000-0000-0000-0000-000000000001'::uuid));
DROP POLICY IF EXISTS "anon_select_compartimentos_viatura" ON public.compartimentos_viatura;
CREATE POLICY "anon_select_compartimentos_viatura" ON public.compartimentos_viatura AS PERMISSIVE FOR SELECT TO anon USING ((organization_id = '00000000-0000-0000-0000-000000000001'::uuid));
DROP POLICY IF EXISTS "anon_select_escalas" ON public.escalas;
CREATE POLICY "anon_select_escalas" ON public.escalas AS PERMISSIVE FOR SELECT TO anon USING ((organization_id = '00000000-0000-0000-0000-000000000001'::uuid));
DROP POLICY IF EXISTS "anon_select_fleet" ON public.fleet;
CREATE POLICY "anon_select_fleet" ON public.fleet AS PERMISSIVE FOR SELECT TO anon USING ((organization_id = '00000000-0000-0000-0000-000000000001'::uuid));
DROP POLICY IF EXISTS "anon_select_locais_equipamento" ON public.locais_equipamento;
CREATE POLICY "anon_select_locais_equipamento" ON public.locais_equipamento AS PERMISSIVE FOR SELECT TO anon USING ((organization_id = '00000000-0000-0000-0000-000000000001'::uuid));
DROP POLICY IF EXISTS "anon_select_personnel" ON public.personnel;
CREATE POLICY "anon_select_personnel" ON public.personnel AS PERMISSIVE FOR SELECT TO anon USING ((organization_id = '00000000-0000-0000-0000-000000000001'::uuid));
DROP POLICY IF EXISTS "anon_select_personnel_vacations" ON public.personnel_vacations;
CREATE POLICY "anon_select_personnel_vacations" ON public.personnel_vacations AS PERMISSIVE FOR SELECT TO anon USING ((organization_id = '00000000-0000-0000-0000-000000000001'::uuid));

-- Funcoes publicas (definicao vigente):

-- get_public_escala_data
CREATE OR REPLACE FUNCTION public.get_public_escala_data(p_org_slug text DEFAULT NULL::text, p_mes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
AS $function$
DECLARE
  v_org_id uuid;
  v_target_slug text;
  v_mes text;
  v_settings jsonb;
  v_escalas jsonb := '[]'::jsonb;
  v_personnel jsonb := '[]'::jsonb;
  v_vacations jsonb := '[]'::jsonb;
  v_bcs jsonb := '[]'::jsonb;
BEGIN
  v_target_slug := COALESCE(NULLIF(trim(p_org_slug), ''), 'cbmsc-araquari');
  SELECT id INTO v_org_id FROM public.organizations WHERE lower(slug) = lower(v_target_slug) AND is_active = true LIMIT 1;
  IF v_org_id IS NULL THEN
    v_org_id := '00000000-0000-0000-0000-000000000001'::uuid;
  END IF;

  v_mes := COALESCE(NULLIF(trim(p_mes), ''), to_char(CURRENT_DATE, 'YYYY-MM'));

  SELECT jsonb_build_object(
    'unit_name', ts.unit_name,
    'station_name', ts.station_name,
    'logo_url', ts.logo_url,
    'primary_color', ts.primary_color
  ) INTO v_settings
  FROM public.tenant_settings ts WHERE ts.organization_id = v_org_id LIMIT 1;

  SELECT COALESCE(jsonb_agg(e.* ORDER BY e.data), '[]'::jsonb)
  INTO v_escalas
  FROM public.escalas e
  WHERE e.organization_id = v_org_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'war_name', p.war_name,
    'graduation', p.graduation, 'rank', p.rank, 'role', p.role,
    'type', p.type, 'status', p.status
  ) ORDER BY p.name), '[]'::jsonb)
  INTO v_personnel
  FROM public.personnel p
  WHERE p.organization_id = v_org_id;

  SELECT COALESCE(jsonb_agg(v.*), '[]'::jsonb)
  INTO v_vacations
  FROM public.personnel_vacations v
  WHERE v.organization_id = v_org_id;

  SELECT COALESCE(jsonb_agg(b.*), '[]'::jsonb)
  INTO v_bcs
  FROM public.bc_selecionados b
  WHERE b.organization_id = v_org_id AND b.dia::text LIKE v_mes || '%';

  RETURN jsonb_build_object(
    'organization_id', v_org_id,
    'tenant_settings', COALESCE(v_settings, '{}'::jsonb),
    'escalas', v_escalas,
    'personnel', v_personnel,
    'vacations', v_vacations,
    'bc_selecionados', v_bcs
  );
END;
$function$


-- get_public_extrato
CREATE OR REPLACE FUNCTION public.get_public_extrato(p_tipo text, p_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
AS $function$
DECLARE
  v_org_id uuid;
  v_titulo text;
  v_local_tipo text;
  v_itens jsonb := '[]'::jsonb;
  v_grupos jsonb := '[]'::jsonb;
  v_cautelas jsonb := '[]'::jsonb;
  v_settings jsonb;
  v_whatsapp text;
BEGIN
  IF p_tipo = 'compartimento' THEN
    SELECT c.organization_id, c.nome, COALESCE(f.name, 'Viatura')
    INTO v_org_id, v_titulo, v_local_tipo
    FROM public.compartimentos_viatura c
    LEFT JOIN public.fleet f ON f.id = c.viatura_id
    WHERE c.id::text = p_id
    LIMIT 1;

    IF v_org_id IS NULL THEN
      RETURN jsonb_build_object('error', 'Compartimento não encontrado');
    END IF;

    v_local_tipo := 'Compartimento • ' || v_local_tipo;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', ci.id, 'item_name', ci.item_name, 'category', ci.category,
      'quantidade', ci.quantidade, 'is_active', ci.is_active,
      'sort_order', ci.sort_order, 'description', ci.description
    ) ORDER BY ci.sort_order NULLS LAST, ci.item_name), '[]'::jsonb)
    INTO v_itens
    FROM public.checklist_items ci
    WHERE ci.compartimento_id::text = p_id AND ci.is_active = true;

  ELSIF p_tipo = 'viatura' THEN
    SELECT f.organization_id, f.name, COALESCE(f.type, 'Viatura')
    INTO v_org_id, v_titulo, v_local_tipo
    FROM public.fleet f
    WHERE f.id = p_id
    LIMIT 1;

    IF v_org_id IS NULL THEN
      RETURN jsonb_build_object('error', 'Viatura ou local não encontrado');
    END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', comp.id, 'nome', comp.nome, 'posicao', comp.posicao, 'ordem', comp.ordem
    ) ORDER BY comp.ordem NULLS LAST, comp.nome), '[]'::jsonb)
    INTO v_grupos
    FROM public.compartimentos_viatura comp
    WHERE comp.viatura_id = p_id AND comp.ativo = true;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', ci.id, 'item_name', ci.item_name, 'category', ci.category,
      'quantidade', ci.quantidade, 'is_active', ci.is_active,
      'compartimento_id', ci.compartimento_id, 'viatura_id', ci.viatura_id,
      'sort_order', ci.sort_order, 'description', ci.description
    ) ORDER BY ci.sort_order NULLS LAST, ci.item_name), '[]'::jsonb)
    INTO v_itens
    FROM public.checklist_items ci
    WHERE ci.viatura_id = p_id AND ci.is_active = true;

  ELSE
    SELECT l.organization_id, l.nome, COALESCE(l.tipo, 'Local')
    INTO v_org_id, v_titulo, v_local_tipo
    FROM public.locais_equipamento l
    WHERE l.id::text = p_id
    LIMIT 1;

    IF v_org_id IS NULL THEN
      RETURN jsonb_build_object('error', 'Local não encontrado');
    END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', ci.id, 'item_name', ci.item_name, 'category', ci.category,
      'quantidade', ci.quantidade, 'is_active', ci.is_active,
      'sort_order', ci.sort_order, 'description', ci.description
    ) ORDER BY ci.sort_order NULLS LAST, ci.item_name), '[]'::jsonb)
    INTO v_itens
    FROM public.checklist_items ci
    WHERE ci.viatura_id = p_id AND ci.is_active = true;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'item_id', ca.item_id, 'item_nome', ca.item_nome,
    'solicitante', ca.solicitante, 'retirado_por', ca.retirado_por,
    'numero_cautela', ca.numero_cautela
  )), '[]'::jsonb)
  INTO v_cautelas
  FROM public.cautelas ca
  WHERE ca.organization_id = v_org_id AND ca.status = 'ativo';

  SELECT jsonb_build_object(
    'unit_name', ts.unit_name,
    'station_name', ts.station_name,
    'logo_url', ts.logo_url,
    'primary_color', ts.primary_color
  ) INTO v_settings
  FROM public.tenant_settings ts WHERE ts.organization_id = v_org_id LIMIT 1;

  SELECT o.integrations_config->>'whatsapp_chefe_socorro'
  INTO v_whatsapp
  FROM public.organizations o WHERE o.id = v_org_id LIMIT 1;

  RETURN jsonb_build_object(
    'organization_id', v_org_id,
    'titulo', v_titulo,
    'local_tipo', v_local_tipo,
    'itens', v_itens,
    'grupos', v_grupos,
    'cautelas', v_cautelas,
    'tenant_settings', COALESCE(v_settings, '{}'::jsonb),
    'whatsapp_chefe_socorro', v_whatsapp
  );
END;
$function$

