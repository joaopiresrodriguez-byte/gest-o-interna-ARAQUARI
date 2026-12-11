-- P1: bc_access_tokens com expiração + hash SHA-256 (dual-mode)
-- Colunas novas; backfill de hash/expiry dos tokens existentes.
-- RPCs passam a aceitar token_hash OU token legado, e expiram por expires_at
-- (NULL = legado sem expiração, transicional). A Edge processar-ciclo-bc
-- grava hash+expiry nos tokens novos; o token em texto continua sendo
-- retornado no link (necessário p/ o fluxo), mas vazamentos da tabela
-- deixam de expor tokens utilizáveis após a migração p/ hash-only (onda futura:
-- dropar coluna token quando todas as RPCs/Edge forem hash-only).
-- Rollback: nenhuma coluna é destrutiva; reverter = reaplicar 20261213.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE public.bc_access_tokens ADD COLUMN IF NOT EXISTS token_hash TEXT;
ALTER TABLE public.bc_access_tokens ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

UPDATE public.bc_access_tokens
   SET token_hash = encode(digest(token, 'sha256'), 'hex')
 WHERE token_hash IS NULL;

-- Expiry legível: até 1 mês após o fim do mês da referência (ciclo seguinte)
UPDATE public.bc_access_tokens
   SET expires_at = ((mes_referencia || '-01')::date + INTERVAL '2 months')
 WHERE expires_at IS NULL
   AND mes_referencia ~ '^[0-9]{4}-[0-9]{2}$';

CREATE INDEX IF NOT EXISTS idx_bc_access_tokens_hash ON public.bc_access_tokens(token_hash);

-- ---------- Dados por token (hash/expiry dual-mode) ----------
CREATE OR REPLACE FUNCTION public.get_bc_dados_por_token(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
SET search_path = public, extensions, pg_temp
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

-- ---------- Salvar intenções (hash/expiry dual-mode) ----------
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
      (v_p.id::text, v_ciclo.id, v_mes, v_item.dia, v_item.horario_inicio, v_item.horario_fim, v_horas, 'pendente', p_token, v_org);
    v_qtd := v_qtd + 1;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'quantidade', v_qtd);
END;
$function$;

-- ---------- Grants ----------

-- Grants (mesmos de 20261213)
REVOKE EXECUTE ON FUNCTION public.get_bc_dados_por_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_bc_dados_por_token(text) TO anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.salvar_intencoes_bc_token(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.salvar_intencoes_bc_token(text, jsonb) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
