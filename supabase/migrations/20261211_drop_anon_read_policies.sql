-- PR-06 (preparada p/ janela de producao): remove leitura anon direta
-- das tabelas que as paginas publicas ja acessam via RPC (SECURITY DEFINER):
--   escalas, personnel_vacations  -> get_public_escala_data (PR-04 frontend)
--   cautelas, fleet, locais_equipamento, compartimentos_viatura,
--    checklist_items              -> get_public_extrato (PR-04 frontend)
--
-- PRE-REQUISITOS na janela (nesta ordem):
--   1) Frontend PR-04 mergeado/publicado em producao (paginas sem .from anon).
--   2) Migration 20261210 aplicada (RPC de escala apertada, grants ok).
--   3) Smoke: /escala-publica e /extrato/* via QR apos o deploy.
--
-- MANTIDAS DE PROPOSITO (fluxos publicos ainda acoplados, PR-07):
--   - anon_select_personnel: bcEscalaService le personnel como anon
--     (busca por CPF no fluxo BcIntencaoPublica).
--   - anon_select_bc_* / anon_insert_bc_intencoes / anon_delete_bc_intencoes:
--     fluxo publico de intencoes BC (/bc-intencao).
--   - anon_select_b3_whatsapp / anon_insert_b3_solicitacoes:
--     formulario publico /solicitar-apoio.
--
-- Rollback: recriar as policies a partir da secao 6 da migration
-- 20261126_fix_rls_multi_tenant_isolation.sql.

DO $$
BEGIN
  IF to_regclass('public.escalas') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "anon_select_escalas" ON public.escalas';
  END IF;
  IF to_regclass('public.personnel_vacations') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "anon_select_personnel_vacations" ON public.personnel_vacations';
  END IF;
  IF to_regclass('public.fleet') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "anon_select_fleet" ON public.fleet';
  END IF;
  IF to_regclass('public.locais_equipamento') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "anon_select_locais_equipamento" ON public.locais_equipamento';
  END IF;
  IF to_regclass('public.compartimentos_viatura') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "anon_select_compartimentos_viatura" ON public.compartimentos_viatura';
  END IF;
  IF to_regclass('public.checklist_items') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "anon_select_checklist_items" ON public.checklist_items';
  END IF;
  IF to_regclass('public.cautelas') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "anon_select_cautelas" ON public.cautelas';
  END IF;
END $$;
