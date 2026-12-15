-- P1: bc_access_tokens hash-only nas novas escritas (F5-05)
-- As RPCs publicas (20261228) ja aceitam token_hash; frontend e Edge passam a gravar
-- apenas token_hash + expires_at nos tokens NOVOS. Linhas legadas mantem o texto puro
-- ate expirar; dropar a coluna `token` segue na Onda 7 (limpeza apos ~30 dias).
-- Pre-requisito de deploy: aplicar ANTES do frontend/Edge desta rodada.
-- Rollback: ALTER TABLE public.bc_access_tokens ALTER COLUMN token SET NOT NULL
-- (so funciona apos remover/zerar linhas hash-only) + reaplicar inserts antigos.

ALTER TABLE public.bc_access_tokens ALTER COLUMN token DROP NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_bc_access_tokens_token_ou_hash'
          AND conrelid = 'public.bc_access_tokens'::regclass
    ) THEN
        ALTER TABLE public.bc_access_tokens
            ADD CONSTRAINT chk_bc_access_tokens_token_ou_hash
            CHECK (token IS NOT NULL OR token_hash IS NOT NULL);
    END IF;
END $$;

NOTIFY pgrst, 'reload schema';
