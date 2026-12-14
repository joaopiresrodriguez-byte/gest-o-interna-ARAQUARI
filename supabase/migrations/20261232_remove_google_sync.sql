-- Onda P0-Sync: remoção dos vínculos Google Sheets / Google Calendar (decisão registrada em AUDITORIA.md)
-- Ordem em produção (ver TUTORIAL_PRODUCAO_P0_P1.md):
--   0) Exportar planilhas/calendário uma vez como arquivo histórico.
--   1) Aplicar ESTA migration ANTES de undeployar as Edges sync-sheets/sync-calendar.
--   2) Se 20261224/20261225 ainda NÃO foram aplicadas, pulá-las (não criar o que vai morrer).
--   3) Deploy do frontend sem scheduler; 4) deletar as Edges e revogar os secrets Google.
-- Rollback: reaplicar 20261224 (recria triggers/funções). Nenhum dado de negócio é alterado;
-- as colunas sync_* são PRESERVADAS nesta onda (remoção = migration futura, após 1 ciclo de deploy).
-- ATENÇÃO ordem: se a 20261230 for aplicada DEPOIS desta, ela recria as funções via
-- CREATE OR REPLACE (sem recriar os triggers — ficam inertes). Reaplicar esta migration
-- ao final para derrubar as funções outra vez.

-- 1) Derruba os gatilhos pg_net que postavam para a Edge sync-sheets
DROP TRIGGER IF EXISTS trg_sync_escalas_sheets ON public.escalas;
DROP TRIGGER IF EXISTS trg_sync_daily_missions_sheets ON public.daily_missions;
DROP FUNCTION IF EXISTS public.fn_sync_escalas_sheets();
DROP FUNCTION IF EXISTS public.fn_sync_daily_missions_sheets();

-- 2) Segurança de escrita: o frontend deixa de gravar sync_status='pending'.
--    Garante que nenhum INSERT/UPDATE quebre se a coluna existir sem default ou NOT NULL.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['personnel','personnel_vacations','disciplinary_records','b1_courses','fleet','training_schedule'] LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = t AND column_name = 'sync_status'
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ALTER COLUMN sync_status SET DEFAULT ''pending''', t);
      BEGIN
        EXECUTE format('ALTER TABLE public.%I ALTER COLUMN sync_status DROP NOT NULL', t);
      EXCEPTION WHEN OTHERS THEN NULL;
      END;
    END IF;
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = t AND column_name = 'sync_attempts'
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ALTER COLUMN sync_attempts SET DEFAULT 0', t);
      BEGIN
        EXECUTE format('ALTER TABLE public.%I ALTER COLUMN sync_attempts DROP NOT NULL', t);
      EXCEPTION WHEN OTHERS THEN NULL;
      END;
    END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
