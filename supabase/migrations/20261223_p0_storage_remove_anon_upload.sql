-- P0 (F2-07, etapa segura): remove upload anônimo em conference-evidences.
-- O app envia evidências com sessão autenticada (ConferenciaDiaria).
-- Buckets permanecem públicos nesta onda: virar privado (public=false) exige
-- URLs assinadas nos 9 usos de getPublicUrl do frontend — onda própria.
-- Rollback: recriar policy "Anon upload conference-evidences" de
-- 20261202_saas_monetization_and_scale.sql:162-163.

DROP POLICY IF EXISTS "Anon upload conference-evidences" ON storage.objects;

NOTIFY pgrst, 'reload schema';
