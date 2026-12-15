# Auditoria Técnica — SIGORA / CBMSC Araquari (somente leitura)

> Modo: somente leitura. Migrations = histórico, não prova do estado do banco.
> Status por achado: CONFIRMADO NO CÓDIGO | HIPÓTESE (depende do banco/deploy) | NÃO VERIFICÁVEL.
> Org matriz: `00000000-0000-0000-0000-000000000001` (vitalícia).

## FASE 1 — INVENTÁRIO (concluída)

- `src/` 143 ts/tsx: pages 20, services 29, components 69 tsx, context 1 (`AuthContext.tsx`), hooks 4, utils 6, config 4, test 5.
- Edge Functions 8: ai-gateway, billing-checkout, billing-webhook, daily-risk-digest, notificar-b4, processar-ciclo-bc, sync-calendar, sync-sheets.
- Migrations 70; scripts raiz 11. Pasta vazia `gest-o-interna-ARAQUARI/` na raiz.
- Maiores arquivos: PatrimonioB4.tsx 2517, PessoalB1.tsx 2377, ConferenciaDiaria.tsx 1755, InstrucaoB3.tsx 1686, DashboardAvisos.tsx 1437, ExtratoEfetivoB1.tsx 1390, Operacional.tsx 1355, ScaleCalendar.tsx 1279, bcEscalaService.ts 1278, PainelRevisaoEscalaBC.tsx 1261.
- Deps mortas (CONFIRMADO, baixa): `@google/generative-ai` package.json:17 (0 imports), `workbox-window` package.json:55 (0 refs). `autoprefixer` usado em postcss.config.js:4 (legado c/ Tailwind 4). `groq-sdk` ativo via GroqService.ts:2.
- Migrations c/ mesmo prefixo: 20260820×4, 20261202×3, 20261203×3, 20260902×3, 20260810×3. DROP TABLE em 4 arquivos (20260624_rollback_phases_1_2_3, 20260820_bc_schema_cache_definitivo, 20260910_limpeza_tabelas_legado, 20261124_rollback_phase_1_saas); TRUNCATE 0; DROP POLICY em 27.

## FASE 2 — RLS

### Tabela corrente (cadeia de migrations; confirmar no banco real na Fase 8)

| Tabela(s) | RLS | Organization_id | Policies finais (cadeia) |
|---|---|---|---|
| 48 tabelas de `v_all_tenant_tables` (20261126) | ligada | sim (35 adicionadas em 20261126) | `tenant_isolation_policy` authenticated FOR ALL `organization_id = get_auth_user_organization_id()`; removidas as anteriores (incl. `USING (true)` pré-20261126) |
| `profiles` | ligada (20261209 no histórico) | sim | select own/manager-of-org; insert own; update own/manager c/ guard em trigger (20261208) |
| `organizations` | ligada | é a org | select_all USING(true) PUBLIC; insert signup anon+auth WITH CHECK(true); update manager-of-org + guard billing (20261208) |
| `tenant_settings` | ligada | sim | select_all USING(true) PUBLIC; insert/update/delete manager-of-org |
| `bc_access_tokens` | ligada | sim (20261217) | tenant_isolation authenticated; anon sem grant/policy |
| `audit_logs` (20261203) | ligada | sim | tenant_read p/ authenticated (org via helper) |
| `ai_usage_logs` (20261202) | ligada | sim | tenant_isolation authenticated |
| `saas_plans` (20261202) | ? (não lida integral) | não (catálogo global) | `saas_plans_read_all` SELECT USING(true) |
| `conferencia_itens` | ligada | **não** (fora das listas de 20261126) | `conferencia_all` FOR ALL USING(true) sem TO (PUBLIC) — ver achado F2-01 |
| demais tabelas fora das listas | ? | ? | NÃO VERIFICÁVEL sem o banco (Fase 8) |

### Achados

**F2-01 · `conferencia_itens` fora do isolamento, policy `USING (true)` para PUBLIC — ALTA (CONFIRMADO NO CÓDIGO / HIPÓTESE no prod)**
- `supabase/migrations/20260814_add_status_item_to_conferencia_itens.sql:50`: `CREATE POLICY "conferencia_all" ON public.conferencia_itens FOR ALL USING (true);` (sem TO = PUBLIC, incl. anon; sem WITH CHECK = USING vale p/ escrita).
- Reproduzir: `grep -rn conferencia_itens supabase/migrations/20261126_fix_rls_multi_tenant_isolation.sql` → 0 ocorrências (ausente de `v_all_tenant_tables` e de `v_tables_missing_org`, linhas 170–258).
- Impacto: qualquer papel com grant lê/escreve/apaga itens de conferência de todas as orgs; tabela sem `organization_id` nas migrations lidas.

**F2-02 · `organizations_select_all` e `tenant_settings_select_all` USING (true) sem TO (PUBLIC) — MÉDIA**
- `20261126_fix_rls_multi_tenant_isolation.sql:318-319`: `CREATE POLICY "organizations_select_all" ... FOR SELECT USING (true);`
- `20261126_fix_rls_multi_tenant_isolation.sql:332-333`: `CREATE POLICY "tenant_settings_select_all" ... FOR SELECT USING (true);`
- Reproduzir: `sed -n '316,322p;330,335p' supabase/migrations/20261126_fix_rls_multi_tenant_isolation.sql`
- Impacto: anon/authenticated enumeram organizações (plano/status) e tenant_settings de todos os tenants, se houver grant SELECT p/ anon (padrão Supabase). HIPÓTESE quanto a grants.

**F2-03 · Signup de organização: INSERT liberado + plano escolhido no INSERT — ALTA/MÉDIA (HIPÓTESE)**
- `20261126:320-321`: `CREATE POLICY "organizations_insert_signup" ... FOR INSERT TO authenticated, anon WITH CHECK (true);`
- O trigger `guard_organizations_billing_columns` (20261208_protect...sql:53-73) só atua em BEFORE UPDATE; nada impede INSERT com `plan_tier`/`subscription_status` arbitrários.
- Reproduzir: `grep -n "organizations_insert_signup" supabase/migrations/20261126_fix_rls_multi_tenant_isolation.sql`

**F2-04 · Usuário `pendente` passa no isolamento de tenant — ALTA (CONFIRMADO NO CÓDIGO)**
- `20261126:14-20` `get_auth_user_organization_id()` retorna a org **sem checar `profiles.status`**; a `tenant_isolation_policy` (linha 295) usa só essa função.
- Trigger de signup cria perfil da org-alvo como `'pendente'` (20261202_saas_monetization_and_scale.sql:448): `VALUES (new.id, ..., 'pendente', false, 'operador', 'reader', 'email', now())`.
- Reproduzir: `sed -n '14,20p' supabase/migrations/20261126_fix_rls_multi_tenant_isolation.sql`
- Impacto: JWT de usuário ainda não aprovado acessa dados da org via REST (bloqueio atual é só no frontend — Fase 5). Contraponto: `is_manager_of_org` exige `status='ativo'` (linha 31).

**F2-05 · Manager pode se auto-promover a super_admin — MÉDIA/ALTA (CONFIRMADO NO CÓDIGO)**
- `20261208_protect_profiles_and_orgs_columns.sql:19-21`: `SELECT COALESCE(is_manager, false) OR COALESCE(is_super_admin, false) INTO v_is_admin ...` — manager é tratado como admin e o bloco de reversão (linhas 24–35: is_manager, is_super_admin, status, organization_id, p_*) não roda para ele.
- Reproduzir: `sed -n '19,35p' supabase/migrations/20261208_protect_profiles_and_orgs_columns.sql`

**F2-06 · Proteção de colunas é só no UPDATE; INSERT próprio sem guard — MÉDIA (HIPÓTESE)**
- `profiles_insert_own` (20261126:352-353): `WITH CHECK (auth.uid() = id)` — não restringe `is_manager`/`is_super_admin`/`status`/`organization_id` no INSERT; o guard é `BEFORE UPDATE` (20261208:38-41).
- Janela prática é pequena (trigger de signup cria a linha), mas a policy em si é fraca. Reproduzir: `sed -n '348,365p' supabase/migrations/20261126_fix_rls_multi_tenant_isolation.sql`

**F2-07 · Storage: buckets públicos + upload anon em evidências — MÉDIA (CONFIRMADO NO CÓDIGO)**
- `20261202_saas_monetization_and_scale.sql:145-149`: `('tenant-assets', ..., true), ('conference-evidences', ..., true)`.
- `:154-155` SELECT sem TO p/ os dois buckets; `:162-163` `FOR INSERT TO anon WITH CHECK (bucket_id = 'conference-evidences')`; sem policies de UPDATE/DELETE/tamanho/mime nas linhas lidas.
- Reproduzir: `sed -n '145,166p' supabase/migrations/20261202_saas_monetization_and_scale.sql`

**F2-08 · SECURITY DEFINER sem `SET search_path` em lote — MÉDIA (CONFIRMADO NO CÓDIGO)**
- `20261202_saas_monetization_and_scale.sql`: 10× `SECURITY DEFINER`, 0× `search_path` (grep -c). Também sem search_path: `20261210_tighten_public_rpcs.sql:27` (`STABLE SECURITY DEFINER` seguido direto de `AS $function$`), `20261203_fix_public_escala_personnel_status.sql:5`, `20260728_webhook_daily_missions_sheets.sql:19`, `20260810_trigger_sync_escalas_sheets.sql:12`.
- Reproduzir: `grep -c "SECURITY DEFINER" supabase/migrations/20261202_saas_monetization_and_scale.sql` e `grep -c search_path <mesmo arquivo>`.
- Impacto: hijack via objetos temporários em funções DEFINER sem search_path fixa (clássico); explorabilidade depende de permissões de CREATE no schema do chamador (HIPÓTESE).

**F2-09 · Policies anon históricas e estado final — resolvido no histórico, confirmar no banco**
- 20261126 seção 6 criou 16 policies `anon_*` (SELECT/INSERT/DELETE em bc_*, b3_*, personnel, escalas públicas) — ex.: `anon_delete_bc_intencoes` (linha ~380) permitia DELETE anônimo.
- `20261211_drop_anon_read_policies.sql` dropa 7; `20261215_drop_remaining_anon_policies.sql` dropa as demais (personnel, bc_*, b3_*). Restam anon: `organizations_insert_signup`, SELECTs PUBLIC de organizations/tenant_settings (F2-02), storage (F2-07).
- Reproduzir: `grep -rn "DROP POLICY" supabase/migrations/20261211_drop_anon_read_policies.sql supabase/migrations/20261215_drop_remaining_anon_policies.sql`

**F2-10 · Signup permite escolher a organização (target_org_id) — por design, com ressalva F2-04**
- `src/pages/Login.tsx:253`: `target_org_id: signupType === 'existing' ? targetOrgId : undefined` (dentro de `options.data` do signUp, linhas 240–258).
- Trigger (20261202:433-435) usa o metadata como org do perfil `pendente`. Sem auto-aprovação como manager, mas com acesso de tenant conforme F2-04.

### Respostas diretas (Fase 2)
- USING/WITH CHECK (true) sobreviventes na cadeia: organizations SELECT (PUBLIC), tenant_settings SELECT (PUBLIC), organizations INSERT signup (anon+auth), `conferencia_itens` FOR ALL (PUBLIC), `saas_plans` SELECT (pública); demais `USING (true)` pré-20261126 foram removidos na seção 4 **apenas para as 48 tabelas da lista**.
- Anon INSERT/UPDATE/DELETE na cadeia final: organizations INSERT; storage INSERT (conference-evidences); demais anon da seção 6/20261126 caem em 20261211/20261215. (UPDATE/DELETE anon não sobrevivem no histórico lido.)
- Fora das listas de isolamento: `conferencia_itens` (F2-01); globais `saas_plans`; tratadas à parte: organizations/profiles/tenant_settings; pós-20261126 com policy própria: audit_logs, ai_usage_logs, bc_access_tokens.
- profiles/organizations: UPDATE comum está protegido por triggers (20261208) — p_* e billing de non-admin/super são revertidos; furos: manager→super_admin (F2-05), INSERT signup (F2-03/F2-06).
- `profiles.status`: helpers de manager exigem `'ativo'` minúsculo (20261126:31,46); frontend grava `'ativo'` (GestaoUsuarios.tsx:296) — consistente p/ profiles. `get_auth_user_organization_id` ignora status (F2-04). Sem tratamento de NULL além de COALESCE nos guards.
- Arquivos abertos nesta fase: 20261126 (linhas 150–270, 308–413, 14–46 via grep), 20261208_protect (integral), 20261202 monetization (linhas 126–170, 415–470 via sed/grep), 20261217 (conhecida), Login.tsx (240–258). **Não abertos integralmente:** demais migrations — consultadas via grep (CREATE POLICY/ENABLE RLS/USING true/SECURITY DEFINER/storage/status).

## FASE 3 — EDGE FUNCTIONS

Resumo por função (auth no código / papel-org / service_role / CORS / env ausente):

| Função | Auth no código | Papel+org | service_role | CORS | Env ausente |
|---|---|---|---|---|---|
| ai-gateway | sim (getUser via anon+header) | profile `status==='ativo'`, plano/quota por org | sim (admin p/ profile/plano/log) | `*` | GROQ ausente → 503 (fechado) |
| billing-checkout | sim (getUser) | `is_manager` obrigatório; org do profile | sim | `*` | gateway ausente → 503 (fechado) |
| billing-webhook | assinatura (Asaas token / Stripe HMAC) | n/a (evento) | sim | sem CORS (ok p/ webhook) | secret ausente → 401 (fechado) |
| daily-risk-digest | **não** (`serve(async () =>`) | filtra orgs ativas/pro/lifetime na query | sim | sem CORS | Z-API ausente → não envia (retorna false) |
| notificar-b4 | **não** (`serve(async (_req)`) | itera orgs ativas; destino de `integrations_config.whatsapp_b4` | sim | sem CORS | idem |
| processar-ciclo-bc | **não** | parcial (desempate matriz no helper; loop de BCs sem `organization_id`) | sim | `*` | Z-API ausente → tokens gerados, 0 envios |
| sync-calendar | **não** | não (payload do chamador) | não (Google SA; fallback REST anon/service) | `*` | SA ausente → 400 (fechado) |
| sync-sheets | **não** | não (payload do chamador) | não (Google SA) | sem CORS | SA ausente → throw/500; erro do Google ignorado → `ok:true` |

**F3-01 · CRÍTICA — `processar-ciclo-bc` devolve tokens e aceita anon como chamador (CONFIRMADO NO CÓDIGO).**
- `supabase/functions/processar-ciclo-bc/index.ts:128`: `const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);` (service_role incondicional; nenhum `getUser`/checagem de papel no serve, linhas 122–141).
- O frontend chama com chave anon pública: `src/services/bcEscalaService.ts:419`: `'Authorization': \`Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}\`,` → o gateway (verify_jwt) aceita esse JWT; qualquer pessoa com a anon key (pública no bundle) pode invocar todas as actions.
- Actions e retornos: `abrir_ciclo_dia15|dia20` (143) retorna `links` com token por BC (210–219) + blast WhatsApp; `abrir_ciclo_manual` (224) idem (288–298); `enviar_links` (303) retorna `links` com token (390–398) + reenvio WhatsApp; `buscar_tokens` (467) retorna **todos os tokens do mês** (486–496: `token: tk.token, link: ...?token=...`); `notificar_selecionados` (498) blast WhatsApp, retorna contagem; `encerrar_ciclo_dia26` (403) só fecha ciclo; `rodar_motor_selecao` (422) só encerra e retorna contagem (motor roda no frontend); `auto` abre dia15–25 / encerra ≥26.
- Reproduzir: `grep -n "acao ===\|Bearer.*ANON_KEY" supabase/functions/processar-ciclo-bc/index.ts src/services/bcEscalaService.ts`
- Impacto: enumeração de tokens = impersonar qualquer BC no `/bc-intencao?token=`; blasts de WhatsApp arbitrários; abertura/encerramento de ciclos por terceiros. Idempotência parcial: token existente é reutilizado (select antes de insert) nas aberturas; `enviar_links` reenvia sem trava.

**F3-02 · CRÍTICA — `sync-calendar` sem auth no código + exclusão em massa no calendário (CONFIRMADO NO CÓDIGO).**
- Serve não valida `Authorization`/papel (linhas 116–132: lê `payload` e age); CORS `*` (linhas 118–125).
- `supabase/functions/sync-calendar/index.ts:181-190`: lista eventos no intervalo das `escalas` do chamador e `for (const ev of existingEvents) { await deleteEvent(token, ev.id); }` — apaga TUDO no intervalo antes de recriar.
- ID de destino: `:131-132` `const { ... calendarId } = payload; const targetCalendarId = calendarId || CALENDAR_ID;` — `targetCalendarId` **nunca é usado** (grep mostra só as linhas 131–132); helpers usam o `CALENDAR_ID` global (linhas 87/98/107). Chamador não redireciona o calendário (seguro por acidente), mas o parâmetro é código morto enganoso.
- Default hardcoded do calendário: `:4` `Deno.env.get('GOOGLE_CALENDAR_ID') || '16_22chsocorrista@cbm.sc.gov.br'` (tipo: ID de calendário hardcoded).
- Reproduzir: `grep -n "targetCalendarId\|deleteEvent" supabase/functions/sync-calendar/index.ts`

