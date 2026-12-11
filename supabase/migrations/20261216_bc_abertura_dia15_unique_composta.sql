-- ============================================================
-- PR-08: abertura automatica BC no dia 15 + UNIQUE composta em bc_ciclos
-- Data: 2026-12-11
-- Contexto (relato prod 2026-12-11):
--   - Link coletivo /bc-intencao?mes=2027-01 e /solicitar-apoio OK.
--   - Botao "Abrir Escolha (5 Dias)" falhava com:
--     "there is no unique or exclusion constraint matching the
--      ON CONFLICT specification"
--     Causa: frontend/Edge faziam upsert onConflict='mes_referencia',
--     mas a UNIQUE vigente e a composta (organization_id,
--     mes_referencia) da migration 20261208. O frontend PR-08 e a
--     Edge Function nao dependem mais de ON CONFLICT (select +
--     insert/update); esta migration garante a constraint no banco
--     (a RPC publica 20261213 usa ON CONFLICT na composta).
--   - Pedido do gestor: abertura AUTOMATICA do ciclo no dia 15
--     (antes dia 20). Janela mantida ate dia 25 23:59:59 e motor
--     no dia 26 (jobs bc-encerramento/motor dia26 intactos).
--
-- PRE-REQUISITOS na janela (nesta ordem):
--   1) Migrations 20261209..20261215 aplicadas (se pendentes).
--   2) Frontend PR-08 publicado (push main + deploy Vercel ok).
--   3) Edge Function processar-ciclo-bc redeployada (aceita
--      abrir_ciclo_dia15 e o alias legado abrir_ciclo_dia20).
--   4) Para o pg_cron disparar de fato: extensoes pg_cron e pg_net
--      habilitadas e app.settings.supabase_url /
--      app.settings.service_role_key configurados no banco
--      (Database > Extensions / ALTER DATABASE ... SET).
--      Sem isso o bloco de cron apenas emite NOTICE e pula —
--      a abertura lazy da RPC get_public_bc_ciclo_data (dia 15)
--      continua garantindo o link coletivo no primeiro acesso.
--   5) Smoke: clicar "Abrir Escolha (5 Dias)" no painel (sem o
--      erro ON CONFLICT), abrir /bc-intencao?mes=<proximo> e
--      confirmar prazo dia 25; simular cron via acao
--      abrir_ciclo_dia15 num mes de teste no staging.
--
-- Rollback: recriar job dia20 (20261020) e restaurar a RPC de
-- 20261213; o frontend/Edge PR-08 funcionam com ou sem a
-- constraint composta.
-- ============================================================

-- ---------- 1. UNIQUE composta (organization_id, mes_referencia) ----------
DO $$
DECLARE
  v_tem_composta boolean;
  v_dup record;
  v_keeper uuid;
  v_tabela text;
