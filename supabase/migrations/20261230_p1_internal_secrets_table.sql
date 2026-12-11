-- P1 (produção): segredo interno em tabela fechada em vez de GUC
-- O Management API não permite ALTER DATABASE SET (42501) nem escrita no
-- vault pela role da API. public.internal_secrets (RLS sem policies, sem
-- grants p/ anon/authenticated) guarda url/anon/segredo; as funções
-- SECURITY DEFINER leem da tabela com fallback p/ os GUCs de 20261224.
-- Em produção os valores foram inseridos via API (fora desta migration).
-- Rollback: reaplicar 20261224 e dropar internal_secrets.

CREATE TABLE IF NOT EXISTS public.internal_secrets (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.internal_secrets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.internal_secrets FROM PUBLIC, anon, authenticated;

-- P0 (F3-03/F4-02): triggers pg_net (escalas, daily_missions) passam a enviar
-- x-internal-secret (GUC app.settings.internal_cron_secret) junto do Bearer de
-- legado — assim o sync-sheets aceita em dual-mode e continua aceitando após
-- EDGE_AUTH_MODE=enforce, sem o anon hardcoded de 20260810 ser necessário.
-- Pré-requisito (SQL Editor, uma vez):
--   ALTER DATABASE postgres SET app.settings.internal_cron_secret = '<SEGREDO>';
--   -- e, se ainda não existirem, os GUCs legados:
--   ALTER DATABASE postgres SET app.supabase_url  = 'https://<REF>.supabase.co';
--   ALTER DATABASE postgres SET app.supabase_anon = '<ANON_KEY>';
-- Rollback: reaplicar os corpos de 20260810/20260728 (Bearer anon apenas).

CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE OR REPLACE FUNCTION public.fn_sync_escalas_sheets()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _url    TEXT;
  _anon   TEXT;
  _secret TEXT;
BEGIN
  _url    := COALESCE((SELECT value FROM public.internal_secrets WHERE name='supabase_url'), current_setting('app.supabase_url', true));
  _anon   := COALESCE((SELECT value FROM public.internal_secrets WHERE name='supabase_anon'), current_setting('app.supabase_anon', true));
  _secret := COALESCE((SELECT value FROM public.internal_secrets WHERE name='internal_cron_secret'), current_setting('app.settings.internal_cron_secret', true));

  IF _url IS NULL OR _url = '' THEN
    _url  := 'https://lsxsbvtacopsvhwbdkhx.supabase.co';
    _anon := COALESCE((SELECT value FROM public.internal_secrets WHERE name='supabase_anon'), current_setting('app.settings.supabase_anon_key', true));
  END IF;

  PERFORM net.http_post(
    url     := _url || '/functions/v1/sync-sheets',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer ' || COALESCE(_anon, '')
    ) || CASE
      WHEN _secret IS NOT NULL AND _secret <> ''
      THEN jsonb_build_object('x-internal-secret', _secret)
      ELSE '{}'::jsonb
    END,
    body    := jsonb_build_object(
      'type',   TG_OP,
      'table',  TG_TABLE_NAME,
      'record', row_to_json(NEW)
    )
  );

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_sync_daily_missions_sheets()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _url    TEXT;
  _anon   TEXT;
  _secret TEXT;
BEGIN
  _url    := COALESCE((SELECT value FROM public.internal_secrets WHERE name='supabase_url'), current_setting('app.supabase_url', true));
  _anon   := COALESCE((SELECT value FROM public.internal_secrets WHERE name='supabase_anon'), current_setting('app.supabase_anon', true));
  _secret := COALESCE((SELECT value FROM public.internal_secrets WHERE name='internal_cron_secret'), current_setting('app.settings.internal_cron_secret', true));

  IF _url IS NULL OR _url = '' THEN
    _url  := 'https://YOUR_PROJECT_REF.supabase.co';
    _anon := 'YOUR_ANON_KEY';
  END IF;

  PERFORM net.http_post(
    url     := _url || '/functions/v1/sync-sheets',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer ' || COALESCE(_anon, '')
    ) || CASE
      WHEN _secret IS NOT NULL AND _secret <> ''
      THEN jsonb_build_object('x-internal-secret', _secret)
      ELSE '{}'::jsonb
    END,
    body    := jsonb_build_object(
      'type',   TG_OP,
      'table',  TG_TABLE_NAME,
      'record', row_to_json(NEW)
    )
  );

  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
