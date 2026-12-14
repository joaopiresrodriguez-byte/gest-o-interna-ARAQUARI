-- Onda 1 complementar (F2-07 residual): limites de tamanho e tipos aceitos por bucket.
-- Valores generosos a partir do uso real do frontend (constants.ts: 50MB arquivos,
-- 500MB videos; telas aceitam image/*, pdf nos documentos SSCI, logo png/jpeg/webp/svg).
-- Arquivos ja gravados nao sao afetados; o limite vale para novos envios.
-- Rollback: UPDATE storage.buckets SET file_size_limit = NULL, allowed_mime_types = NULL.
UPDATE storage.buckets SET file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/png','image/jpeg','image/webp','image/svg+xml']
  WHERE id = 'tenant-assets';
UPDATE storage.buckets SET file_size_limit = 26214400,
  allowed_mime_types = ARRAY['image/*']
  WHERE id = 'produto-fotos';
UPDATE storage.buckets SET file_size_limit = 52428800,
  allowed_mime_types = ARRAY['application/pdf','image/*']
  WHERE id = 'documentos-b1';
UPDATE storage.buckets SET file_size_limit = 52428800,
  allowed_mime_types = ARRAY['application/pdf']
  WHERE id = 'ssci-documentos-normativos';
UPDATE storage.buckets SET file_size_limit = 26214400,
  allowed_mime_types = ARRAY['image/*','application/pdf']
  WHERE id = 'conference-evidences';
UPDATE storage.buckets SET file_size_limit = 209715200,
  allowed_mime_types = ARRAY['application/pdf','application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation']
  WHERE id = 'materias-apresentacoes';
UPDATE storage.buckets SET file_size_limit = 524288000,
  allowed_mime_types = ARRAY['video/*']
  WHERE id = 'materias-videos';