**F3-03 · ALTA — `sync-sheets` sem auth no código; escrita arbitrária na planilha; erro do Google vira `ok:true` (CONFIRMADO).**
- Serve (linhas 187–233) não valida header/papel/segredo; payload `{type, table, record, sheetId}` do chamador; `targetSheetId` (linha ~191) declarado e **não usado** pelos helpers (que usam `SHEET_ID` global, linhas 75/97/116).
- UPDATE localiza linha por `record.id` do chamador (`buscarLinhaNoSheet`) e sobrescreve; INSERT sempre append (retry de webhook = duplicado; sem idempotência).
- `appendToSheet`/`updateSheetRow` não checam `res.ok`; handler retorna `{ ok: true, table, type }` mesmo se o Google falhou (falha aberta de relatório).
- Mapeamento expõe p/ planilha: `:131` `[r.id, r.name, ..., r.email, r.phone, r.cpf]` (por desenho, destino é a planilha do tenant).

**F3-04 · MÉDIA — `daily-risk-digest` e `notificar-b4` invocáveis por quem tem a anon key (CONFIRMADO NO CÓDIGO).**
- `daily-risk-digest/index.ts:29`: `serve(async () => {` — ignora a requisição; `:32-33` service_role direto. Efeito: WhatsApp p/ gestores das orgs pro/enterprise/lifetime (linhas 52–76).
- `notificar-b4/index.ts:36`: `serve(async (_req) => {` — idem; envia resumo/pendências B4 (linhas 67–108) a cada chamada, sem trava de idempotência.
- Sem checagem no código, a barreira é só o gateway: se `verify_jwt` aceita anon (JWT válido), qualquer um dispara. HIPÓTESE sobre a config do gateway (não verificável em modo leitura); o desenho das outras duas frontends (chamada com Bearer do usuário) mostra o padrão esperado.

**F3-05 · billing-webhook: assinatura OK, replay sem janela — BAIXA/MÉDIA (CONFIRMADO).**
- Asaas: token comparado com `!==` (linha 21) e ausente → 401 (fechado). Stripe: HMAC-SHA256 manual (56–76) sem checagem de tolerância do timestamp → evento antigo pode ser reenviado (efeito limitado: `current_period_end` = agora+31/365d, não acumula).
- Sem tabela de idempotência de eventos: duplicidade do gateway só repete o mesmo UPDATE (inócuo na prática).
- Payload sem formato conhecido → `200 {ignored:true}` sem tocar no banco (ok).

**F3-06 · billing-checkout: sem idempotência no Asaas — MÉDIA (CONFIRMADO).**
- Auth + `is_manager` (43–52) e org/preço vêm do servidor (profile/plans) ✓. Mas toda chamada cria **nova assinatura Asaas** (linhas 124–148) sem reaproveitar `gateway_subscription_id` existente → clique duplo/retry = assinaturas duplicadas no gateway.
- `appUrl` cai p/ header `origin` (linha 72) se `PUBLIC_APP_URL` ausente — manager malicioso só afeta a própria org (baixo).

**F3-07 · ai-gateway: o padrão correto (CONFIRMADO).**
- Autentica via `getUser` com header do chamador (26–43), exige `profile.status === 'ativo'` (51–57: aqui o pendente é bloqueado, contrastando com F2-04), plano/quota por org (68–105), allowlist de modelos e teto de tokens/mensagens (113–118), log de uso pós-chamada. Ressalvas: quota check-then-act (corrida paralela fura o limite); `temperature` sem validação de tipo; CORS `*` mitigado pela auth obrigatória. Env GROQ ausente → 503.

**Arquivos abertos nesta fase:** ai-gateway (integral), billing-checkout (integral), billing-webhook (integral), daily-risk-digest (integral), sync-calendar (integral), sync-sheets (integral), processar-ciclo-bc (linhas 122–145, 208–222, 286–300, 388–400, 467–497 via sed/grep + mapa de actions), notificar-b4 (36–40 via sed; corpo lido na sessão anterior), bcEscalaService.ts (linhas do grep 406/419). **Não abertos:** config.toml do Supabase (verify_jwt por função — algumas pastas de functions podem ter arquivos além do index.ts não listados aqui).

## FASE 4 — INTEGRAÇÕES E SCRIPTS

**F4-01 · CRÍTICA — Apps Script sem autenticação: e-mail arbitrário, delete e escrita em qualquer planilha compartilhada (CONFIRMADO NO CÓDIGO / HIPÓTESE no deploy).**
- `scripts/google-apps-script.js:12`: `function doPost(e) {` — lê `payload.action` sem validar token/segredo algum; cabeçalho (linhas 3–5) instrui implantar como Web App com acesso "Qualquer um" executando como o dono.
- `:58` `MailApp.sendEmail(recipient, subject, body, emailOptions);` — recipient/subject/body do chamador (ação `sendEmail`, linhas 46–66).
- `:104` `delSheet.deleteRow(delRowIndex);` — ação `delete` abre `payload.spreadsheetId` arbitrário (linhas 73–92) e apaga a linha cuja chave o chamador informar.
- `:20` folder padrão hardcoded `payload.folderId || '1g-Aby4GnKZUNRenTpPiXMhJj38LStWHO'` (tipo: ID de pasta do Drive hardcoded) + ação `createSpreadsheet`.
- Ação padrão (sync) também aceita `spreadsheetId`/sheet/key do chamador (linhas 119–186).
- Reproduzir: `grep -n "function doPost\|MailApp.sendEmail\|deleteRow" scripts/google-apps-script.js`
- Impacto: a URL do webhook é `VITE_GOOGLE_SHEETS_WEBHOOK_URL` (vai ao bundle do frontend — uso em `bcEscalaService.ts:1160`); quem a obtém dispara e-mail como CBMSC, apaga linhas e escreve em qualquer planilha compartilhada como Editor com a conta do dono. Ausência de token de webhook é o achado central.

**F4-02 · JWT anon hardcoded em migration (triggers de sync) — BAIXA/MÉDIA (tipo: JWT anon).**
- `supabase/migrations/20260810_trigger_sync_escalas_sheets.sql:23` — `_anon := 'eyJ…'` (JWT de papel anon; valor omitido por regra). Fallback quando `app.supabase_anon` (GUC) está vazia (linhas 17–24).
- A irmã `20260728_webhook_daily_missions_sheets.sql:24-30` lê GUCs `app.supabase_url`/`app.supabase_anon` com fallback placeholder literal (`YOUR_PROJECT_REF`/`YOUR_ANON_KEY`) — sem GUC, posta p/ URL placeholder (pg_net assíncrono falha em silêncio).
- Reproduzir: `grep -n "eyJ" supabase/migrations/20260810_trigger_sync_escalas_sheets.sql | sed 's/eyJ.*/eyJ<redacted>/'`
- Nota: são GUCs `app.*` (triggers), distintas das `app.settings.*` dos crons (20261216/18) — dois esquemas de configuração coexistindo. Anon é pública por desenho; o problema é o padrão (segredo no histórico git p/ quando for service_role).

**F4-03 · sync-calendar: paginação ausente (teto de 300 eventos) — MÉDIA (CONFIRMADO).**
- `supabase/functions/sync-calendar/index.ts:81`: `maxResults: '300'` e `listEventsInRange` (72–91) ignora `nextPageToken` → intervalos com >300 eventos não são 100% apagados na varredura pré-upsert (F3-02), restando eventos velhos/duplicados.
- Reproduzir: `grep -n "nextPageToken\|maxResults" supabase/functions/sync-calendar/index.ts` (só maxResults).
- sync-sheets contraponto: `buscarLinhaNoSheet` lê a coluna inteira `A:A` (sem paginação necessária) — custo O(n) por UPDATE, sem limite explícito.

**F4-04 · Triggers pg_net: só INSERT/UPDATE; DELETE nunca propaga — BAIXA (CONFIRMADO).**
- `20260810...sql:44-49`: `AFTER INSERT OR UPDATE ON public.escalas`; idem daily_missions (20260728). Exclusão no banco não remove linha da planilha (sync-sheets também ignora `type=DELETE`, Fase 3).

**F4-05 · Scripts de deploy: token visível + `git add .` + push main automáticos — MÉDIA (CONFIRMADO).**
- `scripts/deploy-bc-function.sh:23`: `read -p "   Cole seu Supabase Access Token: " SUPABASE_TOKEN` (sem `-s`: ecoa no terminal); idem `deploy-missions.sh:25,35,44` (token, project ref, anon key).
- `deploy-missions.sh:74` `git -C "$PROJECT_DIR" add .` + commit + `push origin main` (linha 84) — commita tudo que não estiver ignorado, sem revisão do staged.
- `deploy-bc-function.sh:55-56` ainda manda aplicar `20261020_bc_access_tokens.sql` (policies públicas — superada por 20261217) e `20261020_bc_cron_jobs.sql` (sintaxe `ON CONFLICT` inválida — superada por 20261216).
- Reproduzir: `grep -n "read -p\|git -C.*add\|push origin" scripts/deploy-*.sh`

**F4-06 · Scripts de staging sem trava de ambiente — MÉDIA (CONFIRMADO).**
- `scripts/apply-staging.mjs:13-36`: aplica **todas** as migrations em ordem no banco de `PGHOST/PGUSER/PGPASSWORD` do ambiente, sem allowlist de host/projeto nem confirmação — com credenciais de prod nas variáveis, roda DROP TABLEs do histórico em produção.
- `scripts/staging-validate.mjs:29-37`: insere organizations/profiles/personnel/cautelas de teste e apaga por prefixo `TEST-` — em prod poluiria e apagaria dados reais com nomes TEST-.
- `scripts/test-google-sync.js:39-48,118`: posta payloads de teste no webhook real do Apps Script (sem auth — ver F4-01) lendo a URL do ambiente.
- `scripts/audit_call_sites.sh:70,75`: auditoria somente leitura (procura JWTs em migrations e `.env` rastreados) — padrão correto.

**Arquivos abertos:** google-apps-script.js (integral, 204 linhas), 20260810 (integral), 20260728 (1–45), deploy-missions.sh (55–96 + grep), deploy-bc-function.sh/audit_call_sites.sh (via grep), staging-*.mjs (via grep de escrita/conexão), test-google-sync.js (via grep). **Não abertos integralmente:** verify_fixes.ts, staging-base-schema.sql, precheck_seguranca.sql (listados; conteúdo não lido nesta fase).

## FASE 5 — FRONTEND, SESSÃO E AUTORIZAÇÃO NO CLIENTE

**F5-01 · ALTA — `reader/editor/manager` é predominantemente controle de UI; RLS por tenant concede FOR ALL sem papel funcional (CONFIRMADO NO CÓDIGO / HIPÓTESE no prod).**
- Rotas por módulo exigem `p_*`, mas isso só decide renderização: `src/App.tsx:276-282` (`profile?.p_pessoal === 'reader' || ... === 'editor'`).
- A policy-base das tabelas do tenant é apenas organizacional: `supabase/migrations/20261126_fix_rls_multi_tenant_isolation.sql:295`: `FOR ALL TO authenticated USING (organization_id = get_auth_user_organization_id())` (sem status, `p_*` ou manager).
- Exemplo destrutivo visível: `PainelRevisaoEscalaBC.tsx:356-363` expõe “Link de Teste” sem checar manager/editor; `bcEscalaService.ts:887-889` apaga tokens/ciclo e `:896-905` cria ciclo.
- `canUseFeature` também é fail-open no cliente: `AuthContext.tsx:350` `if (!plan?.features) return true;`; a tela de assinatura (`App.tsx:264-265`) não substitui autorização server-side nas tabelas.
- Reproduzir: `grep -n "p_pessoal\|tenant_isolation_policy\|handleGerarLinkTeste" src/App.tsx src/components/b1/PainelRevisaoEscalaBC.tsx supabase/migrations/20261126_fix_rls_multi_tenant_isolation.sql`
- Impacto: usuário autenticado da org pode chamar PostgREST diretamente e ignorar botões/rotas; a proteção real depende de policies específicas por tabela (perfis têm manager em parte). Contraponto: RPCs Super Admin conferem `is_super_admin()` no servidor (20261202:736-738, 782-784).

**F5-02 · ALTA/MÉDIA — Gate de status é frontend e aceita `status` NULL/vazio; timeout de 24h é controlável pelo usuário (CONFIRMADO NO CÓDIGO).**
- `App.tsx:322-324` e `:355`: só desvia quando `profile.status && profile.status !== 'ativo'` — perfil com status NULL/'' entra em `AppLayout`.
- `AuthCallback.tsx:91-96` repete o padrão no caminho por ID.
- O relógio da sessão é `cbmsc_session_start_time` em localStorage: `AuthContext.tsx:91-100` lê/apaga a chave e chama `signOut`; `:226-228` cria se ausente; `:284-285` reinicia em todo `SIGNED_IN`.
- A sessão Supabase continua persistente e auto-renovável: `supabase.ts:42-48` (`persistSession: true`, `autoRefreshToken: true`, storage local).
- Reproduzir: `grep -n "profile.status &&\|SESSION_START_KEY\|persistSession\|autoRefreshToken" src/App.tsx src/context/AuthContext.tsx src/services/supabase.ts`
- Impacto: apagar/alterar a chave local prorroga a sessão no cliente; combinado ao F2-04 (helper ignora status), bloqueio de pendente/inativo não é garantia no servidor.

**F5-03 · ALTA/MÉDIA — Chaves de IA/pesquisa no browser e fallback Groq direto contornam o ai-gateway (CONFIRMADO NO CÓDIGO / HIPÓTESE de uso atual).**
- A tela SSCI guarda chaves em localStorage: `SSCI.tsx:26-28` lê `MANUAL_GROQ_KEY`/`MANUAL_GOOGLE_KEY`; `:327-330` grava sem expiração.
- O botão de configurações aparece para qualquer usuário da org Araquari, não só manager/super_admin: `SSCI.tsx:352` `(profile?.is_super_admin || organization?.slug === 'cbmsc-araquari')`.
- `GroqService.ts:21-24` usa só a chave local; se o gateway falhar por motivo não-bloqueante, `:123-129` instancia `new Groq({ apiKey, dangerouslyAllowBrowser: true })` e chama o provedor do browser.
- `SearchService.ts:11-22` também aceita `MANUAL_GOOGLE_KEY`/`VITE_GOOGLE_SEARCH_API_KEY` e coloca a chave na query string da URL.
- Reproduzir: `grep -n "MANUAL_GROQ_KEY\|MANUAL_GOOGLE_KEY\|dangerouslyAllowBrowser\|VITE_GOOGLE_SEARCH_API_KEY" src/pages/SSCI.tsx src/services/GroqService.ts src/services/SearchService.ts`
- Impacto: chave em workstation compartilhada persiste para qualquer XSS/roubo local; insider com chave própria Groq pode bypassar quota/plano do gateway. Não foi lido `.env*`, portanto “chave atualmente configurada em prod” é HIPÓTESE.

**F5-04 · ALTA/MÉDIA — XSS armazenado potencial nos geradores de impressão via `document.write` sem escape (CONFIRMADO NO CÓDIGO / HIPÓTESE de exploração).**
- `src/utils/cautelaPdfGenerator.ts:275-289` interpola diretamente `${cautela.observacoes}`, `${cautela.observacoes_devolucao}` e `${cautela.motivo_cancelamento}`; `:300` interpola `${cautela.retirado_por}`; grava com `printWindow.document.write(html)` em `:326-328`.
- Mesmo padrão B1: `ExportSection.tsx:531` `${person.name}`, `:582` `${obs}`, `:627` `document.write`; `ExtratoMensalB1.tsx:452-454` `${item.militarNome}`/`${item.detalhes}`, `:468` `document.write`.
- Não há `dangerouslySetInnerHTML` no grep inicial, mas os templates de impressão contornam o escape do React.
- Reproduzir: `grep -rn "document.write\|escapeHtml" src/utils/cautelaPdfGenerator.ts src/components/b1/ExportSection.tsx src/components/b1/ExtratoMensalB1.tsx`
- Impacto: campo editável com HTML/script pode executar na janela de impressão de outro usuário; como a sessão está em localStorage (F5-02), o alvo pode ter credencial roubada. Exploit depende de origem do popup/CSP/usuário que imprime.

**F5-05 · MÉDIA — Tokens de portal/B3 ficam na URL, sem expiração/revogação visível no frontend (CONFIRMADO NO CÓDIGO).**
- Portal: `PortalColaborador.tsx:28` lê `?token=` e `:41-43` chama RPC; cópia do link em `PessoalB1.tsx:1120` (`/meu-plantao?token=${p.portal_token}`).
- A coluna nasce sem expiração: `20261202...sql:114-120` (`portal_token ... DEFAULT replace(gen_random_uuid()...)` + índice); o RPC `:687` só exige igualdade e `status='Ativo'`; nenhum rotate/revoke foi encontrado via grep.
- B3: `token_link` nasce `UNIQUE DEFAULT gen_random_uuid()` (`20260902...sql:13`); RPC 20261214:23-27 só filtra `token_link`, `ativo=true` e org — sem validade temporal.
- Contraponto BC: escrita por token checa prazo em `20261213...sql:357` (`status <> 'aberto' OR now() > data_encerramento`).
- Reproduzir: `grep -rn "portal_token\|token_link\|searchParams.get('token')" src supabase/migrations/20261202_saas_monetization_and_scale.sql supabase/migrations/20261214_public_b3_cadastro_rpc.sql`
- Impacto: link vazado em histórico, logs, proxy, referer ou screenshot funciona como credencial até inativação/revogação manual no banco.

**F5-06 · MÉDIA — Portal/escala/extrato públicos expõem escopos maiores que a página exibida (CONFIRMADO NA CADEIA / HIPÓTESE no prod).**
- `EscalaPublica.tsx:10-11,34-37` aceita `mes`/`org` por query, mas `20261212_tighten_escalas_vacations_rpc.sql:65-66` retorna escalas só por org (sem filtro de mês); `:74-75` todo `personnel` da org; `:84-85` todas as `personnel_vacations` da org.
- `ExtratoPublico.tsx:42,74-83` usa `:tipo/:id` sem token; `20261202...sql:576-578` devolve todas as cautelas ativas da org e `:588-600` inclui `whatsapp_chefe_socorro`.
- Reproduzir: `sed -n '60,88p' supabase/migrations/20261212_tighten_escalas_vacations_rpc.sql; sed -n '570,602p' supabase/migrations/20261202_saas_monetization_and_scale.sql`
- Impacto: enumeração por slug/ID expõe histórico de escalas/férias, roster completo, cautelas e WhatsApp do chefe; é desenho público, mas sem minimização temporal/operacional.

