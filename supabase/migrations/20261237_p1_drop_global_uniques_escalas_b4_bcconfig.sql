-- Onda 2A (F6-10) parte 2: remove as constraints UNIQUE globais substituidas
-- pelas UNIQUEs por organizacao da 20261236. Seguro apos o deploy do frontend
-- com onConflict por organizacao (personnelService/b4RelatorioService em b5ba7a7)
-- e apos a validacao em transacao com rollback da inferencia ON CONFLICT
-- (organization_id, ...) nas tres tabelas (2026-12-14).
-- Rollback: recriar as constraints globais com os mesmos nomes/colunas.

ALTER TABLE public.escalas DROP CONSTRAINT IF EXISTS escalas_data_key;
ALTER TABLE public.b4_relatorios DROP CONSTRAINT IF EXISTS b4_relatorios_mes_ano_tipo_key;
ALTER TABLE public.bc_config_vagas DROP CONSTRAINT IF EXISTS bc_config_vagas_mes_referencia_dia_key;

NOTIFY pgrst, 'reload schema';
