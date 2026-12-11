-- P1: UNIQUEs compostas por organização (multi-tenant)
-- escalas: 1 linha por (org, data, equipe). ATENÇÃO: se houver duplicatas
-- legadas, a criação falha de propósito — deduplicar antes (query no tutorial).
-- conferencia_itens: substitui parcialmente os índices globais de 20260814
-- mantendo-os (não removidos aqui p/ não quebrar upserts legados).
-- Rollback: DROP INDEX dos índices criados abaixo.

CREATE UNIQUE INDEX IF NOT EXISTS uq_escalas_org_data_equipe
  ON public.escalas (organization_id, data, equipe)
  WHERE equipe IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_conf_org_data_equip
  ON public.conferencia_itens (organization_id, data_conferencia, equipamento_id)
  WHERE equipamento_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_conf_org_data_mat
  ON public.conferencia_itens (organization_id, data_conferencia, material_id)
  WHERE material_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_conf_org_data_vtr
  ON public.conferencia_itens (organization_id, data_conferencia, viatura_id)
  WHERE viatura_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_conf_org_data_fleet
  ON public.conferencia_itens (organization_id, data_conferencia, fleet_item_id)
  WHERE fleet_item_id IS NOT NULL;

NOTIFY pgrst, 'reload schema';
