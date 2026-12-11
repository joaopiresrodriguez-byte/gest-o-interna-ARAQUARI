-- ============================================================
-- PR-07a: apertar escalas/vacations no payload publico
-- Data: 2026-12-11
-- Contexto: schema real de producao confirmado via precheck
-- (2026-12-11): escalas e personnel_vacations criadas fora das
-- migrations. Agora sim da para trocar e.*/v.* por colunas
-- explicitas minimas, mantendo so o que o frontend publico usa:
--   escalas:   id, data, equipe, militares, shift_type, turma,
--              is_folga, manual_override, override_reason, warnings
--              (ScaleCalendar usa warnings/manual_override/
--              override_reason; PDF usa data/militares/manual_override)
--              REMOVE: override_by, override_at, created_at,
--              updated_at, organization_id
--   vacations: id, personnel_id, start_date, end_date, status,
--              leave_type, day_count
--              (ScaleCalendar/PDF usam personnel_id+datas)
--              REMOVE: notes, sync_status, sync_error, bm_bc_id,
--              full_name, created_at, organization_id
-- Rollback: reaplicar a definicao de 20261210_tighten_public_rpcs.sql.
-- Validar em staging antes; aplicar em producao apos deploy do
-- frontend do PR-07 (compativel: frontend nao depende dos campos
-- removidos).
-- ============================================================

CREATE OR REPLACE FUNCTION public.get_public_escala_data(p_org_slug text DEFAULT NULL::text, p_mes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
SET search_path = public, pg_temp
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

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', e.id, 'data', e.data, 'equipe', e.equipe,
    'militares', e.militares, 'shift_type', e.shift_type,
    'turma', e.turma, 'is_folga', e.is_folga,
    'manual_override', e.manual_override,
    'override_reason', e.override_reason, 'warnings', e.warnings
  ) ORDER BY e.data), '[]'::jsonb)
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

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', v.id, 'personnel_id', v.personnel_id,
    'start_date', v.start_date, 'end_date', v.end_date,
    'status', v.status, 'leave_type', v.leave_type,
    'day_count', v.day_count
  )), '[]'::jsonb)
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
