-- Onda 3 (F5-05/F5-06) tokens com validade + RPCs publicas minimas:
-- - personnel.portal_token / b3.token_link ganham hash sha256 + expires/rotated.
--   Backfill hash dos tokens atuais com validade de 90 dias (janela dual:
--   RPCs aceitam hash - gerados/revogados - e plaintext legado sem hash).
--   Trigger em INSERT/UPDATE mantem hash+validade dos defaults existentes.
-- - gerar/revogar portal e B3: SECURITY DEFINER, guard interno de papel
--   (pessoal editor ou instrucao editor, manager da org ou super) e org do
--   perfil ativo; gerar grava so o hash e devolve o plaintext 1x (zera a
--   coluna plaintext); revogar zera hash/plaintext/validade.
-- - get_public_escala_data: escalas e ferias filtradas pelo mes pedido
--   (a tela publica ja busca por mes); personnel mantem campos minimos atuais.
-- - get_public_extrato: sai whatsapp_chefe_socorro do retorno (a tela abre o
--   WhatsApp sem numero fixo quando o campo nao vem).
-- Rollback: restaurar as definicoes anteriores das 4 RPCs (ver git/historico
-- desta onda) e dropar colunas/funcoes novas; plaintext legado nao e alterado
-- no backfill (so rotations explicitas o zeram).

ALTER TABLE public.personnel
  ADD COLUMN IF NOT EXISTS portal_token_hash text,
  ADD COLUMN IF NOT EXISTS portal_token_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS portal_token_rotated_at timestamptz;

ALTER TABLE public.b3_whatsapp_cadastros
  ADD COLUMN IF NOT EXISTS token_link_hash text,
  ADD COLUMN IF NOT EXISTS token_link_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS token_link_rotated_at timestamptz;

UPDATE public.personnel
SET portal_token_hash = encode(sha256(convert_to(portal_token, 'UTF8')), 'hex'),
    portal_token_expires_at = now() + interval '90 days',
    portal_token_rotated_at = now()
WHERE portal_token IS NOT NULL AND portal_token_hash IS NULL;

UPDATE public.b3_whatsapp_cadastros
SET token_link_hash = encode(sha256(convert_to(token_link, 'UTF8')), 'hex'),
    token_link_expires_at = now() + interval '90 days',
    token_link_rotated_at = now()
WHERE token_link IS NOT NULL AND token_link_hash IS NULL;

CREATE OR REPLACE FUNCTION public.hash_personnel_portal_token()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.portal_token IS NOT NULL AND NEW.portal_token_hash IS NULL THEN
    NEW.portal_token_hash := encode(sha256(convert_to(NEW.portal_token, 'UTF8')), 'hex');
    NEW.portal_token_expires_at := COALESCE(NEW.portal_token_expires_at, now() + interval '90 days');
    NEW.portal_token_rotated_at := COALESCE(NEW.portal_token_rotated_at, now());
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_hash_personnel_portal_token ON public.personnel;
CREATE TRIGGER trg_hash_personnel_portal_token
  BEFORE INSERT OR UPDATE OF portal_token ON public.personnel
  FOR EACH ROW EXECUTE FUNCTION public.hash_personnel_portal_token();

CREATE OR REPLACE FUNCTION public.hash_b3_token_link()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.token_link IS NOT NULL AND NEW.token_link_hash IS NULL THEN
    NEW.token_link_hash := encode(sha256(convert_to(NEW.token_link, 'UTF8')), 'hex');
    NEW.token_link_expires_at := COALESCE(NEW.token_link_expires_at, now() + interval '90 days');
    NEW.token_link_rotated_at := COALESCE(NEW.token_link_rotated_at, now());
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_hash_b3_token_link ON public.b3_whatsapp_cadastros;
CREATE TRIGGER trg_hash_b3_token_link
  BEFORE INSERT OR UPDATE OF token_link ON public.b3_whatsapp_cadastros
  FOR EACH ROW EXECUTE FUNCTION public.hash_b3_token_link();