**F5-07 · MÉDIA/BAIXA — OAuth por e-mail tenta trocar a PK do perfil; convite Google vem de localStorage (CONFIRMADO NO CÓDIGO / HIPÓTESE de efeito).**
- `AuthCallback.tsx:37-41` busca perfil por e-mail antes do ID; `:58-68` se o ID difere, faz `update({ id: userId, provider: 'google', ... }).eq('email', userEmail)`.
- A policy corrente exige dono ou manager da org: `20261126...sql:358-364`; o guard de colunas sensíveis (20261208:24-35) não fixa `id`, mas o USING tende a bloquear usuário comum.
- Para novo usuário, `:102-118` usa `localStorage.sig_invited_org_id` (fallback matriz) como `organization_id` do insert pendente sem revalidar convite no passo OAuth; signup por e-mail usa `target_org_id` em `Login.tsx:254` (ver F2-10).
- Reproduzir: `grep -n "profileByEmail\|id: userId\|sig_invited_org_id\|target_org_id" src/pages/AuthCallback.tsx src/pages/Login.tsx`
- Impacto: fluxo pode falhar silenciosamente (update 0 linhas não checado) e a escolha de org no cliente reforça o desenho F2-04/F2-10; não há evidência de takeover no código isolado.

**F5-08 · BAIXA — Sem CSP/headers versionados para o app (HIPÓTESE).**
- `vercel.json:1-8` só tem `rewrites`; grep por `Content-Security-Policy|X-Frame-Options|Referrer-Policy` em `index.html`, `vercel.json`, `vite.config.ts` retornou 0.
- Reproduzir: `grep -rn "Content-Security-Policy\|X-Frame-Options\|Referrer-Policy" index.html vercel.json vite.config.ts`
- Impacto: se o hosting não injeta headers fora do repo, reduz defesa em profundidade contra XSS/clickjacking; confirmar no deploy real na Fase 8.

**Arquivos abertos:** AuthContext.tsx (integral), App.tsx (1–455 em faixas), supabase.ts (integral), AuthCallback.tsx (integral), tenant.ts (integral), Login.tsx (55–284), GestaoUsuarios.tsx (215–324 + grep), SuperAdmin.tsx (1–90), AssinaturaPlanos.tsx (290–334 + grep), GroqService.ts (1–170), SearchService.ts (integral), SSCI.tsx (315–359), PortalColaborador.tsx (1–80), PessoalB1.tsx (1105–1139), bcEscalaService.ts (285–414, 865–964), PainelRevisaoEscalaBC.tsx (145–199, 340–374), cautelaPdfGenerator.ts (230–329 + início via sed), ExtratoB4.tsx (110–199), vercel.json/index.html (parcial), migrations 20261126/20261208/20261212/20261213/20261214/20261217 e trechos 20261202 via sed/grep. **Não abertos integralmente:** páginas públicas completas, demais componentes de impressão, service worker/PWA e headers reais do hosting.

## FASE 6 — SERVIÇOS, ESCRITAS E INTEGRIDADE

**F6-01 · MÉDIA/ALTA — `BaseService` genérico sem `organization_id`, sem paginação por padrão e com hard delete (CONFIRMADO NO CÓDIGO).**
- `baseService.ts:57-77`: `getAll` seleciona por tabela/campos e só aplica `.range` se houver `page/pageSize`; sem filtro de organização. `getById:111-117` e `update:204-212` filtram só `id`.
- `cleanPayload:143-168` remove apenas objetos aninhados/chaves listadas; mantém `id`, `organization_id`, status e arrays enviados pelo chamador.
- `delete:235-240` faz DELETE físico por `id`, sem soft-delete/auditoria; retorno de erro não distingue 0 linhas sem `.select()`.
- Grep em `src/services`: 0 ocorrências de `.eq('organization_id', ...)`; isolamento depende de RLS/default do banco (F2/F5).
- Reproduzir: `grep -rn "eq('organization_id'" src/services --include='*.ts'` → 0; `sed -n '57,98p;204,256p' src/services/baseService.ts`
- Impacto: qualquer tabela nova/sem RLS/default correto herda exposição; listagens grandes podem truncar no limite do PostgREST (HIPÓTESE de configuração) e exclusões somem histórico operacional.

**F6-02 · ALTA/MÉDIA — `syncScheduler` marca “synced” sem prova, sem claim/lock e com retries infinitos (CONFIRMADO NO CÓDIGO).**
- `syncScheduler.ts:179-186`: timer de 5 min iniciado no app (`main.tsx:31`) em cada aba/cliente.
- `processPendingForTable:98-115`: lê `pending/failed` (limit 50) sem org/claim/order, envia registro ao `sync-sheets` com anon (`:53-60`) e incrementa `processed` mesmo se a atualização de status falhar.
- `callEdgeFunction:65-69`: HTTP 200 sem `ok:false` (inclusive JSON nulo/ausente) vira sucesso; `updateSyncStatus:81-85` ignora o erro retornado pelo Supabase.
- `triggerSync:141-147`: após marcar pending, dispara varredura completa fire-and-forget.
- Reproduzir: `sed -n '48,115p;141,186p' src/services/syncScheduler.ts`
- Impacto: múltiplos clientes processam os mesmos registros; falha do Google suprimida pela Edge (F3) pode virar `synced`; registro “venenoso” volta a cada 5 min sem backoff/teto no código do cliente.

**F6-03 · ALTA — Alterações de escala são multi-tabela sem transação; vários updates têm erro ignorado e reversão apaga histórico (CONFIRMADO NO CÓDIGO).**
- `scaleAdjustmentService.ts:18-53`: insere exceção, depois atualiza `escalas` sem checar erro e loga auditoria sem checar erro (`logAudit:67-69`); `removeException:58-65` apaga só a exceção, sem reverter escala/auditoria.
- Trocas mútuas/individuais (`:159-195`, `:230-279`) atualizam 2 escalas com retorno ignorado; se a escala não existe, ainda gravam histórico e retornam sucesso.
- Transferência (`:296-388`) e desligamento (`:405-490`) fazem delete/update/insert em sequência sem transação; no desligamento, encurtar férias (`:459-463`) não recalcula `day_count`.
- Reversão (`:534-609`) só desfaz trocas; para outros tipos cai no fim (`:593-597`) e apaga o registro em `escala_alteracoes`, retornando sucesso (`:609`).
- Reproduzir: `grep -n "await supabase.from('escalas').update\|removeException\|delete().eq('id', alteracaoId)" src/services/scaleAdjustmentService.ts`
- Impacto: escala publicada, histórico e auditoria podem divergir silenciosamente; “reverter” transferência/desligamento pode destruir a evidência sem desfazer o efeito.

**F6-04 · ALTA/MÉDIA — Limites de negócio são check-then-act e falham aberto em erro de leitura (CONFIRMADO NO CÓDIGO).**
- Trocas B1: `personnelService.ts:302-314` retorna `0` em erro; `addServiceSwap:317-325` lê contagens e só depois insere (corrida paralela fura o limite de 2/mês).
- Trocas de escala: `scaleAdjustmentService.ts:90-121` retorna `{total:0}` em erro/vazio; validações em `:142-150` e `:215-225` ocorrem antes das escritas.
- Número de cautela: `cautelaService.ts:18-45` calcula `max+1` por leitura e `:61` insere depois — duas sessões podem gerar o mesmo número (impacto depende de UNIQUE no banco).
- Estoque APH: `estoqueAphService.ts:154-189` e `:259-299` leem saldo, calculam em memória e atualizam por `id` sem condição/versionamento — lost update entre conferentes.
- Reproduzir: `grep -n "return 0\|total: 0\|maxSequencial\|saldoAtual" src/services/personnelService.ts src/services/scaleAdjustmentService.ts src/services/cautelaService.ts src/services/estoqueAphService.ts`
- Impacto: erro transitório vira “sem trocas/saldo livre”; concorrência pode exceder limites, duplicar cautela e perder movimentações de estoque.

**F6-05 · MÉDIA/ALTA — Cautelas/estoque usam fallback por nome e aceitam sucesso sem confirmar a segunda escrita (CONFIRMADO NO CÓDIGO).**
- Criação: `cautelaService.ts:79-97` em erro tipo UUID tenta `item_id: null`; `:104-122` marca `fleet.status='cautelado'` por ID e, se falhar, por `name` (sem `.limit`, pode afetar homônimos).
- Devolução/cancelamento (`:138-178`, `:188-224`) não exigem `status='ativo'` na cautela nem derivam `item_id` do registro — chamador pode baixar duas vezes ou liberar item ainda cautelado por outro termo.
- Estoque: `estoqueAphService.ts:142-145` escolhe item por nome aproximado (`includes`); `:182-203` ignora erro do update principal/checklist e ainda retorna sucesso em `:216-224`; `movimentarEstoque:292-301` também retorna `true` sem checar o update.
- Reproduzir: `grep -n "item_id: null\|eq('name'\|estoqueAphService\|novoSaldo" src/services/cautelaService.ts src/services/estoqueAphService.ts`
- Impacto: cautela sem vínculo, vários itens alterados por nome, saldo “atualizado” só no retorno da tela e divergência entre `fleet`, `checklist_items` e histórico em JSON.

**F6-06 · MÉDIA — Conferência diária mistura cache local, DB e JSON em `fleet.details`, mas retorna `true` mesmo com falha remota (CONFIRMADO NO CÓDIGO).**
- Chave local é só por data: `conferenciaService.ts:29-31` (`conferencia_diaria_${hoje}`), sem org/usuário/viatura; leitura mescla local, pendências, `conferencia_itens` e fallback em `fleet.details` (`:54-128`).
- Escrita grava local antes (`:192-193`); erro no upsert cai para update em `fleet.details` sem checar erro (`:241-244`); falhas de histórico/baixa/compras são engolidas em catches (`:253-375`).
- Apesar disso, `:378` retorna `true` sempre que há `rawId`.
- Reproduzir: `sed -n '28,47p;192,248p;370,379p' src/services/conferenciaService.ts`
- Impacto: em workstation compartilhada, cache de outro usuário/org pode aparecer como conferência feita; side-effects (histórico, baixa, compras, débito APH) podem não ter ocorrido sem sinal ao operador.

**F6-07 · MÉDIA — Fallbacks de schema tentam salvar payload reduzido/tabela legada após qualquer erro (CONFIRMADO NO CÓDIGO).**
- Logística: `logisticsService.ts:132-196` tenta completo → núcleo sem `cadastrado_por` → colunas pt-BR legadas; Camada 3 roda também fora do `if isSchemaError` e retorna sucesso mesmo perdendo autoria.
- Instrução: `instrucoesService.ts:111-126` em qualquer erro de update tenta só `{status}` (apesar do log dizer status+observações), perdendo `observacoes`/auditoria.
- B3: `b3SolicitacoesService.ts:147-180` qualquer erro no update completo tenta básico e descarta `tipo_deferimento/referencia`; `deferir:199-275` captura falha ao criar matéria/treino/missão e ainda marca deferida.
- Pessoal: `personnelService.ts:245-282` se `rank_history` falhar, grava em `historico_graduacao` e reconstrói o objeto como se fosse a mesma entidade.
- Reproduzir: `grep -n "Camada 3\|Tentando salvar apenas\|Tentativa com colunas estendidas\|historico_graduacao" src/services/logisticsService.ts src/services/instrucoesService.ts src/services/b3SolicitacoesService.ts src/services/personnelService.ts`
- Impacto: schema real fica mascarado por compatibilidade infinita; deferimento pode ficar sem integração, auditoria some e histórico se bifurca entre tabelas/formats.

**F6-08 · ALTA/MÉDIA — Motor/publicação BC sem atomicidade: status e contadores avançam antes/sem confirmar efeitos (CONFIRMADO NO CÓDIGO).**
- Motor: `bcEscalaService.ts:553-568` marca ciclo `processado` antes de validar intenções; `:597-602` apaga selecionados antigos e `:762-768` insere por dia — falha no meio deixa padrão parcial.
- Publicação: `:1092-1108` marca `publicado` antes de saber se há selecionados; `:1128-1155` atualiza/insere escalas sem checar erros.
- E-mail: `:1246-1263` incrementa `emailsEnviados` após qualquer resposta HTTP do webhook (fetch só rejeita em erro de rede); `:1269-1276` marca todos `notificado=true` e retorna total de selecionados, não sucessos.
- Reproduzir: `sed -n '549,568p;594,602p;762,772p;1091,1108p;1246,1276p' src/services/bcEscalaService.ts`
- Impacto: tentativa repetida pode duplicar/publicar parcial; BCs podem constar notificados sem e-mail confirmado e ciclo parecer concluído sem escala publicada.

**F6-09 · MÉDIA — Deletes físicos e storage sem compensação; side-effects por popup sem outbox (CONFIRMADO NO CÓDIGO).**
- `personnelService.ts:121-132`: remove arquivo do Storage antes de apagar a linha; se o DELETE falhar, sobra registro apontando para arquivo ausente. `deletePersonnel:70-78` apaga DB e só depois tenta Sheets fire-and-forget.
- Componente B4 exclui viatura direto: `src/components/b4/FrotaViaturasB4.tsx:95-100` (`delete().eq('id', v.id)`), sem usar `FleetService.deleteVehicle`/sync/auditoria.
- Missões: `missoesService.ts:131-141` insere aviso em `pending_notices` dentro de try (erro Supabase retornado não é exceção), depois abre WhatsApp/mailto (`:162-197`) e retorna `true` (`:200`).
- Reproduzir: `grep -rn "storage.*remove\|from('fleet').delete\|window.open.*wa.me\|window.open.*mailto" src/services/personnelService.ts src/components/b4/FrotaViaturasB4.tsx src/services/missoesService.ts`
- Impacto: linhas/arquivos/planilhas divergem após falha parcial; alertas de missão não concluída podem se perder se popup for bloqueado ou o insert retornar erro ignorado.

**F6-10 · MÉDIA/HIPÓTESE — Upserts dependem de UNIQUE inferida ou ausente nas migrations lidas (confirmar constraints na Fase 8).**
- Escalas: `personnelService.ts:762,773` usa `onConflict:'data'`; nenhuma UNIQUE de `escalas(data...)` foi encontrada nas migrations (tabela criada fora do histórico — ver comentário PR-07a em `20261212...sql:3-6`).
- B4 relatorios: `b4RelatorioService.ts:118-128` usa `onConflict:'mes,ano,tipo'` sem `organization_id` no payload/conflito; tabela também não foi localizada nas migrations via grep.
- Conferência: `conferenciaService.ts:197-216` faz `upsert` sem `onConflict`, embora existam índices únicos parciais por tipo de ID (`20260814...sql:41-44`) — combinação de NULLs pode gerar duplicidade (HIPÓTESE).
- Contraponto interno: `bcEscalaService.ts:116-117` registra que `bc_ciclos` tem UNIQUE composta e evita onConflict estreito.
- Reproduzir: `grep -rn "onConflict" src/services --include='*.ts'; grep -rn "UNIQUE.*data\|b4_relatorios" supabase/migrations | head`
- Impacto: mesmo bug de classe do PR-08 — erro 42P10 em produção, insert duplicado ou update cruzando tenant se a constraint real diferir da presumida.

**Arquivos abertos:** baseService.ts (integral), syncScheduler.ts (integral), mockData.ts (integral; sem uso externo via grep), personnelService.ts (1–200, 245–394, 558–822), cautelaService.ts (integral), conferenciaService.ts (1–380), logisticsService.ts (120–278), estoqueAphService.ts (115–314), scaleAdjustmentService.ts (integral em faixas), bcEscalaService.ts (285–414, 549–780, 865–964, 1088–1277), missoesService.ts (integral), b3SolicitacoesService.ts (integral), instrucoesService.ts (80–130), instructionService.ts (200–287), fleetService.ts (integral), b4RelatorioService.ts (90–159), SupabaseService.ts (integral), componentes FrotaViaturasB4/GuarnicoesConfig/GerenciarCompartimentos (trechos via leitura/grep). **Não abertos integralmente:** demais services/páginas (amostrados por grep de deletes/upserts/catches), RotationEngine, scaleReporting e todo o fluxo de UI que chama estes serviços.

## FASE 7 — TESTES, QUALIDADE, PWA E OBSERVABILIDADE

**F7-01 · ALTA/MÉDIA — CI roda só `tsc` + build em `main`; não roda testes nem lint (CONFIRMADO NO CÓDIGO).**
- Pipeline dispara apenas em push/PR para `main` (`.github/workflows/ci.yml:4-8`) e executa `npm ci`, `npx tsc --noEmit`, `npm run build` (`:18-20`); branches de correção só são cobertas quando viram PR para `main`.
- Existem scripts locais `test`/`lint` (`package.json:10-14`), mas nenhum passo do CI os chama; actions usam tags mutáveis `checkout@v4`/`setup-node@v4` (`ci.yml:13-14`).
- Reproduzir: `cat .github/workflows/ci.yml; grep -n '"test"\|"lint"' package.json`
- Impacto: build verde pode coexistir com suíte vermelha e dívida de lint; regressões nos fluxos críticos F2–F6 não bloqueiam merge/deploy pela automação.

