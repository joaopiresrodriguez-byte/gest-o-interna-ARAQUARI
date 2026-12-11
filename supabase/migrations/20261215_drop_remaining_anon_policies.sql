-- ============================================================
-- PR-07 (janela): dropar as policies anon_* restantes apos o
-- frontend publico migrar para RPCs (PR-07 frontend + RPCs
-- 20261212/20261213/20261214).
-- Remove leitura/escrita anon direta em:
--   personnel          -> validar_bombeiro_bc / get_public_bc_ciclo_data
--   bc_ciclos          -> get_public_bc_ciclo_data
--   bc_intencoes       -> salvar_intencoes_bc_* / get_bc_dados_por_token
--   bc_selecionados    -> get_public_escala_data (desde o PR-04)
--   bc_config_vagas    -> uso apenas autenticado (Painel do gestor)
--   b3_whatsapp_cadastros / b3_solicitacoes_apoio
--                      -> get_public_b3_cadastro_por_token /
--                         submit_public_b3_solicitacao (20261202)
-- PRE-REQUISITOS na janela (nesta ordem):
--   1) Migrations 20261212, 20261213 e 20261214 aplicadas.
--   2) Frontend PR-07 publicado (push main + deploy Vercel ok).
--   3) Smoke sem login: /bc-intencao coletivo (validar CPF e
--      salvar), link de token individual, /solicitar-apoio e
--      /escala-publica.
-- Rollback: recriar as policies a partir da secao 6 da migration
-- 20261126_fix_rls_multi_tenant_isolation.sql (ou do baseline
-- em artifacts/prod-rollback-baseline-20261211.sql).
-- ============================================================

DO $$
BEGIN
  IF to_regclass('public.personnel') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "anon_select_personnel" ON public.personnel';
  END IF;
  IF to_regclass('public.bc_ciclos') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "anon_select_bc_ciclos" ON public.bc_ciclos';
  END IF;
  IF to_regclass('public.bc_config_vagas') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "anon_select_bc_config_vagas" ON public.bc_config_vagas';
  END IF;
  IF to_regclass('public.bc_selecionados') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "anon_select_bc_selecionados" ON public.bc_selecionados';
  END IF;
  IF to_regclass('public.bc_intencoes') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "anon_select_bc_intencoes" ON public.bc_intencoes';
    EXECUTE 'DROP POLICY IF EXISTS "anon_insert_bc_intencoes" ON public.bc_intencoes';
    EXECUTE 'DROP POLICY IF EXISTS "anon_delete_bc_intencoes" ON public.bc_intencoes';
  END IF;
  IF to_regclass('public.b3_whatsapp_cadastros') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "anon_select_b3_whatsapp" ON public.b3_whatsapp_cadastros';
  END IF;
  IF to_regclass('public.b3_solicitacoes_apoio') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "anon_insert_b3_solicitacoes" ON public.b3_solicitacoes_apoio';
  END IF;
END $$;
