-- ============================================================
-- MIGRAÇÃO SAAS COMPLETA: MONETIZAÇÃO, PAYWALLS, MULTI-TENANCY & LOCK-IN
-- Data: 2026-12-02
-- Retrocompatibilidade garantida para PBM ARAQUARI (00000000-0000-0000-0000-000000000001)
-- ============================================================

-- 1. TABELA DE PLANOS OFICIAIS (saas_plans)
CREATE TABLE IF NOT EXISTS public.saas_plans (
  id VARCHAR(32) PRIMARY KEY,
  name VARCHAR(64) NOT NULL,
  description TEXT,
  price_monthly_cents INTEGER NOT NULL DEFAULT 0,
  price_yearly_cents INTEGER NOT NULL DEFAULT 0,
  limits JSONB NOT NULL DEFAULT '{}'::jsonb,
  features JSONB NOT NULL DEFAULT '{}'::jsonb,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.saas_plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "saas_plans_read_all" ON public.saas_plans;
CREATE POLICY "saas_plans_read_all" ON public.saas_plans FOR SELECT USING (true);

INSERT INTO public.saas_plans (id, name, description, price_monthly_cents, price_yearly_cents, limits, features, sort_order)
VALUES
  (
    'starter',
    'Starter',
    'Ideal para equipes pequenas saírem das planilhas e do papel.',
    19700,
    196800,
    '{"max_personnel": 20, "max_users": 3, "max_fleet": 3, "max_ai_monthly": 0}'::jsonb,
    '{"public_links": false, "b4_qr": false, "b3_module": true, "ai_ssci": false, "ai_b5": false, "bc_engine": false, "white_label_full": false, "custom_domain": false, "executive_pdf": false, "portal_colaborador": false}'::jsonb,
    1
  ),
  (
    'pro',
    'Pro',
    'Operação completa com White-Label dinâmico, QR Codes e IA.',
    49700,
    496800,
    '{"max_personnel": 80, "max_users": 25, "max_fleet": 15, "max_ai_monthly": 30}'::jsonb,
    '{"public_links": true, "b4_qr": true, "b3_module": true, "ai_ssci": true, "ai_b5": true, "bc_engine": false, "white_label_full": true, "custom_domain": false, "executive_pdf": true, "portal_colaborador": true}'::jsonb,
    2
  ),
  (
    'enterprise',
    'Enterprise',
    'Poder total, múltiplas bases, motor algorítmico e IA em escala.',
    129000,
    1290000,
    '{"max_personnel": -1, "max_users": -1, "max_fleet": -1, "max_ai_monthly": 250}'::jsonb,
    '{"public_links": true, "b4_qr": true, "b3_module": true, "ai_ssci": true, "ai_b5": true, "bc_engine": true, "white_label_full": true, "custom_domain": true, "executive_pdf": true, "portal_colaborador": true}'::jsonb,
    3
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  price_monthly_cents = EXCLUDED.price_monthly_cents,
  price_yearly_cents = EXCLUDED.price_yearly_cents,
  limits = EXCLUDED.limits,
  features = EXCLUDED.features,
  sort_order = EXCLUDED.sort_order;

-- 2. EXPANDIR TABELA organizations PARA ASSINATURAS E INTEGRAÇÕES POR TENANT
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS subscription_status VARCHAR(24) NOT NULL DEFAULT 'trialing',
  ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ DEFAULT (now() + interval '14 days'),
  ADD COLUMN IF NOT EXISTS current_period_end TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS billing_cycle VARCHAR(16) NOT NULL DEFAULT 'monthly',
  ADD COLUMN IF NOT EXISTS gateway_provider VARCHAR(24),
  ADD COLUMN IF NOT EXISTS gateway_customer_id TEXT,
  ADD COLUMN IF NOT EXISTS gateway_subscription_id TEXT,
  ADD COLUMN IF NOT EXISTS segment VARCHAR(32) NOT NULL DEFAULT 'bombeiros',
  ADD COLUMN IF NOT EXISTS integrations_config JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Proteger PBM ARAQUARI como Enterprise Lifetime (vitalício e isento, mantendo exatos números atuais)
UPDATE public.organizations
SET
  plan_tier = 'enterprise',
  subscription_status = 'lifetime',
  trial_ends_at = NULL,
  is_active = true,
  segment = 'bombeiros',
  integrations_config = COALESCE(integrations_config, '{}'::jsonb) || '{
    "whatsapp_chefe_socorro": "554788911948",
    "whatsapp_comandante": "5547988899591",
    "whatsapp_b4": "554734817549",
    "ai_profile": "cbmsc_sc"
  }'::jsonb
WHERE id = '00000000-0000-0000-0000-000000000001';

-- 3. EXPANDIR tenant_settings PARA TERMINOLOGIA E ONBOARDING
ALTER TABLE public.tenant_settings
  ADD COLUMN IF NOT EXISTS terminology JSONB NOT NULL DEFAULT '{"member_singular":"Militar","member_plural":"Militares","volunteer_label":"BC","base_label":"Sede / Base"}'::jsonb,
  ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS onboarding_steps JSONB NOT NULL DEFAULT '{"brand":true,"member":false,"fleet":false,"scale_or_mission":false}'::jsonb;

UPDATE public.tenant_settings
SET
  onboarding_completed = true,
  terminology = '{"member_singular":"Militar","member_plural":"Militares","volunteer_label":"BC","base_label":"PBM ARAQUARI"}'::jsonb
WHERE organization_id = '00000000-0000-0000-0000-000000000001';

-- 4. SUPER ADMIN, PORTAL DO COLABORADOR E EVIDÊNCIA FOTOGRÁFICA NA CONFERÊNCIA
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN NOT NULL DEFAULT false;

UPDATE public.profiles
SET is_super_admin = true
WHERE email = 'jvcbmsc@gmail.com';

ALTER TABLE public.personnel
  ADD COLUMN IF NOT EXISTS portal_token TEXT DEFAULT replace(gen_random_uuid()::text, '-', '');

UPDATE public.personnel
SET portal_token = replace(gen_random_uuid()::text, '-', '')
WHERE portal_token IS NULL;

CREATE INDEX IF NOT EXISTS idx_personnel_portal_token ON public.personnel(portal_token);

ALTER TABLE public.historico_conferencias_b4
  ADD COLUMN IF NOT EXISTS evidencia_foto_url TEXT;

-- 5. TABELA DE CONSUMO DE IA POR TENANT (ai_usage_logs)
CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL DEFAULT COALESCE(public.get_auth_user_organization_id(), '00000000-0000-0000-0000-000000000001'::uuid) REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID,
  feature VARCHAR(40) NOT NULL,
  tokens_estimate INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_org_date ON public.ai_usage_logs(organization_id, created_at);
ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_policy" ON public.ai_usage_logs;
CREATE POLICY "tenant_isolation_policy" ON public.ai_usage_logs
  FOR ALL TO authenticated
  USING (organization_id = public.get_auth_user_organization_id())
  WITH CHECK (organization_id = public.get_auth_user_organization_id());

-- 6. BUCKETS DE STORAGE PARA ASSETS DE TENANTS E EVIDÊNCIAS DE CONFERÊNCIA
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('tenant-assets', 'tenant-assets', true),
  ('conference-evidences', 'conference-evidences', true)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Public read tenant-assets and evidences') THEN
    CREATE POLICY "Public read tenant-assets and evidences" ON storage.objects
      FOR SELECT USING (bucket_id IN ('tenant-assets', 'conference-evidences'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Auth upload tenant-assets and evidences') THEN
    CREATE POLICY "Auth upload tenant-assets and evidences" ON storage.objects
      FOR INSERT TO authenticated WITH CHECK (bucket_id IN ('tenant-assets', 'conference-evidences'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Anon upload conference-evidences') THEN
    CREATE POLICY "Anon upload conference-evidences" ON storage.objects
      FOR INSERT TO anon WITH CHECK (bucket_id = 'conference-evidences');
  END IF;
END $$;

-- 7. FUNÇÃO AUXILIAR DE SUPER ADMIN E PROTEÇÃO EM PROFILES / ORGANIZATIONS
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_super_admin = true AND status = 'ativo'
  );
$$;

DROP POLICY IF EXISTS "organizations_select_all" ON public.organizations;
CREATE POLICY "organizations_select_member_or_super" ON public.organizations
  FOR SELECT TO authenticated
  USING (
    id = public.get_auth_user_organization_id()
    OR public.is_super_admin()
  );

-- Garantir que ninguém se auto-promova a super_admin no UPDATE do profile
DROP POLICY IF EXISTS "profiles_update_isolated" ON public.profiles;
CREATE POLICY "profiles_update_isolated" ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id OR public.is_manager_of_org(organization_id) OR public.is_super_admin())
  WITH CHECK (
    public.is_super_admin()
    OR (
      is_super_admin = false
      AND (
        public.is_manager_of_org(organization_id)
        OR (auth.uid() = id AND organization_id = public.get_auth_user_organization_id())
      )
    )
  );

-- 8. TRIGGERS DE QUOTA POR PLANO (NAO AFETA ORGANIZATIONS LIFETIME COMO PBM ARAQUARI)
CREATE OR REPLACE FUNCTION public.fn_check_org_plan_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_plan_tier text;
  v_sub_status text;
  v_trial_ends timestamptz;
  v_limits jsonb;
  v_max integer;
  v_current integer;
BEGIN
  SELECT o.plan_tier, o.subscription_status, o.trial_ends_at, p.limits
  INTO v_plan_tier, v_sub_status, v_trial_ends, v_limits
  FROM public.organizations o
  LEFT JOIN public.saas_plans p ON p.id = o.plan_tier
  WHERE o.id = NEW.organization_id;

  -- PBM ARAQUARI / Contas Lifetime não possuem bloqueio
  IF v_sub_status = 'lifetime' OR NEW.organization_id = '00000000-0000-0000-0000-000000000001'::uuid THEN
    RETURN NEW;
  END IF;

  IF v_sub_status = 'canceled' OR (v_sub_status = 'trialing' AND v_trial_ends IS NOT NULL AND v_trial_ends < now()) THEN
    RAISE EXCEPTION 'SUBSCRIPTION_INACTIVE: Assinatura expirada ou cancelada. Regularize o plano para continuar cadastrando.';
  END IF;

  IF TG_TABLE_NAME = 'personnel' THEN
    v_max := COALESCE((v_limits->>'max_personnel')::integer, -1);
    IF v_max > 0 THEN
      SELECT count(*) INTO v_current FROM public.personnel WHERE organization_id = NEW.organization_id AND status = 'Ativo';
      IF v_current >= v_max THEN
        RAISE EXCEPTION 'PLAN_LIMIT_REACHED:max_personnel:%', v_max;
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME = 'fleet' THEN
    IF NEW.type = 'Viatura' THEN
      v_max := COALESCE((v_limits->>'max_fleet')::integer, -1);
      IF v_max > 0 THEN
        SELECT count(*) INTO v_current FROM public.fleet WHERE organization_id = NEW.organization_id AND type = 'Viatura';
        IF v_current >= v_max THEN
          RAISE EXCEPTION 'PLAN_LIMIT_REACHED:max_fleet:%', v_max;
        END IF;
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME = 'profiles' THEN
    IF TG_OP = 'UPDATE' AND NEW.status = 'ativo' AND (OLD.status IS DISTINCT FROM 'ativo') THEN
      v_max := COALESCE((v_limits->>'max_users')::integer, -1);
      IF v_max > 0 THEN
        SELECT count(*) INTO v_current FROM public.profiles WHERE organization_id = NEW.organization_id AND status = 'ativo';
        IF v_current >= v_max THEN
          RAISE EXCEPTION 'PLAN_LIMIT_REACHED:max_users:%', v_max;
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_limit_personnel ON public.personnel;
CREATE TRIGGER trg_check_limit_personnel BEFORE INSERT ON public.personnel FOR EACH ROW EXECUTE FUNCTION public.fn_check_org_plan_limit();

DROP TRIGGER IF EXISTS trg_check_limit_fleet ON public.fleet;
CREATE TRIGGER trg_check_limit_fleet BEFORE INSERT ON public.fleet FOR EACH ROW EXECUTE FUNCTION public.fn_check_org_plan_limit();

DROP TRIGGER IF EXISTS trg_check_limit_profiles ON public.profiles;
CREATE TRIGGER trg_check_limit_profiles BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.fn_check_org_plan_limit();

-- 9. SEED DE ONBOARDING OPCIONAL PARA NOVOS CLIENTES SAAS
CREATE OR REPLACE FUNCTION public.seed_onboarding_template(p_org_id uuid, p_segment text DEFAULT 'bombeiros')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_existing_count integer;
  v_local_id uuid;
  v_vtr_id text;
  v_comp_id uuid;
  v_mil1_id bigint;
  v_mil2_id bigint;
  v_vtr_name text;
  v_cargo1 text;
  v_cargo2 text;
BEGIN
  SELECT count(*) INTO v_existing_count FROM public.fleet WHERE organization_id = p_org_id;
  IF v_existing_count > 0 THEN
    RETURN;
  END IF;

  IF p_segment = 'brigada' THEN
    v_vtr_name := 'BASE-BRIGADA-01 (Exemplo)';
    v_cargo1 := 'Coordenador de Brigada';
    v_cargo2 := 'Brigadista Líder';
  ELSIF p_segment = 'aph' THEN
    v_vtr_name := 'USA-01 (Exemplo)';
    v_cargo1 := 'Enfermeiro(a) Socorrista';
    v_cargo2 := 'Condutor Socorrista';
  ELSE
    v_vtr_name := 'ABTR-01 (Exemplo)';
    v_cargo1 := 'Chefe de Socorro';
    v_cargo2 := 'Combatente / Motorista';
  END IF;

  -- Local base
  INSERT INTO public.locais_equipamento (nome, tipo, descricao, ativo, organization_id)
  VALUES ('Almoxarifado / Reserva (Exemplo)', 'Local', 'Local demonstrativo criado no onboarding', true, p_org_id)
  RETURNING id INTO v_local_id;

  -- Viatura exemplo
  v_vtr_id := 'DEMO-VTR-' || substr(replace(p_org_id::text, '-', ''), 1, 8);
  INSERT INTO public.fleet (id, name, type, status, details, plate, location, organization_id)
  VALUES (v_vtr_id, v_vtr_name, 'Viatura', 'active', 'Ativo demonstrativo criado no onboarding. Você pode editar ou remover.', 'DEMO-0001', 'Sede Principal', p_org_id)
  ON CONFLICT (id) DO NOTHING;

  -- Compartimento exemplo
  INSERT INTO public.compartimentos_viatura (viatura_id, nome, descricao, posicao, ordem, ativo, organization_id)
  VALUES (v_vtr_id, 'Compartimento Principal (Exemplo)', 'Materiais de primeira resposta', 'Lateral Esquerda', 1, true, p_org_id)
  RETURNING id INTO v_comp_id;

  -- Itens de checklist exemplo
  INSERT INTO public.checklist_items (category, item_name, description, is_active, sort_order, viatura_id, compartimento_id, quantidade, organization_id)
  VALUES
    ('APH', 'Kit Trauma Completo (Exemplo)', 'Item de exemplo para conferência diária', true, 1, v_vtr_id, v_comp_id, 1, p_org_id),
    ('Combate a Incêndio Urbano', 'Mangote 1.5" (Exemplo)', 'Item de exemplo para conferência diária', true, 2, v_vtr_id, v_comp_id, 2, p_org_id),
    ('Salvamento em Altura', 'Corda 50m (Exemplo)', 'Item de exemplo para conferência diária', true, 3, v_vtr_id, v_comp_id, 1, p_org_id);

  -- Efetivo exemplo
  INSERT INTO public.personnel (name, war_name, graduation, rank, role, status, type, organization_id)
  VALUES ('Colaborador Exemplo 01', 'EXEMPLO 01', 'Líder', 'Equipe A', v_cargo1, 'Ativo', 'BM', p_org_id)
  RETURNING id INTO v_mil1_id;

  INSERT INTO public.personnel (name, war_name, graduation, rank, role, status, type, organization_id)
  VALUES ('Colaborador Exemplo 02', 'EXEMPLO 02', 'Operador', 'Equipe A', v_cargo2, 'Ativo', 'BM', p_org_id)
  RETURNING id INTO v_mil2_id;

  -- Missão de boas-vindas
  INSERT INTO public.daily_missions (title, description, mission_date, priority, status, responsible_name, location_address, organization_id)
  VALUES (
    'Conferir Ativos e Testar Checklist QR Code (Exemplo)',
    'Esta missão foi criada automaticamente para você testar o fluxo operacional. Edite, conclua ou remova quando desejar.',
    CURRENT_DATE,
    'media',
    'agendada',
    'EXEMPLO 01',
    'Sede Principal da Organização',
    p_org_id
  );
END;
$$;

-- 10. ATUALIZAR handle_new_user PARA ONBOARDING COMPLETO + TRIAL 14 DIAS + CORES NO SIGNUP
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_org_id uuid;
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

  IF v_is_new_org AND v_org_name <> '' THEN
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
    IF new.raw_user_meta_data->>'target_org_id' IS NOT NULL THEN
      BEGIN
        v_org_id := (new.raw_user_meta_data->>'target_org_id')::uuid;
      EXCEPTION WHEN OTHERS THEN
        v_org_id := '00000000-0000-0000-0000-000000000001'::uuid;
      END;
    ELSE
      v_org_id := '00000000-0000-0000-0000-000000000001'::uuid;
    END IF;

    INSERT INTO public.profiles (
      id, email, full_name, organization_id, status, is_manager, role, p_avisos, provider, created_at
    )
    VALUES (
      new.id, new.email, v_full_name, v_org_id, 'pendente', false, 'operador', 'reader', 'email', now()
    )
    ON CONFLICT (id) DO UPDATE SET
      organization_id = EXCLUDED.organization_id,
      full_name = COALESCE(EXCLUDED.full_name, profiles.full_name);
  END IF;

  RETURN new;
END;
$$;

-- 11. RPCs PÚBLICAS SEGURAS MULTI-TENANT (SEM QUEBRAR LINKS/QR ANTIGOS DE ARAQUARI)

-- 11a. Buscar organização exata por slug/código para link de convite sem expor carteira inteira
CREATE OR REPLACE FUNCTION public.get_org_public_summary_by_slug(p_slug text)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
AS $$
  SELECT jsonb_build_object(
    'id', o.id,
    'slug', o.slug,
    'name', o.name,
    'unit_name', ts.unit_name,
    'station_name', ts.station_name,
    'logo_url', ts.logo_url,
    'primary_color', ts.primary_color,
    'secondary_color', ts.secondary_color
  )
  FROM public.organizations o
  LEFT JOIN public.tenant_settings ts ON ts.organization_id = o.id
  WHERE lower(trim(o.slug)) = lower(trim(p_slug))
    AND o.is_active = true
  LIMIT 1;
$$;

-- 11b. Extrato Público multi-tenant (compatível com QR Codes antigos /extrato/:tipo/:id)
CREATE OR REPLACE FUNCTION public.get_public_extrato(p_tipo text, p_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
AS $$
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

  SELECT o.integrations_config->>'whatsapp_chefe_socorro'
  INTO v_whatsapp
  FROM public.organizations o WHERE o.id = v_org_id LIMIT 1;

  RETURN jsonb_build_object(
    'organization_id', v_org_id,
    'titulo', v_titulo,
    'local_tipo', v_local_tipo,
    'itens', v_itens,
    'grupos', v_grupos,
    'cautelas', v_cautelas,
    'tenant_settings', COALESCE(v_settings, '{}'::jsonb),
    'whatsapp_chefe_socorro', v_whatsapp
  );
END;
$$;

-- 11c. Escala Pública Multi-Tenant (se p_org_slug nulo, assume cbmsc-araquari)
CREATE OR REPLACE FUNCTION public.get_public_escala_data(p_org_slug text DEFAULT NULL, p_mes text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
AS $$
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

  SELECT COALESCE(jsonb_agg(e.* ORDER BY e.data), '[]'::jsonb)
  INTO v_escalas
  FROM public.escalas e
  WHERE e.organization_id = v_org_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'war_name', p.war_name,
    'graduation', p.graduation, 'rank', p.rank, 'role', p.role,
    'type', p.type, 'status', p.status
  ) ORDER BY p.name), '[]'::jsonb)
  INTO v_personnel
  FROM public.personnel p
  WHERE p.organization_id = v_org_id AND p.status = 'Ativo';

  SELECT COALESCE(jsonb_agg(v.*), '[]'::jsonb)
  INTO v_vacations
  FROM public.personnel_vacations v
  WHERE v.organization_id = v_org_id;

  SELECT COALESCE(jsonb_agg(b.*), '[]'::jsonb)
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
$$;

-- 11d. Portal do Colaborador por Token Mágico Individual
CREATE OR REPLACE FUNCTION public.get_colaborador_portal_by_token(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
AS $$
DECLARE
  v_person record;
  v_settings jsonb;
  v_escalas jsonb := '[]'::jsonb;
  v_avisos jsonb := '[]'::jsonb;
BEGIN
  SELECT id, name, war_name, graduation, rank, role, type, status, organization_id, cnh_expiry_date, cve_expiry_date
  INTO v_person
  FROM public.personnel
  WHERE portal_token = trim(p_token) AND status = 'Ativo'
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
$$;

-- 12. RPCs PARA SUPER ADMIN CONSOLE
CREATE OR REPLACE FUNCTION public.get_super_admin_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
AS $$
DECLARE
  v_orgs jsonb;
  v_total_ai integer;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Acesso negado: apenas Super Admin.';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', o.id,
    'name', o.name,
    'slug', o.slug,
    'plan_tier', o.plan_tier,
    'subscription_status', o.subscription_status,
    'trial_ends_at', o.trial_ends_at,
    'is_active', o.is_active,
    'segment', o.segment,
    'created_at', o.created_at,
    'users_count', (SELECT count(*) FROM public.profiles p WHERE p.organization_id = o.id AND p.status = 'ativo'),
    'personnel_count', (SELECT count(*) FROM public.personnel pe WHERE pe.organization_id = o.id),
    'fleet_count', (SELECT count(*) FROM public.fleet fl WHERE fl.organization_id = o.id AND fl.type = 'Viatura'),
    'ai_month_count', (SELECT count(*) FROM public.ai_usage_logs ai WHERE ai.organization_id = o.id AND ai.created_at >= date_trunc('month', now()))
  ) ORDER BY o.created_at ASC), '[]'::jsonb)
  INTO v_orgs
  FROM public.organizations o;

  SELECT count(*) INTO v_total_ai FROM public.ai_usage_logs WHERE created_at >= date_trunc('month', now());

  RETURN jsonb_build_object(
    'organizations', v_orgs,
    'total_ai_month', v_total_ai
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.super_admin_update_org(
  p_org_id uuid,
  p_plan_tier text,
  p_subscription_status text,
  p_is_active boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Acesso negado: apenas Super Admin.';
  END IF;

  -- Proteção: nunca desativar PBM ARAQUARI acidentalmente
  IF p_org_id = '00000000-0000-0000-0000-000000000001'::uuid AND p_is_active = false THEN
    RAISE EXCEPTION 'A organização matriz PBM ARAQUARI não pode ser desativada.';
  END IF;

  UPDATE public.organizations
  SET
    plan_tier = p_plan_tier,
    subscription_status = p_subscription_status,
    is_active = p_is_active,
    updated_at = now()
  WHERE id = p_org_id;
END;
$$;
