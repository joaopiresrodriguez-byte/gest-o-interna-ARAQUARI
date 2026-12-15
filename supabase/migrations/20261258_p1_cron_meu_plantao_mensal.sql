-- P1: envio mensal do link "Meu Plantao" por WhatsApp (Edge enviar-links-meu-plantao)
-- pg_cron dia 30 as 12:00 UTC (09:00 America/Sao_Paulo): POST na Edge com
-- Authorization anon (literal, mesmo padrao dos jobs existentes ja em
-- producao) + x-internal-secret lido de internal_secrets em execucao.
-- Fevereiro nao tem dia 30: nesses meses o job nao dispara (os links tem
-- 90 dias de validade; os envios retomam em 30/mar).
-- Idempotente: remove job homonimo antes de recriar.
-- Rollback: SELECT cron.unschedule(jobid) FROM cron.job
--           WHERE jobname = 'meu-plantao-mensal-dia30';

DO $$
BEGIN
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'meu-plantao-mensal-dia30';

  PERFORM cron.schedule(
    'meu-plantao-mensal-dia30',
    '0 12 30 * *',
    $cmd$
    SELECT net.http_post(
        url     := 'https://lsxsbvtacopsvhwbdkhx.supabase.co/functions/v1/enviar-links-meu-plantao',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxzeHNidnRhY29wc3Zod2Jka2h4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njk3OTI0MDQsImV4cCI6MjA4NTM2ODQwNH0.W9kcFPQkcbQmpWFWtQ_D_53lfUIA6TWeUcXuFEBVrF0',
            'x-internal-secret', (SELECT value FROM public.internal_secrets WHERE name = 'internal_cron_secret')
        ),
        body    := '{"action":"enviar_mensal"}'::jsonb
    ) AS request_id;
    $cmd$
  );
END $$;