**F7-02 · ALTA/MÉDIA — Cobertura mínima: um único arquivo de teste, só para `SyncScheduler` (CONFIRMADO NO CÓDIGO).**
- `find src -name '*.test.*'` retorna apenas `src/test/sheetsSync.test.ts` (8 `it`), todo voltado ao scheduler de Sheets (`:93,108,115,146,167,185,206,219,241`).
- Vitest roda em `environment: 'node'` com `envFile: '.env.test'` (`vite.config.ts:218-220`); não há testing-library/jsdom, Playwright/Cypress nem coverage em `package.json:35-55`.
- Reproduzir: `find src -name '*.test.*' -o -name '*.spec.*'; grep -n "testing-library\|playwright\|cypress\|coverage" package.json vite.config.ts`
- Impacto: sem rede de regressão para auth/gates do cliente, BC (motor/publicação), escala, cautelas/conferência, impressão/PDF ou fluxos públicos — justamente as áreas dos achados F2–F6.

**F7-03 · MÉDIA — Asserções do único teste não provam transição de status; validam tentativa, não resultado (CONFIRMADO NO CÓDIGO).**
- Teste “marcar como synced” (`sheetsSync.test.ts:115-142`) só exige `fetch` chamado, payload (`table`/`matricula`) e `result.total > 0`; não lê o registro no mock para conferir `sync_status`.
- Teste “marcar como failed” (`:146-163`) e “reprocessar failed” (`:167-181`) só conferem `total > 0`/`fetch`; todas as expectativas da suíte estão em `:110,131,135,137-141,162,179-180,197,200-201,214,232,255-256`.
- Reproduzir: `grep -n "expect" src/test/sheetsSync.test.ts; sed -n '115,181p' src/test/sheetsSync.test.ts`
- Impacto: o falso sucesso de F6-02 pode permanecer verde — o teste codifica “processou” sem demonstrar persistência de `synced`/`failed`/`sync_error`.

**F7-04 · MÉDIA/BAIXA — Scripts diagnósticos em `src/test`/`src/scripts` ficam fora de `tsc`/ESLint e dependem de pacotes não declarados (CONFIRMADO NO CÓDIGO).**
- `tsconfig.json:40-42` exclui `src/scripts` e `src/test`; `eslint.config.js:79-80` ignora `src/test/**` e configs — esses arquivos não passam pelos gates.
- `verify-schema.ts:2-4` e `diagnose_supabase.ts:3-6` importam `dotenv`; `verify-all-tables.ts:3` manda rodar `npx tsx`; nenhum dos dois pacotes está em `package.json`/lock (grep exato = 0). Todos leem `.env.local` e fazem sondagens `select('*')` ao vivo.
- Reproduzir: `sed -n '36,43p' tsconfig.json; grep -rn "dotenv\|npx tsx" src/test src/scripts --include='*.ts'`
- Impacto: código morto/confuso executável só fora do CI; execução manual pode sondar tabelas reais com a anon key (RLS continua valendo), sem nenhuma checagem de tipo/lint.

**F7-05 · ALTA/HIPÓTESE — `.env.google-backup` e `.env.test` estão trackeados fora do `.gitignore` (conteúdo NÃO lido por regra da auditoria).**
- `git ls-files` lista `.env.google-backup` e `.env.test`; `.gitignore:16-18` cobre apenas `.env`, `.env.local` e `.env.*.local`.
- `.env.test` ainda é carregado pelo Vitest (`vite.config.ts:219`); se contiver chaves reais em vez de placeholders, testes/CI passam a depender delas.
- Reproduzir: `git ls-files | grep -E '(^|/)\.env'; sed -n '15,18p' .gitignore`
- Impacto: arquivo de backup versionado é exposição confirmada; vazamento efetivo de credenciais Google/Supabase é HIPÓTESE até inspeção de nomes/escopo fora desta auditoria — se houver segredo, tratar como incidente/rotação.

**F7-06 · MÉDIA — Observabilidade é parcial e o boundary exibe stack ao usuário (CONFIRMADO NO CÓDIGO; DSN em prod = HIPÓTESE).**
- Sentry só inicializa se houver DSN, com `environment` e `tracesSampleRate: 0.2` (`main.tsx:9-15`); no fonte próprio há um único `captureException` (`RouteErrorBoundary.tsx:26`) e `setTag('organization_id')` (`AuthContext.tsx:168`), sem `setUser`/`beforeSend` localizados.
- Erros async de services/fetch não passam pelo boundary (React boundary só pega render/lazy); o padrão é `console.error` (290 ocorrências `warn/error`) e catches vazios em side-effects (ex.: `triggerSync(...).catch(() => {})`).
- O boundary renderiza `error.toString()` + `error.stack` na tela (`RouteErrorBoundary.tsx:72-76`), inclusive em rotas públicas envolvidas pelo boundary externo (`App.tsx:371`); erro do SW vai só ao console (`main.tsx:73-75`).
- Reproduzir: `grep -rn "captureException\|setTag\|beforeSend\|setUser" src --include='*.ts' --include='*.tsx'; sed -n '72,76p' src/components/RouteErrorBoundary.tsx`
- Impacto: falhas silenciosas de F6 tendem a ficar só no console do cliente; stack exposto vaza detalhes internos e a telemetria some sem alerta se o DSN estiver ausente no hosting.

**F7-07 · MÉDIA — PWA duplicado e “offline” contraditório: dois manifests, update manual sobre `autoUpdate`, PDF fora do precache (CONFIRMADO NO CÓDIGO).**
- O build gera `manifest.webmanifest` a partir de `vite.config.ts:23-118` (link no `dist/index.html`), mas `public/manifest.json` estático — com nome/`background_color`/orientação diferentes — também é distribuído.
- `registerType: 'autoUpdate'` + `skipWaiting`/`clientsClaim` (`vite.config.ts:17,192-193`) coexistem com banner manual de `onNeedRefresh` chamando `updateSW(true)` via global (`main.tsx:37-66`).
- Supabase é `NetworkOnly` (`vite.config.ts:158-161`) e não há listener `online`/`navigator.onLine` em `src`; o precache ignora `pdf.worker.min*` (`:123`) embora `pdfExtractor.ts:5` importe o worker por `?url` — no `dist/sw.js` inspecionado não há `pdf.worker` no precache.
- Reproduzir: `grep -o '<link rel="manifest"[^>]*>' dist/index.html; grep -c "pdf.worker" dist/sw.js; grep -rn "navigator.onLine\|addEventListener('online'" src --include='*.ts' --include='*.tsx'`
- Impacto: PWA abre offline só como casca — dados/ações falham sem fila; PDF/IA na primeira abertura offline tende a falhar; update pode pedir clique mesmo com `autoUpdate`.

**F7-08 · MÉDIA — Bundle/precache pesado: rotas são lazy, mas o SW baixa tudo na instalação (CONFIRMADO NO CÓDIGO + snapshot `dist` existente, sem rebuild nesta auditoria).**
- Positivo: 20 rotas com `lazy()` em `App.tsx:13-32`; porém o `dist/sw.js` atual precacheia ~60 arquivos/4,83 MB, incluindo chunks de todas as rotas.
- Maiores assets do snapshot: `pdf.worker` 1.078.612 B (fora do precache), `index` 538.183 B, `GroqService` 480.535 B, `jspdf.plugin.autotable` 421.169 B, `PessoalB1` 333.950 B, `html2canvas` 202.379 B, CSS 186.837 B; `public/brasao_cbmsc.png` tem 755.510 B.
- `GroqService.ts:2,4` importa estatisticamente `groq-sdk` e `pdfExtractor` (pdfjs), e `SSCI.tsx:6`/`SocialB5.tsx:5` importam o service no topo — abrir IA baixa SDK+PDFJS juntos.
- Reproduzir: `find dist/assets -maxdepth 1 -printf '%s %f\n' | sort -nr | head; grep -o 'url:"[^"]*"' dist/sw.js | wc -l`
- Impacto: primeiro install/atualização do PWA em rede ruim de campo baixa rotas/deps não usados; chunks gigantes aumentam TTI e chance de chunk-load error (mitigado pelo boundary).

**F7-09 · BAIXA/MÉDIA — Acessibilidade básica: zoom bloqueado, labels não associados e erros sem anúncio (CONFIRMADO NO CÓDIGO; WCAG completo = HIPÓTESE).**
- `index.html:6` fixa `maximum-scale=1.0, user-scalable=no`, impedindo zoom do usuário.
- `Input.tsx:28-44` e `TextArea:81-91` renderizam `<label>` sem `htmlFor`/`id` e sem envolver o campo; erro é `<span>` sem `id`/`role`/`aria-describedby` (`:46-51`). Grep em `src/**/*.tsx`: só 1 `htmlFor` e 0 `aria-live`/`role="alert"` próprios (toast de lib pode anunciar — HIPÓTESE).
- Há 11 `alert()` nativos (ex.: fluxo público `SolicitarApoioPublico.tsx:63-94`), que bloqueiam foco/leitor de tela em vez do padrão de toast já usado no app.
- Reproduzir: `grep -rn "htmlFor\|aria-live\|role=\"alert\"" src --include='*.tsx' | wc -l; sed -n '27,51p' src/components/ui/Input.tsx`
- Impacto: leitores de tela/teclado/zoom perdem associação rótulo-campo e feedback de erro/validação, mesmo havendo classes `focus:` disseminadas.

**F7-10 · BAIXA/MÉDIA — Dependências externas em runtime e duplicações que divergem (CONFIRMADO NO CÓDIGO).**
- Fontes/Material Symbols vêm do Google Fonts em runtime (`index.html:104-112`, apesar do cache do SW exigir primeiro carregamento on-line); `ResetPassword.tsx:58` usa imagem Unsplash `w=2670` como fundo de rota pública.
- `src/services/pdfExtractor.ts:16` busca `cMapUrl` no jsDelivr em runtime; existe ainda `src/utils/pdfExtractor.ts` duplicado e sem importadores (grep só acha a versão de `services`, via `GroqService.ts:4`), com worker por CDN cdnjs (`utils/pdfExtractor.ts:4`).
- `@google/generative-ai` (`package.json:17`) tem zero imports em `src`/`vite.config.ts`; o `define` de `vite.config.ts:208-209` injeta nomes de env Gemini sem uso correspondente no fonte.
- Reproduzir: `grep -rn "unsplash\|cdn.jsdelivr\|cdnjs" src index.html --include='*.ts' --include='*.tsx' --include='*.html'; grep -rn "@google/generative-ai\|GoogleGenerativeAI" src vite.config.ts`
- Impacto: disponibilidade/privacidade/perf atreladas a terceiros; extractor duplicado pode ser religado por engano com comportamento diferente do oficial.

**F7-11 · BAIXA/MÉDIA — Sinais de qualidade fracos na prática: `any` disseminado, arquivos gigantes e dívida fora do gate (CONFIRMADO NO CÓDIGO).**
- `tsconfig.json:13` liga `strict`, mas há 267 ocorrências de `: any`/`as any`; ESLint só põe `no-explicit-any: warn` (`eslint.config.js:60`) e o CI não roda lint (F7-01).
- 128 `select('*')` em `pages/components/services` contra apenas 10 `.range(`/`.limit(` nesses diretórios; 13 arquivos >1.000 linhas (maiores: `PatrimonioB4.tsx` 2.517, `PessoalB1.tsx` 2.377, `ConferenciaDiaria.tsx` 1.755).
- Reproduzir: `grep -rn ": any\|as any" src --include='*.ts' --include='*.tsx' | wc -l; grep -rn "select('\*')" src/pages src/components src/services --include='*.ts' --include='*.tsx' | wc -l; find src -name '*.tsx' -exec wc -l {} + | sort -nr | head`
- Impacto: tipos furados escondem drift de schema (agrava F6-07/F6-10), overfetch vira custo/latência e arquivos gigantes concentram risco de regressão sem testes (F7-02).

**Arquivos abertos:** package.json, tsconfig.json, eslint.config.js, vite.config.ts, .github/workflows/ci.yml, .gitignore (trechos), src/main.tsx (integral), src/components/RouteErrorBoundary.tsx (integral), src/components/ui/Input.tsx (1–100), index.html (1–120), src/test/sheetsSync.test.ts (integral), cabeçalhos de `src/test/*` e `src/scripts/diagnose_supabase.ts`, trechos de App.tsx/AuthContext/barras via grep, `dist/` apenas por metadados/tamanho (snapshot pré-existente, sem rebuild). **Não abertos:** conteúdo de `.env*`; auditoria WCAG/Lighthouse/runtime; demais páginas/componentes além dos trechos citados; ambiente real de hosting/Sentry (DSN) e flags do PWA instalado.

## FASE 8 — CONSOLIDAÇÃO, SQL DE CONFIRMAÇÃO E PLANO REVERSÍVEL

### Resumo executivo
- Escopo auditado: 143 arquivos `src` (20 pages, 29 services, 69 components), 8 Edge Functions, 70 migrations e scripts operacionais; branch `fix/p0-seguranca`, HEAD `4b2571e` no início desta consolidação. Nenhuma implementação foi alterada — apenas este documento.
- Veredito: **operação interna atual só com contenção imediata; não expandir multi-tenant/autoatendimento antes do P0**. O isolamento por organização existe nas migrations, mas ele é furado por funções chamáveis com anon key, tokens retornados por API, Apps Script público, helper que ignora `profiles.status` e autorização funcional só no frontend.
- Riscos centrais: impersonação de BC e disparo de WhatsApp (F3-01), apagamento de calendário/escrita arbitrária (F3-02/F3-03/F4-01), leitura/escrita cross-org em `conferencia_itens` (F2-01) e por usuário pendente (F2-04), XSS em impressão com sessão/chaves no browser (F5-03/F5-04) e sucesso falso em escala/BC/sync (F6-02/F6-03/F6-08).
- Pontos positivos a preservar: `ai-gateway`/`billing-*` com auth e papel no servidor (F3-07/F3-06 parcial), `bc_access_tokens` criado com RLS no PR-08, policies anon antigas removidas no histórico (F2-09), rotas lazy, `RouteErrorBoundary` + Sentry e trilha de auditoria já existentes.
- Contagem das 52 entradas F2–F7 por severidade primária (1ª palavra; F2-09/F2-10 informativos e F3-07 positivo): **CRÍTICA 3** (F3-01, F3-02, F4-01) · **ALTA 15** · **MÉDIA 24** · **BAIXA 7** · informativo/positivo 3.
- Cadeias que mais se agravam juntas: F5-01+F2-04 (UI não é fronteira), F5-04+F5-03/F5-02 (XSS rouba sessão/chaves locais), F6-02+F3-03+F7-03 (sync “verde” sem prova), F3-01+F6-08 (BC exposto e publicação sem atomicidade).

| Tema | Achados | Leitura executiva |
|---|---|---|
| Acesso e exposição | F2-01–F2-10, F3-01–F3-04, F4-01–F4-06, F5-01–F5-08 | Fronteira real está inconsistente entre RLS, gateway e UI; confirmar prod antes de qualquer policy nova |
| Integridade de dados | F6-01–F6-10, F3-03/F3-06 | Escritas multi-tabela sem transação, fallbacks por nome/schema e status falso escondem divergência |
| Qualidade/operação | F7-01–F7-11 | CI não roda testes/lint, suíte única fraca, PWA pesado/duplicado e observabilidade parcial |

### Lacunas e “NÃO VERIFICÁVEL” (fechar com a evidência da próxima coluna)
- **Banco real**: RLS/grants/policies finais, constraints/índices, defaults de `organization_id`, buckets e definições compiladas podem divergir das migrations (há tabelas criadas fora do histórico, ex. `escalas`) → SQL abaixo, somente metadados/contagens.
- **Gateway/deploy**: `verify_jwt` por função (sem `config.toml` no repo), CORS/headers reais do hosting, DSN do Sentry e flags de ambiente não são visíveis no código; conteúdo de `.env*` não foi lido.
- **Segredos**: escopo de `.env.google-backup` (F7-05), rotação da URL do Apps Script e chaves Groq/Google efetivamente configuradas em prod exigem inspeção fora desta auditoria (nomes/escopo apenas).
- **Runtime**: build/test/lint/Lighthouse não executados nesta auditoria (modo somente-leitura); `dist/` é snapshot pré-existente. Comportamento PWA instalado, exploitabilidade XSS e browser real não foram testados.
- **Código parcial**: `verify_fixes.ts`, `staging-base-schema.sql`, `precheck_seguranca.sql` não abertos integralmente; `RotationEngine`, `scaleReporting`, páginas públicas completas e fluxos de UI que chamam os services foram amostrados, não exauridos.

