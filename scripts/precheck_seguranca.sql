-- ============================================================================
-- PRE-CHECK DE SEGURANÇA — SIGORA (READ-ONLY)
-- Objetivo: levantar o estado EFETIVO do banco antes de qualquer migration.
-- Não altera nada. Seguro para rodar em produção.
--
-- Como rodar:
--   Opção A: colar este arquivo inteiro no SQL Editor do Supabase (projeto alvo)
--   Opção B: psql "<DATABASE_URL>" -f scripts/precheck_seguranca.sql > precheck-output.txt
--
-- Salve a saída como BASELINE (ex.: artifacts/precheck-<data>.txt) e compare
-- depois de cada lote de correções.
-- ============================================================================

\echo '=============================================================='
\echo '[1] RLS EFETIVO POR TABELA — drift check'
\echo '    Esperado: rls_ativa = true em TODAS. Qualquer false = criado fora das migrations.'
\echo '=============================================================='
SELECT c.relname AS tabela,
       c.relrowsecurity        AS rls_ativa,
       c.relforcerowsecurity   AS rls_forcada
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r'
ORDER BY c.relrowsecurity, c.relname;

\echo '=============================================================='
\echo '[2] TODAS AS POLICIES (quem faz o quê em cada tabela)'
\echo '=============================================================='
SELECT tablename, policyname, permissive, roles, cmd,
       left(coalesce(qual::text, ''), 90)        AS using_truncado,
       left(coalesce(with_check::text, ''), 90)  AS check_truncado
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

\echo '=============================================================='
\echo '[3] POLICIES QUE VALEM PARA anon/public — alvo do P0.4'
\echo '    Cada linha aqui vaza dados ou permite escrita sem login.'
\echo '=============================================================='
SELECT tablename, policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'public'
  AND (roles::text[] && ARRAY['anon', 'public']::text[])
ORDER BY tablename, policyname;

\echo '=============================================================='
\echo '[4] CASING DE STATUS — profiles e personnel'
\echo '    Se aparecer "Ativo" e "ativo" juntos: normalizar ANTES da correção P0.1.'
\echo '=============================================================='
SELECT 'profiles' AS origem, status, count(*) AS total
FROM public.profiles GROUP BY status
UNION ALL
SELECT 'personnel', status, count(*)
FROM public.personnel GROUP BY status
ORDER BY 1, 3 DESC;

\echo '=============================================================='
\echo '[5] USUÁRIOS SERIAM BLOQUEADOS pela correção status=''ativo'' (P0.1)'
\echo '    Revise cada linha antes de aplicar: estes login perdem acesso até correção.'
\echo '=============================================================='
SELECT id, email, full_name, status, organization_id, created_at
FROM public.profiles
WHERE status IS DISTINCT FROM 'ativo'
ORDER BY status, email;

\echo '=============================================================='
\echo '[6] FUNÇÕES SECURITY DEFINER SEM search_path — P1.8 (hijack de path)'
\echo '=============================================================='
SELECT n.nspname AS schema, p.proname AS funcao,
       pg_get_function_identity_arguments(p.oid) AS argumentos
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.prosecdef = true
  AND NOT EXISTS (
    SELECT 1 FROM unnest(coalesce(p.proconfig, ARRAY[]::text[])) AS cfg
    WHERE cfg LIKE 'search_path=%'
  )
ORDER BY p.proname;

\echo '=============================================================='
\echo '[7] TABELAS FANTASMA — referenciadas no frontend, ausentes das migrations'
\echo '    existe_no_banco=false mas referenciadas no src/ = queries que já falham.'
\echo '=============================================================='
SELECT t.nome AS tabela_frontend,
       EXISTS (SELECT 1 FROM information_schema.tables
               WHERE table_schema = 'public' AND table_name = t.nome) AS existe_no_banco
FROM (VALUES ('bulletins'), ('occurrences'), ('militares'), ('courses'), ('equipamentos')) AS t(nome);

