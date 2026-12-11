-- ============================================================
-- PR-07: RPC publica de cadastro b3 por token
-- Data: 2026-12-11
-- Contexto: SolicitarApoioPublico lia b3_whatsapp_cadastros
-- direto como anon (select * por token_link, policy
-- anon_select_b3_whatsapp liberando todos os cadastros ativos).
-- O envio ja usa a RPC submit_public_b3_solicitacao
-- (20261202). Esta RPC expoe so os campos do formulario.
-- Pre-requisito: frontend PR-07 publicado. As policies
-- anon_select_b3_whatsapp e anon_insert_b3_solicitacoes caem
-- na migration 20261215, apos smoke de /solicitar-apoio.
-- ============================================================

CREATE OR REPLACE FUNCTION public.get_public_b3_cadastro_por_token(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_org constant uuid := '00000000-0000-0000-0000-000000000001'::uuid;
  v_cadastro public.b3_whatsapp_cadastros%ROWTYPE;
BEGIN
  SELECT * INTO v_cadastro FROM public.b3_whatsapp_cadastros
   WHERE token_link = p_token
     AND ativo = true
     AND organization_id = v_org
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id', v_cadastro.id,
    'numero', v_cadastro.numero,
    'nome_contato', v_cadastro.nome_contato,
    'descricao', v_cadastro.descricao,
    'ativo', v_cadastro.ativo
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_public_b3_cadastro_por_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_b3_cadastro_por_token(text) TO anon, authenticated;
