-- P1: alerta de falha de cron no resumo matinal (F7-06 residuo)
-- cron_falhas_24h lista as tarefas agendadas (pg_cron) que falharam nas ultimas
-- 24h; a Edge daily-risk-digest inclui o aviso na mensagem ao comandante.
-- SECURITY DEFINER (le cron.job_run_details) com EXECUTE so para service_role.
-- Sem pg_cron no ambiente, retorna [] (nunca quebra o digest).
-- Rollback: DROP FUNCTION public.cron_falhas_24h();

CREATE OR REPLACE FUNCTION public.cron_falhas_24h()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, cron, pg_temp
AS $function$
DECLARE
    v_result jsonb;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = 'cron') THEN
        RETURN '[]'::jsonb;
    END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'job', j.jobname,
        'inicio', r.start_time,
        'erro', left(COALESCE(r.return_message, ''), 200)
    ) ORDER BY r.start_time DESC), '[]'::jsonb)
      INTO v_result
      FROM cron.job_run_details r
      LEFT JOIN cron.job j ON j.jobid = r.jobid
     WHERE r.status = 'failed'
       AND r.start_time >= now() - interval '24 hours';

    RETURN v_result;
EXCEPTION WHEN OTHERS THEN
    RETURN '[]'::jsonb;
END;
$function$;

REVOKE ALL ON FUNCTION public.cron_falhas_24h() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cron_falhas_24h() TO service_role;

NOTIFY pgrst, 'reload schema';
