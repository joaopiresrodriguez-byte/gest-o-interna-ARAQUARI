-- ============================================================
-- PR-07: RPCs publicas do fluxo de intencoes BC (SECURITY DEFINER)
-- Data: 2026-12-11
-- Contexto: o frontend publico (/bc-intencao) lia/gravava direto
-- via anon em personnel (select * incluindo cpf!), bc_ciclos,
-- bc_intencoes e bc_access_tokens. Estas RPCs substituem esse
-- acesso direto mantendo as mesmas regras do frontend atual:
--   - validacao de CPF (com/sem mascara; aceita tambem prefixo/
--     sufixo com >= 4 digitos, como em validarBombeiroPorCPF)
--     acontece NO BANCO; o CPF nunca sai do servidor.
--   - salvar (coletivo) revalida o CPF no servidor (hoje so o
--     cliente validava antes de salvar).
--   - duracao exatamente 12h/24h recalculada no servidor
--     (virada de dia = +24h, igual a validarHoras no frontend).
--   - token: mesma resolucao atual (bc_access_tokens se existir;
--     senao fallback bc_intencoes.token_acesso). Em producao
--     bc_access_tokens NAO existe (precheck 2026-12-11) — o
--     fallback e o caminho real; o branch da tabela fica para
--     quando ela for criada.
-- Escopo: organizacao matriz (paridade com as policies anon_*
-- atuais, todas restritas a ela). IDs trafegam como text nas
-- RPCs (compatibilidade staging/prod); no banco comparam via
-- id::text.
-- Pre-requisito: frontend PR-07 publicado (rotas via RPC).
-- As policies anon_* correspondentes caem na migration
-- 20261215, apos smoke do fluxo coletivo e por token.
-- ============================================================