BEGIN
  IF to_regclass('public.bc_ciclos') IS NULL THEN
    RAISE NOTICE 'bc_ciclos nao existe — pulando constraint.';
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM pg_constraint c
      JOIN pg_attribute a1 ON a1.attrelid = c.conrelid AND a1.attnum = c.conkey[1]
      JOIN pg_attribute a2 ON a2.attrelid = c.conrelid AND a2.attnum = c.conkey[2]
     WHERE c.conrelid = 'public.bc_ciclos'::regclass
       AND c.contype = 'u'
       AND array_length(c.conkey, 1) = 2
       AND a1.attname = 'organization_id'
       AND a2.attname = 'mes_referencia'
  ) INTO v_tem_composta;

  IF NOT v_tem_composta THEN
    -- Dedupe previo: mantem o ciclo mais antigo por (org, mes),
    -- repointa dependentes p/ o keeper antes de deletar duplicados
    -- (FKs sao ON DELETE CASCADE — deletar sem repointar apagaria
    -- intencoes/selecionados/tokens).
    FOR v_dup IN
      SELECT organization_id, mes_referencia
        FROM public.bc_ciclos
       GROUP BY organization_id, mes_referencia
      HAVING count(*) > 1
    LOOP
      SELECT id INTO v_keeper
        FROM public.bc_ciclos
       WHERE organization_id IS NOT DISTINCT FROM v_dup.organization_id
         AND mes_referencia = v_dup.mes_referencia
       ORDER BY criado_em NULLS LAST, id
       LIMIT 1;

      FOREACH v_tabela IN ARRAY ARRAY['bc_intencoes', 'bc_selecionados', 'bc_access_tokens']
      LOOP
        IF to_regclass('public.' || v_tabela) IS NOT NULL THEN
          EXECUTE format(
            'UPDATE public.%I SET ciclo_id = $1 WHERE ciclo_id IN '
            || '(SELECT id FROM public.bc_ciclos '
            || ' WHERE organization_id IS NOT DISTINCT FROM $2 '
            || '   AND mes_referencia = $3 AND id <> $1)',
            v_tabela)
          USING v_keeper, v_dup.organization_id, v_dup.mes_referencia;
        END IF;
      END LOOP;

      DELETE FROM public.bc_ciclos
       WHERE organization_id IS NOT DISTINCT FROM v_dup.organization_id
         AND mes_referencia = v_dup.mes_referencia
         AND id <> v_keeper;
    END LOOP;

    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bc_ciclos_mes_referencia_key') THEN
      ALTER TABLE public.bc_ciclos DROP CONSTRAINT bc_ciclos_mes_referencia_key;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bc_ciclos_org_mes_referencia_key') THEN
      ALTER TABLE public.bc_ciclos
        ADD CONSTRAINT bc_ciclos_org_mes_referencia_key UNIQUE (organization_id, mes_referencia);
    END IF;
  END IF;
END $$;

-- ---------- 2. RPC publica: abertura automatica dia 15 (lazy) ----------
-- VOLATILE (nao STABLE como na 20261213): a funcao faz INSERT na
-- criacao lazy do ciclo e STABLE rejeita escrita
-- ("INSERT is not allowed in a non-volatile function").
CREATE OR REPLACE FUNCTION public.get_public_bc_ciclo_data(p_mes text)
 RETURNS jsonb
 LANGUAGE plpgsql
 VOLATILE SECURITY DEFINER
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

REVOKE EXECUTE ON FUNCTION public.get_public_bc_ciclo_data(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_bc_ciclo_data(text) TO anon, authenticated;

-- ---------- 3. pg_cron: abertura dia 15 (substitui o job dia 20) ----------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('cron.job') IS NULL THEN
    RAISE NOTICE 'pg_cron/pg_net indisponivel — job dia 15 nao agendado (abertura lazy via RPC segue ativa). Veja o cabecalho desta migration.';
    RETURN;
  END IF;

  IF coalesce(current_setting('app.settings.supabase_url', true), '') = ''
     OR coalesce(current_setting('app.settings.service_role_key', true), '') = '' THEN
    RAISE NOTICE 'app.settings.supabase_url/service_role_key nao configurados — job dia 15 nao agendado por esta migration (configure via SQL Editor como postgres e rode SELECT cron.schedule(...), ou agende com URL+chave anon literais). Abertura lazy via RPC segue ativa.';
    RETURN;
  END IF;

  PERFORM cron.unschedule(jobid)
     FROM cron.job
    WHERE jobname IN ('bc-abertura-ciclo-dia20', 'bc-abertura-ciclo-dia15');

  PERFORM cron.schedule(
    'bc-abertura-ciclo-dia15',
    '0 11 15 * *',
    $cmd$
    SELECT net.http_post(
        url     := current_setting('app.settings.supabase_url') || '/functions/v1/processar-ciclo-bc',
        headers := jsonb_build_object(
            'Content-Type',  'application/json',
            'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key')
        ),
        body    := '{"action":"abrir_ciclo_dia15"}'::jsonb
    ) AS request_id;
    $cmd$
  );
END $$;

NOTIFY pgrst, 'reload schema';
