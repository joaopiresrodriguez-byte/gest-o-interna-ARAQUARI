-- Migration: Remover filtro status = 'Ativo' em get_public_escala_data para exibir corretamente militares escalados mesmo em Licença/Férias/Afastamento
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
$function$;
