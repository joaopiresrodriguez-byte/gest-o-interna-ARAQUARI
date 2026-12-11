-- ============================================================
-- PREPARADA PARA A JANELA DE PRODUCAO — NAO APLICAR AS CEGAS
-- Data: 2026-12-09
-- Objetivo: garantir RLS HABILITADO nas tabelas-core do tenant.
-- Contexto: 20261124_saas_phase_1 habilita organizations e
-- tenant_settings, mas NENHUMA migration versionada habilita
-- `profiles`. Sem ENABLE ROW LEVEL SECURITY, as policies de
-- profiles (profiles_select_isolated etc. de 20261126) ficam
-- INERTES (qualquer authenticated com grant le todos os profiles).
--
-- PRECHECK OBRIGATORIO antes de aplicar (janela):
--   SELECT relname, relrowsecurity FROM pg_class
--   WHERE relnamespace = 'public'::regnamespace
--     AND relname IN ('profiles','organizations','tenant_settings');
-- Se `profiles` ja estiver habilitado em producao (schema-base
-- manual), este arquivo e no-op seguro (ENABLE idempotente).
-- Apos aplicar, revalidar login/signup/gestao de usuarios.
-- Validado em staging (scripts/staging-validate.mjs): 6/6 cenarios.
-- ============================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_settings ENABLE ROW LEVEL SECURITY;
