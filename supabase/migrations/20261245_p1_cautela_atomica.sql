-- Onda 2B/2C (F6-05/F6-06 parcial): cautela em operacao unica no banco.
-- Hoje o app (cautelaService) faz em passos separados: le o maior numero,
-- grava a cautela e depois atualiza o item - dois registros simultaneos podem
-- gerar o mesmo numero (a UNIQUE org+numero barra um deles) e uma falha no
-- meio deixa cautela criada sem o item marcado (ou vice-versa na devolucao).
-- Agora:
-- - cautela_contadores: contador por (organizacao, ano) atualizado com
--   INSERT ON CONFLICT dentro da mesma transacao (fundido pelo lock da linha).
-- - criar_cautela_atomica: valida papel (logistica/operacional editor,
--   manager ou super) e org ativa do perfil, trava o item, gera o numero
--   CAU-AAAA-NNNN, grava a cautela e marca o item 'cautelado' - tudo ou nada.
-- - registrar_devolucao_cautela / cancelar_cautela_atomica: mesmo padrao,
--   exigindo status 'ativo' sob lock da linha.
-- Functions SECURITY DEFINER com search_path fixo; EXECUTE so authenticated
-- (a checagem de papel/org e interna, feita pelo perfil do JWT).
-- Rollback: DROP das tres funcoes e da tabela cautela_contadores; o frontend
-- volta ao fluxo passo-a-passo pelo commit anterior.

CREATE TABLE IF NOT EXISTS public.cautela_contadores (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  ano integer NOT NULL,
  ultimo_seq integer NOT NULL DEFAULT 0,
  PRIMARY KEY (organization_id, ano)
);

ALTER TABLE public.cautela_contadores ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cautela_contadores FROM anon, authenticated;

INSERT INTO public.cautela_contadores (organization_id, ano, ultimo_seq)
SELECT organization_id,
       split_part(numero_cautela, '-', 2)::integer AS ano,
       max(split_part(numero_cautela, '-', 3)::integer) AS ultimo_seq
FROM public.cautelas
WHERE numero_cautela ~ '^CAU-[0-9]{4}-[0-9]+$'
GROUP BY organization_id, split_part(numero_cautela, '-', 2)::integer
ON CONFLICT (organization_id, ano) DO UPDATE SET ultimo_seq = GREATEST(public.cautela_contadores.ultimo_seq, EXCLUDED.ultimo_seq);

CREATE OR REPLACE FUNCTION public.criar_cautela_atomica(p_payload jsonb)
RETURNS public.cautelas
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org uuid := public.get_auth_user_organization_id_active();
  v_ano integer := EXTRACT(YEAR FROM now())::integer;
  v_seq integer;
  v_row public.cautelas%ROWTYPE;
  v_item text := NULLIF(p_payload->>'item_id', '');
BEGIN
  IF v_org IS NULL THEN
    RAISE EXCEPTION 'Usuário sem organização ativa' USING ERRCODE = '42501';
  END IF;
  IF NOT (public.is_super_admin() OR public.is_manager_of_org(v_org)
          OR public.has_logistica_editor() OR public.has_operacional_editor()) THEN
    RAISE EXCEPTION 'Permissão negada para registrar cautela' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.cautela_contadores (organization_id, ano, ultimo_seq)
  VALUES (v_org, v_ano, 1)
  ON CONFLICT (organization_id, ano)
  DO UPDATE SET ultimo_seq = public.cautela_contadores.ultimo_seq + 1
  RETURNING ultimo_seq INTO v_seq;

  IF v_item IS NOT NULL THEN
    PERFORM 1 FROM public.fleet WHERE id = v_item AND organization_id = v_org FOR UPDATE;
  END IF;

  INSERT INTO public.cautelas (
    organization_id, numero_cautela, item_id, tipo_item, item_nome, solicitante,
    matricula_solicitante, retirado_por, mtcl_cpf_retirada, data_retirada,
    data_prevista_devolucao, observacoes, conferencia_retirada, status
  ) VALUES (
    v_org,
    'CAU-' || v_ano || '-' || lpad(v_seq::text, 4, '0'),
    v_item,
    COALESCE(NULLIF(p_payload->>'tipo_item', ''), 'equipamento'),
    p_payload->>'item_nome',
    p_payload->>'solicitante',
    NULLIF(p_payload->>'matricula_solicitante', ''),
    p_payload->>'retirado_por',
    NULLIF(p_payload->>'mtcl_cpf_retirada', ''),
    COALESCE(NULLIF(p_payload->>'data_retirada', '')::timestamptz, now()),
    NULLIF(p_payload->>'data_prevista_devolucao', '')::timestamptz,
    NULLIF(p_payload->>'observacoes', ''),
    NULLIF(p_payload->>'conferencia_retirada', ''),
    'ativo'
  )
  RETURNING * INTO v_row;

  IF v_item IS NOT NULL THEN
    UPDATE public.fleet SET status = 'cautelado'
    WHERE id = v_item AND organization_id = v_org;
  END IF;

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.registrar_devolucao_cautela(
  p_cautela_id uuid,
  p_condicao text,
  p_observacoes_devolucao text DEFAULT NULL,
  p_data_devolucao timestamptz DEFAULT NULL,
  p_devolvido_por text DEFAULT NULL,
  p_conferencia_devolucao text DEFAULT NULL
)
RETURNS public.cautelas
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org uuid := public.get_auth_user_organization_id_active();
  v_row public.cautelas%ROWTYPE;
