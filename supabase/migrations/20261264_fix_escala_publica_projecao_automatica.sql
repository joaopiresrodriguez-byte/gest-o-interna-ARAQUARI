-- Projeção automática da escala no portal público + correções de leitura.
-- 1) get_public_escala_data: quando não há linhas publicadas para o mês pedido,
--    projeta a escala a partir de scale_configs (rodízio 24x72 por guarnição).
--    Assim a escala "continua" mês a mês sem republicar. (Alterações manuais
--    ficam em escala_alteracoes/service_swaps/scale_exceptions e são
--    materializadas quando o mês é publicado pelo B1.)
-- 2) Agrega linhas 'Turma X' + 'BC' na mesma data (1 linha por data, unindo
--    militares) para o portal público.
-- 3) Prioriza a linha BM (não 'BC', não vazia) nas RPCs de alteração de escala.
-- 4) despublicar_publicacao_bc com escopo por organização.

CREATE OR REPLACE FUNCTION public.get_public_escala_data(p_org_slug text DEFAULT NULL::text, p_mes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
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
  v_mes_date date;
  v_mes_ini date;
  v_mes_fim date;
  v_has_rows boolean := false;
BEGIN
  v_target_slug := COALESCE(NULLIF(trim(p_org_slug), ''), 'cbmsc-araquari');
  SELECT id INTO v_org_id FROM public.organizations WHERE lower(slug) = lower(v_target_slug) AND is_active = true LIMIT 1;
  IF v_org_id IS NULL THEN
    v_org_id := '00000000-0000-0000-0000-000000000001'::uuid;
  END IF;

  v_mes := COALESCE(NULLIF(trim(p_mes), ''), to_char(CURRENT_DATE, 'YYYY-MM'));
  BEGIN
    v_mes_date := (v_mes || '-01')::date;
  EXCEPTION WHEN others THEN
    v_mes_date := date_trunc('month', CURRENT_DATE)::date;
    v_mes := to_char(v_mes_date, 'YYYY-MM');
  END;
  -- limita projeção a 12 meses à frente
  IF v_mes_date > (date_trunc('month', CURRENT_DATE)::date + interval '12 months')::date THEN
    v_mes_date := (date_trunc('month', CURRENT_DATE)::date + interval '12 months')::date;
    v_mes := to_char(v_mes_date, 'YYYY-MM');
  END IF;
  v_mes_ini := v_mes_date;
  v_mes_fim := (v_mes_date + interval '1 month')::date;

  SELECT jsonb_build_object('unit_name', ts.unit_name, 'station_name', ts.station_name)
  INTO v_settings
  FROM public.tenant_settings ts WHERE ts.organization_id = v_org_id LIMIT 1;

  SELECT EXISTS(
    SELECT 1 FROM public.escalas e
    WHERE e.organization_id = v_org_id AND e.data >= v_mes_ini AND e.data < v_mes_fim
  ) INTO v_has_rows;

  IF v_has_rows THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'data', base.data, 'equipe', base.equipe,
      'militares', COALESCE((
        SELECT jsonb_agg(DISTINCT m ORDER BY m)
        FROM public.escalas e2
        CROSS JOIN LATERAL unnest(COALESCE(e2.militares, ARRAY[]::integer[])) AS m
        WHERE e2.organization_id = v_org_id AND e2.data = base.data
      ), '[]'::jsonb),
      'turma', base.turma,
      'manual_override', base.manual_override,
      'override_reason', base.override_reason,
      'warnings', COALESCE((SELECT jsonb_agg(jsonb_build_object('personnel_id', w->'personnel_id', 'message', w->'message')) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(base.warnings) = 'array' THEN base.warnings ELSE '[]'::jsonb END) w), '[]'::jsonb)
    ) ORDER BY base.data), '[]'::jsonb)
    INTO v_escalas
    FROM (
      SELECT DISTINCT ON (e.data) e.*
      FROM public.escalas e
      WHERE e.organization_id = v_org_id
        AND e.data >= v_mes_ini AND e.data < v_mes_fim
      ORDER BY e.data,
        (e.equipe = 'BC') ASC,
        (COALESCE(cardinality(e.militares), 0) = 0) ASC,
        (e.equipe = '') DESC,
        e.created_at ASC
    ) base;
  ELSE
    -- projeção automática: rodízio 24x72 a partir da última scale_config
    WITH cfg AS (
      SELECT sc.start_date::date AS start_date,
             CASE WHEN jsonb_typeof(sc.turmas) = 'array' THEN sc.turmas ELSE '[]'::jsonb END AS turmas
      FROM public.scale_configs sc
      WHERE sc.organization_id = v_org_id
      ORDER BY sc.created_at DESC
      LIMIT 1
    ),
    teams AS (
      SELECT t.ord::int AS ord,
             COALESCE(NULLIF(btrim(t.elem->>'name'), ''), chr(64 + t.ord::int)) AS nome,
             COALESCE((
               SELECT jsonb_agg(to_jsonb(x::int))
               FROM jsonb_array_elements_text(
                 CASE WHEN jsonb_typeof(t.elem->'personnelIds') = 'array' THEN t.elem->'personnelIds' ELSE '[]'::jsonb END
               ) x WHERE x ~ '^\d+$'
             ), '[]'::jsonb) AS militares
      FROM cfg, LATERAL jsonb_array_elements(cfg.turmas) WITH ORDINALITY AS t(elem, ord)
    ),
    meta AS (
      SELECT COALESCE((SELECT start_date FROM cfg), CURRENT_DATE)::date AS start_date,
             GREATEST((SELECT count(*) FROM teams), 1)::int AS n
    ),
    days AS (
      SELECT (v_mes_ini + gs.i)::date AS d
      FROM generate_series(0, (v_mes_fim - v_mes_ini - 1)) gs(i)
    ),
    pick AS (
      SELECT DISTINCT ON (d.d) d.d, tm.nome, tm.militares
      FROM days d
      JOIN meta m ON true
      JOIN teams tm ON (
        (((d.d - (m.start_date + (tm.ord - 1))) % m.n) + m.n) % m.n = 0
      )
      ORDER BY d.d, tm.ord
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'data', p.d,
      'equipe', ('Turma ' || public.codigo_guarniicao(p.nome)),
      'militares', p.militares,
      'turma', public.codigo_guarniicao(p.nome),
      'manual_override', false,
      'override_reason', NULL,
      'warnings', '[]'::jsonb
    ) ORDER BY p.d), '[]'::jsonb)
    INTO v_escalas
    FROM pick p;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'war_name', p.war_name,
    'graduation', p.graduation, 'rank', p.rank, 'role', p.role,
    'type', p.type, 'status', p.status
  ) ORDER BY p.name), '[]'::jsonb)
  INTO v_personnel
  FROM public.personnel p
  WHERE p.organization_id = v_org_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'personnel_id', v.personnel_id,
    'start_date', v.start_date, 'end_date', v.end_date
  )), '[]'::jsonb)
  INTO v_vacations
  FROM public.personnel_vacations v
  WHERE v.organization_id = v_org_id
    AND v.start_date < v_mes_fim
    AND v.end_date >= v_mes_ini;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'bombeiro_id', b.bombeiro_id, 'dia', b.dia,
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

