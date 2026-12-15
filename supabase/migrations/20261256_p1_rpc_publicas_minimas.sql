-- P1: payload minimo das RPCs publicas (F5-06)
-- As telas publicas recebiam campos que nao usam (ids internos, shift_type/is_folga,
-- leave_type/day_count, description, ordem, logo_url onde nao renderiza, priority,
-- role/rank na lista BC) e, no extrato, TODAS as cautelas ativas da org (a tela
-- descartava as de outros itens). token_acesso das intencoes BC tambem sai da
-- resposta (a tela usa so id/dia/horarios; o token vai na URL/validacao, nao no corpo).
-- Conferido campo a campo nos consumidores (EscalaPublica, ExtratoPublico,
-- PortalColaborador, BcIntencaoPublica, bcEscalaService) em 2026-12-15.
-- Sem mudanca de assinatura nem de grants. Rollback: reaplicar os corpos de 20261246
-- (escala/extrato/portal), 20261228 (bc por token) e 20261216 (ciclo BC publico).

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
BEGIN
  v_target_slug := COALESCE(NULLIF(trim(p_org_slug), ''), 'cbmsc-araquari');
  SELECT id INTO v_org_id FROM public.organizations WHERE lower(slug) = lower(v_target_slug) AND is_active = true LIMIT 1;
  IF v_org_id IS NULL THEN
    v_org_id := '00000000-0000-0000-0000-000000000001'::uuid;
  END IF;

  v_mes := COALESCE(NULLIF(trim(p_mes), ''), to_char(CURRENT_DATE, 'YYYY-MM'));

  SELECT jsonb_build_object(
    'unit_name', ts.unit_name,
    'station_name', ts.station_name
  ) INTO v_settings
  FROM public.tenant_settings ts WHERE ts.organization_id = v_org_id LIMIT 1;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'data', e.data, 'equipe', e.equipe,
    'militares', e.militares,
    'turma', e.turma,
    'manual_override', e.manual_override,
    'override_reason', e.override_reason,
    'warnings', COALESCE((SELECT jsonb_agg(jsonb_build_object('personnel_id', w->'personnel_id', 'message', w->'message')) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e.warnings) = 'array' THEN e.warnings ELSE '[]'::jsonb END) w), '[]'::jsonb)
  ) ORDER BY e.data), '[]'::jsonb)
  INTO v_escalas
  FROM public.escalas e
  WHERE e.organization_id = v_org_id
    AND e.data >= (v_mes || '-01')::date
    AND e.data < ((v_mes || '-01')::date + interval '1 month')::date;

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
    AND v.start_date < ((v_mes || '-01')::date + interval '1 month')::date
    AND v.end_date >= (v_mes || '-01')::date;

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

