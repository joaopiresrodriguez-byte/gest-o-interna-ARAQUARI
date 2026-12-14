-- Onda 2A resto (F6-10): UNIQUEs globais restantes do inventario Onda 0
-- trocadas por UNIQUEs por organizacao:
-- - historico_conferencias_b4: uq_hist_b4_data_item (data,item) ->
--   uq_hist_b4_org_data_item (organization_id,data_conferencia,item_id).
--   Frontend (conferenciaService) ja envia organization_id e usa
--   onConflict 'organization_id,data_conferencia,item_id' desde este lote.
-- - b3_solicitacoes_apoio: numero_solicitacao global ->
--   uq_b3_solicitacoes_org_numero (organization_id,numero_solicitacao).
--   Linhas com numero NULL nao colidem (NULL distinto em UNIQUE).
-- - b3_whatsapp_cadastros: numero global -> uq_b3_whatsapp_org_numero
--   (organization_id,numero). token_link segue UNIQUE global de proposito:
--   e o segredo de lookup publico; colisao entre orgs nele deve ser impossivel.
-- Contagens pre-migration (2026-12-14): duplicidade por org nas tres = 0;
-- organization_id NULL em historico = 0; linhas: historico 7, b3_sol 0, b3_whats 3.
-- Rollback: dropar as tres novas e recriar as globais com os mesmos nomes.

ALTER TABLE public.historico_conferencias_b4 DROP CONSTRAINT IF EXISTS uq_hist_b4_data_item;
CREATE UNIQUE INDEX uq_hist_b4_org_data_item
  ON public.historico_conferencias_b4 (organization_id, data_conferencia, item_id);

ALTER TABLE public.b3_solicitacoes_apoio DROP CONSTRAINT IF EXISTS b3_solicitacoes_apoio_numero_solicitacao_key;
CREATE UNIQUE INDEX uq_b3_solicitacoes_org_numero
  ON public.b3_solicitacoes_apoio (organization_id, numero_solicitacao);

ALTER TABLE public.b3_whatsapp_cadastros DROP CONSTRAINT IF EXISTS b3_whatsapp_cadastros_numero_key;
CREATE UNIQUE INDEX uq_b3_whatsapp_org_numero
  ON public.b3_whatsapp_cadastros (organization_id, numero);

NOTIFY pgrst, 'reload schema';
