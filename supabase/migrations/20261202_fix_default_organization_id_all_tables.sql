-- ============================================================
-- FIX SAAS MULTI-TENANT: DEFAULT DINÂMICO DE organization_id
-- Data: 2026-12-02
-- Problema:
--   Novas organizações recebiam erro "new row violates row-level security policy"
--   ao inserir registros sem enviar organization_id explícito, pois o DEFAULT
--   estava fixo na organização padrão (00000000-0000-0000-0000-000000000001).
-- Solução:
--   Atualizar o DEFAULT de todas as tabelas operacionais para resolver
--   dinamicamente a organização do usuário autenticado via get_auth_user_organization_id().
-- ============================================================

DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT table_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND column_name = 'organization_id'
      AND table_name NOT IN ('profiles', 'tenant_settings')
  LOOP
    EXECUTE format(
      'ALTER TABLE public.%I ALTER COLUMN organization_id SET DEFAULT COALESCE(public.get_auth_user_organization_id(), ''00000000-0000-0000-0000-000000000001''::uuid);',
      tbl
    );
  END LOOP;
END $$;
