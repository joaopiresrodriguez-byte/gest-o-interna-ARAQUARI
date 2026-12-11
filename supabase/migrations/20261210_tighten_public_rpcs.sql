-- ============================================================
-- PR-04: apertar RPC publica de escala + grants explicitos
-- Data: 2026-12-10
-- Mudancas (retrocompativeis):
--  1. get_public_escala_data: bc_selecionados passa de b.* para
--     colunas explicitas minimas (id, bombeiro_id, dia,
--     horario_inicio, horario_fim, total_horas). Remove do payload
--     publico: criterio_aplicado, motivo_excecao,
--     motivo_substituicao, substituido_por_gestor, notificado,
--     criado_em, ciclo_id, posicao_ranking, origem.
--     (colunas provadas por 20260814_create_bc_escala_tables.sql)
--  2. personnel ja era minimo em 20261203 (sem cpf/email/phone). Mantido.
--  3. escalas (e.*) e vacations (v.*) MANTIDOS: as tabelas-base foram
--     criadas fora das migrations; apertar sem o schema real de
--     producao arrisca quebrar a RPC. Apertar na janela apos dump
--     de schema (remover organization_id/timestamps e, em vacations,
--     `notes`).
--  4. Grants explicitos nas duas RPCs publicas (hoje dependem do
--     EXECUTE default para PUBLIC).
-- Pre-requisito de aplicacao em producao: frontend ja RPC-only
-- (sem .from anon) mergeado — ver PR-04. Validar em staging antes.
-- ============================================================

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

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', b.id, 'bombeiro_id', b.bombeiro_id, 'dia', b.dia,
    'horario_inicio', b.horario_inicio, 'horario_fim', b.horario_fim,
    'total_horas', b.total_horas
  )), '[]'::jsonb)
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
$function$;

REVOKE EXECUTE ON FUNCTION public.get_public_escala_data(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_escala_data(text, text) TO anon, authenticated;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'get_public_extrato'
  ) THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.get_public_extrato(text, text) FROM PUBLIC';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.get_public_extrato(text, text) TO anon, authenticated';
  END IF;
END $$;