CREATE OR REPLACE FUNCTION public.get_public_extrato(p_tipo text, p_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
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
      'sort_order', ci.sort_order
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
      'id', comp.id, 'nome', comp.nome, 'posicao', comp.posicao
    ) ORDER BY comp.ordem NULLS LAST, comp.nome), '[]'::jsonb)
    INTO v_grupos
    FROM public.compartimentos_viatura comp
    WHERE comp.viatura_id = p_id AND comp.ativo = true;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', ci.id, 'item_name', ci.item_name, 'category', ci.category,
      'quantidade', ci.quantidade, 'is_active', ci.is_active,
      'compartimento_id', ci.compartimento_id,
      'sort_order', ci.sort_order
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
      'sort_order', ci.sort_order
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
  WHERE ca.organization_id = v_org_id AND ca.status = 'ativo'
    -- So cautelas de itens DESTE extrato (a tela filtrava cliente-side o resto da org)
    AND (ca.item_id IN (SELECT el->>'id' FROM jsonb_array_elements(v_itens) el)
         OR lower(trim(COALESCE(ca.item_nome, ''))) IN (SELECT lower(trim(el->>'item_name')) FROM jsonb_array_elements(v_itens) el));

  SELECT jsonb_build_object(
    'unit_name', ts.unit_name,
    'station_name', ts.station_name,
    'primary_color', ts.primary_color
  ) INTO v_settings
  FROM public.tenant_settings ts WHERE ts.organization_id = v_org_id LIMIT 1;


  RETURN jsonb_build_object(
    'organization_id', v_org_id,
    'titulo', v_titulo,
    'local_tipo', v_local_tipo,
    'itens', v_itens,
    'grupos', v_grupos,
    'cautelas', v_cautelas,
    'tenant_settings', COALESCE(v_settings, '{}'::jsonb)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_colaborador_portal_by_token(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_person record;
  v_settings jsonb;
  v_escalas jsonb := '[]'::jsonb;
  v_avisos jsonb := '[]'::jsonb;
BEGIN
  SELECT id, name, war_name, graduation, rank, role, type, status, organization_id, cnh_expiry_date, cve_expiry_date
  INTO v_person
  FROM public.personnel
  WHERE status = 'Ativo'
    AND (
      (portal_token_hash = encode(sha256(convert_to(trim(p_token), 'UTF8')), 'hex')
       AND (portal_token_expires_at IS NULL OR portal_token_expires_at > now()))
      OR (portal_token_hash IS NULL AND portal_token = trim(p_token)
       AND (portal_token_expires_at IS NULL OR portal_token_expires_at > now()))
    )
  LIMIT 1;

  IF v_person.id IS NULL THEN
    RETURN jsonb_build_object('error', 'Link de acesso inválido ou colaborador inativo.');
  END IF;

  SELECT jsonb_build_object(
    'unit_name', ts.unit_name,
    'station_name', ts.station_name,
    'logo_url', ts.logo_url,
    'primary_color', ts.primary_color
  ) INTO v_settings
  FROM public.tenant_settings ts WHERE ts.organization_id = v_person.organization_id LIMIT 1;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', e.id, 'data', e.data, 'equipe', e.equipe, 'shift_type', e.shift_type
  ) ORDER BY e.data), '[]'::jsonb)
  INTO v_escalas
  FROM public.escalas e
  WHERE e.organization_id = v_person.organization_id
    AND e.data >= (CURRENT_DATE - interval '7 days')
    AND v_person.id = ANY(e.militares);

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', m.id, 'title', m.title, 'description', m.description, 'mission_date', m.mission_date
  ) ORDER BY m.mission_date DESC), '[]'::jsonb)
  INTO v_avisos
  FROM public.daily_missions m
  WHERE m.organization_id = v_person.organization_id
    AND m.mission_date >= CURRENT_DATE
    AND m.status <> 'concluida';

  RETURN jsonb_build_object(
    'person', to_jsonb(v_person),
    'tenant_settings', COALESCE(v_settings, '{}'::jsonb),
    'escalas', v_escalas,
    'missoes', v_avisos
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_bc_dados_por_token(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_org constant uuid := '00000000-0000-0000-0000-000000000001'::uuid;
  v_bombeiro_id text;
  v_mes text;
  v_p public.personnel%ROWTYPE;
  v_ciclo public.bc_ciclos%ROWTYPE;
  v_intencoes jsonb;
BEGIN
  IF p_token IS NULL OR trim(p_token) = '' THEN
    RAISE EXCEPTION 'Link inválido. Verifique se o link recebido está completo.';
  END IF;

  IF to_regclass('public.bc_access_tokens') IS NOT NULL THEN
    BEGIN
      SELECT bombeiro_id::text, mes_referencia INTO v_bombeiro_id, v_mes
        FROM public.bc_access_tokens
       WHERE (token = p_token OR token_hash = encode(digest(p_token, 'sha256'), 'hex'))
         AND (expires_at IS NULL OR expires_at > now())
       LIMIT 1;
    EXCEPTION WHEN undefined_table THEN
      v_bombeiro_id := NULL; v_mes := NULL;
    END;
  END IF;

  IF v_bombeiro_id IS NULL THEN
    SELECT bombeiro_id::text, mes_referencia INTO v_bombeiro_id, v_mes
      FROM public.bc_intencoes
     WHERE token_acesso = p_token AND organization_id = v_org
     LIMIT 1;
  END IF;

  IF v_bombeiro_id IS NULL OR v_mes IS NULL THEN
    RAISE EXCEPTION 'Link não encontrado ou expirado. Solicite ao gestor que gere um novo link de intenção.';
  END IF;

  SELECT * INTO v_p FROM public.personnel
   WHERE id::text = v_bombeiro_id AND organization_id = v_org LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cadastro do bombeiro comunitário não encontrado. Contate o gestor.';
  END IF;

  SELECT * INTO v_ciclo FROM public.bc_ciclos
   WHERE mes_referencia = v_mes AND organization_id = v_org LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ciclo de escala não encontrado para este mês.';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', i.id, 'dia', i.dia,
    'horario_inicio', i.horario_inicio, 'horario_fim', i.horario_fim
  )), '[]'::jsonb)
  INTO v_intencoes
  FROM public.bc_intencoes i
  WHERE i.bombeiro_id::text = v_p.id::text
    AND i.mes_referencia = v_mes
    AND i.organization_id = v_org;

  RETURN jsonb_build_object(
    'bombeiro', jsonb_build_object(
      'id', v_p.id, 'name', v_p.name, 'war_name', v_p.war_name,
      'graduation', v_p.graduation, 'rank', v_p.rank, 'role', v_p.role,
      'type', v_p.type, 'status', v_p.status
    ),
    'ciclo', jsonb_build_object(
      'id', v_ciclo.id, 'mes_referencia', v_ciclo.mes_referencia,
      'data_abertura', v_ciclo.data_abertura,
      'data_encerramento', v_ciclo.data_encerramento,
      'status', v_ciclo.status
    ),
    'intencoes', v_intencoes
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.validar_bombeiro_bc(p_bombeiro_id text, p_cpf text, p_mes text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_org constant uuid := '00000000-0000-0000-0000-000000000001'::uuid;
  v_p public.personnel%ROWTYPE;
  v_cpf_db text;
  v_cpf_in text;
  v_intencoes jsonb;
BEGIN
  SELECT * INTO v_p FROM public.personnel
   WHERE id::text = p_bombeiro_id AND organization_id = v_org LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bombeiro não encontrado.';
  END IF;

  v_cpf_db := regexp_replace(COALESCE(v_p.cpf, ''), '\D', '', 'g');
  v_cpf_in := regexp_replace(COALESCE(p_cpf, ''), '\D', '', 'g');

  IF NOT (length(v_cpf_db) >= 4 AND length(v_cpf_in) >= 4 AND (
        v_cpf_db = v_cpf_in
     OR v_cpf_db LIKE '%' || v_cpf_in
     OR v_cpf_db LIKE v_cpf_in || '%')) THEN
    RAISE EXCEPTION 'CPF incorreto para o bombeiro selecionado. Confirme seus dados e tente novamente.';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', i.id, 'dia', i.dia,
    'horario_inicio', i.horario_inicio, 'horario_fim', i.horario_fim
  )), '[]'::jsonb)
  INTO v_intencoes
  FROM public.bc_intencoes i
  WHERE i.bombeiro_id::text = v_p.id::text
    AND i.mes_referencia = p_mes
    AND i.organization_id = v_org;

  RETURN jsonb_build_object(
    'bombeiro', jsonb_build_object(
      'id', v_p.id, 'name', v_p.name, 'war_name', v_p.war_name,
      'graduation', v_p.graduation, 'rank', v_p.rank, 'role', v_p.role,
      'type', v_p.type, 'status', v_p.status
    ),
    'intencoes', v_intencoes
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_public_bc_ciclo_data(p_mes text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_org constant uuid := '00000000-0000-0000-0000-000000000001'::uuid;
  v_ciclo public.bc_ciclos%ROWTYPE;
  v_bcs jsonb;
  v_abertura timestamptz;
  v_encerr timestamptz;
BEGIN
  SELECT * INTO v_ciclo FROM public.bc_ciclos
   WHERE mes_referencia = p_mes AND organization_id = v_org LIMIT 1;

  IF NOT FOUND THEN
    -- Abertura automatica dia 15 do mes anterior, encerramento
    -- dia 25 as 23:59:59 (paridade com obterOuCriarCiclo e com a
    -- Edge Function abrir_ciclo_dia15).
    v_abertura := ((p_mes || '-01')::date - interval '1 month' + interval '14 days')::timestamptz;
    v_encerr := ((p_mes || '-01')::date - interval '1 month' + interval '24 days')::timestamptz
                + interval '23 hours 59 minutes 59 seconds';
    INSERT INTO public.bc_ciclos (mes_referencia, data_abertura, data_encerramento, status, organization_id)
    VALUES (p_mes, v_abertura, v_encerr, 'aberto', v_org)
    ON CONFLICT (organization_id, mes_referencia) DO NOTHING;

    SELECT * INTO v_ciclo FROM public.bc_ciclos
     WHERE mes_referencia = p_mes AND organization_id = v_org LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ciclo não encontrado.';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'war_name', p.war_name
  ) ORDER BY p.name), '[]'::jsonb)
  INTO v_bcs
  FROM public.personnel p
  WHERE p.organization_id = v_org AND p.type = 'BC' AND p.status = 'Ativo';

  RETURN jsonb_build_object(
    'ciclo', jsonb_build_object(
      'id', v_ciclo.id, 'mes_referencia', v_ciclo.mes_referencia,
      'data_abertura', v_ciclo.data_abertura,
      'data_encerramento', v_ciclo.data_encerramento,
      'status', v_ciclo.status
    ),
    'bcs_ativos', v_bcs
  );
END;
$function$;

NOTIFY pgrst, 'reload schema';