BEGIN
  IF v_org IS NULL THEN
    RAISE EXCEPTION 'Usuário sem organização ativa' USING ERRCODE = '42501';
  END IF;
  IF NOT (public.is_super_admin() OR public.is_manager_of_org(v_org)
          OR public.has_logistica_editor() OR public.has_operacional_editor()) THEN
    RAISE EXCEPTION 'Permissão negada para registrar devolução' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row FROM public.cautelas
  WHERE id = p_cautela_id AND organization_id = v_org FOR UPDATE;
  IF NOT FOUND OR v_row.status <> 'ativo' THEN
    RAISE EXCEPTION 'Cautela não encontrada ou já devolvida/cancelada.';
  END IF;

  UPDATE public.cautelas SET
    status = 'devolvido',
    data_devolucao_real = COALESCE(p_data_devolucao, now()),
    condicao_devolucao = p_condicao,
    observacoes_devolucao = p_observacoes_devolucao,
    conferencia_devolucao = p_conferencia_devolucao,
    devolvido_por = p_devolvido_por,
    updated_at = now()
  WHERE id = p_cautela_id
  RETURNING * INTO v_row;

  IF v_row.item_id IS NOT NULL THEN
    UPDATE public.fleet SET status = 'active'
    WHERE id = v_row.item_id AND organization_id = v_org;
  END IF;

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancelar_cautela_atomica(
  p_cautela_id uuid,
  p_motivo text
)
RETURNS public.cautelas
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org uuid := public.get_auth_user_organization_id_active();
  v_row public.cautelas%ROWTYPE;
BEGIN
  IF v_org IS NULL THEN
    RAISE EXCEPTION 'Usuário sem organização ativa' USING ERRCODE = '42501';
  END IF;
  IF NOT (public.is_super_admin() OR public.is_manager_of_org(v_org)
          OR public.has_logistica_editor() OR public.has_operacional_editor()) THEN
    RAISE EXCEPTION 'Permissão negada para cancelar cautela' USING ERRCODE = '42501';
  END IF;
  IF p_motivo IS NULL OR btrim(p_motivo) = '' THEN
    RAISE EXCEPTION 'O motivo do cancelamento é obrigatório.';
  END IF;

  SELECT * INTO v_row FROM public.cautelas
  WHERE id = p_cautela_id AND organization_id = v_org FOR UPDATE;
  IF NOT FOUND OR v_row.status <> 'ativo' THEN
    RAISE EXCEPTION 'Cautela não encontrada ou já devolvida/cancelada.';
  END IF;

  UPDATE public.cautelas SET
    status = 'cancelado',
    motivo_cancelamento = p_motivo,
    updated_at = now()
  WHERE id = p_cautela_id
  RETURNING * INTO v_row;

  IF v_row.item_id IS NOT NULL THEN
    UPDATE public.fleet SET status = 'active'
    WHERE id = v_row.item_id AND organization_id = v_org;
  END IF;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.criar_cautela_atomica(jsonb) FROM public, anon;
REVOKE ALL ON FUNCTION public.registrar_devolucao_cautela(uuid, text, text, timestamptz, text, text) FROM public, anon;
REVOKE ALL ON FUNCTION public.cancelar_cautela_atomica(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.criar_cautela_atomica(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_devolucao_cautela(uuid, text, text, timestamptz, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancelar_cautela_atomica(uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
