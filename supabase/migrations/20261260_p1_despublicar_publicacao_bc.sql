-- P1: despublicar/cancelar publicação BC
-- Permite ao gestor cancelar a publicação de um ciclo BC (ex.: teste local),
-- voltando o status para 'processado', limpando notificado e removendo os BCs
-- das linhas de escalas do mês (preserva militares não-BC).

CREATE OR REPLACE FUNCTION public.despublicar_publicacao_bc(p_mes_referencia text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org uuid := public.get_auth_user_organization_id_active();
BEGIN
  IF v_org IS NULL THEN
    RAISE EXCEPTION 'Usuário sem organização ativa' USING ERRCODE = '42501';
  END IF;
  IF NOT (public.is_super_admin() OR public.is_manager_of_org(v_org) OR public.has_pessoal_editor()) THEN
    RAISE EXCEPTION 'Permissão negada para despublicar o ciclo BC' USING ERRCODE = '42501';
  END IF;

  -- Volta o ciclo para processado (permite nova reivindicação/publicação)
  UPDATE public.bc_ciclos
  SET status = 'processado'
  WHERE organization_id = v_org
    AND mes_referencia = p_mes_referencia;

  -- Reseta flag de notificação dos selecionados do mês
  UPDATE public.bc_selecionados
  SET notificado = false
  WHERE dia LIKE (p_mes_referencia || '%');

  -- Remove BCs das escalas do mês (mantém militares não-BC/BM)
  UPDATE public.escalas e
  SET militares = (
    SELECT COALESCE(array_agg(m), ARRAY[]::int[])
    FROM unnest(COALESCE(e.militares, ARRAY[]::int[])) AS m
    WHERE NOT EXISTS (
      SELECT 1 FROM public.personnel p
      WHERE p.id::text = m::text
        AND p.type = 'BC'
        AND (p.organization_id = v_org OR p.organization_id IS NULL)
    )
  ),
  updated_at = now()
  WHERE e.data >= (p_mes_referencia || '-01')::date
    AND e.data < ((p_mes_referencia || '-01')::date + interval '1 month')
    AND (
      organization_id = v_org
      OR (v_org = '00000000-0000-0000-0000-000000000001'::uuid AND (organization_id = v_org OR organization_id IS NULL))
    );

  RETURN 'despublicado';
END;
$$;

REVOKE ALL ON FUNCTION public.despublicar_publicacao_bc(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.despublicar_publicacao_bc(text) TO authenticated;

NOTIFY pgrst, 'reload schema';
