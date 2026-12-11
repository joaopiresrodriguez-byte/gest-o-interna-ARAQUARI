-- P1: buckets sensíveis privados + policies autenticadas
-- O frontend já grava refs storage:// e resolve URLs assinadas (1h) em
-- Operacional, SocialB5, ConferenciaDiaria, PessoalB1 e SSCI.
-- tenant-assets PERMANECE público (logos de organizações exibidos pré-login).
-- conferencia-evidences já perdeu o upload anônimo em 20261223.
-- Rollback: UPDATE storage.buckets SET public=true WHERE id IN (...); recriar
-- policies de 20261202 ("Public read tenant-assets and evidences").

INSERT INTO storage.buckets (id, name, public) VALUES
  ('produto-fotos', 'produto-fotos', false),
  ('documentos-b1', 'documentos-b1', false),
  ('ssci-documentos-normativos', 'ssci-documentos-normativos', false),
  ('conference-evidences', 'conference-evidences', false)
ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public;

UPDATE storage.buckets SET public = false
 WHERE id IN ('produto-fotos','documentos-b1','ssci-documentos-normativos','conference-evidences');

-- Leitura pública ampla passa a valer só p/ tenant-assets
DROP POLICY IF EXISTS "Public read tenant-assets and evidences" ON storage.objects;
CREATE POLICY "Public read tenant-assets" ON storage.objects
  FOR SELECT TO public USING (bucket_id = 'tenant-assets');

DROP POLICY IF EXISTS "Auth upload tenant-assets and evidences" ON storage.objects;
CREATE POLICY "Auth upload storage buckets" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('tenant-assets','produto-fotos','documentos-b1','ssci-documentos-normativos','conference-evidences'));

-- CRUD autenticado nos buckets privados (URLs assinadas exigem SELECT autenticado)
CREATE POLICY "Auth read private buckets" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id IN ('produto-fotos','documentos-b1','ssci-documentos-normativos','conference-evidences'));
CREATE POLICY "Auth update private buckets" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id IN ('produto-fotos','documentos-b1','ssci-documentos-normativos','conference-evidences'))
  WITH CHECK (bucket_id IN ('produto-fotos','documentos-b1','ssci-documentos-normativos','conference-evidences'));
CREATE POLICY "Auth delete private buckets" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id IN ('produto-fotos','documentos-b1','ssci-documentos-normativos','conference-evidences'));

NOTIFY pgrst, 'reload schema';