### SQL somente-leitura para confirmar em produção (rodar no SQL Editor; NÃO selecionar `command` de cron nem valores de token)
```sql
BEGIN READ ONLY;
-- 1) RLS ligado/forçado por tabela
SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY 1;
-- 2) Policies finais (public + storage): papel, comando e expressões
SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies WHERE schemaname IN ('public','storage') ORDER BY 1,2,3;
-- 3) Grants p/ anon/authenticated nas tabelas críticas
SELECT table_name, grantee, privilege_type FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND grantee IN ('anon','authenticated')
  AND table_name IN ('conferencia_itens','conferencia_diaria','escalas','b4_relatorios','cautelas',
                     'profiles','organizations','tenant_settings','bc_access_tokens','personnel','fleet')
ORDER BY 1,2,3;
-- 4) Colunas-chave (existe organization_id? defaults? nulabilidade?)
SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns WHERE table_schema = 'public'
  AND table_name IN ('conferencia_itens','conferencia_diaria','escalas','b4_relatorios','cautelas','bc_ciclos','bc_access_tokens')
ORDER BY 1, ordinal_position;
-- 5) Constraints/índices únicos presumidos pelos upserts (F6-10)
SELECT conrelid::regclass AS tabela, conname, pg_get_constraintdef(oid) AS definicao
FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND contype IN ('u','p','f')
  AND conrelid::regclass::text IN ('escalas','b4_relatorios','conferencia_itens','cautelas')
ORDER BY 1,2;
SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'
  AND tablename IN ('escalas','b4_relatorios','conferencia_itens','cautelas') ORDER BY 1,2;
-- 6) SECURITY DEFINER sem search_path (F2-08)
SELECT n.nspname, p.proname, p.proconfig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE p.prosecdef AND n.nspname = 'public' ORDER BY 1,2;
-- 7) Helpers compilados (conferir texto real vs. migrations)
SELECT proname, pg_get_functiondef(oid) FROM pg_proc
WHERE pronamespace = 'public'::regnamespace
  AND proname IN ('get_auth_user_organization_id','is_manager_of_org','is_super_admin') ORDER BY 1;
-- 8) Storage: buckets públicos e limites (F2-07)
SELECT id, name, public, file_size_limit, allowed_mime_types FROM storage.buckets ORDER BY 1;
-- 9) Triggers pg_net que propagam p/ Sheets (F4-04)
SELECT event_object_table, trigger_name, action_timing, event_manipulation
FROM information_schema.triggers WHERE trigger_schema = 'public'
  AND event_object_table IN ('escalas','daily_missions') ORDER BY 1,2,4;
-- 10) Cron: só metadados (NUNCA a coluna command, que contém literais)
SELECT jobid, jobname, schedule, active, "database" FROM cron.job ORDER BY jobname;
-- 11) Cobertura de organization_id + órfãos (ajustar conforme passo 4)
SELECT table_name FROM information_schema.columns
WHERE table_schema = 'public' AND column_name = 'organization_id' ORDER BY 1;
SELECT count(*) AS total, count(*) FILTER (WHERE organization_id IS NULL) AS sem_org FROM public.escalas;
SELECT count(*) AS total, count(*) FILTER (WHERE organization_id IS NULL) AS sem_org FROM public.b4_relatorios;
SELECT count(*) AS total, count(*) FILTER (WHERE organization_id IS NULL) AS sem_org FROM public.cautelas;
-- 12) Duplicidades que uma UNIQUE criada às cegas quebraria (F6-10)
--     (se o passo 4 mostrar tabela sem organization_id, agrupar só pelas demais colunas)
SELECT organization_id, data, count(*) FROM public.escalas GROUP BY 1,2 HAVING count(*) > 1 ORDER BY 3 DESC LIMIT 20;
SELECT organization_id, mes, ano, tipo, count(*) FROM public.b4_relatorios GROUP BY 1,2,3,4 HAVING count(*) > 1 ORDER BY 5 DESC LIMIT 20;
SELECT organization_id, numero_cautela, count(*) FROM public.cautelas GROUP BY 1,2 HAVING count(*) > 1 ORDER BY 3 DESC LIMIT 20;
-- 13) Tokens: apenas existência/contagem/idade — nunca os valores
SELECT table_name, column_name FROM information_schema.columns
WHERE table_schema = 'public' AND column_name ILIKE '%token%' ORDER BY 1,2;
SELECT count(*) AS bc_tokens, min(criado_em) AS mais_antigo, max(criado_em) AS mais_recente FROM public.bc_access_tokens;
SELECT count(*) AS portal_tokens_ativos FROM public.personnel WHERE portal_token IS NOT NULL;
SELECT count(*) AS b3_links_ativos FROM public.b3_whatsapp_cadastros WHERE ativo IS TRUE;
-- 14) Sync: contagens por status (F6-02; detalhar idade depois, com criado_em/updated_at da tabela)
SELECT 'personnel' AS tabela, sync_status, count(*) FROM public.personnel GROUP BY 2
UNION ALL SELECT 'fleet', sync_status, count(*) FROM public.fleet GROUP BY 2
UNION ALL SELECT 'personnel_vacations', sync_status, count(*) FROM public.personnel_vacations GROUP BY 2
UNION ALL SELECT 'training_schedule', sync_status, count(*) FROM public.training_schedule GROUP BY 2
ORDER BY 1,2;
ROLLBACK;
```
- No Dashboard, registrar `verify_jwt` função a função (Edge Functions → cada função → Verify JWT). Se qualquer P0 estiver `false`, tratar F3-01/F3-02/F4-01 como explorável pela internet já; se estiver `true`, a anon key pública do bundle continua sendo credencial de chamada válida.
- Usar a saída para rebaixar/remover itens do plano: p. ex., UNIQUE já existente encerra F6-10 naquela tabela; `conferencia_itens` já com `organization_id` reduz F2-01 a policy/grant.

### Resultado parcial colado pelo usuário (query 14 — sync; bloco executado sem erro após a correção `criado_em`)
- O SQL Editor devolve só o último result set de um bloco com várias queries; por isso a 1ª colagem trouxe apenas as contagens de sync. As saídas das queries 1–13 chegaram em seguida (leitura logo abaixo).
- `fleet`: failed 181, pending 383, synced 153 (total 717) · `personnel`: failed 65 (nenhuma linha pending/synced no retorno) · `personnel_vacations`: failed 3, synced 1 · `training_schedule`: failed 8. Ausência de linha = zero naquele status/tabela no `GROUP BY`, não prova de ausência de coluna.
- Leitura: confirma em produção o backlog previsto em **F6-02/F3-03** — 383+181 `fleet`, 65 `personnel` e 11 `personnel_vacations`/`training_schedule` em pending/failed. A contagem sozinha não prova antiguidade nem a causa (Google, auth ou erro ignorado); para fechar, faltam idade do pending mais antigo, `sync_error` distintos e última tentativa por tabela.
- Pendente para fechar as lacunas: fim da query 3 (tenant_settings), queries 11–13 legíveis por tabela e o `verify_jwt` das demais Edge Functions no Dashboard (as duas críticas já foram informadas — ver leitura abaixo).

### Saídas das queries 1–13 coladas (leitura)
- **Q1/Q2 — RLS/policies:** `relrowsecurity=true` (force=false) em todas as tabelas listadas, com `tenant_isolation_policy` {authenticated} no padrão. Desvios da cadeia de migrations lida: `organizations` SELECT já é `organizations_select_member_or_super` (id = helper OR super) — F2-02 resolvido para organizations — mas `tenant_settings_select_all` PUBLIC `true` persiste. `profiles_update_isolated` tem `WITH CHECK` exigindo `is_super_admin=false` para não-super: F2-05 está mitigado para promoção a super_admin na policy (manager ainda escreve em perfis da org).
- **`conferencia_itens` ausente:** não aparece em Q1/Q2/Q4 (nem nos grants visíveis de Q3). Como colado, a tabela não está no schema `public` de produção (ou usa outro nome/schema — existe `daily_checklists`). Rebaixar F2-01 no estado atual, sem apagar o risco: o código a referencia e a migration antiga cria policy `USING (true)`; nunca aplicar essa migration sem `organization_id` + policy por org.
- **Q3 — grants:** `anon` tem privilégios amplos de tabela (SELECT/INSERT/UPDATE/DELETE/TRUNCATE…) em `b4_relatorios`, `cautelas`, `escalas`, `fleet`, `organizations`, `personnel`, `profiles`, mas sem policy anon correspondente (exceto `organizations` INSERT) — RLS barra; tratar como revogação de defesa em profundidade, não como exploração direta. `bc_access_tokens`: anon sem grants, authenticated total. A colagem corta no fim de `profiles` (grants de `tenant_settings` não visíveis).
- **Q4/Q5 — colunas/UNIQUEs:** `organization_id NOT NULL` com default `COALESCE(get_auth_user_organization_id(), matriz)` em `b4_relatorios`, `bc_access_tokens`, `bc_ciclos`, `cautelas`, `escalas`. UNIQUEs reais: `escalas(data)` **global**, `b4_relatorios(mes,ano,tipo)` **global**, `cautelas(organization_id, numero_cautela)` correta. F6-10 muda de “constraint presumida/ausente” para “existe, mas com escopo global que quebra multi-tenant” em escalas/B4.
- **Q6/Q7 — funções/helpers:** `get_auth_user_organization_id()` compilado não checa `profiles.status` (F2-04 confirmado em prod); `is_manager_of_org`/`is_super_admin` exigem `status='ativo'`. Vários SECURITY DEFINER com `proconfig=null` (sem `search_path`), incl. helpers, `get_colaborador_portal_by_token`, `get_public_extrato`, `handle_new_user` e `has_*_access`; RPCs BC/escala pública têm `search_path=public, pg_temp`.
- **Q8/Q2 — storage:** 7 buckets `public=true` e sem `file_size_limit`/`allowed_mime_types` (`conference-evidences`, `documentos-b1`, `materias-apresentacoes`, `materias-videos`, `produto-fotos`, `ssci-documentos-normativos`, `tenant-assets`); policies PUBLIC de leitura/ALL persistem e `anon` INSERT em `conference-evidences` continua. F2-07 confirmado em produção, mais amplo que a Fase 2.
- **Q9/Q10 — triggers/cron:** sync Sheets de `escalas` e `daily_missions` só INSERT/UPDATE (F4-04 confirmado); crons ativos apenas `bc-abertura-ciclo-dia15` (`0 11 15 * *`) e `notificar-b4-diario` (`0 15 * * *`) nos metadados colados.
- **Q11–Q13 truncadas na colagem:** totais soltos (18/0 e 2) sem rótulo confiável por tabela — não atribuir; rerodar individualmente só se essas contagens importarem (o `NOT NULL` de Q4 já reduz o risco de órfão nas tabelas amostradas).
- **Gateway — `verify_jwt` (relato do usuário):** `processar-ciclo-bc`: ligado; `sync-calendar`: ligado. Demais funções não informadas. Efeito: barra chamada sem JWT, mas a anon key pública do bundle é um JWT válido aceito pelo gateway — **F3-01/F3-02 continuam P0** (quem corrige é a auth de papel/org no código da função, não o `verify_jwt`), portanto não rebaixar.

### Plano de correção priorizado e reversível
**Princípios de reversão (todas as ondas):** branch por onda (`fix/p0-edge-auth`, `fix/p0-rls`, …) com gates `tsc`+test+lint+build; migration idempotente e em transação única por assunto (nada de `DROP` de dados junto com policy); exportar linhas afetadas antes de qualquer deduplicação; salvar as definições atuais de policies/grants da saída do SQL como script de rollback literal; dual-mode antes de enforce (nunca big-bang); smoke da matriz `…0001` ao fim de cada onda.

**Onda P0 — Contenção de acesso (F3-01–F3-04, F4-01, F2-01/F2-04/F2-05/F2-02/F2-07, F5-04/F5-03, F7-05):**
1. Congelar uso dos scripts destrutivos (F4-05/F4-06) e inspecionar nomes/escopo de `.env.google-backup`: se houver segredo, rotacionar e untrack com purge de histórico em janela própria; ampliar `.gitignore` p/ `.env*` (exceto `.example`) como rede de segurança.
2. Edge Functions em dual-mode: aceitar (a) JWT de usuário válido com papel/org lidos do `profiles` no servidor e (b) `service_role`/segredo interno só p/ cron — `bcEscalaService` e `syncScheduler` passam a enviar a sessão do usuário (não a anon); `buscar_tokens`/abrir/enviar do BC só manager/super_admin, com auditoria sem token no log; `daily-risk-digest`/`notificar-b4` só segredo de cron. Deploy frontend primeiro, enforce (`anon` recusado) depois; rollback = flag `EDGE_ALLOW_ANON_LEGACY` temporária + redeploy da versão anterior.
3. Apps Script atrás da Edge: proxy exige JWT+org e injeta o segredo só no servidor; allowlist de planilha/calendário por org; desligar `sendEmail`/`delete` até o proxy existir e rotacionar a URL atual. Rollback do proxy mantém o script antigo somente-leitura de sync (sem e-mail/delete).
4. `sync-calendar`/`sync-sheets`: validar `res.ok` do Google (sem `ok:true` em falha), idempotency-key (org+tabela+record+tipo), paginação (`nextPageToken`) e trocar o wipe total por diff (upsert + delete só dos eventos gerenciados pela integração).
5. Banco, em migrations separadas e reversíveis: (i) `conferencia_itens.organization_id` nullable → backfill a partir da conferência-mãe → ligar escrita com org no app → NOT NULL + policy org-only + revogar PUBLIC/anon; (ii) helper `…_active…` exigindo `status='ativo'` ao lado do atual, migrar policies do tenant e só então aposentar o antigo (rollback = recriar definição salva); (iii) guard separando `is_manager` de `is_super_admin` e cobrindo INSERT de `profiles`; (iv) `organizations`/`tenant_settings` legíveis só pela própria org + RPC pública mínima p/ lookup de signup/landing; (v) storage privado com URL assinada no app antes de fechar bucket/upload anon.
6. Frontend rápido e isolado: `escapeHtml` em todas as janelas de impressão (F5-04; manter os demais `document.write` só com HTML escapado) e remover chave Groq local/direta — IA só via `ai-gateway` (F5-03). CSP entra depois, em `report-only`, por causa dos inline handlers/`document.write` atuais.

**Onda P1 — Autorização funcional e integridade (F5-01/F5-02, F5-05/F5-06, F6-01–F6-10, F3-06):**
1. Matriz de papéis no servidor por grupo de tabelas/Ações (reader lê módulo, editor escreve sem destrutivo, manager usuários/billing/destrutivo, super_admin plataforma) via policies/RPCs; UI continua só UX. Começar read-only/logging em staging e liberar por grupo (profiles já está parcial), com testes por papel antes do enforce em prod.
2. RPCs transacionais para escala (exceção/troca/transferência/desligamento/reversão), motor/publicação BC (status só avança após efeitos; idempotência por org+ciclo+ação) e baixa/devolução de cautela; estoque por ledger com decremento condicional atômico; conferência com UNIQUE org+data+viatura/usuário e side-effects em outbox.
3. `syncScheduler` com claim/lease (`sync_claimed_at`), tentativas+backoff+teto e marcação `synced` só após Google `ok`; apagar fallbacks por nome/schema (F6-05/F6-07) depois de instrumentar quantas vezes salvam em prod — remover é o enforce, manter log é o rollback.
4. Constraints da realidade do passo 12 do SQL: limpar duplicadas com export prévio, criar UNIQUE/índice org-inclusive e só então fixar `onConflict` explícito com `organization_id`; `numero_cautela` via sequence/UNIQUE composta já existente (20261208) em vez de max+1.
5. Tokens públicos: `portal_token`/`token_link` com hash no banco, `expires_at`, rotação/revogação na UI; RPCs públicas com escopo mínimo (escala por mês; extrato do militar específico, sem WhatsApp); billing com tabela de eventos/idempotência (F3-05/F3-06) reusando `gateway_subscription_id`.

**Onda P2 — Qualidade, PWA e operação (F7-01–F7-11):**
1. CI: rodar `test`+`lint`+`tsc`+`build` em push/PR (todas as branches), pinar actions por SHA quando possível; corrigir asserções de `sheetsSync.test.ts` p/ conferir `sync_status` persistido e adicionar testes de fumaça (gates de papel, BC, cautela, escape de impressão) antes de subir threshold de cobertura.
2. Limpeza: mover diagnósticos p/ `scripts/` com dependências declaradas e guarda que recusa host de prod sem flag explícita; remover `utils/pdfExtractor` duplicado, `@google/generative-ai` e o `define` Gemini mortos, `public/manifest.json` redundante.
3. Sentry: tirar stack da tela (mensagem genérica + reload), `beforeSend` com scrub, capturar erros async críticos com tags org/ação (sem PII/token), assim como alerta se DSN ausente em prod.
4. PWA/bundle: escolher `autoUpdate` OU prompt (não os dois); precache enxuto (shell + assets da rota) com lazy chunks via runtime cache; decidir explicitamente o `pdf.worker`; `dynamic import` de Groq/pdfjs/jspdf só no clique da ação; comprimir `brasao/favicon`/ícones; self-host fontes/Unsplash/cMap onde viável.
5. Acessibilidade/UX: liberar zoom, `Input` com `id`/`htmlFor`/`aria-describedby`/`role="alert"`, trocar `alert()` por toast, foco preso em modais — por componente compartilhado primeiro (`Input.tsx` destrava a base).

**Critérios de aceite por onda:** anon recebe 401/403 nas funções P0 e não lê `conferencia_itens` cross-org; `pendente` não acessa dados do tenant via REST; manager não se promove a `super_admin` via REST; payload com `<script>` imprime escapado; falha injetada no meio de troca/motor reverte tudo (teste em staging/clone); CI verde com testes+lint; login/BC/conferência/cautela/impressão da matriz funcionando após cada deploy.

> Fim da auditoria. Nenhuma correção foi aplicada nesta fase — o plano acima é a ordem recomendada de implementação, sempre precedida da saída do SQL read-only e do registro de `verify_jwt`.

## Progresso da implementação — Onda P0 (branch `fix/p0-seguranca`, working tree não commitado)

Gates locais após as mudanças: `tsc --noEmit` OK · `npm test` 8/8 OK · `npm run build` OK · ESLint nos arquivos alterados: 0 errors (warnings pré-existentes; `bcEscalaService.ts` mantém 7 errors pré-existentes fora das linhas alteradas — F7-01).

