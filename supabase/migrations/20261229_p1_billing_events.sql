-- P1: idempotência de webhooks de billing (billing-webhook Edge Function)
-- Uma linha por evento do provedor; UNIQUE(provider, provider_event_id) faz a
-- 2ª entrega falhar com 23505 e a Edge responde 200 {duplicate:true} sem reaplicar.
-- Rollback: DROP TABLE public.billing_events (Edge volta ao modo sem idempotência).

CREATE TABLE IF NOT EXISTS public.billing_events (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider          TEXT NOT NULL,
    provider_event_id TEXT NOT NULL,
    organization_id   UUID REFERENCES public.organizations(id),
    event_type        TEXT NOT NULL,
    payload           JSONB,
    processed_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (provider, provider_event_id)
);

ALTER TABLE public.billing_events ENABLE ROW LEVEL SECURITY;
-- Nenhuma policy p/ anon/authenticated: acesso somente via service_role (Edge).
REVOKE ALL ON public.billing_events FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