CREATE OR REPLACE FUNCTION public.gerar_portal_token(p_personnel_id bigint, p_validade_dias integer DEFAULT 90)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_org uuid := public.get_auth_user_organization_id_active();
  v_person_org uuid;
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
BEGIN
  IF v_org IS NULL THEN RAISE EXCEPTION 'Usuário sem organização ativa' USING ERRCODE = '42501'; END IF;
  SELECT organization_id INTO v_person_org FROM public.personnel WHERE id = p_personnel_id;
  IF v_person_org IS NULL THEN RAISE EXCEPTION 'Militar não encontrado.'; END IF;
  IF NOT public.is_super_admin() AND v_person_org <> v_org THEN
    RAISE EXCEPTION 'Permissão negada para este militar' USING ERRCODE = '42501';
  END IF;
  IF NOT (public.is_super_admin() OR public.is_manager_of_org(v_person_org) OR public.has_pessoal_editor()) THEN
    RAISE EXCEPTION 'Permissão negada para gerar link do portal' USING ERRCODE = '42501';
  END IF;
  UPDATE public.personnel SET
    portal_token = NULL,
    portal_token_hash = encode(sha256(convert_to(v_token, 'UTF8')), 'hex'),
    portal_token_expires_at = now() + (GREATEST(COALESCE(p_validade_dias, 90), 1) || ' days')::interval,
    portal_token_rotated_at = now()
  WHERE id = p_personnel_id;
  RETURN v_token;
END $$;

