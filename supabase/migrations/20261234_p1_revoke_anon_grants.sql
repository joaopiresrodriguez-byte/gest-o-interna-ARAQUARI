-- Onda 1 lote B (Fase 8/Q3 + F2-09 residual): revoga grants diretos de `anon`.
-- Levantado na Onda 0: 54 tabelas public com DELETE/INSERT/SELECT/UPDATE/TRUNCATE...
-- para anon, mas a unica policy anon em tabelas e organizations_insert_signup.
-- RLS barrava por ausencia de policy; isto fecha a defesa em profundidade.
-- Mantidos de proposito: INSERT em organizations (signup) e SELECT em saas_plans
-- (catalogo publico, policy saas_plans_read_all TO public).
-- Rollback: GRANT ALL ON ALL TABLES IN SCHEMA public TO anon (definicoes em
-- scripts/baseline-onda0.json); e restaurar os default privileges retirados abaixo.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
GRANT INSERT ON public.organizations TO anon;
GRANT SELECT ON public.saas_plans TO anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;

NOTIFY pgrst, 'reload schema';