\echo '=============================================================='
\echo '[8] TRIGGERS NÃO INTERNOS — conferir se estão versionados nas migrations'
\echo '    (handle_new_user e sync_fleet_to_checklist são os suspeitos)'
\echo '=============================================================='
SELECT tgrelid::regclass AS tabela, tgname
FROM pg_trigger
WHERE NOT tgisinternal
ORDER BY 1;

\echo '=============================================================='
\echo '[9] UNIQUE CONSTRAINTS — revisar quais NÃO incluem organization_id (P1.9)'
\echo '    Toda UNIQUE sem organization_id = colisão entre tenants.'
\echo '=============================================================='
SELECT conrelid::regclass AS tabela, conname, pg_get_constraintdef(oid) AS definicao
FROM pg_constraint
WHERE contype = 'u'
  AND connamespace = 'public'::regnamespace
ORDER BY conrelid::regclass::text;

\echo '=============================================================='
\echo '[10] ÍNDICES DAS TABELAS QUENTES — P1.10'
\echo '=============================================================='
SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN ('escalas', 'bc_intencoes', 'profiles', 'fleet',
                    'historico_conferencias_b4', 'b3_solicitacoes_apoio')
ORDER BY tablename, indexname;

\echo '=============================================================='
\echo '[11] ORGANIZAÇÕES EXISTENTES — conferir plan_tier/subscription_status'
\echo '     (procurar orgs criadas com plano enterprise indevido = paywall bypass)'
\echo '=============================================================='
SELECT id, name, slug, plan_tier, subscription_status, is_active, billing_cycle, created_at
FROM public.organizations
ORDER BY created_at;

\echo '=============================================================='
\echo '[12] CRON JOBS que chamam Edge Functions — P0.3'
\echo '     Esses chamadores NÃO têm JWT de usuário: precisam de segredo interno.'
\echo '=============================================================='
DO $$
DECLARE r record;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    FOR r IN SELECT jobid, schedule, active, command FROM cron.job ORDER BY jobid LOOP
      RAISE NOTICE 'job % | schedule=% | active=% | %', r.jobid, r.schedule, r.active, r.command;
    END LOOP;
  ELSE
    RAISE NOTICE 'pg_cron não instalado — nenhum job agendado no banco.';
  END IF;
END $$;

\echo '=============================================================='
\echo '[13] CONTAGEM DE DADOS CRÍTICOS — impacto do isolamento'
\echo '=============================================================='
SELECT 'profiles'            AS tabela, count(*) FROM public.profiles
UNION ALL SELECT 'personnel',            count(*) FROM public.personnel
UNION ALL SELECT 'escalas',              count(*) FROM public.escalas
UNION ALL SELECT 'bc_intencoes',         count(*) FROM public.bc_intencoes
UNION ALL SELECT 'b3_solicitacoes_apoio', count(*) FROM public.b3_solicitacoes_apoio;

\echo '=============================================================='
\echo '[14] DEFINIÇÃO REAL no banco vs migrations versionadas'
\echo '     Comparar com 20261202_saas_monetization_and_scale.sql e 20261126.'
\echo '=============================================================='
SELECT pg_get_functiondef(p.oid) AS definicao
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('handle_new_user', 'get_auth_user_organization_id',
                    'is_manager_of_org', 'guard_profiles_sensitive_columns',
                    'guard_organizations_billing_columns')
ORDER BY p.proname;

\echo '=============================================================='
\echo '[15] Tabela de convites já existe? (premissa do P0.1)'
\echo '=============================================================='
SELECT EXISTS (SELECT 1 FROM information_schema.tables
               WHERE table_schema = 'public' AND table_name = 'organization_invites') AS convites_existe;

\echo '=============================================================='
\echo '[16] Tabela de idempotência de billing já existe? (premissa do P1.7)'
\echo '=============================================================='
SELECT EXISTS (SELECT 1 FROM information_schema.tables
               WHERE table_schema = 'public' AND table_name = 'billing_events') AS billing_events_existe;

\echo '=============================================================='
\echo 'FIM DO PRE-CHECK. Guarde esta saída como baseline.'
\echo '=============================================================='