- **Item 2 (Edge dual-mode) — código pronto, enforce pendente de deploy:** `processar-ciclo-bc` (manager/super p/ ações admin; segredo interno p/ cron), `daily-risk-digest`/`notificar-b4` (só sistema), `sync-calendar`/`sync-sheets` (usuário ativo + org do profile; INSERT idempotente e DELETE no Sheets; paginação e delete só de eventos gerenciados no Calendar; `res.ok` checado). Frontend (`bcEscalaService`, `syncScheduler`) envia JWT do usuário. Padrão: `EDGE_AUTH_MODE=dual|enforce|legacy`. Correção aplicada sobre o WIP: narrowing de `auth.response` nas 3 funções (erro real de TS) e `listEventsInRange` lança em HTTP não-ok em vez de seguir com lista parcial.
- **Item 4 (sync) — código pronto:** ver item 2. Idempotência de INSERT no Sheets = busca linha por `record.id` antes do append.
- **Item 3 (Apps Script) — código pronto, secrets/deploy pendentes:** nova Edge `apps-script-proxy` (nasce em enforce, sem anon legado; sendEmail/delete/createSpreadsheet só manager/super; allowlist opcional `APPS_SCRIPT_ALLOWED_SHEET_IDS`; injeta `APPS_SCRIPT_SHARED_SECRET`). `scripts/google-apps-script.js` exige o segredo em toda ação (`PropertiesService`), `doGet ?payload=` delega ao mesmo handler. Frontend troca a URL pública do Web App por `functions.invoke('apps-script-proxy')` e só conta e-mail com `success=true`. **Deploy:** criar secrets `APPS_SCRIPT_WEBHOOK_URL`/`APPS_SCRIPT_SHARED_SECRET`/`INTERNAL_CRON_SECRET`, setar a script property com o mesmo segredo, redeployar o Web App (URL nova = rotação da antiga), deployar a Edge **antes** do frontend.
- **Item 5 (banco) — migrations escritas, NÃO aplicadas:** `20261219` helper `_active` + varredura de policies que usam o helper antigo (helper antigo mantido p/ defaults/RPCs); `20261220` `conferencia_itens` com `organization_id` NOT NULL (backfill via profiles → matriz), policy tenant-only, revoke anon; `20261221` `tenant_settings` SELECT só da própria org (público via RPC); `20261222` guard de profiles (manager ≠ super_admin no UPDATE; INSERT forçado `pendente`/sem papéis p/ não-super); `20261223` storage: drop do upload anon em `conference-evidences`; `20261224` triggers pg_net de `escalas`/`daily_missions` enviando `x-internal-secret` (GUC `app.settings.internal_cron_secret`, com fallback Bearer legado p/ dual-mode). **Pendente deliberado:** buckets `public=false` (exige URLs assinadas nos 9 `getPublicUrl` — onda própria).
- **Item 6 (frontend) — pronto:** `src/utils/escapeHtml.ts` aplicado nos 5 geradores de impressão (`cautelaPdfGenerator`, `ExportSection` ×2, `ExtratoMensalB1`, `ExtratoEfetivoB1`, `ExtratoB4` — este via DOM React já escapado, escape só no `<title>`); Groq direto removido (`groq-sdk`/`dangerouslyAllowBrowser`/`MANUAL_GROQ_KEY` fora de `GroqService`/`SSCI` — IA só via `ai-gateway`; botão de settings restrito a manager/super). **Resíduo F5-03:** `MANUAL_GOOGLE_KEY`/`SearchService` continua (busca web não passa pelo gateway); CSP segue para depois (`report-only`), conforme o plano.
- **Item 1 (segredos) — pronto localmente:** `.gitignore` = `.env*` exceto `.env.example`; `git rm --cached .env.google-backup .env.test` (arquivos mantidos no disco). Inspeção só de nomes/categorias: `.env.google-backup` = só comentários, sem atribuições/JWT detectáveis; `.env.test` = placeholders + IDs de planilha/pasta — sem evidência de segredo real, rotação/purge de histórico não executados. Scripts destrutivos (F4-05/F4-06) **não** foram alterados — seguem congelados por disciplina operacional.

**Antes do enforce em produção (ordem):** (1) rodar SQL de confirmação da Fase 8 e salvar definições p/ rollback; (2) aplicar migrations 20261219–20261223; (3) secrets + Apps Script + deploy das Edges; (4) migrar crons (`bc-abertura-ciclo-dia15`, `notificar-b4-diario`) e triggers pg_net p/ `INTERNAL_CRON_SECRET`/`x-internal-secret`; (5) deploy frontend; (6) `EDGE_AUTH_MODE=enforce` função a função + smoke da matriz `…0001` (login/BC/conferência/cautela/impressão); (7) registrar `verify_jwt` das demais funções. Critérios de aceite da onda seguem os da linha 537 — ainda não verificados em produção.

## Decisão Onda P0-Sync — REMOÇÃO Google Sheets + Google Calendar (registrada pelo usuário)

> Decisão do responsável: **não usar mais vínculos com Google Sheets nem Google Calendar**. Fonte única = banco do sistema (Supabase/Postgres); evidência/backup sob demanda = relatórios mensais exportados (CSV/PDF já existentes + novo “Backup mensal” on-demand). Substitui — para Sheets/Calendar — os itens 2/3/4 da Onda P0 e o item 3 da Onda P1 (claim/backoff do `syncScheduler`): em vez de endurecer o sync em produção, removê-lo.

- **Fundamento (código):** a integração é réplica *write-only* — nada lê Sheets/Calendar de volta p/ o DB (telas leem do banco: `ScaleCalendar`, `EscalaPublica`). Agravantes: 4 das 6 tabelas do scheduler (`personnel_vacations`, `disciplinary_records`, `b1_courses`, `training_schedule`) nem têm aba na Edge `sync-sheets` (`TABELA_CONFIG` só cobre personnel/fleet/escalas/daily_missions/etc.) → `failed` permanente; backlog em prod confirmado na Q14 da Fase 8 (fleet 383 pending/181 failed, personnel 65 failed).
- **Fechados por remoção (não por correção):** F3-02, F3-03, F4-03, F4-04, F6-02, F7-03. **Reduzidos:** F4-01/F4-02 conforme opção A abaixo. O JWT anon hardcoded em `20260810` permanece no histórico git (anon é público por desenho), mas o trigger que o usava é derrubado.
- **Opção A aprovada p/ Apps Script:** manter `apps-script-proxy` + `google-apps-script.js` **somente** para `sendEmail` (único chamador restante: publicação BC, `bcEscalaService.ts`); remover do script as ações `sync` (padrão), `delete` e `createSpreadsheet`. Trocar o provedor de e-mail = onda futura separada. Login Google OAuth, busca web (`GOOGLE_SEARCH_*` via `ai-gateway`) e fontes **não** são afetados.
- **Implementação local:** deletados `syncScheduler.ts`, Edges `sync-sheets`/`sync-calendar`, `sheetsSync.test.ts`, `test-google-sync.js`; removidos `triggerSync`/`deleteFromSheets`/`syncCalendar` dos services e botões em PessoalB1/ScaleConfigPanel (o “Projetar e Publicar Escala” já existia e foi preservado); escritas `sync_status:'pending'` removidas; novo `backupMensalService` (CSV com allowlist explícita de colunas — sem `portal_token`/`sync_*`). Migration `20261232`: DROP dos triggers/funções pg_net + defaults seguros nas colunas `sync_*` (colunas preservadas nesta onda; remoção das colunas = migration futura, após 1 ciclo).
- **Ordem em produção (NÃO executada nesta fase):** (0) exportar planilhas/calendário uma vez como arquivo histórico; (1) aplicar `20261232_remove_google_sync.sql` **antes** de undeployar as Edges; (2) se `20261224/20261225` **não** tiverem sido aplicadas, pular ambas; (3) deploy do frontend sem scheduler; (4) deletar as Edges `sync-sheets`/`sync-calendar` no Dashboard e revogar `GOOGLE_SERVICE_ACCOUNT_KEY`, `GOOGLE_SHEET_ID`, `GOOGLE_CALENDAR_ID`; (5) republicar o Apps Script enxuto (só `sendEmail`) ou manter o atual — a Edge proxy já restringe as ações administrativas a manager/super; (6) smoke da matriz (login, personnel/fleet CRUD, publicar escala, publicar BC com e-mail, backup mensal CSV).
- **Próximos passos da auditoria após esta onda:** aplicar o restante do P0/P1 em prod sem os passos de sync (migrations 20261219–20261223, 20261226 c/ dedup prévia, 20261228, 20261229, 20261230; secret `INTERNAL_CRON_SECRET`; deploy das Edges restantes; `20261227` após o frontend; enforce função a função; registro de `verify_jwt`); CSP report-only 24–48h → enforce; expandir testes além do smoke. Gates locais pós-remoção: `tsc --noEmit` OK · `npm test` 10/10 (5 `auditP1P2` + 5 `backupMensal`) · ESLint 0 errors (481 warnings pré-existentes) · `npm run build` OK.

## Estado atual — 2026-12-14 (branch `fix/p0-seguranca`, HEAD `59cbf96` + resíduos locais)

> Registro de retomada após travamento da sessão. Supersede o "working tree não commitado" da seção de progresso acima: tudo pushado em `origin/fix/p0-seguranca`.

- **Local pronto e pushado:** Onda P0 (Edge dual-mode, Apps Script proxy, migrations 20261219–20261223, escapeHtml, Groq só via gateway) + remoção Google Sheets/Calendar (`20261232`, backup mensal CSV) + Onda P1/P2 (`5ca514a`: fail-closed, storage assinado, billing idempotente, Sentry scrub, PWA `prompt`, CI) + e-mail BC por organização (`f81cd8a`) + `verify_jwt` no `config.toml` (`59cbf96`). Gates: `tsc` OK · testes 14/14 · lint 0 errors · build OK.
- **Resíduos locais aplicados nesta retomada (sem tocar produção):** (F7-04) diagnósticos movidos de `src/test`/`src/scripts` para `scripts/` com guarda anti-produção (`DIAGNOSTICO_PROD=SIM`) e sem `dotenv` não-declarado — atenção: `verify-all-tables.ts` **insere/apaga** linhas de teste e `.env.local` aponta para produção; removida dep morta `groq-sdk` e declarado `tsx` (dev) para os diagnósticos; (fail-closed) `bcEscalaService.dispararLinksExistentesWhatsApp` não usa mais a anon key como fallback — sem sessão, cai no modo manual; removido `SupabaseService.getPublicUrl` morto (zero chamadores; `tenant-assets` público segue via chamada direta); testes novos de `escapeHtml` (F5-04).
- **Pendente, somente produção (ver `TUTORIAL_PRODUCAO_P0_P1.md`):** backup → migrations 20261219–20261223, 20261232, 20261229, 20261228, 20261226 (com dedup prévia), 20261230/20261231 → secrets (`INTERNAL_CRON_SECRET`, `EDGE_AUTH_MODE=dual`) → deploy Edges + undeploy `sync-*` + revogar secrets Google → Apps Script só-`sendEmail` → deploy Vercel → migration `20261227` (buckets privados) → smoke org `…0001` → enforce função a função → CSP Report-Only 24–48h → enforce. Nada disso foi executado nesta sessão.

## Estado atual — 2026-12-14 (pós-deploy do frontend, `main` em `f1f6255` + resíduos W5)

> Supersede a seção anterior. Desde então, as ondas de design SIGORA foram concluídas, mergeadas por fast-forward e deployadas, e todas as branches de onda (locais e remotas) foram apagadas — resta só `main`.

- **Git/ondas mergeadas:** `9458923` (resíduos P2) → `744dce8` W1 fundação → `92c5e89` W2 componentes `ui/` → `8759cdd` W3 páginas (vermelho de marca → navy/dourado) → `f1f6255` W4 PWA (manifest tema `#131B4D`/fundo `#080B1A`, ícones PNG regenerados do `sigora-icon.svg`, splash navy) → W5 resíduos (chip selecionado do `PessoalB1` e botão de gerar escala do `ExportSection` em navy; CSS morto `.wood-border-top` removido de `index.css`/`index.html`). Vermelhos semânticos preservados em todas as ondas (erro, remover/excluir/cancelar, urgente, expirado, ocorrências, indeferir, badge de não lidas) — inclusive os banners inline `#7f1d1d`/`#b91c1c`/`#78350f` de `ExtratoPublico`/`ConferenciaDiaria` (ocorrências/avaria/falha de envio).
- **Produção (frontend) verificada:** Vercel `Production` = `success` em cada push; CI do GitHub Actions = `success`; `https://gest-o-interna-araquari.vercel.app/` responde 200 com o `index.html` novo (sem `#cc0000`), `manifest.webmanifest` servido como SIGORA (theme `#131B4D`, bg `#080B1A`) e `icons/icon-512x512.png` navy/dourado. As URLs únicas de deployment (`*.vercel.app` com hash) ficam atrás do Vercel Authentication (302 SSO) — esperado, não é erro do app.
- **Backend de produção verificado e enforce executado (2026-12-14, via Management API com o token já presente no `.env.local` — nenhum segredo novo compartilhado):** migrations `20261219`–`20261223` e `20261226`–`20261232` confirmadas aplicadas objeto a objeto (helper `_active`, `conferencia_itens.organization_id NOT NULL`, `tenant_settings_select_own_org`, uniques `uq_*`, `token_hash`/`expires_at`, `billing_events`, buckets privados, `internal_secrets` populada e consistente com o secret da Edge, crons com `x-internal-secret`, triggers Google Sync derrubados) — aplicadas via SQL Editor, por isso sem registro em `schema_migrations`; as 7 Edge Functions atuais deployadas (sync removidas) foram **re-deployadas do código da `main`** via CLI; `EDGE_AUTH_MODE` estava `dual` e foi setado para **`enforce`** (baseline e pós-teste anônimo: 401 nas ações protegidas, sem 500 novo; rollback = voltar para `dual`); CSP de Report-Only → **enforced** (`80293d7`, header `Content-Security-Policy` confirmado em produção).
- **Itens manuais de browser concluídos (confirmado pelo responsável em 2026-12-14):** backup/snapshot no Dashboard, Apps Script web app enxuto (só `sendEmail`) e smoke logado da org `…0001`; pendência zerada.
- **Cron 4A criado:** job `daily-risk-digest-diario` ativo em `cron.job`, schedule `0 10 * * *` UTC = 07:00 America/Sao_Paulo (pg_cron 1.6.4 sem overload com timezone; timezone do banco = UTC), espelhando `notificar-b4-diario` (segredo via `public.internal_secrets`, header `x-internal-secret`, único slug trocado); verificado slug/header/segredo no comando persistido. Nenhuma execução manual disparada.
- **Gates de cada onda:** `npm run lint` 0 errors · `npx tsc --noEmit` OK · `npm test` 19/19 · `npm run build` OK.

## Estado atual — 2026-12-14 (Onda 0 baseline + Onda 1 lote hardening, branch `security/onda1-hardening-baseline`)

> Execução iniciada a partir de `PLANO_IMPLEMENTACAO.md`. Baseline read-only salvo em `scripts/baseline-onda0.json` (74 policies public+storage com qual/with_check, grants de `anon` em 54 tabelas, 42 SECURITY DEFINER, UNIQUEs, buckets, triggers e metadados de cron) — é o rollback literal das migrations abaixo. Nenhum valor de segredo ou `command` de cron foi coletado.

- **Inventário Onda 0:** única policy `anon` em tabelas = `organizations_insert_signup`; policies `TO public` em tabelas = `audit_logs` SELECT (qual por org) e `saas_plans` SELECT (catálogo). Policies ainda no helper antigo: **0** (todas migradas p/ `_active`); defaults de `organization_id` ainda usam o helper antigo (48 tabelas) — resíduo F2-04 registrado p/ a limpeza da Onda 1. Triggers de sync derrubados de fato (restam só `trg_audit_escalas` e `missions_updated_at`). UNIQUEs globais além das já conhecidas: `b3_solicitacoes_apoio(numero_solicitacao)`, `b3_whatsapp_cadastros(numero)`, `bc_config_vagas(mes_referencia,dia)`, `historico_conferencias_b4(data_conferencia,item_id)` — todas entram no inventário da Onda 2A.
- **`schema_migrations` reconciliado:** repair das `20261219`–`20261232` (verificadas objeto a objeto; a `20261224` consta como aplicada por estar superada pela `20261232`, p/ nunca recriar os triggers pg_net) + `20261233`–`20261235` aplicadas neste lote: 35 → 52 registros, `created_by='onda0-repair-2026-12-14'`. A faixa pré-`20261219` segue com a lacuna histórica (só registros ≤ `20260720130744`) — fora do escopo deste repair.
- **`20261233` (F2-08) aplicada:** `SET search_path = public` nas 28 SECURITY DEFINER que não tinham (incl. `get_auth_user_organization_id`, `is_manager_of_org`, `is_super_admin`, `has_*_access`, RPCs públicas de portal/extrato); recheck = **0/42** sem `search_path`. RPCs públicas testadas como anon: `get_public_escala_data` 200, `get_org_public_summary_by_slug` 200, portal/extrato com token fake retornam erro de negócio (sem 500).
- **`20261234` (grants anon) aplicada:** `REVOKE ALL` em todas as tabelas public + default privileges de `postgres`; restam só `organizations` INSERT (signup) e `saas_plans` SELECT (catálogo). Verificação: `personnel` como anon = 401; `saas_plans` como anon = 200 (3 planos).
- **`20261235` (storage) aplicada:** drop das policies legadas `TO public ALL` (`Public Access` em produto-fotos/documentos-b1 e `Public Access Docs Normativos Objects` em ssci-documentos-normativos) que negavam a privacidade da `20261227` (permissive OR). Listagem anon nesses buckets = 0 objetos; policies `Auth …` da `20261227` cobrem autenticados. Permanecem públicos por desenho: `tenant-assets` (read) e `materias-*`; mortos mas inofensivos: os dois policies do bucket inexistente `ssci-documents`.
- **Não aplicado neste lote (próxima etapa):** núcleo da Onda 1 — policies por papel funcional (F5-01) exige staging/matriz de JWTs por papel/org e não foi mexido em produção; guard de plano no INSERT de `organizations` (F2-03), limites/mime de storage e prefixo de org nos paths seguem na mesma onda. F5-06 (RPCs públicas amplas) confirmado pendente: `get_public_escala_data` segue devolvendo escalas+personnel+vacations da org inteira no payload.
- **Gates do lote:** migrations aplicadas via Management API em transação por arquivo; rechecks de metadados zerados nos itens-alvo; testes anon REST acima sem 500 novo. Nenhum arquivo de código de frontend/Edge mudou neste lote.

