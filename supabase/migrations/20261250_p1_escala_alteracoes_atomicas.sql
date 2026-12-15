-- Onda 2B (F6-03): alterações de escala em operação única no banco.
-- Hoje scaleAdjustmentService faz em passos (lê escala, atualiza, grava
-- histórico): falha no meio deixa escala trocada sem registro (ou com
-- reversão manual no cliente, que também pode falhar). Agora cada operação
-- (exceção manual, troca mútua, troca individual, transferência de
-- guarnição, desligamento e reversão) roda numa RPC transacional:
-- guard interno (org ativa + pessoal editor/manager/super), lock nas linhas
-- de escala do dia, limite de 2 trocas/mês conferido na mesma transação e
-- histórico gravado junto — tudo ou nada. Mensagens de erro preservadas.
-- Helpers (contar_trocas/código de guarnição/guard) sem EXECUTE p/ clientes:
-- só as 6 RPCs principais têm GRANT authenticated.
-- Rollback: DROP das 6 funções principais e dos 3 helpers; o frontend volta
-- ao fluxo passo-a-passo pelo commit anterior (sem perda de dados).

CREATE OR REPLACE FUNCTION public.escala_org_editor()
RETURNS uuid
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
    RAISE EXCEPTION 'Permissão negada para alterar a escala' USING ERRCODE = '42501';
  END IF;
  RETURN v_org;
END;
$$;

CREATE OR REPLACE FUNCTION public.contar_trocas_militar(p_org uuid, p_militar bigint, p_mes text)
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(*)::integer
  FROM public.escala_alteracoes ea
  WHERE ea.organization_id = p_org
    AND ea.tipo_alteracao IN ('troca_militares', 'troca_individual')
    AND (ea.militar_a_id = p_militar OR ea.militar_b_id = p_militar)
    AND (to_char(ea.dia_original_a, 'YYYY-MM') = p_mes
      OR to_char(ea.dia_original_b, 'YYYY-MM') = p_mes
      OR to_char(ea.data_vigencia, 'YYYY-MM') = p_mes
      OR to_char(ea.criado_em, 'YYYY-MM') = p_mes);
$$;

