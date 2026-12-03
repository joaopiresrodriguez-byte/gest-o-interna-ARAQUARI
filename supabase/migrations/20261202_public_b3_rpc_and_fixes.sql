-- Migration: RPC pública multi-tenant para solicitações de apoio B3 (anon)
CREATE OR REPLACE FUNCTION public.submit_public_b3_solicitacao(
  p_org_slug text DEFAULT NULL,
  p_organization_id uuid DEFAULT NULL,
  p_whatsapp_origem_id uuid DEFAULT NULL,
  p_responsavel_nome text DEFAULT '',
  p_responsavel_telefone text DEFAULT NULL,
  p_empresa_entidade text DEFAULT NULL,
  p_tema text DEFAULT '',
  p_dia text DEFAULT '',
  p_horario text DEFAULT '',
  p_endereco text DEFAULT '',
  p_complemento text DEFAULT NULL
)
RETURNS public.b3_solicitacoes_apoio
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_id uuid;
  v_inserted public.b3_solicitacoes_apoio;
BEGIN
  v_org_id := p_organization_id;

  IF v_org_id IS NULL AND p_org_slug IS NOT NULL AND trim(p_org_slug) <> '' THEN
    SELECT id INTO v_org_id
    FROM public.organizations
    WHERE slug = trim(p_org_slug)
    LIMIT 1;
  END IF;

  IF v_org_id IS NULL THEN
    v_org_id := '00000000-0000-0000-0000-000000000001'::uuid;
  END IF;

  INSERT INTO public.b3_solicitacoes_apoio (
    organization_id,
    whatsapp_origem_id,
    responsavel_nome,
    responsavel_telefone,
    empresa_entidade,
    tema,
    dia,
    horario,
    endereco,
    complemento,
    status
  ) VALUES (
    v_org_id,
    p_whatsapp_origem_id,
    p_responsavel_nome,
    p_responsavel_telefone,
    p_empresa_entidade,
    p_tema,
    p_dia,
    p_horario,
    p_endereco,
    p_complemento,
    'pendente'
  )
  RETURNING * INTO v_inserted;

  RETURN v_inserted;
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_public_b3_solicitacao(text, uuid, uuid, text, text, text, text, text, text, text, text) TO anon, authenticated;