## Estado atual — 2026-12-14 (Etapa 2/Onda 2A + Onda 1 complementar + F5-01 núcleo B1)

> Semana seguinte ao lote acima (supera o bullet “Não aplicado neste lote” da seção anterior). Commits `335ddfc`/`481af02`/`b5ba7a7` deployados na `main` (Vercel Production `success` em `b5ba7a7`); migrations novas registradas em `schema_migrations` (57 registros, máx. `20261240`, `created_by='etapa2-2026-12-14'`/`'onda1-f5-01-pessoal-2026-12-14'`).

- **`20261236` (F6-10 parte 1) aplicada:** trigger `normalize_escalas_equipe` (`equipe` NOT NULL default `''`) + UNIQUEs por org `uq_escalas_org_data_equipe`, `uq_b4_relatorios_org_mes_ano_tipo`, `uq_bc_config_vagas_org_mes_dia`. Contagens pré: 184 escalas / 3 relatórios B4 sem duplicidade por org; `equipe` NULL = 0.
- **`20261238` (F2-03) aplicada:** trigger `trg_guard_organizations_insert_billing` força `pro`/`trialing`/`monthly`/14 dias e zera gateways em INSERT de `organizations` por anon/usuário comum (bypass só `service_role`, sessão `postgres`/`supabase_admin` ou super_admin) — o default `enterprise` da coluna não vale mais p/ cadastro comum.
- **`20261239` (F2-07) aplicada:** `file_size_limit`/`allowed_mime_types` por bucket (tenant-assets 5MB imagem; produto-fotos 25MB `image/*`; documentos-b1 50MB pdf/imagem; ssci 50MB pdf; conference-evidences 25MB; materias-apresentacoes 200MB; materias-videos 500MB `video/*`).
- **Frontend da etapa 2 (`481af02`):** `personnelService` grava escala com `equipe ?? ''` e `onConflict: 'organization_id,data,equipe'`; `b4RelatorioService` resolve `organization_id` do profile e usa `onConflict: 'organization_id,mes,ano,tipo'`. Gates: `tsc`/`test`/`lint`/`build` OK.
- **Protótipo validado em transação com rollback (sem gravar nada):** Parte A — inferência `ON CONFLICT (organization_id,...)` OK nas 3 tabelas (com e sem `organization_id` no payload). Parte B — policies do módulo pessoal simulando JWTs: `reader` lê (184 escalas/65 personnel) e UPDATE = 0; `editor` lê e UPDATE = 1; usuário operacional sem `p_pessoal` = 0/0; inativo = 0/0; manager da org matriz lê e atualiza. Observações: helpers `has_pessoal_*` não checam `status`, mas a cláusula `get_auth_user_organization_id_active()` (exige ativo) barra inativo/pendente; manager de outra org enxerga só a própria (0 linhas de teste na org `389c…`).
- **`20261237` (F6-10 parte 2) aplicada:** drop das constraints globais `escalas_data_key`, `b4_relatorios_mes_ano_tipo_key`, `bc_config_vagas_mes_referencia_dia_key`; UNIQUEs por org permanecem. Prova com rollback: mesma data/equipe em outra org agora é aceita; mesma org segue barrada. `schema_migrations` 55 → 56 registros neste passo.
- **`20261240` (F5-01 núcleo B1/Pessoal) aplicada:** nas 21 tabelas do módulo (`personnel*`, `disciplinary_records`, `b1_courses`, `epi_deliveries`, `rank_history`, `historico_graduacao`, `escalas`, `scale_*`, `service_swaps`, `escala_alteracoes`, `guarnicoes*`, `bc_*`), drop do `tenant_isolation_policy` ALL e criação de 4 policies por tabela (SELECT = org ativa + `p_pessoal` reader/editor/manager/super; INSERT/UPDATE/DELETE = editor/manager/super). Inventário pré: cada uma tinha só esse policy ALL, RLS on, `organization_id` presente. Escrita pública BC segue via RPCs SECURITY DEFINER (não passa pelas policies); Edges usam `service_role`. Rollback literal em `scripts/baseline-onda0.json`.
- **Verificação pós-aplicação (transação com rollback, JWTs simulados):** mesma matriz do protótipo — reader lê/não atualiza, editor lê/atualiza, sem-pessoal e inativo = 0, manager matriz lê/atualiza. Anon via REST: `personnel`/`escalas` = 401, `saas_plans` = 200, RPC `get_public_escala_data` = 200.
- **Leituras cruzadas mapeadas antes de aplicar:** rotas já exigem `p_*` por tela (`App.tsx:277-283`), então a policy espelha a UI. Únicos usos fora do B1: mural lê `escalas` do dia (`DashboardAvisos.tsx:179`) e o recibo operacional busca o próprio nome em `personnel` por e-mail (`Operacional.tsx:667`, com fallback p/ e-mail) — sem `p_pessoal`, retornam vazio graciosamente. Em 2026-12-14 há 1 usuário ativo sem `p_pessoal` (tem avisos+operacional); o gestor pode conceder `p_pessoal='reader'` a ele se quiser a escala no mural.
- **Pendente:** F5-01 nos demais módulos (operacional, ssci, instrucao, logistica, social; avisos não tem helper `has_avisos_*`) pelo mesmo desenho validado; DELETE só-manager do plano (item 3 da Onda 1) fica p/ depois — hoje editores excluem pela UI (`personnelService.ts:369/517/542`, `bcEscalaService.ts`), então o núcleo liberou DELETE p/ editor; defaults de `organization_id` no helper antigo (F2-04, 48 tabelas); UNIQUEs globais restantes do inventário Onda 0 (`b3_solicitacoes_apoio`, `b3_whatsapp_cadastros`, `historico_conferencias_b4`); F5-06/RPCs públicas amplas (Onda 3).

## Estado atual — 2026-12-14 (Ondas 1 módulos, 2A resto, 2B cautela, 3, 4 e 5/6 parcial — SÓ LOCAL, sem push)

> Continuação das seções acima. Por decisão do usuário, tudo abaixo está **só no `main` local para teste no host antes de qualquer push/deploy no Git/Vercel** (o banco já está atualizado, pois é compartilhado; frontend e Edge Functions aguardam aprovação para ir ao ar). Migrations `20261241`–`20261247` aplicadas via Management API e registradas em `schema_migrations` (máx. `20261247`, `created_by` das ondas). Último push/deploy continua sendo `559ae7c`.

- **F5-01 demais módulos (`20261241`–`20261243`) aplicada:** policies por papel (`p_*` reader/editor, manager da org, super_admin) em Logística+Operacional (grupo logop de frota/conferência/cautela/missões/compras), B4 relatórios só-logística, guarda operacional só-operacional, SSCI/Instrução/Social, Avisos (helpers `has_avisos_*` criados) e tabelas especiais (`internal_notifications` p/ qualquer ativo; `user_access_logs` INSERT do próprio login; `ai_usage_logs` leitura p/ qualquer ativo, escrita só `service_role`). Exceção de chat SSCI: INSERT/UPDATE como reader+ p/ não quebrar a conversa. Pós-aplicação: `tenant_isolation_policy` restante = 0.
- **Onda 2A resto (`20261244`) aplicada:** UNIQUEs globais viraram por org em `historico_conferencias_b4`, `b3_solicitacoes_apoio` e `b3_whatsapp_cadastros` (`token_link` UNIQUE global mantida de propósito). Frontend de conferência B4 grava com `organization_id` + `onConflict` por org.
- **Onda 2B cautela (`20261245`) aplicada:** tabela `cautela_contadores` + RPCs atômicas `criar_cautela_atomica`/`registrar_devolucao_cautela`/`cancelar_cautela_atomica` (guard interno de papel/org; número e status do item na mesma transação; sem acesso anon/authenticated direto às tabelas de apoio). Frontend `cautelaService` usa as RPCs. Testado em rollback (criar→devolução→contador preservado). **Escopo 2B/2C restante não implementado:** RPCs transacionais de escala/BC/estoque/conferência seguem pendentes no plano por risco/tempo — não foram fingidas como concluídas.
- **Onda 3 (`20261246`) aplicada:** tokens públicos (portal do colaborador, BC, WhatsApp B3) ganharam hash SHA-256 + validade (90 dias; legado em plaintext com hash NULL segue aceito na janela dual até expirar) e RPCs `gerar_/revogar_portal_token` («bigint» em `personnel`) e `gerar_/revogar_token_link_b3` com guard de papel/editor ou manager; `get_public_escala_data` filtra escalas/férias pelo mês pedido; `get_public_extrato` não devolve mais o WhatsApp do chefe de socorro. Frontend: token sai da barra de endereço para a sessão do navegador (`src/utils/publicToken.ts`, com teste unitário) e botões gerar/revogar link no Pessoal B1 e no cadastro WhatsApp do B3 (manager/super/editor do módulo).
- **Onda 4 (`20261247` + Edges, deploy da Edge pendente de aprovação):** tabela `digest_envios` + RPC `consumir_quota_ia` (advisory lock por org/mês; teto registrado nunca estoura) aplicadas e testadas em rollback antes. Edges alteradas: `billing-webhook` fail-closed (sem `billing_events` disponível responde 503 sem aplicar efeito; tolerância de 300s no timestamp Stripe; token Asaas comparado em tempo constante); `billing-checkout` reusa assinatura ativa do mesmo plano/ciclo em vez de criar outra, e `PUBLIC_APP_URL` é a única origem do retorno (sem fallback p/ header `Origin`); `daily-risk-digest`/`notificar-b4` reivindicam a janela do dia em `digest_envios` antes de enviar e liberam se o envio falhar; `ai-gateway` registra uso pela RPC atômica mantendo o rejeite rápido prévio. Frontend `AssinaturaPlanos` mostra aviso quando a assinatura já existe. Scripts: `verify-all-tables.ts` agora é read-only por padrão (`--write` explícito p/ testes destrutivos, guarda anti-prod só nesse modo, chave `service_role` local p/ diagnóstico; 22/22 tabelas OK contra produção) e `deploy-bc-function.sh` reescrito sem prompt interativo nem ping com access token (token só via env).
- **Ondas 5/6 parcial:** teste unitário novo de `publicToken` (suíte: 5 arquivos/23 testes); `alert()` trocados por toast em `SolicitarApoioPublico` (4) e `PainelRevisaoEscalaBC` (1); fundo Unsplash do `ResetPassword` virou gradiente local. **Não feito (depende de ambiente/credencial ou é decisão maior):** harness de policies em staging e Playwright (sem ambiente de staging), `@testing-library/react`/coverage (dependências novas), confirmação do DSN do Sentry em produção (ausente no `.env.local`; verificar no painel da Vercel), fontes self-hosted, cMaps do pdfjs no mesmo origin, banner offline/PWA e budget formal de precache — build medido em 2026-12-14: precache 71 entradas ≈ 4.198 KiB, maior chunk `index` ≈ 537 kB (gzip ≈ 157 kB). Apps Script segue `sendEmail`-only por decisão já registrada (cópia do repo é a deployada).
- **Gates locais (2026-12-14):** `tsc` OK; `test` 23/23; `lint` 0 erros (471 warnings pré-existentes); `build` OK. Sintaxe das 5 Edges alteradas conferida via esbuild (sem Deno local). **Nada foi pushado nem deployado no Vercel nesta rodada — aguardando teste do usuário no host.**

## Estado atual — 2026-12-15 (rodada DELETE só-gestor, signup por convite, escala/BC transacionais, estoque por ID, testes profissionais e PWA/fontes — SÓ LOCAL, sem push)

> Correção ao registro acima: a rodada até `20261247` foi **pushada e deployada** com aprovação do usuário ainda em 2026-12-14/15 (`559ae7c..664b729` em 7 commits; 5 Edges deployadas com `--yes`; check Vercel `success`, site 200 em produção). A rodada abaixo está **só no `main` local** (sem push/deploy até o usuário mandar enviar); o banco, compartilhado, já recebeu as migrations `20261248`–`20261251`, todas testadas em `BEGIN/ROLLBACK` com JWTs simulados **antes** de aplicar e registradas em `schema_migrations` (máx. `20261251`).

- **F5-01 resíduo fechado — DELETE só gestor (`20261248_p1_delete_manager_only.sql`) aplicada:** as 50 policies DELETE reais viram `<tabela>_delete_manager` exigindo org ativa + `is_super_admin()` ou `is_manager_of_org()` (INSERT/UPDATE seguem com editor; cancelamento brando via RPC não é DELETE). Teste em rollback: editor excluiu 0 linhas, manager excluiu 1; pós-aplicação, 0 policies DELETE de editor restantes.
- **F5-07/F2-10 — signup sem escolher unidade (`20261249_p1_handle_new_user_convite_validado.sql`) aplicada:** `handle_new_user()` só aceita `target_org_id` de org existente e ativa (perfil nasce `pendente`, sem papéis); sem convite válido, cria a **própria** organização do usuário (pro/trialing/14 dias, gestor com módulos editor) — nunca a org padrão fixa. Teste em rollback com 3 usuários sintéticos (convite válido/inválido/ausente). Frontend: convite em `sessionStorage`, limpeza de `convite`/`org` da URL (`Login.tsx`) e `AuthCallback` sem fallback p/ a matriz (sem convite vai p/ `/avisos`, perfil já criado pelo trigger).
- **F6-03/F6-04 (escala) — alterações transacionais (`20261250_p1_escala_alteracoes_atomicas.sql`) aplicada:** 6 RPCs SECURITY DEFINER com guard interno de papel/org, lock `FOR UPDATE` nas escalas do dia, limite de 2 trocas/mês conferido na mesma transação e histórico+audit juntos (`adicionar_excecao_escala`, `registrar_troca_mutua_escala`, `registrar_troca_individual_escala`, `registrar_transferencia_guarnicao_escala`, `registrar_desligamento_escala`, `reverter_alteracao_escala`); EXECUTE só `authenticated`, helpers de apoio sem EXECUTE p/ clientes. `scaleAdjustmentService.ts` reescrito sobre as RPCs (263 linhas). Teste em rollback cobriu os 6 fluxos e restaurou o estado.
- **F6-08 — publicação BC idempotente (`20261251_p1_bc_publicacao_idempotente.sql`) aplicada:** CHECK de `digest_envios` ganha `bc_publicacao`; RPCs `reivindicar_publicacao_bc` (advisory lock org/mês + `FOR UPDATE`; retorna `reivindicado`/`em_andamento`/`ja_publicado`/`sem_ciclo`) e `liberar_publicacao_bc`. Frontend reivindica antes de qualquer efeito (repetir a publicação não reenvia e-mail) e a Edge `processar-ciclo-bc` virou CAS no ciclo + claim em `digest_envios` antes de notificar — **Edge ainda não deployada nesta rodada**. Teste em rollback: reivindicar→`em_andamento`→liberar→`ja_publicado`, ciclo real `2026-12` já `ja_publicado`, mês inexistente `sem_ciclo`, leitor barrado.
- **F6-05 (estoque) — casamento por ID:** `estoqueAphService` ganhou `normalizarNomeItem` (sem acento/caixa/espaços) e `resolverItemEstoqueReserva` (ID primeiro; nome exato normalizado e **único** depois; ambíguo/ausente = erro explícito, sem casamento aproximado); baixa de conferência passa o `itemId`. Teste novo `estoqueMatch.test.ts` (5 casos). Resíduo honesto: o espelho em `checklist_items` segue por `item_name` porque a tabela não tem coluna de vínculo.
- **F7-02 — testes profissionais:** `@testing-library/react` + jsdom (componentes `Input` com a11y e `RouteErrorBoundary` sem vazar stack/mensagem), coverage v8 com catraca (`all:true`; thresholds lines 1,5/functions 0,7/branches 0,6/statements 1,5 — medido ≈1,81%/0,87%/0,72%/1,70%) em `npm run test:coverage`, e Playwright smoke **só fora de produção** (`playwright.config.ts` + trava em `e2e/global-setup.ts` que recusa o host publicado e o Supabase real; 1 teste verde contra `vite preview`). Suíte: **8 arquivos/35 testes**.
- **F7-06/F7-07/F7-10 — Sentry, offline e fontes:** DSN **confirmado em produção** (ingest embutido no chunk publicado, conferido em 2026-12-15 — o `.env.local` não o tem, mas o build da Vercel sim). Novo `OfflineBanner` avisa "sem conexão" (salvar/alterar exige internet), com teste. Fontes de texto (Inter/Work Sans/Noto Sans, subconjunto latin) **self-hosted** via `@fontsource` importadas em `main.tsx` — 19 woff2 emitidos e no precache (109 entradas ≈ 5.038 KiB; maior chunk `index` ≈ 538 kB gzip ≈ 158 kB); Material Symbols segue externo com cache runtime de 1 ano. Sem staging dedicado, os fluxos logados do smoke Playwright seguem como próximo passo de ambiente.
- **Gates locais (2026-12-15):** `tsc` OK; `test:coverage` 35/35 com thresholds atingidos (exit 0); `lint` 0 erros (472 warnings pré-existentes); `build` OK; smoke Playwright 1/1 no preview e guard anti-prod recusando o host de produção como esperado. **Nada pushado/deployado nesta rodada — commits locais apenas, aguardando o usuário mandar enviar.** Onda 7 (limpeza: colunas `sync_*`, plaintext do token BC) segue adiada por ~30 dias por decisão do usuário.

