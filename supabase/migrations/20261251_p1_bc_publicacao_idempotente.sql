-- F6-08: publicação do ciclo BC idempotente (trava anti-repetição).
-- Hoje publicarEscala (frontend) grava escalas, marca 'publicado' e só
-- então dispara e-mails: clique duplo ou retry enviava tudo de novo, e uma
-- falha no meio não tinha como saber o que já tinha saído.
-- Agora a publicação começa REIVINDICANDO o ciclo numa RPC transacional:
--   reivindicar_publicacao_bc: 'aberto'/'encerrado'/'processado' -> 'publicando'
--     (advisory lock org+mês + FOR UPDATE); já 'publicado' -> 'ja_publicado'
--     e 'publicando' -> 'em_andamento' (o chamador NÃO repete efeito algum);
--     sem ciclo -> 'sem_ciclo' (fluxo legado segue sem trava, como hoje).
--   liberar_publicacao_bc: só quem reivindicou transiciona de volta —
--     'publicado' após gravar as escalas (antes dos e-mails) ou 'processado'
--     em caso de falha, liberando nova tentativa.
-- A Edge notificar_selecionados usa digest_envios (tipo 'bc_publicacao',
-- janela = mes_referencia) p/ não repetir o WhatsApp do mesmo ciclo.
-- Rollback: DROP das duas RPCs e restaurar o CHECK de digest_envios sem
-- 'bc_publicacao'; frontend volta ao fluxo sem reivindicação.

ALTER TABLE public.digest_envios
  DROP CONSTRAINT IF EXISTS digest_envios_tipo_check;

ALTER TABLE public.digest_envios
  ADD CONSTRAINT digest_envios_tipo_check
  CHECK (tipo IN ('daily_risk', 'notificar_b4', 'bc_publicacao'));

CREATE OR REPLACE FUNCTION public.reivindicar_publicacao_bc(p_mes_referencia text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org uuid := public.get_auth_user_organization_id_active();
  v_status text;
BEGIN
  IF v_org IS NULL THEN
    RAISE EXCEPTION 'Usuário sem organização ativa' USING ERRCODE = '42501';
  END IF;
  IF NOT (public.is_super_admin() OR public.is_manager_of_org(v_org) OR public.has_pessoal_editor()) THEN
    RAISE EXCEPTION 'Permissão negada para publicar o ciclo BC' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('bc-publicar:' || v_org::text || ':' || p_mes_referencia));

  SELECT status INTO v_status
  FROM public.bc_ciclos
  WHERE organization_id = v_org AND mes_referencia = p_mes_referencia
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 'sem_ciclo';
  END IF;

  IF v_status = 'publicado' THEN
    RETURN 'ja_publicado';
  END IF;
  IF v_status = 'publicando' THEN
    RETURN 'em_andamento';
  END IF;

  UPDATE public.bc_ciclos
  SET status = 'publicando'
  WHERE organization_id = v_org AND mes_referencia = p_mes_referencia;

  RETURN 'reivindicado';
END;
$$;

CREATE OR REPLACE FUNCTION public.liberar_publicacao_bc(p_mes_referencia text, p_novo_status text)
RETURNS void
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
    RAISE EXCEPTION 'Permissão negada para publicar o ciclo BC' USING ERRCODE = '42501';
  END IF;
  IF p_novo_status NOT IN ('publicado', 'processado') THEN
    RAISE EXCEPTION 'Status de liberação inválido: %', p_novo_status;
  END IF;

  UPDATE public.bc_ciclos
  SET status = p_novo_status
  WHERE organization_id = v_org
    AND mes_referencia = p_mes_referencia
    AND status = 'publicando';
END;
$$;

REVOKE ALL ON FUNCTION public.reivindicar_publicacao_bc(text) FROM public, anon;
REVOKE ALL ON FUNCTION public.liberar_publicacao_bc(text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.reivindicar_publicacao_bc(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.liberar_publicacao_bc(text, text) TO authenticated;
