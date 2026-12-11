-- ============================================================
-- STAGING-ONLY SCAFFOLD — NAO APLICAR EM PRODUCAO
-- Schema-base minimo p/ conseguir aplicar a migration de RLS
-- (20261126) num banco vazio e validar o isolamento multi-tenant.
-- As tabelas-base reais vivem so em producao (fora das migrations).
-- Colunas derivadas de src/services/types.ts + referencias das
-- migrations. Fidelidade total NAO e o objetivo; e validar policies.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------- organizations (FK target) ----------
CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY,
  slug text UNIQUE,
  name text,
  plan_tier text NOT NULL DEFAULT 'starter',
  subscription_status text,
  trial_ends_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  integrations_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.organizations (id, slug, name)
VALUES ('00000000-0000-0000-0000-000000000001', 'cbmsc-araquari', 'CBMSC Araquari')
ON CONFLICT (id) DO NOTHING;

-- ---------- profiles (usado pelas funcoes helper de RLS) ----------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY,
  email text,
  full_name text,
  organization_id uuid REFERENCES public.organizations(id),
  is_manager boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'ativo',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_manager boolean NOT NULL DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'ativo';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id);

-- ---------- tenant_settings ----------
CREATE TABLE IF NOT EXISTS public.tenant_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id),
  unit_name text,
  station_name text,
  primary_color text,
  secondary_color text,
  logo_url text,
  terminology jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------- tabelas operacionais (48 do isolamento) ----------
-- Stubs minimos: id PK. A migration 20261126 adiciona organization_id,
-- habilita RLS e cria tenant_isolation_policy em todas.
CREATE TABLE IF NOT EXISTS public.b1_courses (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.b3_solicitacoes_apoio (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), whatsapp_origem_id uuid);
CREATE TABLE IF NOT EXISTS public.b3_whatsapp_cadastros (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ativo boolean NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS public.b4_relatorios (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.baixa_patrimonio (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.bc_ciclos (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.bc_config_vagas (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.bc_intencoes (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.bc_selecionados (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.cautelas (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.checklist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_name text, category text, description text,
  is_active boolean, sort_order int, quantidade int,
  viatura_id text, compartimento_id uuid
);
CREATE TABLE IF NOT EXISTS public.compartimentos_viatura (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.daily_checklists (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.daily_missions (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.disciplinary_records (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.epi_deliveries (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.escala_alteracoes (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.escalas (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.fleet (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text, name text, status text, location text,
  local_id text, details jsonb, quantidade int, compartimento_id uuid
);
CREATE TABLE IF NOT EXISTS public.gu_reports (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.guarnicao_membros (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.guarnicoes (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.historico_conferencias_b4 (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.historico_graduacao (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.internal_notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.locais_equipamento (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nome text);
CREATE TABLE IF NOT EXISTS public.materias_apresentacoes (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.materias_instrucao (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.materias_videos (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.pending_notices (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.personnel (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, status text);
CREATE TABLE IF NOT EXISTS public.personnel_documents (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.personnel_vacations (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.product_receipts (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.purchases (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.rank_history (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.scale_audit_log (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.scale_configs (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.scale_exceptions (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.service_swaps (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.social_posts (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.ssci_analyses (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.ssci_chat_messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.ssci_chat_sessions (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.ssci_document_usage (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.ssci_normative_documents (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.training_schedule (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.user_access_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid());

-- Colunas exigidas por policies/triggers da migration 20261126
ALTER TABLE public.b3_whatsapp_cadastros ADD COLUMN IF NOT EXISTS ativo boolean NOT NULL DEFAULT true;
ALTER TABLE public.b3_solicitacoes_apoio ADD COLUMN IF NOT EXISTS whatsapp_origem_id uuid;
ALTER TABLE public.personnel ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.locais_equipamento ADD COLUMN IF NOT EXISTS nome text;

-- 13 tabelas que a migration assume ja terem organization_id (secao 4b faz SET DEFAULT).
ALTER TABLE public.b1_courses ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id);
ALTER TABLE public.baixa_patrimonio ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id);
ALTER TABLE public.cautelas ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id);
ALTER TABLE public.checklist_items ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id);
ALTER TABLE public.daily_missions ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id);
ALTER TABLE public.escalas ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id);
ALTER TABLE public.fleet ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id);
ALTER TABLE public.guarnicoes ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id);
ALTER TABLE public.historico_conferencias_b4 ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id);
ALTER TABLE public.locais_equipamento ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id);
ALTER TABLE public.personnel ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id);
ALTER TABLE public.product_receipts ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id);
ALTER TABLE public.training_schedule ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id);

-- Grants p/ testar RLS (nao privilegios): quem filtra e a policy.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated, anon;

-- Nenhuma migration versionada habilita RLS em profiles (20261124 so
-- habilita organizations/tenant_settings). Sem ENABLE, as policies de
-- profiles ficam inertes. Estado em producao DEVE ser conferido na janela
-- (pg_class.relrowsecurity). Migration preparada: 20261209_enable_rls_core_tables.sql
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_settings ENABLE ROW LEVEL SECURITY;
