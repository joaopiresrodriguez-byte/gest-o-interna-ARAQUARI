-- P1: crons pg_cron enviam x-internal-secret (lido de internal_secrets)
-- Pré-requisito: 20261230 (tabela public.internal_secrets).
-- Sem o header, os jobs dependem do anon em dual-mode e quebrariam em
-- EDGE_AUTH_MODE=enforce. O Authorization (anon) é mantido por compatibilidade.
-- Idempotente: jobs que já contêm x-internal-secret são ignorados.
-- Rollback: recriar os comandos sem o par 'x-internal-secret' (ver cron.job).

DO $$
DECLARE
  j record;
  v_new text;
BEGIN
  FOR j IN SELECT jobid, command FROM cron.job
           WHERE command ILIKE '%net.http_post%'
             AND command NOT ILIKE '%x-internal-secret%'
  LOOP
    v_new := regexp_replace(
      j.command,
      '(''Authorization'',\s*''Bearer [^'']+'')(\s*\))',
      '\1, ''x-internal-secret'', (SELECT value FROM public.internal_secrets WHERE name = ''internal_cron_secret'')\2'
    );
    IF v_new <> j.command AND v_new ILIKE '%x-internal-secret%' THEN
      PERFORM cron.alter_job(j.jobid, command := v_new);
    END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