CREATE OR REPLACE FUNCTION public.codigo_guarniicao(p_nome text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_norm text := upper(btrim(COALESCE(p_nome, '')));
  v_ultima text;
BEGIN
  IF v_norm LIKE '%ALPHA%' OR v_norm LIKE '%AZUL%' THEN RETURN 'A'; END IF;
  IF v_norm LIKE '%BRAVO%' OR v_norm LIKE '%VERMELH%' THEN RETURN 'B'; END IF;
  IF v_norm LIKE '%CHARLIE%' OR v_norm LIKE '%AMAREL%' THEN RETURN 'C'; END IF;
  IF v_norm LIKE '%DELTA%' OR v_norm LIKE '%BRANC%' THEN RETURN 'D'; END IF;
  v_ultima := (string_to_array(v_norm, ' '))[
    array_length(string_to_array(v_norm, ' '), 1)];
  IF v_ultima IN ('A', 'B', 'C', 'D') THEN RETURN v_ultima; END IF;
  IF right(v_norm, 1) IN ('A', 'B', 'C', 'D') THEN RETURN right(v_norm, 1); END IF;
  RETURN 'A';
END;
$$;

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
  VALUES (
    v_org,
    (p_payload->>'personnel_id')::bigint,
    (p_payload->>'date')::date,
    p_payload->>'type',
    p_payload->>'reason',
    p_payload->>'performed_by'
  )
  RETURNING * INTO v_exc;

  SELECT * INTO v_esc
  FROM public.escalas
  WHERE organization_id = v_org AND data = v_exc.date
  ORDER BY (equipe = '') DESC, created_at ASC
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    v_mils := COALESCE(v_esc.militares, '{}'::integer[]);
    IF v_exc.type = 'ADD' THEN
      IF NOT (v_mils @> ARRAY[v_exc.personnel_id::integer]) THEN
        v_mils := v_mils || v_exc.personnel_id::integer;
      END IF;
    ELSIF v_exc.type = 'REMOVE' THEN
      v_mils := array_remove(v_mils, v_exc.personnel_id::integer);
    END IF;

    UPDATE public.escalas
    SET militares = v_mils,
        manual_override = true,
        override_reason = v_exc.reason,
        updated_at = now()
    WHERE id = v_esc.id;
  END IF;

  INSERT INTO public.scale_audit_log (organization_id, action_type, scale_date, personnel_id, personnel_name, reason, performed_by)
  VALUES (
    v_org,
    CASE WHEN v_exc.type = 'ADD' THEN 'Adição Manual' ELSE 'Remoção Manual' END,
    v_exc.date,
    v_exc.personnel_id,
    COALESCE(p_payload->'audit'->>'personnel_name', 'Militar'),
    v_exc.reason,
    v_exc.performed_by
  );

  RETURN to_jsonb(v_exc);
END;
$$;

CREATE OR REPLACE FUNCTION public.registrar_troca_mutua_escala(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
  v_esc_a public.escalas%ROWTYPE;
  v_esc_b public.escalas%ROWTYPE;
  v_rotulo text;
BEGIN
  IF v_total_a >= 2 THEN
    RAISE EXCEPTION 'Limite atingido: O 1º militar já atingiu o limite máximo de 2 trocas no mês %s.', v_mes_a;
  END IF;
  IF v_total_b >= 2 THEN
    RAISE EXCEPTION 'Limite atingido: O 2º militar já atingiu o limite máximo de 2 trocas no mês %s.', v_mes_b;
  END IF;

  SELECT * INTO v_esc_a FROM public.escalas
  WHERE organization_id = v_org AND data = v_dia_a
  ORDER BY (equipe = '') DESC, created_at ASC LIMIT 1 FOR UPDATE;
  SELECT * INTO v_esc_b FROM public.escalas
  WHERE organization_id = v_org AND data = v_dia_b
  ORDER BY (equipe = '') DESC, created_at ASC LIMIT 1 FOR UPDATE;

  IF v_esc_a.id IS NULL THEN
    RAISE EXCEPTION 'Escala não publicada para %s. Troca abortada.', v_dia_a;
  END IF;
  IF v_esc_b.id IS NULL THEN
    RAISE EXCEPTION 'Escala não publicada para %s. Troca abortada.', v_dia_b;
  END IF;

  UPDATE public.escalas
  SET militares = array_replace(COALESCE(v_esc_a.militares, '{}'::integer[]), v_a::integer, v_b::integer),
      updated_at = now()
  WHERE id = v_esc_a.id;

  UPDATE public.escalas
  SET militares = array_replace(COALESCE(v_esc_b.militares, '{}'::integer[]), v_b::integer, v_a::integer),
      updated_at = now()
  WHERE id = v_esc_b.id;

  v_rotulo := format('[Troca %sª (Militar 1) / %sª (Militar 2) de 2 no mês] ', v_total_a + 1, v_total_b + 1);

  INSERT INTO public.escala_alteracoes (
    organization_id, tipo_alteracao, militar_a_id, militar_b_id,
    dia_original_a, dia_original_b, detalhes, criado_por, criado_em
  ) VALUES (
    v_org, 'troca_militares', v_a, v_b, v_dia_a, v_dia_b,
    CASE WHEN v_detalhes IS NOT NULL AND v_detalhes <> ''
      THEN v_rotulo || v_detalhes
      ELSE v_rotulo || format('Troca mútua de serviço: Militar #%s (Dia %s) por Militar #%s (Dia %s)', v_a, v_dia_a, v_b, v_dia_b)
    END,
    v_usuario, now()
  );

  RETURN jsonb_build_object('num_troca_a', v_total_a + 1, 'num_troca_b', v_total_b + 1);
END;
$$;

CREATE OR REPLACE FUNCTION public.registrar_troca_individual_escala(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
  v_esc public.escalas%ROWTYPE;
  v_mils integer[];
  v_rotulo text;
BEGIN
  IF v_total >= 2 THEN
    RAISE EXCEPTION 'Limite atingido: O militar já atingiu o limite máximo de 2 trocas no mês %s.', v_mes;
  END IF;
  IF v_substituto IS NOT NULL
     AND public.contar_trocas_militar(v_org, v_substituto, v_mes) >= 2 THEN
    RAISE EXCEPTION 'Limite atingido: O militar substituído (#%s) já atingiu o limite de 2 trocas no mês %s.', v_substituto, v_mes;
  END IF;

  IF v_saida IS NOT NULL THEN
    SELECT * INTO v_esc FROM public.escalas
    WHERE organization_id = v_org AND data = v_saida
    ORDER BY (equipe = '') DESC, created_at ASC LIMIT 1 FOR UPDATE;
    IF v_esc.id IS NULL THEN
      RAISE EXCEPTION 'Escala não publicada para o dia de saída %s. Troca abortada.', v_saida;
    END IF;
    UPDATE public.escalas
    SET militares = array_remove(COALESCE(v_esc.militares, '{}'::integer[]), v_militar::integer),
        updated_at = now()
    WHERE id = v_esc.id;
  END IF;

  IF v_entrada IS NOT NULL THEN
    SELECT * INTO v_esc FROM public.escalas
    WHERE organization_id = v_org AND data = v_entrada
    ORDER BY (equipe = '') DESC, created_at ASC LIMIT 1 FOR UPDATE;
    IF v_esc.id IS NULL THEN
      RAISE EXCEPTION 'Escala não publicada para o dia de entrada %s. Troca abortada.', v_entrada;
    END IF;
    v_mils := COALESCE(v_esc.militares, '{}'::integer[]);
    IF v_substituto IS NOT NULL THEN
      v_mils := array_replace(v_mils, v_substituto::integer, v_militar::integer);
    ELSIF NOT (v_mils @> ARRAY[v_militar::integer]) THEN
      v_mils := v_mils || v_militar::integer;
    END IF;
    UPDATE public.escalas
    SET militares = v_mils, updated_at = now()
    WHERE id = v_esc.id;
  END IF;

  v_rotulo := format('[Troca %sª de 2 no mês] ', v_total + 1);

  INSERT INTO public.escala_alteracoes (
    organization_id, tipo_alteracao, militar_a_id, militar_b_id,
    dia_original_a, dia_original_b, detalhes, criado_por, criado_em
  ) VALUES (
    v_org, 'troca_individual', v_militar, v_substituto, v_saida, v_entrada,
    CASE WHEN v_detalhes IS NOT NULL AND v_detalhes <> ''
      THEN v_rotulo || v_detalhes
      ELSE v_rotulo || format('Troca individual: Militar #%s saiu do dia %s e entrou no dia %s', v_militar, v_saida, v_entrada)
    END,
    v_usuario, now()
  );

  RETURN jsonb_build_object('num_troca', v_total + 1);
END;
$$;

CREATE OR REPLACE FUNCTION public.registrar_transferencia_guarnicao_escala(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org uuid := public.escala_org_editor();
  v_militar bigint := (p_payload->>'militar_id')::bigint;
  v_origem uuid := NULLIF(p_payload->>'guarnicao_origem_id', '')::uuid;
  v_destino uuid := (p_payload->>'guarnicao_destino_id')::uuid;
  v_vigencia date := (p_payload->>'data_vigencia')::date;
  v_usuario text := p_payload->>'usuario';
  v_detalhes text := p_payload->>'detalhes';
  v_nome_destino text;
  v_codigo text;
  v_esc public.escalas%ROWTYPE;
  v_mils integer[];
  v_alterado boolean;
BEGIN
  IF v_origem IS NOT NULL THEN
    DELETE FROM public.guarnicao_membros
    WHERE organization_id = v_org AND militar_id = v_militar AND guarnicao_id = v_origem;
  ELSE
    DELETE FROM public.guarnicao_membros
    WHERE organization_id = v_org AND militar_id = v_militar;
  END IF;

  INSERT INTO public.guarnicao_membros (organization_id, guarnicao_id, militar_id, created_at, updated_at)
  VALUES (v_org, v_destino, v_militar, now(), now());

  SELECT nome INTO v_nome_destino FROM public.guarnicoes
  WHERE id = v_destino AND organization_id = v_org;
  v_nome_destino := COALESCE(v_nome_destino, v_destino::text);
  v_codigo := public.codigo_guarniicao(v_nome_destino);

  FOR v_esc IN
    SELECT * FROM public.escalas
    WHERE organization_id = v_org AND data >= v_vigencia
    ORDER BY data
    FOR UPDATE
  LOOP
    v_mils := COALESCE(v_esc.militares, '{}'::integer[]);
    v_alterado := false;
    IF public.codigo_guarniicao(COALESCE(v_esc.turma, v_esc.equipe, '')) = v_codigo THEN
      IF NOT (v_mils @> ARRAY[v_militar::integer]) THEN
        v_mils := v_mils || v_militar::integer;
        v_alterado := true;
      END IF;
    ELSE
      IF v_mils @> ARRAY[v_militar::integer] THEN
        v_mils := array_remove(v_mils, v_militar::integer);
        v_alterado := true;
      END IF;
    END IF;

    IF v_alterado THEN
      UPDATE public.escalas
      SET militares = v_mils,
          manual_override = true,
          override_reason = format('Transferência para Guarnição %s a partir de %s', v_codigo, v_vigencia),
          updated_at = now()
      WHERE id = v_esc.id;
    END IF;
  END LOOP;

  INSERT INTO public.escala_alteracoes (
    organization_id, tipo_alteracao, militar_a_id, guarnicao_origem_id, guarnicao_destino_id,
    data_vigencia, detalhes, criado_por, criado_em
  ) VALUES (
    v_org, 'transferencia_guarnicao', v_militar, v_origem, v_destino, v_vigencia,
    COALESCE(NULLIF(v_detalhes, ''), format('Transferência de guarnição do Militar #%s para Guarnição %s a partir de %s', v_militar, v_nome_destino, v_vigencia)),
    v_usuario, now()
  );

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.registrar_desligamento_escala(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org uuid := public.escala_org_editor();
  v_militar bigint := (p_payload->>'militar_id')::bigint;
  v_corte date := (p_payload->>'data_corte')::date;
  v_motivo text := p_payload->>'motivo';
  v_status text := COALESCE(NULLIF(p_payload->>'novo_status', ''), 'Cedido');
  v_usuario text := p_payload->>'usuario';
  v_removidas integer := 0;
  v_ferias integer := 0;
  v_esc public.escalas%ROWTYPE;
  v_vac public.personnel_vacations%ROWTYPE;
  v_nova_fim date;
BEGIN
  DELETE FROM public.guarnicao_membros
  WHERE organization_id = v_org AND militar_id = v_militar;

  UPDATE public.personnel
  SET status = v_status
  WHERE organization_id = v_org AND id = v_militar;

  FOR v_esc IN
    SELECT * FROM public.escalas
    WHERE organization_id = v_org AND data >= v_corte
    ORDER BY data
    FOR UPDATE
  LOOP
    IF COALESCE(v_esc.militares, '{}'::integer[]) @> ARRAY[v_militar::integer] THEN
      UPDATE public.escalas
      SET militares = array_remove(v_esc.militares, v_militar::integer),
          manual_override = true,
          override_reason = format('Desligamento/Transferência a partir de %s: %s', v_corte, v_motivo),
          updated_at = now()
      WHERE id = v_esc.id;
      v_removidas := v_removidas + 1;
    END IF;
  END LOOP;

  FOR v_vac IN
    SELECT * FROM public.personnel_vacations
    WHERE organization_id = v_org AND personnel_id = v_militar AND end_date >= v_corte
    ORDER BY start_date
    FOR UPDATE
  LOOP
    IF v_vac.start_date >= v_corte THEN
      UPDATE public.personnel_vacations
      SET status = 'cancelado',
          notes = COALESCE(v_vac.notes || ' | ', '') || format('Cancelado por transferência/desligamento em %s: %s', v_corte, v_motivo)
      WHERE id = v_vac.id;
      v_ferias := v_ferias + 1;
    ELSIF v_vac.start_date < v_corte AND v_vac.end_date >= v_corte THEN
      v_nova_fim := v_corte - 1;
      UPDATE public.personnel_vacations
      SET end_date = v_nova_fim,
          day_count = GREATEST(0, (v_nova_fim - v_vac.start_date) + 1),
          notes = COALESCE(v_vac.notes || ' | ', '') || format('Encurtado até %s devido a transferência em %s', v_nova_fim, v_corte)
      WHERE id = v_vac.id;
      v_ferias := v_ferias + 1;
    END IF;
  END LOOP;

  INSERT INTO public.escala_alteracoes (
    organization_id, tipo_alteracao, militar_a_id, data_vigencia, detalhes, criado_por, criado_em
  ) VALUES (
    v_org, 'desligamento_transferencia', v_militar, v_corte,
    format('Desligamento definitivo da escala a partir de %s. Motivo: %s. Novo status: %s.', v_corte, v_motivo, v_status),
    v_usuario, now()
  );

  RETURN jsonb_build_object(
    'total_escalas_removidas', v_removidas,
    'total_ferias_canceladas', v_ferias
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.reverter_alteracao_escala(
  p_alteracao_id uuid,
  p_motivo text,
  p_usuario text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org uuid := public.escala_org_editor();
  v_alt public.escala_alteracoes%ROWTYPE;
  v_esc public.escalas%ROWTYPE;
  v_mils integer[];
BEGIN
  SELECT * INTO v_alt FROM public.escala_alteracoes
  WHERE id = p_alteracao_id AND organization_id = v_org
  FOR UPDATE;
  IF v_alt.id IS NULL THEN
    RAISE EXCEPTION 'Alteração de escala não encontrada para reversão.';
  END IF;

  IF v_alt.tipo_alteracao = 'troca_militares' THEN
    IF v_alt.dia_original_a IS NOT NULL AND v_alt.dia_original_b IS NOT NULL
       AND v_alt.militar_a_id IS NOT NULL AND v_alt.militar_b_id IS NOT NULL THEN
      SELECT * INTO v_esc FROM public.escalas
      WHERE organization_id = v_org AND data = v_alt.dia_original_a
      ORDER BY (equipe = '') DESC, created_at ASC LIMIT 1 FOR UPDATE;
      IF v_esc.id IS NOT NULL THEN
        v_mils := array_replace(COALESCE(v_esc.militares, '{}'::integer[]), v_alt.militar_b_id::integer, v_alt.militar_a_id::integer);
        IF NOT (v_mils @> ARRAY[v_alt.militar_a_id::integer]) THEN
          v_mils := v_mils || v_alt.militar_a_id::integer;
        END IF;
        v_mils := array_remove(v_mils, v_alt.militar_b_id::integer);
        UPDATE public.escalas SET militares = v_mils, updated_at = now() WHERE id = v_esc.id;
      END IF;

      SELECT * INTO v_esc FROM public.escalas
      WHERE organization_id = v_org AND data = v_alt.dia_original_b
      ORDER BY (equipe = '') DESC, created_at ASC LIMIT 1 FOR UPDATE;
      IF v_esc.id IS NOT NULL THEN
        v_mils := array_replace(COALESCE(v_esc.militares, '{}'::integer[]), v_alt.militar_a_id::integer, v_alt.militar_b_id::integer);
        IF NOT (v_mils @> ARRAY[v_alt.militar_b_id::integer]) THEN
          v_mils := v_mils || v_alt.militar_b_id::integer;
        END IF;
        v_mils := array_remove(v_mils, v_alt.militar_a_id::integer);
        UPDATE public.escalas SET militares = v_mils, updated_at = now() WHERE id = v_esc.id;
      END IF;
    END IF;
  ELSIF v_alt.tipo_alteracao = 'troca_individual' THEN
    IF v_alt.dia_original_a IS NOT NULL AND v_alt.militar_a_id IS NOT NULL THEN
      SELECT * INTO v_esc FROM public.escalas
      WHERE organization_id = v_org AND data = v_alt.dia_original_a
      ORDER BY (equipe = '') DESC, created_at ASC LIMIT 1 FOR UPDATE;
      IF v_esc.id IS NOT NULL THEN
        v_mils := COALESCE(v_esc.militares, '{}'::integer[]);
        IF NOT (v_mils @> ARRAY[v_alt.militar_a_id::integer]) THEN
          v_mils := v_mils || v_alt.militar_a_id::integer;
        END IF;
        UPDATE public.escalas SET militares = v_mils, updated_at = now() WHERE id = v_esc.id;
      END IF;
    END IF;

    IF v_alt.dia_original_b IS NOT NULL AND v_alt.militar_a_id IS NOT NULL THEN
      SELECT * INTO v_esc FROM public.escalas
      WHERE organization_id = v_org AND data = v_alt.dia_original_b
      ORDER BY (equipe = '') DESC, created_at ASC LIMIT 1 FOR UPDATE;
      IF v_esc.id IS NOT NULL THEN
        v_mils := array_remove(COALESCE(v_esc.militares, '{}'::integer[]), v_alt.militar_a_id::integer);
        IF v_alt.militar_b_id IS NOT NULL AND NOT (v_mils @> ARRAY[v_alt.militar_b_id::integer]) THEN
          v_mils := v_mils || v_alt.militar_b_id::integer;
        END IF;
        UPDATE public.escalas SET militares = v_mils, updated_at = now() WHERE id = v_esc.id;
      END IF;
    END IF;
  ELSE
    RAISE EXCEPTION 'Reversão automática não suportada para o tipo "%s". O registro foi preservado para tratamento manual.', v_alt.tipo_alteracao;
  END IF;

  DELETE FROM public.escala_alteracoes WHERE id = v_alt.id;

  INSERT INTO public.scale_audit_log (organization_id, action_type, scale_date, personnel_id, personnel_name, reason, performed_by)
  VALUES (
    v_org,
    'Estorno de Troca',
    COALESCE(v_alt.dia_original_a, v_alt.data_vigencia, CURRENT_DATE),
    COALESCE(v_alt.militar_a_id, 0),
    format('Reversão #%s', v_alt.id),
    format('Reversão efetuada por %s: %s. Dados originais: %s', p_usuario, p_motivo, v_alt.detalhes),
    p_usuario
  );

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.escala_org_editor() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.contar_trocas_militar(uuid, bigint, text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.codigo_guarniicao(text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.adicionar_excecao_escala(jsonb) FROM public, anon;
REVOKE ALL ON FUNCTION public.registrar_troca_mutua_escala(jsonb) FROM public, anon;
REVOKE ALL ON FUNCTION public.registrar_troca_individual_escala(jsonb) FROM public, anon;
REVOKE ALL ON FUNCTION public.registrar_transferencia_guarnicao_escala(jsonb) FROM public, anon;
REVOKE ALL ON FUNCTION public.registrar_desligamento_escala(jsonb) FROM public, anon;
REVOKE ALL ON FUNCTION public.reverter_alteracao_escala(uuid, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.adicionar_excecao_escala(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_troca_mutua_escala(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_troca_individual_escala(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_transferencia_guarnicao_escala(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_desligamento_escala(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reverter_alteracao_escala(uuid, text, text) TO authenticated;
