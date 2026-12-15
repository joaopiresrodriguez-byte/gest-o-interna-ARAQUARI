-- Remove o envio mensal automático de links "Meu Plantão" (Z-API removida).
-- A Edge Function enviar-links-meu-plantao foi apagada do repositório; este
-- job só chamaria uma função inexistente. Idempotente.
SELECT cron.unschedule('meu-plantao-mensal-dia30')
WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'meu-plantao-mensal-dia30'
);
