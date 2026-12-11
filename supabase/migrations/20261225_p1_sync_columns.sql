-- P1: colunas de controle do syncScheduler (claim/backoff/teto de tentativas)
-- Tabelas de SYNC_TABLES em src/services/syncScheduler.ts.
-- Sem estas colunas o scheduler degrada p/ o modo legado (sync_status/sync_error) via isSchemaError.
-- Rollback: as colunas são aditivas; DROP POLICY não se aplica. Para reverter: ALTER TABLE ... DROP COLUMN.

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['personnel','personnel_vacations','disciplinary_records','b1_courses','fleet','training_schedule'] LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS sync_attempts integer NOT NULL DEFAULT 0', t);
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS sync_next_retry_at timestamptz', t);
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS sync_claimed_at timestamptz', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I (sync_status, sync_next_retry_at) WHERE sync_status IN (''pending'',''failed'')',
                   'idx_' || t || '_sync_due', t);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
