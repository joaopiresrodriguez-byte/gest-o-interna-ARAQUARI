-- Padronização de constraints UNIQUE compostas por organization_id (Multi-Tenant 10/10)

DO $$
BEGIN
  -- 1. bc_ciclos: trocar mes_referencia UNIQUE global por composto (organization_id, mes_referencia)
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'bc_ciclos_mes_referencia_key'
  ) THEN
    ALTER TABLE public.bc_ciclos DROP CONSTRAINT bc_ciclos_mes_referencia_key;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'bc_ciclos_org_mes_referencia_key'
  ) THEN
    ALTER TABLE public.bc_ciclos
      ADD CONSTRAINT bc_ciclos_org_mes_referencia_key UNIQUE (organization_id, mes_referencia);
  END IF;

  -- 2. cautelas: trocar numero_cautela UNIQUE global por composto (organization_id, numero_cautela)
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cautelas_numero_cautela_key'
  ) THEN
    ALTER TABLE public.cautelas DROP CONSTRAINT cautelas_numero_cautela_key;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cautelas_org_numero_cautela_key'
  ) THEN
    ALTER TABLE public.cautelas
      ADD CONSTRAINT cautelas_org_numero_cautela_key UNIQUE (organization_id, numero_cautela);
  END IF;
END $$;
