-- ============================================================
-- PR-08 (janela): cria bc_access_tokens com RLS restrita
-- Data: 2026-12-11
-- Contexto: em producao a tabela nao existe (precheck janela).
-- Sem ela, os links individuais por token gerados pela Edge
-- Function (cron dia 15 / abertura manual) nao resolvem — as
-- RPCs publicas 20261213 tem fallback p/ bc_intencoes, mas token
-- novo so existe aqui. A migration original 20261020 criava a
-- tabela com policies publicas (USING true) — incompativel com
-- o hardening PR-04..07 (tokens legiveis via REST anon).
-- Esta versao segue o padrao tenant_isolation_policy da
-- migration 20261126: anon sem acesso (leitura publica so via
-- RPCs SECURITY DEFINER), authenticated isolado por org.
-- Frontend/Edge nao precisam mudar: inserts sem organization_id
-- usam o DEFAULT dinamico abaixo.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.bc_access_tokens (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ciclo_id    UUID NOT NULL REFERENCES public.bc_ciclos(id) ON DELETE CASCADE,
    bombeiro_id INTEGER NOT NULL REFERENCES public.personnel(id) ON DELETE CASCADE,
    mes_referencia TEXT NOT NULL,
    token       TEXT NOT NULL UNIQUE,
    whatsapp_enviado BOOLEAN NOT NULL DEFAULT FALSE,
    whatsapp_enviado_em TIMESTAMPTZ,
    criado_em   TIMESTAMPTZ DEFAULT NOW(),
    organization_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001'::uuid
        REFERENCES public.organizations(id),
    UNIQUE (ciclo_id, bombeiro_id)
);

ALTER TABLE public.bc_access_tokens
    ALTER COLUMN organization_id SET DEFAULT COALESCE(public.get_auth_user_organization_id(), '00000000-0000-0000-0000-000000000001'::uuid);

CREATE INDEX IF NOT EXISTS idx_bc_access_tokens_token     ON public.bc_access_tokens(token);
CREATE INDEX IF NOT EXISTS idx_bc_access_tokens_ciclo     ON public.bc_access_tokens(ciclo_id);
CREATE INDEX IF NOT EXISTS idx_bc_access_tokens_bombeiro  ON public.bc_access_tokens(bombeiro_id);
CREATE INDEX IF NOT EXISTS idx_bc_access_tokens_mes       ON public.bc_access_tokens(mes_referencia);
CREATE INDEX IF NOT EXISTS idx_bc_access_tokens_org       ON public.bc_access_tokens(organization_id);

ALTER TABLE public.bc_access_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Leitura publica bc_access_tokens" ON public.bc_access_tokens;
DROP POLICY IF EXISTS "Gestao total bc_access_tokens" ON public.bc_access_tokens;
DROP POLICY IF EXISTS "tenant_isolation_policy" ON public.bc_access_tokens;
CREATE POLICY "tenant_isolation_policy"
    ON public.bc_access_tokens FOR ALL TO authenticated
    USING (organization_id = public.get_auth_user_organization_id())
    WITH CHECK (organization_id = public.get_auth_user_organization_id());

REVOKE ALL ON public.bc_access_tokens FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bc_access_tokens TO authenticated;

-- token_acesso deixa de ser UNIQUE em bc_intencoes (1 token por
-- BC/ciclo, varias intencoes com o mesmo token) — idem 20261020.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'bc_intencoes_token_acesso_key'
           AND conrelid = 'public.bc_intencoes'::regclass
    ) THEN
        ALTER TABLE public.bc_intencoes DROP CONSTRAINT bc_intencoes_token_acesso_key;
    END IF;
END $$;

DROP INDEX IF EXISTS public.idx_bc_intencoes_token;
CREATE INDEX IF NOT EXISTS idx_bc_intencoes_token ON public.bc_intencoes(token_acesso);

NOTIFY pgrst, 'reload schema';