-- ---------- 1. Ciclo coletivo + lista de BCs ----------
CREATE OR REPLACE FUNCTION public.get_public_bc_ciclo_data(p_mes text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
SET search_path = public, pg_temp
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
    -- Paridade com obterOuCriarCiclo: abertura dia 20 do mes anterior,
    -- encerramento dia 25 as 23:59:59.
    v_abertura := ((p_mes || '-01')::date - interval '1 month' + interval '19 days')::timestamptz;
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
    'id', p.id, 'name', p.name, 'war_name', p.war_name,
    'role', p.role, 'rank', p.rank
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

-- ---------- 2. Validar bombeiro por CPF (fluxo coletivo) ----------
CREATE OR REPLACE FUNCTION public.validar_bombeiro_bc(p_bombeiro_id text, p_cpf text, p_mes text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
SET search_path = public, pg_temp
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
    'id', i.id, 'bombeiro_id', i.bombeiro_id, 'ciclo_id', i.ciclo_id,
    'mes_referencia', i.mes_referencia, 'dia', i.dia,
    'horario_inicio', i.horario_inicio, 'horario_fim', i.horario_fim,
    'total_horas', i.total_horas, 'status', i.status,
    'token_acesso', i.token_acesso, 'criado_em', i.criado_em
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

-- ---------- 3. Salvar intencoes (fluxo coletivo, revalida CPF) ----------
CREATE OR REPLACE FUNCTION public.salvar_intencoes_bc_coletivo(
  p_bombeiro_id text, p_cpf text, p_mes text, p_intencoes jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_org constant uuid := '00000000-0000-0000-0000-000000000001'::uuid;
  v_p public.personnel%ROWTYPE;
  v_ciclo public.bc_ciclos%ROWTYPE;
  v_cpf_db text;
  v_cpf_in text;
  v_item record;
  v_ini_min int;
  v_fim_min int;
  v_horas numeric;
  v_qtd int := 0;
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

  SELECT * INTO v_ciclo FROM public.bc_ciclos
   WHERE mes_referencia = p_mes AND organization_id = v_org LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ciclo não encontrado.';
  END IF;

  IF v_ciclo.status <> 'aberto' OR now() > v_ciclo.data_encerramento THEN
    RAISE EXCEPTION 'O prazo de intenções para este mês já foi encerrado.';
  END IF;

  DELETE FROM public.bc_intencoes
   WHERE bombeiro_id::text = v_p.id::text
     AND mes_referencia = p_mes
     AND organization_id = v_org;

  IF p_intencoes IS NULL OR jsonb_typeof(p_intencoes) <> 'array' OR jsonb_array_length(p_intencoes) = 0 THEN
    RETURN jsonb_build_object('ok', true, 'quantidade', 0);
  END IF;

  FOR v_item IN
    SELECT x.dia::date AS dia, x.horario_inicio::text AS horario_inicio, x.horario_fim::text AS horario_fim
    FROM jsonb_to_recordset(p_intencoes) AS x(dia text, horario_inicio text, horario_fim text)
  LOOP
    v_ini_min := (extract(hour FROM v_item.horario_inicio::time)::int * 60
                + extract(minute FROM v_item.horario_inicio::time)::int);
    v_fim_min := (extract(hour FROM v_item.horario_fim::time)::int * 60
                + extract(minute FROM v_item.horario_fim::time)::int);
    IF v_fim_min <= v_ini_min THEN v_fim_min := v_fim_min + 1440; END IF;
    v_horas := (v_fim_min - v_ini_min) / 60.0;
    IF abs(v_horas - 12) > 0.01 AND abs(v_horas - 24) > 0.01 THEN
      RAISE EXCEPTION 'Dia %: O serviço deve ter duração de exatamente 12 horas ou 24 horas. Ajuste os horários e tente novamente.', v_item.dia;
    END IF;

    INSERT INTO public.bc_intencoes
      (bombeiro_id, ciclo_id, mes_referencia, dia, horario_inicio, horario_fim, total_horas, status, token_acesso, organization_id)
    VALUES
      (v_p.id::text, v_ciclo.id, p_mes, v_item.dia, v_item.horario_inicio, v_item.horario_fim, v_horas, 'pendente', NULL, v_org);
    v_qtd := v_qtd + 1;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'quantidade', v_qtd);
END;
$function$;

-- ---------- 4. Dados por token (fluxo individual) ----------
CREATE OR REPLACE FUNCTION public.get_bc_dados_por_token(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
SET search_path = public, pg_temp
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
       WHERE token = p_token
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
    'id', i.id, 'bombeiro_id', i.bombeiro_id, 'ciclo_id', i.ciclo_id,
    'mes_referencia', i.mes_referencia, 'dia', i.dia,
    'horario_inicio', i.horario_inicio, 'horario_fim', i.horario_fim,
    'total_horas', i.total_horas, 'status', i.status,
    'token_acesso', i.token_acesso, 'criado_em', i.criado_em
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

-- ---------- 5. Salvar intencoes (fluxo por token) ----------
CREATE OR REPLACE FUNCTION public.salvar_intencoes_bc_token(p_token text, p_intencoes jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_org constant uuid := '00000000-0000-0000-0000-000000000001'::uuid;
  v_bombeiro_id text;
  v_mes text;
  v_p public.personnel%ROWTYPE;
  v_ciclo public.bc_ciclos%ROWTYPE;
  v_item record;
  v_ini_min int;
  v_fim_min int;
  v_horas numeric;
  v_qtd int := 0;
BEGIN
  IF p_token IS NULL OR trim(p_token) = '' THEN
    RAISE EXCEPTION 'Link inválido. Verifique se o link recebido está completo.';
  END IF;

  IF to_regclass('public.bc_access_tokens') IS NOT NULL THEN
    BEGIN
      SELECT bombeiro_id::text, mes_referencia INTO v_bombeiro_id, v_mes
        FROM public.bc_access_tokens
       WHERE token = p_token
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

  IF v_ciclo.status <> 'aberto' OR now() > v_ciclo.data_encerramento THEN
    RAISE EXCEPTION 'O prazo foi encerrado. Não é mais possível registrar ou alterar intenções para este mês.';
  END IF;

  DELETE FROM public.bc_intencoes
   WHERE bombeiro_id::text = v_p.id::text
     AND mes_referencia = v_mes
     AND organization_id = v_org;

  IF p_intencoes IS NULL OR jsonb_typeof(p_intencoes) <> 'array' OR jsonb_array_length(p_intencoes) = 0 THEN
    RETURN jsonb_build_object('ok', true, 'quantidade', 0);
  END IF;

  FOR v_item IN
    SELECT x.dia::date AS dia, x.horario_inicio::text AS horario_inicio, x.horario_fim::text AS horario_fim
    FROM jsonb_to_recordset(p_intencoes) AS x(dia text, horario_inicio text, horario_fim text)
  LOOP
    v_ini_min := (extract(hour FROM v_item.horario_inicio::time)::int * 60
                + extract(minute FROM v_item.horario_inicio::time)::int);
    v_fim_min := (extract(hour FROM v_item.horario_fim::time)::int * 60
                + extract(minute FROM v_item.horario_fim::time)::int);
    IF v_fim_min <= v_ini_min THEN v_fim_min := v_fim_min + 1440; END IF;
    v_horas := (v_fim_min - v_ini_min) / 60.0;
    IF abs(v_horas - 12) > 0.01 AND abs(v_horas - 24) > 0.01 THEN
      RAISE EXCEPTION 'Dia %: O serviço deve ter duração de exatamente 12 horas ou 24 horas. Ajuste os horários e tente novamente.', v_item.dia;
    END IF;

    INSERT INTO public.bc_intencoes
      (bombeiro_id, ciclo_id, mes_referencia, dia, horario_inicio, horario_fim, total_horas, status, token_acesso, organization_id)
    VALUES
      (v_p.id::text, v_ciclo.id, v_mes, v_item.dia, v_item.horario_inicio, v_item.horario_fim, v_horas, 'pendente', p_token, v_org);
    v_qtd := v_qtd + 1;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'quantidade', v_qtd);
END;
$function$;

-- ---------- Grants ----------
REVOKE EXECUTE ON FUNCTION public.get_public_bc_ciclo_data(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_bc_ciclo_data(text) TO anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.validar_bombeiro_bc(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validar_bombeiro_bc(text, text, text) TO anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.salvar_intencoes_bc_coletivo(text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.salvar_intencoes_bc_coletivo(text, text, text, jsonb) TO anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.get_bc_dados_por_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_bc_dados_por_token(text) TO anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.salvar_intencoes_bc_token(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.salvar_intencoes_bc_token(text, jsonb) TO anon, authenticated;
