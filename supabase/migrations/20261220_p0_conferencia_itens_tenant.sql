-- P0 (F2-01): conferencia_itens com organization_id + policy por tenant.
-- Em produção (AUDITORIA Fase 8, Q1/Q2/Q4) a tabela não existe em public;
-- o CREATE TABLE IF NOT EXISTS abaixo reproduz o schema de
-- 20260814_add_status_item_to_conferencia_itens.sql, já com isolamento.
-- Rollback: ALTER POLICY/DROP conforme definição anterior salva da saída do SQL.

CREATE TABLE IF NOT EXISTS public.conferencia_itens (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  data_conferencia DATE NOT NULL DEFAULT CURRENT_DATE,
  equipamento_id UUID,
  material_id UUID,
  viatura_id TEXT,
  fleet_item_id TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'ok',
  status_item TEXT DEFAULT 'ok',
  observacao TEXT,
  conferido_por_id UUID,
  conferido_por_nome VARCHAR(150),
  conferido_em TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT item_obrigatorio CHECK (
    equipamento_id IS NOT NULL OR
    material_id IS NOT NULL OR
    viatura_id IS NOT NULL OR
    fleet_item_id IS NOT NULL
  )
);

ALTER TABLE public.conferencia_itens ADD COLUMN IF NOT EXISTS organization_id UUID;

-- Backfill: org de quem conferiu; legado sem vínculo vai para a matriz (histórico single-tenant).
UPDATE public.conferencia_itens ci
SET organization_id = p.organization_id
FROM public.profiles p
WHERE ci.conferido_por_id = p.id
  AND ci.organization_id IS NULL
  AND p.organization_id IS NOT NULL;

UPDATE public.conferencia_itens
SET organization_id = '00000000-0000-0000-0000-000000000001'
WHERE organization_id IS NULL;

ALTER TABLE public.conferencia_itens ALTER COLUMN organization_id SET NOT NULL;
ALTER TABLE public.conferencia_itens ALTER COLUMN organization_id
  SET DEFAULT COALESCE(public.get_auth_user_organization_id_active(), '00000000-0000-0000-0000-000000000001');

CREATE INDEX IF NOT EXISTS idx_conf_itens_org_data
  ON public.conferencia_itens (organization_id, data_conferencia);

ALTER TABLE public.conferencia_itens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "conferencia_all" ON public.conferencia_itens;
DROP POLICY IF EXISTS "conferencia_itens_tenant" ON public.conferencia_itens;
CREATE POLICY "conferencia_itens_tenant" ON public.conferencia_itens
  FOR ALL TO authenticated
  USING (organization_id = public.get_auth_user_organization_id_active())
  WITH CHECK (organization_id = public.get_auth_user_organization_id_active());

REVOKE ALL ON public.conferencia_itens FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conferencia_itens TO authenticated;

NOTIFY pgrst, 'reload schema';