CREATE OR REPLACE FUNCTION public.revogar_portal_token(p_personnel_id bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_org uuid := public.get_auth_user_organization_id_active();
  v_person_org uuid;
BEGIN
  IF v_org IS NULL THEN RAISE EXCEPTION 'Usuário sem organização ativa' USING ERRCODE = '42501'; END IF;
  SELECT organization_id INTO v_person_org FROM public.personnel WHERE id = p_personnel_id;
  IF v_person_org IS NULL THEN RAISE EXCEPTION 'Militar não encontrado.'; END IF;
  IF NOT public.is_super_admin() AND v_person_org <> v_org THEN
    RAISE EXCEPTION 'Permissão negada para este militar' USING ERRCODE = '42501';
  END IF;
  IF NOT (public.is_super_admin() OR public.is_manager_of_org(v_person_org) OR public.has_pessoal_editor()) THEN
    RAISE EXCEPTION 'Permissão negada para revogar link do portal' USING ERRCODE = '42501';
  END IF;
  UPDATE public.personnel SET portal_token = NULL, portal_token_hash = NULL,
    portal_token_expires_at = NULL, portal_token_rotated_at = now()
  WHERE id = p_personnel_id;
END $$;

CREATE OR REPLACE FUNCTION public.gerar_token_link_b3(p_cadastro_id uuid, p_validade_dias integer DEFAULT 90)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_org uuid := public.get_auth_user_organization_id_active();
  v_cad_org uuid;
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
BEGIN
  IF v_org IS NULL THEN RAISE EXCEPTION 'Usuário sem organização ativa' USING ERRCODE = '42501'; END IF;
  SELECT organization_id INTO v_cad_org FROM public.b3_whatsapp_cadastros WHERE id = p_cadastro_id;
  IF v_cad_org IS NULL THEN RAISE EXCEPTION 'Cadastro não encontrado.'; END IF;
  IF NOT public.is_super_admin() AND v_cad_org <> v_org THEN
    RAISE EXCEPTION 'Permissão negada para este cadastro' USING ERRCODE = '42501';
  END IF;
  IF NOT (public.is_super_admin() OR public.is_manager_of_org(v_cad_org) OR public.has_instrucao_editor()) THEN
    RAISE EXCEPTION 'Permissão negada para gerar link de solicitação' USING ERRCODE = '42501';
  END IF;
  UPDATE public.b3_whatsapp_cadastros SET
    token_link = NULL,
    token_link_hash = encode(sha256(convert_to(v_token, 'UTF8')), 'hex'),
    token_link_expires_at = now() + (GREATEST(COALESCE(p_validade_dias, 90), 1) || ' days')::interval,
    token_link_rotated_at = now()
  WHERE id = p_cadastro_id;
  RETURN v_token;
END $$;

CREATE OR REPLACE FUNCTION public.revogar_token_link_b3(p_cadastro_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_org uuid := public.get_auth_user_organization_id_active();
  v_cad_org uuid;
BEGIN
  IF v_org IS NULL THEN RAISE EXCEPTION 'Usuário sem organização ativa' USING ERRCODE = '42501'; END IF;
  SELECT organization_id INTO v_cad_org FROM public.b3_whatsapp_cadastros WHERE id = p_cadastro_id;
  IF v_cad_org IS NULL THEN RAISE EXCEPTION 'Cadastro não encontrado.'; END IF;
  IF NOT public.is_super_admin() AND v_cad_org <> v_org THEN
    RAISE EXCEPTION 'Permissão negada para este cadastro' USING ERRCODE = '42501';
  END IF;
  IF NOT (public.is_super_admin() OR public.is_manager_of_org(v_cad_org) OR public.has_instrucao_editor()) THEN
    RAISE EXCEPTION 'Permissão negada para revogar link de solicitação' USING ERRCODE = '42501';
  END IF;
  UPDATE public.b3_whatsapp_cadastros SET token_link = NULL, token_link_hash = NULL,
    token_link_expires_at = NULL, token_link_rotated_at = now()
  WHERE id = p_cadastro_id;
END $$;

REVOKE ALL ON FUNCTION public.gerar_portal_token(bigint, integer) FROM public, anon;
REVOKE ALL ON FUNCTION public.revogar_portal_token(bigint) FROM public, anon;
REVOKE ALL ON FUNCTION public.gerar_token_link_b3(uuid, integer) FROM public, anon;
REVOKE ALL ON FUNCTION public.revogar_token_link_b3(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.gerar_portal_token(bigint, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revogar_portal_token(bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gerar_token_link_b3(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revogar_token_link_b3(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_colaborador_portal_by_token(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_person record;
  v_settings jsonb;
  v_escalas jsonb := '[]'::jsonb;
  v_avisos jsonb := '[]'::jsonb;
BEGIN
  SELECT id, name, war_name, graduation, rank, role, type, status, organization_id, cnh_expiry_date, cve_expiry_date
  INTO v_person
  FROM public.personnel
  WHERE status = 'Ativo'
    AND (
      (portal_token_hash = encode(sha256(convert_to(trim(p_token), 'UTF8')), 'hex')
       AND (portal_token_expires_at IS NULL OR portal_token_expires_at > now()))
      OR (portal_token_hash IS NULL AND portal_token = trim(p_token)
       AND (portal_token_expires_at IS NULL OR portal_token_expires_at > now()))
    )
  LIMIT 1;

  IF v_person.id IS NULL THEN
    RETURN jsonb_build_object('error', 'Link de acesso inválido ou colaborador inativo.');
  END IF;

  SELECT jsonb_build_object(
    'unit_name', ts.unit_name,
    'station_name', ts.station_name,
    'logo_url', ts.logo_url,
    'primary_color', ts.primary_color
  ) INTO v_settings
  FROM public.tenant_settings ts WHERE ts.organization_id = v_person.organization_id LIMIT 1;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', e.id, 'data', e.data, 'equipe', e.equipe, 'shift_type', e.shift_type
  ) ORDER BY e.data), '[]'::jsonb)
  INTO v_escalas
  FROM public.escalas e
  WHERE e.organization_id = v_person.organization_id
    AND e.data >= (CURRENT_DATE - interval '7 days')
    AND v_person.id = ANY(e.militares);

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', m.id, 'title', m.title, 'description', m.description, 'mission_date', m.mission_date, 'priority', m.priority
  ) ORDER BY m.mission_date DESC), '[]'::jsonb)
  INTO v_avisos
  FROM public.daily_missions m
  WHERE m.organization_id = v_person.organization_id
    AND m.mission_date >= CURRENT_DATE
    AND m.status <> 'concluida';

  RETURN jsonb_build_object(
    'person', to_jsonb(v_person),
    'tenant_settings', COALESCE(v_settings, '{}'::jsonb),
    'escalas', v_escalas,
    'missoes', v_avisos
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_public_b3_cadastro_por_token(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_org constant uuid := '00000000-0000-0000-0000-000000000001'::uuid;
  v_cadastro public.b3_whatsapp_cadastros%ROWTYPE;
BEGIN
  SELECT * INTO v_cadastro FROM public.b3_whatsapp_cadastros
   WHERE ativo = true
     AND (
       (token_link_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
        AND (token_link_expires_at IS NULL OR token_link_expires_at > now()))
       OR (token_link_hash IS NULL AND token_link = p_token
        AND (token_link_expires_at IS NULL OR token_link_expires_at > now()))
     )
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
$function$
;

CREATE OR REPLACE FUNCTION public.get_public_escala_data(p_org_slug text DEFAULT NULL::text, p_mes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_org_id uuid;
  v_target_slug text;
  v_mes text;
  v_settings jsonb;
  v_escalas jsonb := '[]'::jsonb;
  v_personnel jsonb := '[]'::jsonb;
  v_vacations jsonb := '[]'::jsonb;
  v_bcs jsonb := '[]'::jsonb;
BEGIN
  v_target_slug := COALESCE(NULLIF(trim(p_org_slug), ''), 'cbmsc-araquari');
  SELECT id INTO v_org_id FROM public.organizations WHERE lower(slug) = lower(v_target_slug) AND is_active = true LIMIT 1;
  IF v_org_id IS NULL THEN
    v_org_id := '00000000-0000-0000-0000-000000000001'::uuid;
  END IF;

  v_mes := COALESCE(NULLIF(trim(p_mes), ''), to_char(CURRENT_DATE, 'YYYY-MM'));

  SELECT jsonb_build_object(
    'unit_name', ts.unit_name,
    'station_name', ts.station_name,
    'logo_url', ts.logo_url,
    'primary_color', ts.primary_color
  ) INTO v_settings
  FROM public.tenant_settings ts WHERE ts.organization_id = v_org_id LIMIT 1;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', e.id, 'data', e.data, 'equipe', e.equipe,
    'militares', e.militares, 'shift_type', e.shift_type,
    'turma', e.turma, 'is_folga', e.is_folga,
    'manual_override', e.manual_override,
    'override_reason', e.override_reason, 'warnings', e.warnings
  ) ORDER BY e.data), '[]'::jsonb)
  INTO v_escalas
  FROM public.escalas e
  WHERE e.organization_id = v_org_id
    AND e.data >= (v_mes || '-01')::date
    AND e.data < ((v_mes || '-01')::date + interval '1 month')::date;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'war_name', p.war_name,
    'graduation', p.graduation, 'rank', p.rank, 'role', p.role,
    'type', p.type, 'status', p.status
  ) ORDER BY p.name), '[]'::jsonb)
  INTO v_personnel
  FROM public.personnel p
  WHERE p.organization_id = v_org_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', v.id, 'personnel_id', v.personnel_id,
    'start_date', v.start_date, 'end_date', v.end_date,
    'status', v.status, 'leave_type', v.leave_type,
    'day_count', v.day_count
  )), '[]'::jsonb)
  INTO v_vacations
  FROM public.personnel_vacations v
  WHERE v.organization_id = v_org_id
    AND v.start_date < ((v_mes || '-01')::date + interval '1 month')::date
    AND v.end_date >= (v_mes || '-01')::date;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', b.id, 'bombeiro_id', b.bombeiro_id, 'dia', b.dia,
    'horario_inicio', b.horario_inicio, 'horario_fim', b.horario_fim,
    'total_horas', b.total_horas
  )), '[]'::jsonb)
  INTO v_bcs
  FROM public.bc_selecionados b
  WHERE b.organization_id = v_org_id AND b.dia::text LIKE v_mes || '%';

  RETURN jsonb_build_object(
    'organization_id', v_org_id,
    'tenant_settings', COALESCE(v_settings, '{}'::jsonb),
    'escalas', v_escalas,
    'personnel', v_personnel,
    'vacations', v_vacations,
    'bc_selecionados', v_bcs
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_public_extrato(p_tipo text, p_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_org_id uuid;
  v_titulo text;
  v_local_tipo text;
  v_itens jsonb := '[]'::jsonb;
  v_grupos jsonb := '[]'::jsonb;
  v_cautelas jsonb := '[]'::jsonb;
  v_settings jsonb;
  v_whatsapp text;
BEGIN
  IF p_tipo = 'compartimento' THEN
    SELECT c.organization_id, c.nome, COALESCE(f.name, 'Viatura')
    INTO v_org_id, v_titulo, v_local_tipo
    FROM public.compartimentos_viatura c
    LEFT JOIN public.fleet f ON f.id = c.viatura_id
    WHERE c.id::text = p_id
    LIMIT 1;

    IF v_org_id IS NULL THEN
      RETURN jsonb_build_object('error', 'Compartimento não encontrado');
    END IF;

    v_local_tipo := 'Compartimento • ' || v_local_tipo;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', ci.id, 'item_name', ci.item_name, 'category', ci.category,
      'quantidade', ci.quantidade, 'is_active', ci.is_active,
      'sort_order', ci.sort_order, 'description', ci.description
    ) ORDER BY ci.sort_order NULLS LAST, ci.item_name), '[]'::jsonb)
    INTO v_itens
    FROM public.checklist_items ci
    WHERE ci.compartimento_id::text = p_id AND ci.is_active = true;

  ELSIF p_tipo = 'viatura' THEN
    SELECT f.organization_id, f.name, COALESCE(f.type, 'Viatura')
    INTO v_org_id, v_titulo, v_local_tipo
    FROM public.fleet f
    WHERE f.id = p_id
    LIMIT 1;

    IF v_org_id IS NULL THEN
      RETURN jsonb_build_object('error', 'Viatura ou local não encontrado');
    END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', comp.id, 'nome', comp.nome, 'posicao', comp.posicao, 'ordem', comp.ordem
    ) ORDER BY comp.ordem NULLS LAST, comp.nome), '[]'::jsonb)
    INTO v_grupos
    FROM public.compartimentos_viatura comp
    WHERE comp.viatura_id = p_id AND comp.ativo = true;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', ci.id, 'item_name', ci.item_name, 'category', ci.category,
      'quantidade', ci.quantidade, 'is_active', ci.is_active,
      'compartimento_id', ci.compartimento_id, 'viatura_id', ci.viatura_id,
      'sort_order', ci.sort_order, 'description', ci.description
    ) ORDER BY ci.sort_order NULLS LAST, ci.item_name), '[]'::jsonb)
    INTO v_itens
    FROM public.checklist_items ci
    WHERE ci.viatura_id = p_id AND ci.is_active = true;

  ELSE
    SELECT l.organization_id, l.nome, COALESCE(l.tipo, 'Local')
    INTO v_org_id, v_titulo, v_local_tipo
    FROM public.locais_equipamento l
    WHERE l.id::text = p_id
    LIMIT 1;

    IF v_org_id IS NULL THEN
      RETURN jsonb_build_object('error', 'Local não encontrado');
    END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', ci.id, 'item_name', ci.item_name, 'category', ci.category,
      'quantidade', ci.quantidade, 'is_active', ci.is_active,
      'sort_order', ci.sort_order, 'description', ci.description
    ) ORDER BY ci.sort_order NULLS LAST, ci.item_name), '[]'::jsonb)
    INTO v_itens
    FROM public.checklist_items ci
    WHERE ci.viatura_id = p_id AND ci.is_active = true;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'item_id', ca.item_id, 'item_nome', ca.item_nome,
    'solicitante', ca.solicitante, 'retirado_por', ca.retirado_por,
    'numero_cautela', ca.numero_cautela
  )), '[]'::jsonb)
  INTO v_cautelas
  FROM public.cautelas ca
  WHERE ca.organization_id = v_org_id AND ca.status = 'ativo';

  SELECT jsonb_build_object(
    'unit_name', ts.unit_name,
    'station_name', ts.station_name,
    'logo_url', ts.logo_url,
    'primary_color', ts.primary_color
  ) INTO v_settings
  FROM public.tenant_settings ts WHERE ts.organization_id = v_org_id LIMIT 1;


  RETURN jsonb_build_object(
    'organization_id', v_org_id,
    'titulo', v_titulo,
    'local_tipo', v_local_tipo,
    'itens', v_itens,
    'grupos', v_grupos,
    'cautelas', v_cautelas,
    'tenant_settings', COALESCE(v_settings, '{}'::jsonb)
  );
END;
$function$
;

NOTIFY pgrst, 'reload schema';
