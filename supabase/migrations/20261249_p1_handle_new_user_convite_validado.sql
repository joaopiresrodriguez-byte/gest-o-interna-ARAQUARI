-- F2-10/F5-07 (decisão do usuário 2026-12-15): cadastro não escolhe unidade no cliente.
-- Antes: target_org_id vindo do cadastro era aceito sem validar, e na falta
-- dele o usuário caía na org padrão fixa (matriz …0001).
-- Agora: convite só vale para organização EXISTENTE e ativa (perfil nasce
-- 'pendente', sem papéis — acesso só após aprovação do gestor da unidade).
-- Sem convite válido, o signup é self-serve: cria a PRÓPRIA organização
-- (pro/trialing/14 dias, gestor) igual ao caminho is_new_org.
-- Frontend: Login/AuthCallback param de convite só em sessionStorage e a URL
-- é limpa após a leitura (convite não fica em histórico/referrer).
-- Rollback: restaurar a definição anterior de handle_new_user() (git waves).

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_id uuid;
  v_target_org_id uuid;
  v_is_new_org boolean;
  v_org_name text;
  v_org_station text;
  v_full_name text;
  v_slug text;
  v_segment text;
  v_primary_color text;
  v_secondary_color text;
  v_logo_url text;
  v_seed_demo boolean;
  v_terminology jsonb;
BEGIN
  v_full_name := new.raw_user_meta_data->>'full_name';
  v_is_new_org := COALESCE((new.raw_user_meta_data->>'is_new_org')::boolean, false);
  v_org_name := TRIM(COALESCE(new.raw_user_meta_data->>'org_name', ''));
  v_org_station := TRIM(COALESCE(new.raw_user_meta_data->>'org_station', ''));
  v_segment := COALESCE(NULLIF(TRIM(new.raw_user_meta_data->>'segment'), ''), 'bombeiros');
  v_primary_color := COALESCE(NULLIF(TRIM(new.raw_user_meta_data->>'primary_color'), ''), '#b91c1c');
  v_secondary_color := COALESCE(NULLIF(TRIM(new.raw_user_meta_data->>'secondary_color'), ''), '#78350f');
  v_logo_url := NULLIF(TRIM(COALESCE(new.raw_user_meta_data->>'logo_url', '')), '');
  v_seed_demo := COALESCE((new.raw_user_meta_data->>'seed_demo')::boolean, false);

  -- Convite: só resolve para org existente e ativa; qualquer outro caso cai
  -- no caminho self-serve abaixo (nunca numa organização padrão fixa).
  v_target_org_id := NULL;
  IF NOT v_is_new_org AND new.raw_user_meta_data->>'target_org_id' IS NOT NULL THEN
    BEGIN
      SELECT id INTO v_target_org_id
      FROM public.organizations
      WHERE id = (new.raw_user_meta_data->>'target_org_id')::uuid AND is_active;
    EXCEPTION WHEN OTHERS THEN
      v_target_org_id := NULL;
    END;
  END IF;

  IF v_is_new_org OR v_target_org_id IS NULL THEN
    v_org_name := COALESCE(NULLIF(v_org_name, ''), 'Minha Organização');
    v_slug := lower(regexp_replace(v_org_name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || substr(md5(random()::text), 1, 4);

    IF v_segment = 'brigada' THEN
      v_terminology := '{"member_singular":"Brigadista","member_plural":"Brigadistas","volunteer_label":"Plantonista","base_label":"Planta / Unidade"}'::jsonb;
    ELSIF v_segment = 'aph' THEN
      v_terminology := '{"member_singular":"Socorrista","member_plural":"Socorristas","volunteer_label":"Apoio","base_label":"Base APH"}'::jsonb;
    ELSE
      v_terminology := '{"member_singular":"Bombeiro","member_plural":"Bombeiros","volunteer_label":"BC","base_label":"Sede / OBM"}'::jsonb;
    END IF;

    INSERT INTO public.organizations (name, slug, plan_tier, subscription_status, trial_ends_at, is_active, segment)
    VALUES (v_org_name, v_slug, 'pro', 'trialing', now() + interval '14 days', true, v_segment)
    RETURNING id INTO v_org_id;

    INSERT INTO public.tenant_settings (
      organization_id, unit_name, station_name, primary_color, secondary_color, logo_url, terminology
    )
    VALUES (
      v_org_id, v_org_name, COALESCE(NULLIF(v_org_station, ''), 'Central'), v_primary_color, v_secondary_color, v_logo_url, v_terminology
    )
    ON CONFLICT (organization_id) DO NOTHING;

    INSERT INTO public.profiles (
      id, email, full_name, organization_id, status, is_manager, role,
      p_avisos, p_operacional, p_ssci, p_pessoal, p_instrucao, p_logistica, p_social,
      provider, created_at
    )
    VALUES (
      new.id, new.email, v_full_name, v_org_id, 'ativo', true, 'gestor',
      'editor', 'editor', 'editor', 'editor', 'editor', 'editor', 'editor',
      'email', now()
    )
    ON CONFLICT (id) DO UPDATE SET
      organization_id = EXCLUDED.organization_id,
      status = 'ativo',
      is_manager = true,
      role = 'gestor',
      p_avisos = 'editor', p_operacional = 'editor', p_ssci = 'editor',
      p_pessoal = 'editor', p_instrucao = 'editor', p_logistica = 'editor', p_social = 'editor';

    IF v_seed_demo THEN
      PERFORM public.seed_onboarding_template(v_org_id, v_segment);
    END IF;
  ELSE
    INSERT INTO public.profiles (
      id, email, full_name, organization_id, status, is_manager, role, p_avisos, provider, created_at
    )
    VALUES (
      new.id, new.email, v_full_name, v_target_org_id, 'pendente', false, 'operador', 'reader', 'email', now()
    )
    ON CONFLICT (id) DO UPDATE SET
      organization_id = EXCLUDED.organization_id,
      full_name = COALESCE(EXCLUDED.full_name, profiles.full_name);
  END IF;

  RETURN new;
END;
$$;