## Estado atual — 2026-12-15 (rodada retomada após travamento: token BC hash-only e conferência atômica — publicado com aprovação)

> Retomada do trabalho interrompido por travamento do computador. Verificação na retomada: as migrations `20261252`/`20261253` **já estavam aplicadas e registradas** no banco compartilhado (objetos conferidos: `token` nullable + CHECK `chk_bc_access_tokens_token_ou_hash`; colunas de `conferencia_itens`; funções e grants corretos) — faltavam commit, testes em rollback dos caminhos de ocorrência e o registro documental. Frontend e Edge `processar-ciclo-bc` seguem **locais, sem push/deploy** até o usuário mandar enviar; o banco já aceita os dois formatos de token (legado plaintext e hash-only).

- **F5-05 — token BC hash-only nas escritas novas (`20261252_p1_bc_token_hash_only.sql`) aplicada:** `bc_access_tokens.token` vira nullable + CHECK token-ou-hash; frontend (`bcEscalaService`: helpers `sha256HexBc`/`expiracaoTokenBc`, inserts só com `token_hash`+`expires_at`, linhas legadas hash-only ganham token novo) e Edge (`novoTokenRow` sem plaintext nos 3 inserts) prontos localmente. Teste em rollback na retomada: UPDATE de linha real p/ hash-only OK dentro da transação e revertido (0 linhas com `token` NULL persistidas — migração de linhas legadas acontece no 1º uso pós-deploy). Teste novo `bcToken.test.ts`. Drop da coluna `token` segue na Onda 7 (~30 dias).
- **F6-06 — conferência diária atômica (`20261253_p1_conferencia_atomica.sql`) aplicada:** RPC `registrar_conferencia_atomica` grava conferencia_itens (colunas operacionais criadas aqui — o frontend antigo recebia erro sempre e caía no fallback `fleet.details`) + histórico B4 + débito de estoque da reserva (com histórico em `fleet.details`, `FOR UPDATE` no saldo, aviso de estoque crítico) + baixa de patrimônio e/ou compra na mesma transação; guard = mesmas policies de escrita de `conferencia_itens` (org ativa + super/manager ou editor log/operacional). `conferenciaService.salvarConferencia` reescrito sobre a RPC (−245 linhas de side-effects no cliente; rascunho local mantido, retorno `false` em falha já tratado com toast pelos 5 chamadores). Testes novos `conferenciaService.test.ts`.
- **Defeito encontrado na retomada e corrigido (`20261254_p1_conferencia_atomica_fix_precedencia.sql`) aplicada e registrada:** no caminho falta/`devera_consertar`, a montagem do texto da compra (`' (' || p_dados->>'viatura_nome' || ...`) era reagrupada pela precedência de operadores do Postgres (`||` liga antes de `->>`), tentando interpretar `" ("` como JSON — toda conferência com falta falhava com erro 22P02 e nada era gravado. Correção: parênteses em `(p_dados->>'viatura_nome')`. Teste completo em rollback (antes de aplicar, e repetido depois sobre a função deployada, sem persistir nada): OK simples; avariado sem conserto (conferência+histórico+baixa = 1/1/1); falta com viatura/compartimento (compra `ItemTesteFalta54 (ABTR 01 - Comp 2)` correta); reposição **sem** estoque = erro claro e 0 gravações do item (atomicidade); reposição **com** estoque real = débito 1→0 dentro da transação de teste; leitor sem papel de editor = `insufficient_privilege`.
- **Resíduos `alert()` → toast:** `GuarnicoesConfig`, `ScaleConfigPanel`, `cautelaPdfGenerator` (x2 locais no total com `PainelRevisaoEscalaBC` já registrado) + teste `cautelaPdf.test.ts`; spec e2e logado `e2e/logged-smoke.spec.ts` (pula sem `E2E_TEST_EMAIL/PASSWORD` de staging, guard anti-prod mantido) e catraca de coverage elevada no `vite.config.ts` (lines 2,0/functions 1,0/branches 1,0/statements 1,9).
- **Gates locais (2026-12-15, retomada):** `tsc --noEmit` OK; `test` **41/41** (11 arquivos, inclui `bcToken`, `conferenciaService`, `cautelaPdf`); `test:coverage` exit 0 (medido ≈2,1%/1,12%/1,15%/2,22% vs catraca 2,0/1,0/1,0/1,9); `lint` 0 erros (469 warnings pré-existentes); `build` OK. **Pushado e deployado em 2026-12-15 com aprovação do usuário** (3 commits `6fac66a`/`e8def35`/`6d8626a`; Edge `processar-ciclo-bc` deployada via CLI com `--yes`; site conferido: HTTP 200 e o chunk `conferenciaService-*.js` publicado contém a nova RPC). Onda 7 (limpeza: colunas `sync_*`, drop de `bc_access_tokens.token`) segue adiada por ~30 dias.

## Estado atual — 2026-12-15 (rodada de melhorias: espelho por código, payload mínimo, site leve, alertas e teclado — publicado com aprovação)

> Banco compartilhado já recebeu `20261255`–`20261257` (testadas em `BEGIN/ROLLBACK` antes e conferidas depois, registradas em `schema_migrations`); frontend e Edge `daily-risk-digest` foram **pushados/deployados em 2026-12-15 com aprovação** (ver gates abaixo). A remoção do `unsafe-eval` da CSP segue em preparação: header Report-Only pronto e testado localmente (0 violações nas rotas públicas); falta publicar e observar em produção antes de enforcar.

- **F6-05 — espelho `checklist_items` por código (`20261255_p1_checklist_fleet_item_id.sql`) aplicada:** coluna `fleet_item_id` + backfill **390/520** linhas (por id compartilhado com `fleet` via trigger `sync_fleet_to_checklist`; nome normalizado único no mesmo org+local não casou nenhuma adicional — as demais são linhas só de checklist, sem item no fleet). Trigger (recriada a partir da definição deployada, agora gravando também `organization_id` e `fleet_item_id`) e RPC `registrar_conferencia_atomica` atualizam o espelho por código, com fallback nome+local só p/ linhas sem código. Teste em rollback: item de estoque real com nome do espelho **divergido de propósito** — fleet 1→0 e espelho 1→0 mesmo assim (prova o caminho por código); rename no fleet refletiu no espelho. Frontend: `PatrimonioB4` não duplica mais a linha do espelho p/ Equipamento/Material (a trigger já cria; p/ Viatura grava `id`/`fleet_item_id`/`quantidade`/`compartimento_id`), `ModalEditarItemB4` espelha por `fleet_item_id` (fallback `id`), `estoqueAphService` carimba o vínculo, `ChecklistItem`/`CHECKLIST_ITEM_FIELDS` ganham os campos.
- **F5-06 — RPCs públicas mínimas (`20261256_p1_rpc_publicas_minimas.sql`) aplicada:** corpos recriados das definições deployadas removendo só campo não lido pelos consumidores reais (conferido um a um em `EscalaPublica`/`ScaleCalendar`/`scaleReportingService`/`ExtratoPublico`/`PortalColaborador`/`BcIntencaoPublica`/`bcEscalaService`): escala sem `id/shift_type/is_folga` (warnings só `personnel_id+message`), férias só `personnel_id+datas`, BC selecionado sem `id`, `tenant_settings` da escala só `unit_name/station_name`; extrato sem `description/viatura_id/ordem/logo_url` e com **cautelas filtradas no servidor** (só `item_id`/nome dos itens do extrato — antes vinha todas as ativas da org); portal colaborador sem `priority` nas missões (o `person` já era lista explícita de 11 campos — nada a cortar); intenções BC sem `token_acesso` (e demais metadados) nas RPCs por token e por CPF; lista pública de BCs só `id/name/war_name`. Teste em rollback com tokens reais (portal sintético, BC legado com prazo estendido na tx, CPF de BC real): chaves exatas por seção conforme o esperado; pós-aplicação, warnings com campos extras saíram só com `message,personnel_id`. Os 3 itens cautelados ativos estão em linhas `is_active=false`, então o extrato corretamente retorna 0 cautelas p/ eles (antes recebia e descartava na tela).
- **F7-08 — site leve:** `jspdf`/`jspdf-autotable` viraram `import()` dinâmico nos 3 pontos (PDF oficial da escala, Boletim Executivo B1, relatórios mensais B4 — cliques com `catch` → toast amigável) e os chunks `pdfExtractor`/`jspdf*`/`html2canvas*` saíram do precache (`globIgnores`): build de **108 entradas ≈5,0–5,2 MB → 105 entradas ≈3.993 KiB**; os arquivos de PDF são gerados/baixados só no 1º clique (o `GroqService` já carregava o `pdfExtractor` sob demanda). `brasao_cbmsc.png` (755 kB) segue no precache (decisão de aparência offline mantida).
- **F7-06 — alertas automáticos:** (1) `conferenciaService` captura falha da RPC no Sentry (`tags.acao=conferencia_diaria`, só código de erro — sem PII) + assert no teste; (2) `cron_falhas_24h` (`20261257_p1_cron_falhas_alerta.sql`, `service_role` only, `authenticated` = permission denied no teste) lista falhas pg_cron/24h e o `daily-risk-digest` (sintaxe conferida via esbuild) acrescenta o alerta na mensagem matinal — inclusive enviando o resumo quando só há falha de cron. Conferido em produção: **0 falhas reais nas últimas 24h** na aplicação. Edge aguarda deploy com o push.
- **F7-09 — teclado no `ModalEdicao`:** foco inicial dentro do painel, Tab/Shift+Tab ciclam, Esc cancela, foco volta ao elemento anterior ao fechar; `role=dialog`/`aria-modal`/`aria-label`. Teste novo `modalEdicao.test.tsx` (3 casos). Demais modais e `confirm()` seguem como resíduo.
- **F7-02 — staging pronto p/ nascer:** `scripts/staging-provision.mjs` (schema-base + migrations em ordem via Management API com relatório de falhas + registro em `schema_migrations` + usuário e2e via Auth Admin, guards: recusa ref de produção e exige confirmação exata — testado nos dois caminhos de recusa). **Falta o passo manual do usuário:** criar o projeto grátis no Supabase e passar ref/chaves do staging; aí um comando deixa tudo pronto e o smoke logado (`e2e/logged-smoke.spec.ts`) passa a rodar. Vars documentadas no `.env.example`.
- **Gates locais (2026-12-15):** `tsc` OK; `test:coverage` **44/44** (12 arquivos; medido ≈2,35%/1,31%/1,3%/2,51% vs catraca 2,0/1,0/1,0/1,9); `lint` 0 erros (469 warnings); `build` OK (precache 105/3.993 KiB). **Pushado e deployado em 2026-12-15 com aprovação do usuário** (5 commits `13dcbf8`…`f976aa9`; Edge `daily-risk-digest` deployada via CLI com `--yes`; site conferido: HTTP 200 e o chunk `conferenciaService-*.js` publicado contém a nova captura de erro da conferência).
- **Continuação (2026-12-15, publicada com aprovação):** (1) **F7-01 residual:** actions do CI pinadas por SHA (`actions/checkout@11d5960…` e `actions/setup-node@49933ea…`, ambos = tag `v4` via `ls-remote`); (2) **F7-08 residual:** o `brasao_cbmsc.png` era um JPEG 1024px de 755 kB disfarçado de PNG — otimizado p/ 512px/≈78 kB como `brasao_cbmsc.jpg` (única referência em `SolicitarApoioPublico` atualizada; `globPatterns` do workbox inclui `jpg`; imagem conferida visualmente) → precache **105 entradas ≈3.331 KiB**; (3) **F5-08 preparação:** header `Content-Security-Policy-Report-Only` idêntico ao enforced mas sem `'unsafe-eval'` no `vercel.json`; teste local servindo `dist` com a política rigorosa **valendo** (Playwright/chromium headless, escuta a `securitypolicyviolation`): **0 violações** em `/`, `/escala-publica`, `/solicitar-apoio`, `/apresentacao`, `/meu-plantao`, `/bc-intencao`, `/acesso-pendente` (fluxos logados e geração de PDF não exercitados — dependem do staging). Gates: `tsc` OK; `test` 44/44; `lint` 0 erros (469 warnings); `build` OK. **Pushado/deployado em 2026-12-15 com aprovação do usuário** (3 commits `a00f6f0`/`4bbf909`/`bf5fb0e`; site 200 e header `Content-Security-Policy-Report-Only` sem `'unsafe-eval'` conferido no ar — período de observação em produção iniciado; enforcar só após janela limpa, idealmente com o staging cobrindo fluxos logados/PDF).
- **Envio mensal "Meu Plantão" por WhatsApp + teste real do link BC (2026-12-15, a pedido do usuário):** nova Edge `enviar-links-meu-plantao` (ação `enviar_mensal`, auth segredo-interno/service-role/manager, `dry_run` só conta) deployada + cron `meu-plantao-mensal-dia30` (`0 12 30 * *` UTC = 09:00 BRT; migration `20261258` aplicada/registrada — em fevereiro não há dia 30, o job não dispara e os links de 90 dias seguem válidos). Regra: efetivo ativo da matriz com telefone; reaproveita o link em texto enquanto válido; hash-only/expirado/ausente gera token novo de 90 dias (só hash gravado). **Dry-run real: 63 elegíveis, 59 com telefone (57 reaproveitam, 2 gerariam novo), 4 sem telefone.** Ação `teste_envio_link_bc` (admin) adicionada à `processar-ciclo-bc` (deployada): manda UM WhatsApp de teste para telefone informado usando token em texto do ciclo aberto, sem alterar o token nem marcar `whatsapp_enviado`. **Teste real executado para o número do responsável (47999542478): a Edge rodou e achou o ciclo 2027-01, mas o provedor Z-API respondeu `Instance not found` (HTTP 400) — as 3 secrets `Z_API_*` estão presentes no projeto, porém a instância/token não é reconhecida pelo provedor; a mensagem NÃO chegou.** Mesmo motivo do ciclo 2027-01 (aberto hoje) estar com `whatsapp_enviado=0` em 45/45 tokens. **Resolução no mesmo dia:** o canal válido é o **Z-API Omni** (painel novo) — `Z_API_INSTANCE_ID`/`Z_API_TOKEN` atualizados para o par do canal e criado `Z_API_SECRET_KEY` com a Secret Key do workspace (o par `pk_live`/`sk_live` gerado em Security; a `sk_live` é a credencial de API, a `pk_live` é só p/ SDK de conexão). `enviarWhatsApp` de `processar-ciclo-bc` e `enviar-links-meu-plantao` migrado para a rota de compatibilidade Omni (`https://zapi.omni.z-api.io/channels/{id}/token/{token}/send-text`, header `Authorization: Bearer <secret>`, corpo `{phone,message}` inalterado; `Z_API_CLIENT_TOKEN` deixou de ser usado), funções re-deployadas: probe de envio direto HTTP 200 e **teste pela Edge com `enviado:true`** para o número do responsável. **Atenção:** o painel mostra o canal em trial com vencimento em **17/12/2026** — sem assinatura, os envios param (inclusive o 1º mensal em 30/dez); reenvio do ciclo 2027-01 via `enviar_links` executado em 2026-12-15 com OK do dono: **42/45 enviados** (3 sem telefone cadastrado), `whatsapp_enviado` conferido no banco.

## Estado atual — 2026-12-15 (remoção do Z-API: links prontos manuais — publicado com aprovação)

> Decisão do usuário após a análise de alternativas sem provedor pago (API oficial Meta × servidor próprio × envio manual): **remover toda a configuração/envio automático via Z-API** e manter só "links prontos" para envio manual. O trial do canal Omni venceria em 17/12/2026.

- **Servidor:** apagadas as Edges `enviar-links-meu-plantao` (função removida do repo e do projeto) e todo o código de envio Z-API (`enviarWhatsApp`/`sendWhatsApp`) de `processar-ciclo-bc`, `daily-risk-digest` e `notificar-b4` — as 3 funções foram re-deployadas (v23/v12/v21) só preparando/logando mensagens (`envioDesativado:true`); a abertura do ciclo BC dia 15 segue gerando os links normalmente. Migration `20261259_p1_remove_envio_mensal_zapi.sql` aplicada/registrada: `cron.unschedule('meu-plantao-mensal-dia30')` (job conferido ausente). Secrets `Z_API_INSTANCE_ID`/`Z_API_TOKEN`/`Z_API_SECRET_KEY`/`Z_API_CLIENT_TOKEN` removidos do projeto (4 removidos via CLI `--yes`).
- **Frontend:** removido `dispararLinksExistentesWhatsApp` de `bcEscalaService` (sem chamadores); badge do painel BC vira "📲 Pronto p/ enviar"; B1 ganha botão WhatsApp (`wa.me` com mensagem preenchida, só com telefone) ao lado de copiar link do portal nas duas listas; escala pública ganha cartões "Meu Plantão" (com link pessoal) e "Sou BC" (coletivo nome+CPF do mês exibido); `PortalColaborador` aceita colar o link completo ou o código quando aberto sem token (salva na sessão do navegador).
- **Gates locais (2026-12-15):** `tsc` OK; `test` **47/47** (12 arquivos); `lint` nos arquivos tocados 0 erros (warnings pré-existentes); `build` OK (precache 105/3.338 KiB). **Pushado/deployado em 2026-12-15 com aprovação do usuário** (commit separado dos hunks de UI em andamento em `PessoalB1.tsx`; Edges via CLI `--yes`; função mensal apagada e secrets removidos conferidos na lista de funções). Para voltar a enviar automático no futuro: replugar provedor oficial (Meta) nas 3 Edges — ponto único `enviarWhatsApp`/`sendWhatsApp`.
