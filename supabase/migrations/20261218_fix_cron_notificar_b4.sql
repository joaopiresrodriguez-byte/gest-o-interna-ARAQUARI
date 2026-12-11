-- ============================================================
-- PR-08 (janela): corrigir cron notificar-b4-diario
-- Data: 2026-12-11
-- Contexto: o job montava o header JSON concatenando
-- current_setting('app.settings.service_role_key', true), GUC
-- inexistente em producao -> NULL -> "invalid input syntax for
-- type json" em TODA execucao diaria (cron.job_run_details:
-- failed desde o agendamento). A Edge Function notificar-b4
-- ignora o caller (usa o SERVICE_ROLE interno) e o gateway so
-- exige um JWT valido (verify_jwt) — chave anon basta, igual
-- ao cron BC dia15 da migration 20261216.
-- Padrao: se app.settings.* estiverem configurados (SQL Editor
-- como postgres), agenda com eles; senao apenas NOTICE e nao
-- toca no job (em prod o job foi recriado com URL+anon literais
-- via Management API, que nao tem permissao p/ ALTER DATABASE
-- SET app.settings.*).
-- Rollback: SELECT cron.schedule('notificar-b4-diario','0 15 * * *', $$...$$);
-- com o comando anterior (ver cron.job_run_details/historico).
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('cron.job') IS NULL THEN
    RAISE NOTICE 'pg_cron/pg_net indisponivel — job notificar-b4-diario nao reagendado.';
    RETURN;
  END IF;

  IF to_regclass('cron.job') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'notificar-b4-diario') THEN
    RAISE NOTICE 'job notificar-b4-diario nao existe — nada a corrigir.';
    RETURN;
  END IF;

  IF coalesce(current_setting('app.settings.supabase_url', true), '') = ''
     OR coalesce(current_setting('app.settings.service_role_key', true), '') = '' THEN
    RAISE NOTICE 'app.settings.* nao configurados — job mantido como esta (em prod: recriado com anon literal via API). Configure as GUCs via SQL Editor e reaplique para o caminho generico.';
    RETURN;
  END IF;

  PERFORM cron.unschedule(jobid)
     FROM cron.job
    WHERE jobname = 'notificar-b4-diario';

  PERFORM cron.schedule(
    'notificar-b4-diario',
    '0 15 * * *',
    $cmd$
    SELECT net.http_post(
        url     := current_setting('app.settings.supabase_url') || '/functions/v1/notificar-b4',
        headers := jsonb_build_object(
            'Content-Type',  'application/json',
            'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key')
        ),
        body    := '{}'::jsonb
    ) AS request_id;
    $cmd$
  );
END $$;

NOTIFY pgrst, 'reload schema';
