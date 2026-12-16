-- Corrige erro: column "horario_inicio" is of type time without time zone but expression is of type text
-- ao salvar intenções de serviço pelo link público do Bombeiro Comunitário (/bc-intencao).

CREATE OR REPLACE FUNCTION public.salvar_intencoes_bc_token(p_token text, p_intencoes jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 VOLATILE SECURITY DEFINER
SET search_path = public, extensions, pg_temp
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
      (v_p.id::text, v_ciclo.id, v_mes, v_item.dia, v_item.horario_inicio::time, v_item.horario_fim::time, v_horas, 'pendente', p_token, v_org);
    v_qtd := v_qtd + 1;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'quantidade', v_qtd);
END;
$function$;

CREATE OR REPLACE FUNCTION public.salvar_intencoes_bc_coletivo(p_bombeiro_id text, p_cpf text, p_mes text, p_intencoes jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 VOLATILE SECURITY DEFINER
SET search_path = public, extensions, pg_temp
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
      (v_p.id::text, v_ciclo.id, p_mes, v_item.dia, v_item.horario_inicio::time, v_item.horario_fim::time, v_horas, 'pendente', NULL, v_org);
    v_qtd := v_qtd + 1;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'quantidade', v_qtd);
END;
$function$;
