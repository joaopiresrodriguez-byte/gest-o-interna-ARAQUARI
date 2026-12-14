-- Onda 4 (resíduos): idempotência dos digests diários + quota de IA atômica.
-- - digest_envios: registro (org, tipo, janela) reivindicado ANTES do envio
--   pelo WhatsApp; reexecução do cron no mesmo dia encontra UNIQUE e pula.
--   Janela = data em America/Sao_Paulo (YYYY-MM-DD) montada nas Edges.
--   Se o envio falhar, a Edge apaga a linha p/ permitir nova tentativa no dia.
--   Sem acesso de anon/authenticated (só service_role via Edge).
-- - consumir_quota_ia(): chamado pelo ai-gateway DEPOIS da resposta da IA,
--   na mesma transação: advisory lock por org+mês serializa os registros
--   concorrentes; conta o mês e só grava o log se houver vaga (retorna
--   false quando o limite já foi atingido — o teto registrado nunca estoura).
--   p_limite NULL = ilimitado (lifetime/matriz), só registra.
-- Rollback: drop function + drop table digest_envios (nada mais depende delas).

CREATE TABLE IF NOT EXISTS public.digest_envios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('daily_risk', 'notificar_b4')),
  janela text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_digest_envios_org_tipo_janela UNIQUE (organization_id, tipo, janela)
);

ALTER TABLE public.digest_envios ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.digest_envios FROM anon, authenticated;
GRANT ALL ON TABLE public.digest_envios TO service_role;

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_org_created
  ON public.ai_usage_logs (organization_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.consumir_quota_ia(
  p_organization_id uuid,
  p_user_id uuid,
  p_feature text,
  p_tokens_estimate integer,
  p_limite integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  -- Serializa registros simultâneos da mesma org no mesmo mês (fecha a
  -- corrida entre o count prévio da Edge e o insert do log).
  PERFORM pg_advisory_xact_lock(hashtext(
    'ai-quota:' || p_organization_id::text || ':' ||
    to_char(date_trunc('month', now()), 'YYYY-MM')));

  IF p_limite IS NOT NULL AND p_limite >= 0 THEN
    SELECT count(*)::integer INTO v_count
    FROM public.ai_usage_logs
    WHERE organization_id = p_organization_id
      AND created_at >= date_trunc('month', now());

    IF v_count >= p_limite THEN
      RETURN false;
    END IF;
  END IF;

  INSERT INTO public.ai_usage_logs (organization_id, user_id, feature, tokens_estimate)
  VALUES (p_organization_id, p_user_id, LEFT(COALESCE(p_feature, 'ssci_chat'), 255), COALESCE(p_tokens_estimate, 0));

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.consumir_quota_ia(uuid, uuid, text, integer, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consumir_quota_ia(uuid, uuid, text, integer, integer) TO service_role;
