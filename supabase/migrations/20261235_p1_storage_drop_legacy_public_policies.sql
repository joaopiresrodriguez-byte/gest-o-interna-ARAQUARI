-- Onda 1 lote B (F2-07 residual descoberto na Onda 0): policies legadas de storage
-- TO public (ALL) sobre buckets que a 20261227 tornou privados:
--   "Public Access"                        -> produto-fotos, documentos-b1
--   "Public Access Docs Normativos Objects" -> ssci-documentos-normativos
-- Com permissive policies OR, o `public` vencia as policies Auth da 20261227 e o
-- anon key lia/escrevia nesses buckets. As policies Auth (20261227) cobrem o uso
-- autenticado; tenant-assets (publico pre-login) e materias-* nao sao tocados.
-- Rollback: recriar as duas policies literais de scripts/baseline-onda0.json.
DROP POLICY IF EXISTS "Public Access" ON storage.objects;
DROP POLICY IF EXISTS "Public Access Docs Normativos Objects" ON storage.objects;

NOTIFY pgrst, 'reload schema';