-- despublicar BC com escopo por organização (segurança)
CREATE OR REPLACE FUNCTION public.despublicar_publicacao_bc(p_mes_referencia text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org uuid := public.get_auth_user_organization_id_active();
BEGIN
  IF v_org IS NULL THEN
    RAISE EXCEPTION 'Usuário sem organização ativa' USING ERRCODE = '42501';
  END IF;
  IF NOT (public.is_super_admin() OR public.is_manager_of_org(v_org) OR public.has_pessoal_editor()) THEN
    RAISE EXCEPTION 'Permissão negada para despublicar o ciclo BC' USING ERRCODE = '42501';
  END IF;

  UPDATE public.bc_ciclos
  SET status = 'processado'
  WHERE organization_id = v_org
    AND mes_referencia = p_mes_referencia;

  UPDATE public.bc_selecionados
  SET notificado = false
  WHERE organization_id = v_org
    AND dia LIKE (p_mes_referencia || '%');

  UPDATE public.escalas e
  SET militares = (
    SELECT COALESCE(array_agg(m), ARRAY[]::int[])
    FROM unnest(COALESCE(e.militares, ARRAY[]::int[])) AS m
    WHERE NOT EXISTS (
      SELECT 1 FROM public.personnel p
      WHERE p.id::text = m::text
        AND p.type = 'BC'
        AND (p.organization_id = v_org OR p.organization_id IS NULL)
    )
  ),
  updated_at = now()
  WHERE e.data >= (p_mes_referencia || '-01')::date
    AND e.data < ((p_mes_referencia || '-01')::date + interval '1 month')
    AND (
      organization_id = v_org
      OR (v_org = '00000000-0000-0000-0000-000000000001'::uuid AND (organization_id = v_org OR organization_id IS NULL))
    );

  DELETE FROM public.escalas e
  WHERE e.equipe = 'BC'
    AND COALESCE(cardinality(e.militares), 0) = 0
    AND e.data >= (p_mes_referencia || '-01')::date
    AND e.data < ((p_mes_referencia || '-01')::date + interval '1 month')
    AND e.organization_id = v_org;

  RETURN 'despublicado';
END;
$$;

-- Prioriza a linha BM (não 'BC', não vazia) nas RPCs de alteração de escala.
CREATE OR REPLACE FUNCTION public.adicionar_excecao_escala(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org uuid := public.escala_org_editor();
  v_exc public.scale_exceptions%ROWTYPE;
  v_esc public.escalas%ROWTYPE;
  v_mils integer[];
BEGIN
  INSERT INTO public.scale_exceptions (organization_id, personnel_id, date, type, reason, performed_by)
  VALUES (v_org, (p_payload->>'personnel_id')::bigint, (p_payload->>'date')::date, p_payload->>'type', p_payload->>'reason', p_payload->>'performed_by')
  RETURNING * INTO v_exc;

  SELECT * INTO v_esc
  FROM public.escalas
  WHERE organization_id = v_org AND data = v_exc.date
  ORDER BY (equipe = 'BC') ASC, (COALESCE(cardinality(militares), 0) = 0) ASC, (equipe = '') DESC, created_at ASC
  LIMIT 1 FOR UPDATE;

  IF FOUND THEN
    v_mils := COALESCE(v_esc.militares, '{}'::integer[]);
    IF v_exc.type = 'ADD' THEN
      IF NOT (v_mils @> ARRAY[v_exc.personnel_id::integer]) THEN v_mils := v_mils || v_exc.personnel_id::integer; END IF;
    ELSIF v_exc.type = 'REMOVE' THEN
      v_mils := array_remove(v_mils, v_exc.personnel_id::integer);
    END IF;
    UPDATE public.escalas SET militares = v_mils, manual_override = true, override_reason = v_exc.reason, updated_at = now() WHERE id = v_esc.id;
  END IF;

  INSERT INTO public.scale_audit_log (organization_id, action_type, scale_date, personnel_id, personnel_name, reason, performed_by)
  VALUES (v_org, CASE WHEN v_exc.type = 'ADD' THEN 'Adição Manual' ELSE 'Remoção Manual' END, v_exc.date, v_exc.personnel_id, COALESCE(p_payload->'audit'->>'personnel_name', 'Militar'), v_exc.reason, p_payload->>'performed_by');
  RETURN to_jsonb(v_exc);
END;
$$;

CREATE OR REPLACE FUNCTION public.registrar_troca_mutua_escala(p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_org uuid := public.escala_org_editor();
  v_a bigint := (p_payload->>'militar_a_id')::bigint;
  v_b bigint := (p_payload->>'militar_b_id')::bigint;
  v_dia_a date := (p_payload->>'dia_a')::date;
  v_dia_b date := (p_payload->>'dia_b')::date;
  v_usuario text := p_payload->>'usuario';
  v_detalhes text := p_payload->>'detalhes';
  v_mes_a text := to_char(v_dia_a, 'YYYY-MM');
  v_mes_b text := to_char(v_dia_b, 'YYYY-MM');
  v_total_a integer := public.contar_trocas_militar(v_org, v_a, v_mes_a);
  v_total_b integer := public.contar_trocas_militar(v_org, v_b, v_mes_b);
  v_esc_a public.escalas%ROWTYPE; v_esc_b public.escalas%ROWTYPE; v_rotulo text;
BEGIN
  IF v_total_a >= 2 THEN RAISE EXCEPTION 'Limite atingido: O 1º militar já atingiu o limite máximo de 2 trocas no mês %s.', v_mes_a; END IF;
  IF v_total_b >= 2 THEN RAISE EXCEPTION 'Limite atingido: O 2º militar já atingiu o limite máximo de 2 trocas no mês %s.', v_mes_b; END IF;
  SELECT * INTO v_esc_a FROM public.escalas WHERE organization_id = v_org AND data = v_dia_a ORDER BY (equipe = 'BC') ASC, (COALESCE(cardinality(militares), 0) = 0) ASC, (equipe = '') DESC, created_at ASC LIMIT 1 FOR UPDATE;
  SELECT * INTO v_esc_b FROM public.escalas WHERE organization_id = v_org AND data = v_dia_b ORDER BY (equipe = 'BC') ASC, (COALESCE(cardinality(militares), 0) = 0) ASC, (equipe = '') DESC, created_at ASC LIMIT 1 FOR UPDATE;
  IF v_esc_a.id IS NULL THEN RAISE EXCEPTION 'Escala não publicada para %s. Troca abortada.', v_dia_a; END IF;
  IF v_esc_b.id IS NULL THEN RAISE EXCEPTION 'Escala não publicada para %s. Troca abortada.', v_dia_b; END IF;
  UPDATE public.escalas SET militares = array_replace(COALESCE(v_esc_a.militares, '{}'::integer[]), v_a::integer, v_b::integer), updated_at = now() WHERE id = v_esc_a.id;
  UPDATE public.escalas SET militares = array_replace(COALESCE(v_esc_b.militares, '{}'::integer[]), v_b::integer, v_a::integer), updated_at = now() WHERE id = v_esc_b.id;
  v_rotulo := format('[Troca %sª (Militar 1) / %sª (Militar 2) de 2 no mês] ', v_total_a + 1, v_total_b + 1);
  INSERT INTO public.escala_alteracoes (organization_id, tipo_alteracao, militar_a_id, militar_b_id, dia_original_a, dia_original_b, detalhes, criado_por, criado_em)
  VALUES (v_org, 'troca_militares', v_a, v_b, v_dia_a, v_dia_b, CASE WHEN v_detalhes IS NOT NULL AND v_detalhes <> '' THEN v_rotulo || v_detalhes ELSE v_rotulo || format('Troca mútua de serviço: Militar #%s (Dia %s) por Militar #%s (Dia %s)', v_a, v_dia_a, v_b, v_dia_b) END, v_usuario, now());
  RETURN jsonb_build_object('num_troca_a', v_total_a + 1, 'num_troca_b', v_total_b + 1);
END;
$$;

CREATE OR REPLACE FUNCTION public.registrar_troca_individual_escala(p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_org uuid := public.escala_org_editor();
  v_militar bigint := (p_payload->>'militar_id')::bigint;
  v_substituto bigint := NULLIF(p_payload->>'militar_substituto_id', '')::bigint;
  v_saida date := NULLIF(p_payload->>'dia_saida', '')::date;
  v_entrada date := NULLIF(p_payload->>'dia_entrada', '')::date;
  v_usuario text := p_payload->>'usuario';
  v_detalhes text := p_payload->>'detalhes';
  v_mes text := to_char(COALESCE(v_saida, v_entrada), 'YYYY-MM');
  v_total integer := public.contar_trocas_militar(v_org, v_militar, v_mes);
  v_esc public.escalas%ROWTYPE; v_mils integer[]; v_rotulo text;
BEGIN
  IF v_total >= 2 THEN RAISE EXCEPTION 'Limite atingido: O militar já atingiu o limite máximo de 2 trocas no mês %s.', v_mes; END IF;
  IF v_substituto IS NOT NULL AND public.contar_trocas_militar(v_org, v_substituto, v_mes) >= 2 THEN
    RAISE EXCEPTION 'Limite atingido: O militar substituído (#%s) já atingiu o limite de 2 trocas no mês %s.', v_substituto, v_mes;
  END IF;
  IF v_saida IS NOT NULL THEN
    SELECT * INTO v_esc FROM public.escalas WHERE organization_id = v_org AND data = v_saida ORDER BY (equipe = 'BC') ASC, (COALESCE(cardinality(militares), 0) = 0) ASC, (equipe = '') DESC, created_at ASC LIMIT 1 FOR UPDATE;
    IF v_esc.id IS NULL THEN RAISE EXCEPTION 'Escala não publicada para o dia de saída %s. Troca abortada.', v_saida; END IF;
    UPDATE public.escalas SET militares = array_remove(COALESCE(v_esc.militares, '{}'::integer[]), v_militar::integer), updated_at = now() WHERE id = v_esc.id;
  END IF;
  IF v_entrada IS NOT NULL THEN
    SELECT * INTO v_esc FROM public.escalas WHERE organization_id = v_org AND data = v_entrada ORDER BY (equipe = 'BC') ASC, (COALESCE(cardinality(militares), 0) = 0) ASC, (equipe = '') DESC, created_at ASC LIMIT 1 FOR UPDATE;
    IF v_esc.id IS NULL THEN RAISE EXCEPTION 'Escala não publicada para o dia de entrada %s. Troca abortada.', v_entrada; END IF;
    v_mils := COALESCE(v_esc.militares, '{}'::integer[]);
    IF v_substituto IS NOT NULL THEN v_mils := array_replace(v_mils, v_substituto::integer, v_militar::integer);
    ELSIF NOT (v_mils @> ARRAY[v_militar::integer]) THEN v_mils := v_mils || v_militar::integer; END IF;
    UPDATE public.escalas SET militares = v_mils, updated_at = now() WHERE id = v_esc.id;
  END IF;
  v_rotulo := format('[Troca %sª de 2 no mês] ', v_total + 1);
  INSERT INTO public.escala_alteracoes (organization_id, tipo_alteracao, militar_a_id, militar_b_id, dia_original_a, dia_original_b, detalhes, criado_por, criado_em)
  VALUES (v_org, 'troca_individual', v_militar, v_substituto, v_saida, v_entrada, CASE WHEN v_detalhes IS NOT NULL AND v_detalhes <> '' THEN v_rotulo || v_detalhes ELSE v_rotulo || format('Troca individual: Militar #%s saiu do dia %s e entrou no dia %s', v_militar, v_saida, v_entrada) END, v_usuario, now());
  RETURN jsonb_build_object('num_troca', v_total + 1);
END;
$$;

REVOKE ALL ON FUNCTION public.adicionar_excecao_escala(jsonb) FROM public, anon;
REVOKE ALL ON FUNCTION public.registrar_troca_mutua_escala(jsonb) FROM public, anon;
REVOKE ALL ON FUNCTION public.registrar_troca_individual_escala(jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.adicionar_excecao_escala(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_troca_mutua_escala(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_troca_individual_escala(jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';
