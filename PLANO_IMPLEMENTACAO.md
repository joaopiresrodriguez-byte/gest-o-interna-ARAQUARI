# Plano Completo de Implementação — SIGORA / CBMSC Araquari

> Base: reanálise integral de `AUDITORIA.md` (582 linhas, achados F2–F7) em 2026-12-14.
> Método: leitura integral da auditoria + cruzamento com código atual, migrations
> (`20261219`–`20261232`), `vercel.json`, CI, git log (HEAD `9d1d56e`) e recheck
> read-only de metadados em produção via Management API (policies, constraints,
> buckets, grants, crons, `verify_jwt` e `schema_migrations` — sem valores de
> segredo e sem a coluna `command` dos crons).
> Status usados: **CONCLUÍDO** (código + produção) · **PARCIAL** (mitigado, resíduo
> aberto) · **PENDENTE** · **FECHADO POR REMOÇÃO/DECISÃO**.

## 1. O que já foi concluído

### 1.1 Produção verificada (não reabrir sem regressão)
- **Enforce das Edge Functions**: as 7 funções atuais (`ai-gateway`,
  `apps-script-proxy`, `billing-checkout`, `billing-webhook`, `daily-risk-digest`,
  `notificar-b4`, `processar-ciclo-bc`) re-deployadas da `main`; `EDGE_AUTH_MODE=enforce`;
  `verify_jwt=false` só no `billing-webhook` (assinatura própria); recheck confirma
  `verify_jwt=true` nas demais. Anônimo recebe 401 nas ações protegidas, sem 500 novo.
- **Banco P0/P1 aplicado** (via SQL Editor, objeto a objeto): helper
  `get_auth_user_organization_id_active` e policies migradas (`20261219`),
  `conferencia_itens.organization_id NOT NULL` + policy por org (`20261220`),
  `tenant_settings_select_own_org` (`20261221`), guard de `profiles`
  UPDATE/INSERT separando manager de super_admin (`20261222`), fim do upload anon
  em `conference-evidences` (`20261223`), uniques por org de conferência/cautelas
  (`20261226` parcial, ver F6-10), buckets sensíveis privados (`20261227`),
  `bc_access_tokens.token_hash/expires_at` (`20261228`), `billing_events`
  (`20261229`), `public.internal_secrets` + crons com `x-internal-secret`
  (`20261230`/`20261231`) e remoção dos triggers pg_net do Google Sync (`20261232`).
- **Frontend**: ondas SIGORA W1–W5 deployadas; PWA navy (manifest/ícones/splash);
  `escapeHtml` nos 5 geradores de impressão; Groq/busca web só via `ai-gateway`
  (`SearchService` virou `functions.invoke('ai-gateway', {action:'web_search'})`);
  gate de status fail-closed (`isActiveProfileStatus` = só `'ativo'`, com teste);
  cache de conferência escopado por dia+org+usuário; estoque com update condicional
  por saldo esperado; fallbacks de schema presos a `isSchemaError` real (com teste).
- **Headers/CI**: CSP enforced + `nosniff`/`Referrer-Policy`/`X-Frame-Options`
  (`80293d7`); CI em push/PR de qualquer branch com `tsc`+`test`+`lint`+`build`.
- **Crons ativos**: `bc-abertura-ciclo-dia15` (`0 11 15 * *`),
  `notificar-b4-diario` (`0 15 * * *`) e o novo `daily-risk-digest-diario`
  (`0 10 * * *` UTC = 07:00 America/Sao_Paulo), todos com segredo interno.
- **Itens manuais de browser**: backup no Dashboard, Apps Script só-`sendEmail`
  e smoke logado da org matriz confirmados pelo responsável.

### 1.2 Fechado por decisão/remoção (não é "correção", é corte de escopo)
- Google Sheets/Calendar: `sync-sheets`/`sync-calendar`/`syncScheduler` removidos;
  restam só as colunas `sync_*` (limpeza na Onda 7).

### 1.3 Matriz achado a achado (status atual + próxima onda)

| Achado | Status | Evidência atual / resíduo | Onda |
|---|---|---|---|
| F2-01 `conferencia_itens` PUBLIC | CONCLUÍDO | RLS on, `conferencia_itens_tenant` authenticated, org NOT NULL | — (papel em F5-01) |
| F2-02 organizations/tenant_settings PUBLIC | CONCLUÍDO | `organizations_select_member_or_super`; `tenant_settings_select_own_org` | — |
| F2-03 signup INSERT escolhe plano | CONCLUÍDO | `20261238`: trigger `trg_guard_organizations_insert_billing` força pro/trialing/14d no INSERT anon/comum | prefixo de org no storage segue na Onda 1 |
| F2-04 helper ignora `status` | PARCIAL | Policies migradas p/ `_active` (`20261219`); helper antigo segue em defaults/RPCs (comentário da migration) | 1 |
| F2-05 manager→super_admin | CONCLUÍDO | `WITH CHECK` anti-super + guard `20261222` | — |
| F2-06 INSERT de `profiles` sem guard | CONCLUÍDO | `20261222` força `pendente`/sem papéis p/ não-super | — |
| F2-07 storage público/anon | PARCIAL | `20261239`: limite/mime por bucket; `tenant-assets` público pré-login e `materias-*` públicos seguem por desenho | 1 |
| F2-08 SECURITY DEFINER sem `search_path` | CONCLUÍDO | `20261233`: `SET search_path = public` nas 28 restantes; recheck 0/42 | — |
| F2-09 policies anon históricas | CONCLUÍDO | Anon sem policy nas críticas; resíduo são os grants (ver abaixo) | 1 |
| F2-10 signup escolhe org (`target_org_id`) | PENDENTE (decisão) | Mitigado por `pendente` + `_active`; escolha segue no cliente (`Login.tsx:254`) | 1/3 |
| F3-01 `processar-ciclo-bc` via anon | CONCLUÍDO (auth) | Enforce: manager/super ou segredo interno; `verify_jwt=true` | atomicidade em F6-08 |
| F3-02 `sync-calendar` destrutivo | FECHADO POR REMOÇÃO | Função deletada/undeployada | 7 (colunas) |
| F3-03 `sync-sheets` sem auth/`ok:true` | FECHADO POR REMOÇÃO | Função deletada/undeployada | 7 (colunas) |
| F3-04 digests via anon | CONCLUÍDO | Só `x-internal-secret`/service_role no enforce; 3 crons ativos | — |
| F3-05 webhook replay/idempotência | PARCIAL | `billing_events` existe, mas insert falho cai p/ processar sem idempotência; Stripe sem tolerância de timestamp | 4 |
| F3-06 checkout sem idempotência | PARCIAL mitigado | `Idempotency-Key` p/ Stripe/Asaas (customer+subscription); ainda cria assinatura nova por chave distinta | 4 |
| F3-07 `ai-gateway` (positivo) | CONCLUÍDO | `temperature` validada; resíduo BAIXA: quota check-then-act | 4 |
| F4-01 Apps Script sem auth | CONCLUÍDO (contenção) | Proxy enforce + segredo no script + só `sendEmail` (confirmado) | provedor = decisão futura |
| F4-02 JWT anon em migration | CONCLUÍDO operacional | Triggers derrubados (`20261232`); JWT anon no histórico é risco aceito/documentado | — |
| F4-03 paginação Calendar (300) | FECHADO POR REMOÇÃO | Sync removido | — |
| F4-04 DELETE não propaga | FECHADO POR REMOÇÃO | Sync removido | — |
| F4-05 scripts de deploy perigosos | PARCIAL | `deploy-missions.sh` removido; `deploy-bc-function.sh` com `read -s` e sem `git add .`, mas obsoleto (`supabase@1`, ping com access token) | 4/7 |
| F4-06 staging sem trava | PARCIAL mitigado | Diagnósticos e staging recusam host de prod sem confirmação explícita; `verify-all-tables` ainda insere/apaga quando forçado | 4 |
| F5-01 papel funcional só na UI | **PARCIAL** | Núcleo B1/Pessoal concluído (`20261240`, 21 tabelas, matriz de JWTs validada): reader lê/não escreve, editor escreve, sem-pessoal/inativo = 0. Restam os demais módulos + DELETE só-manager | **1** |
| F5-02 gate `status` + timeout local | CONCLUÍDO | `isActiveProfileStatus` fail-closed + teste; timeout 24h local removido; `_active` no servidor | inatividade = decisão baixa |
| F5-03 chaves de IA no browser | CONCLUÍDO | Groq direto removido, busca via gateway; `MANUAL_*` só limpeza via `removeItem` | — |
| F5-04 XSS em impressão | CONCLUÍDO | `escapeHtml` nos 5 `document.write` + teste; CSP enforced como defesa extra | checklist em revisões |
| F5-05 tokens portal/B3/BC | PARCIAL | BC: hash+expiry (`20261228`) mas coluna `token` plaintext segue e RPC aceita legado; `portal_token`/`token_link` plaintext sem expiry/rotação | 3 |
| F5-06 RPCs públicas amplas | PENDENTE | Última definição é `20261212` (anterior à auditoria); sem filtro de mês efetivo/escopo mínimo no extrato | 3 |
| F5-07 OAuth PK/invite via localStorage | PENDENTE | `sig_invited_org_id` e `target_org_id` seguem; padrão `update({id})` não localizado neste recheck | 3 |
| F5-08 sem CSP/headers | CONCLUÍDO | CSP enforced + 3 headers (`vercel.json`); `unsafe-inline/unsafe-eval` = hardening futuro | 6 |
| F6-01 `BaseService` genérico | PARCIAL | `organization_id` opcional + `delete` com count/org opcional; hard delete segue disseminado | 2 |
| F6-02 `syncScheduler` falso-sucesso | FECHADO POR REMOÇÃO | Scheduler deletado; colunas `sync_*` preservadas | 7 |
| F6-03 escala multi-tabela sem tx | PARCIAL | Erros propagados (`throw`), reversão preserva registro não suportado; sem transação no banco | 2 |
| F6-04 check-then-act/fail-open | PARCIAL | Fail-open corrigido (limites lançam erro); corridas seguem (trocas, estoque mitigado por update condicional) | 2 |
| F6-05 cautela/estoque por nome | PARCIAL | Cautela exige id/status e lança na 2ª escrita; estoque ainda casa item por nome aproximado (`estoqueAphService.ts:149`) | 2 |
| F6-06 conferência cache/JSON | PARCIAL | Cache escopado dia+org+usuário; consistência DB×JSON×side-effects sem outbox | 2 |
| F6-07 fallbacks de schema | PARCIAL mitigado | Fallbacks presos a `isSchemaError` (+teste); `historico_graduacao` segue como fallback transitório | 2/7 |
| F6-08 motor/publicação BC | PARCIAL | Erros propagados e e-mail só conta `success=true`; status-antes-dos-efeitos e idempotência por ciclo pendentes | 2 |
| F6-09 deletes/storage/popup | PARCIAL | Sync fire-and-forget removido; deletes físicos, ordem storage×DB e popup de missões seguem | 2 |
| F6-10 UNIQUEs presumidas/globais | PARCIAL | `20261236`+`20261237`: UNIQUEs por org em escalas/b4/bc_config_vagas, globais dropadas, `onConflict` do app por org. Restam as globais irmãs do inventário Onda 0 (b3_solicitacoes, b3_whatsapp, historico_conferencias_b4) | 2 |
| F7-01 CI sem test/lint | CONCLUÍDO | CI roda os 4 gates em toda branch; resíduo BAIXA: actions por tag `@v4` | 5 |
| F7-02 cobertura mínima | PARCIAL | 4 arquivos/19 testes (escape, backup, fail-closed/schema, e-mail BC); sem componente/e2e/coverage | 5 |
| F7-03 asserções fracas (sync) | FECHADO POR REMOÇÃO | `sheetsSync.test.ts` deletado com o sync | — |
| F7-04 diagnósticos fora dos gates | CONCLUÍDO mitigado | Em `scripts/` com guarda anti-prod e `tsx` declarado | 4 |
| F7-05 `.env.*` trackeados | CONCLUÍDO (repo) | `.gitignore` = `.env*` exceto example; arquivos untracked e inspecionados sem segredo | apagar backup local (7) |
| F7-06 observabilidade/stack | PARCIAL | `beforeSend` scrub + stack fora da tela; DSN em prod e captura async/alertas não verificados | 6 |
| F7-07 PWA duplicado/`autoUpdate` | PARCIAL | `registerType:'prompt'`, manifest duplicado removido; offline/PDF worker = decisão de escopo | 6 |
| F7-08 bundle/precache pesado | PENDENTE | Não re-medido pós-W4; budgets não definidos | 6 |
| F7-09 acessibilidade básica | PARCIAL | Zoom liberado; `Input` com `htmlFor`/`aria-describedby`/`role=alert`; restam 4 `alert()` em `SolicitarApoioPublico` e focus-trap não auditado | 6 |
| F7-10 deps externas/duplicações | PARCIAL | `@google/generative-ai`, `groq-sdk` e `utils/pdfExtractor` removidos; restam Unsplash (`ResetPassword`), jsDelivr cMaps e Google Fonts em runtime | 6 |
| F7-11 `any`/`select('*')`/arquivos gigantes | PENDENTE contínuo | Lint 0 errors, mas warnings e overfetch seguem; sem regra "só arquivos tocados" formalizada | 5 |

## 2. Pendências que importam (síntese)

**P0 residual (antes de expandir multi-tenant):**
1. **F5-01** — autorização funcional só na UI; via REST/PostgREST um `reader` autenticado escreve na org inteira.
2. **F6-10** — UNIQUEs **globais** ativas (`escalas(data)`, `b4_relatorios(mes,ano,tipo)`) quebram a 2ª org; `onConflict` do app não inclui org.
3. **F2-08 + grants anon** — 28/42 SECURITY DEFINER sem `search_path`; `anon` com `DELETE/INSERT/SELECT/UPDATE/TRUNCATE…` em 8 tabelas críticas (RLS barra por falta de policy, mas é defesa faltando).
4. **F2-03/F2-10** — INSERT de organização por anon segue aberto à escolha de plano/org pelo cliente.
5. **Drift de migrations** — `supabase_migrations.schema_migrations` tem só 35 registros (máx. `20260720130744`); **nenhuma** `20261219`–`20261232` está registrada (aplicadas via SQL Editor). Sem reconciliar, `migration list`/reapply futuro é armadilha.

**P1 integridade/escopo público:** F6-03/F6-04/F6-08 (atomicidade e corridas), F6-05/F6-06/F6-09 (consistência), F5-05 (tokens portal/B3), F5-06 (RPCs públicas amplas).

**P2 qualidade/operação:** F7-02 (testes dos fluxos críticos), F7-08 (bundle/precache), F7-06 (DSN/alertas), scripts obsoletos (F4-05/F4-06), hardening de CSP/storage (F5-08/F2-07).

## 3. Plano por ondas

> Princípios (herdados da Fase 8 e já provados nas ondas anteriores): uma branch por
> onda; gates `tsc`+`test`+`lint`+`build` verdes; migration idempotente e em
> transação única por assunto (nada de DROP de dados junto com policy); exportar
> linhas afetadas antes de qualquer dedup; salvar definições atuais de
> policies/grants/funções como script de rollback literal; dual-mode antes de
> enforce; smoke da matriz `…0001` ao fim de cada onda; novas migrations a partir
> de `20261233`, uma por assunto, **registradas** (nada só via SQL Editor — ou
> `migration repair` imediato e documentado).

### Onda 0 — Baseline congelado e evidência (pré-requisito de todas) · esforço M
1. Snapshot/backup novo no Dashboard; rerodar o SQL da Fase 8 **query a query**
   (policies com `qual/with_check`, grants, constraints, definer) e salvar as
   definições atuais como rollback literal (arquivo fora do repo ou em `scripts/`).
2. Inventário de colisões multi-tenant: todas as UNIQUEs globais (incl.
   `historico_conferencias_b4`) + contagens de duplicidade por chave candidata
   com org (só contagens, sem dados pessoais).
3. Inventário dos 28 SECURITY DEFINER sem `search_path` e dos grants `anon`;
   mapear paths de storage usados pelo frontend (prefixo por org ou não) via grep.
4. **Reconciliar `schema_migrations`**: para cada arquivo de migration, classificar
   aplicada/parcial/obsoleta por objeto (atenção: `20261224` foi superseded pelo
   drop da `20261232` — nunca aplicar; `20261225` criou as colunas `sync_*` hoje
   presentes). Só então `supabase migration repair --status applied` das verificadas.
5. Confirmar fora do código: revogação dos secrets Google, sessão do Auth
   (lifetime), DSN/release do Sentry em produção, flags do PWA instalado.
6. Ambiente de teste de policies: Supabase branch/staging com usuários
   reader/editor/manager/pendente/super em 2 orgs — nenhum teste de papel em prod.
- **Aceite:** inventário anexado como novo "Estado atual" no `AUDITORIA.md`;
  `migration list` consistente; rollback literal salvo. **Rollback:** n/a (só leitura/reparo).

### Onda 1 — Autorização funcional no servidor + hardening RLS/grants/storage · esforço G
1. Mapear a matriz papel×módulo real (`p_*` de `App.tsx`/rotas) para grupos de
   tabelas: reader lê o módulo, editor escreve sem destrutivo, manager
   usuários/billing/destrutivo, super_admin plataforma.
2. Helper único `has_module_access(modulo, papel_minimo)` SECURITY DEFINER com
   `SET search_path`, exigindo `status='ativo'` e org **do perfil** (nunca parâmetro
   vindo do cliente); aposentar o helper antigo após migrar defaults/RPCs (F2-04).
3. Policies por comando substituindo o `tenant_isolation_policy` ALL:
   SELECT (org + reader+), INSERT/UPDATE (org + editor+), DELETE (org + manager+,
   ou deny por padrão com RPCs de exceção auditadas). Começar em staging com
   matriz de JWTs por papel; liberar por módulo.
4. Signup: trigger BEFORE INSERT em `organizations` forçando plano/status
   default p/ inserção anon/não-super (ignora `plan_tier` do cliente); manter
   `target_org_id` só com perfil `pendente` (bloqueado pelo `_active`) até aprovação.
5. Grants: `REVOKE ALL` de `anon` nas tabelas públicas (manter só o INSERT mínimo
   em `organizations` p/ signup e `EXECUTE` das RPCs públicas); revogar
   `TRUNCATE/REFERENCES/TRIGGER` de `anon` em tudo.
6. `ALTER FUNCTION … SET search_path = public` nos 28 definer restantes
   (um assunto por migration, com teste das RPCs públicas BC/escala/portal).
7. Storage: `file_size_limit`/`allowed_mime_types` por bucket conforme o uso real;
   policies com prefixo de org no path (frontend emite `` `${orgId}/…` ``);
   decidir `materias-*` (privado + assinado se for material interno);
   `tenant-assets` segue público só-leitura com mime de imagem e limite.
- **Aceite:** `reader` não escreve via REST (teste com JWT real em staging);
  `pendente` não lê tenant; anon não lista/escreve tabela alguma; signup anon não
  cria org com plano pago. **Rollback:** restaurar policies/grants literais da Onda 0.

### Onda 2 — Integridade transacional e constraints por org · esforço GG (sub-ondas 2A/2B/2C)
- **2A Constraints (F6-10):** exportar duplicadas; dropar `escalas_data_key` e
  `b4_relatorios_mes_ano_tipo_key` (e globais irmãs); criar UNIQUE org-inclusive
  tratando NULL (`escalas(organization_id,data,coalesce(equipe,''))` via índice de
  expressão; `b4_relatorios(organization_id,mes,ano,tipo)`); corrigir `onConflict`
  em `personnelService`/`b4RelatorioService`/`conferenciaService` (hoje `'data'`,
  `'mes,ano,tipo'`, `'data_conferencia,item_id'`) com `organization_id` no payload.
- **2B RPCs de escala (F6-03/F6-04):** `trocar_escala`, `excecao`, `transferir`,
  `desligar`, `reverter_alteracao` em PL/pgSQL transacional (histórico só insere,
  nunca apaga); limite de trocas dentro da tx com lock por militar/mês;
  `numero_cautela` por sequence por org (já há UNIQUE composta — trocar max+1 por RPC).
- **2C BC/cautela/estoque/conferência (F6-05/F6-06/F6-08/F6-09):**
  motor BC com lock de linha do ciclo e idempotência (org+ciclo+ação), status só
  após os efeitos na mesma tx; publicação grava escalas e deixa e-mails em tabela
  outbox (disparo via cron/edge com `success` do proxy); cautela por RPC com guard
  `status='ativo'`; estoque por ledger (movimentos) com saldo derivado —
  aposentar o match por nome (`estoqueAphService.ts:149`) e o update condicional
  vira detalhe interno; conferência com UNIQUE org+data+viatura/usuário e
  side-effects (baixa/compras/histórico) na mesma tx ou outbox.
- **BaseService (F6-01):** `organizationId` obrigatório derivado do tenant da
  sessão (não do chamador); soft-delete (`deleted_at`) nas tabelas de domínio com
  UNIQUEs parciais ajustadas; hard-delete só via RPC manager auditada.
- **Fallbacks (F6-07):** manter `isSchemaError` só como telemetria até a Onda 0
  fechar o schema; removê-los na Onda 7.
- **Aceite:** falha injetada no meio (raise em staging) reverte tudo; duas sessões
  paralelas não furam limite nem duplicam cautela/escala; 2ª org grava na mesma
  data/mês. **Rollback:** RPCs novas são aditivas; frontend volta por commit anterior.

### Onda 3 — Tokens públicos, RPCs públicas e OAuth/invite · esforço M
1. `portal_token` (personnel) e `token_link` (B3): colunas `*_hash`, `*_expires_at`,
   `rotated_at`; geração só via RPC manager (retorna plaintext 1 vez, grava hash);
   RPCs aceitam só hash; botões gerar/revogar/rotacionar na UI
   (`PessoalB1` e B3). BC: fase 2 — dropar coluna `token` e a UNIQUE dela após a
   janela dual (RPC já aceita hash em `20261228`).
2. Token na URL: ao abrir portal/BC/B3, trocar `?token=` por sessionStorage +
   `history.replaceState` (tira de histórico/logs/referrer) nos 3 fluxos públicos.
3. RPCs públicas com escopo mínimo (redefinir a partir das definições atuais
   levantadas na Onda 0): `get_public_escala_data` filtrando pelo mês pedido
   (escalas e férias sobrepostas ao mês) e com campos mínimos de exibição;
   `get_public_extrato*` só do militar do token/ID, **sem** `whatsapp_chefe_socorro`.
4. OAuth/invite (F5-07/F2-10): validar convite no servidor (código com expiry na
   org destino) em vez de confiar em `localStorage.sig_invited_org_id`; revisar o
   fluxo por e-mail do `AuthCallback` (o padrão de update de PK não foi localizado
   neste recheck — confirmar no código antes de mexer).
- **Aceite:** link antigo/revogado/expirado falha; RPC pública de outro mês/militar
  volta vazia; teste anon nas RPCs em staging. **Rollback:** manter aceite dual
  (plaintext) por uma janela curta atrás de flag no banco, depois remover.

### Onda 4 — Resíduos Edge/billing/IA/scripts · esforço P/M (paralela à Onda 1)
1. `billing-webhook`: **fail-closed** no insert de `billing_events` (remover o
   fallback "processar sem idempotência"), tolerância de 300s no timestamp Stripe e
   comparação em tempo constante do token Asaas.
2. `billing-checkout`: se a org já tem `gateway_subscription_id` ativo, reusar/
   devolver a assinatura existente em vez de criar outra; `PUBLIC_APP_URL` como
   única origem do `appUrl` (sem fallback p/ header `Origin`).
3. `ai-gateway`: quota atômica (RPC de incremento por org/período na mesma tx do
   log de uso) para fechar a corrida check-then-act (resíduo BAIXA de F3-07).
4. Apps Script: decisão explícita — manter `sendEmail`-only (documentar que a cópia
   do repo é a deployada) ou migrar p/ provedor de e-mail (onda separada, com
   templates por org já parametrizados no `f81cd8a`).
5. Scripts: deletar `deploy-bc-function.sh` ou reescrevê-lo (`supabase@latest`,
   token via env, sem ping com access token); dividir `verify-all-tables.ts` em
   read-only vs destrutivo com nome explícito; manter as guardas anti-prod atuais.
6. Crons internos: trava de idempotência simples nos digests (registro da última
   execução com sucesso; repetir a mesma janela não reenvia).
- **Aceite:** replay de webhook duplicado não reaplica efeito; clique duplo não
  duplica assinatura; nenhum script do repo escreve em prod sem confirmação dupla.

### Onda 5 — Testes, CI e qualidade contínua · esforço M (começa na Onda 0, contínuo)
1. Harness de teste de policies (staging): suíte com JWTs por papel/org rodando a
   matriz da Onda 1 e as RPCs públicas da Onda 3 — é o gate dessas ondas.
2. `@testing-library/react` + jsdom: `Input` (a11y), gates de `App`/status,
   `RouteErrorBoundary` (sem stack), templates de impressão escapados.
3. Vitest coverage com threshold gradual (começar baixo nos módulos tocados:
   `utils`, services críticos) e relatório no CI; pinar actions por SHA (F7-01 residual).
4. Playwright smoke **só em staging** (guard de host igual ao dos scripts):
   login matriz, abrir ciclo BC público, cautela/devolução, conferência, imprimir.
5. Dívida F7-11 sem big-bang: em arquivo tocado, não introduzir `any`/`select('*')`
   novo; extrair RPCs (Onda 2) encolhe `scaleAdjustmentService`/`bcEscalaService` naturalmente.
- **Aceite:** CI verde em PR com testes+lint+coverage; smoke de staging roda por PR
  que toca auth/BC/cautela/conferência.

### Onda 6 — PWA, bundle, observabilidade e acessibilidade residual · esforço M
1. Medir o build atual (precache real do SW e maiores chunks) e definir budget:
   precache = shell + assets da rota inicial; lazy chunks via runtime cache;
   decidir `pdf.worker` (precache vs baixar no 1º uso de PDF); `dynamic import`
   de pdfjs/jspdf/html2canvas só no clique da ação; comprimir `brasao`/imagens.
2. Offline: decisão documentada — shell offline + rascunho local de conferência
   (já existe o cache) com banner "offline" via listener `online`; sem fila de
   escrita p/ Supabase nesta onda.
3. Assets externos (F7-10): trocar o fundo Unsplash do `ResetPassword` por asset
   local/gradiente; servir cMaps do pdfjs do mesmo origin (pacote em `node_modules`);
   fontes Google self-hosted **ou** risco aceito e documentado (CSP já reflete a escolha).
4. Sentry (F7-06): confirmar DSN/release em prod; capturar erros async críticos
   com tag de org/ação (sem PII/token); alerta de falha de cron
   (`cron.job_run_details`) e de DSN ausente no build de produção.
5. A11y residual (F7-09): trocar os 4 `alert()` de `SolicitarApoioPublico` por
   toast (padrão sonner já usado); auditar focus-trap de modais; manter zoom liberado.
6. CSP hardening (F5-08 residual): testar remover `'unsafe-eval'` (build já é
   compilado; avaliar pdfjs/Groq) mantendo `unsafe-inline` só onde o inline de
   splash/tema exigir — via Report-Only primeiro, como já foi feito uma vez.
- **Aceite:** precache dentro do budget; 1ª abertura offline abre shell com aviso;
  nenhum erro com stack/PII no Sentry; teclado percorre modal principal.

### Onda 7 — Limpeza pós-ciclo · esforço P (após ≥1 ciclo ≈30 dias sem escrita `sync_*`)
1. Migration: dropar colunas `sync_*` das 6 tabelas (personnel, fleet,
   personnel_vacations, training_schedule, disciplinary_records, b1_courses) e
   qualquer default/função remanescente; rodar `scripts/check-remaining-cols.ts`
   antes/depois; `backupMensalService` não muda (allowlist já exclui `sync_*`).
2. Dropar o que as ondas anteriores deixaram em dual: coluna `token` plaintext do
   BC (+UNIQUE), helper antigo sem usos, fallbacks `isSchemaError` restantes,
   índices globais legados de conferência se existirem em algum ambiente.
3. Scripts obsoletos: remover `deploy-bc-function.sh` (se não reescrito na Onda 4),
   apagar localmente `.env.google-backup`; marcar `20261224` como superseded no
   `AUDITORIA.md` (já está fora da cadeia aplicada).
4. Atualizar `AUDITORIA.md` (novo Estado atual) e `TUTORIAL_PRODUCAO_P0_P1.md`.
- **Aceite:** nenhum `sync_*`/`token` plaintext no schema (query da Onda 0 zerada);
  build/testes verdes; smoke da matriz OK.

## 4. Ordem de execução e dependências

| Ordem | Onda | Depende de | Esforço |
|---|---|---|---|
| 1 | 0 — Baseline/evidência | — | M |
| 2 | 1 — Autorização funcional + grants/search_path/storage | 0 (staging da Onda 5 pode nascer aqui) | G |
| 3 | 4 — Resíduos Edge/billing/scripts | 0 (paralela à 1) | P/M |
| 4 | 2A — Constraints por org | 0 (contagens) | M |
| 5 | 2B/2C — RPCs transacionais | 1 (papel no servidor p/ defender RPCs), 2A | GG |
| 6 | 3 — Tokens/RPCs públicas | 1 | M |
| 7 | 5 — Testes/CI (contínuo, harness nasce na Onda 1) | 0 | M contínuo |
| 8 | 6 — PWA/bundle/observabilidade/a11y | — (qualquer hora após 0) | M |
| 9 | 7 — Limpeza pós-ciclo | 2, 3 + 30 dias de prod | P |

## 5. Governança de execução (padrão já usado no repo)

- Branch por onda (`fix/onda1-papeis-servidor`, `feat/uso-rpc-escala`, …),
  commit por assunto, merge `--ff-only` na `main`, push, apagar a branch
  (local+remota) e confirmar o deployment Vercel `Production` do novo SHA.
- Gates locais por onda: `npx tsc --noEmit` · `npm test` · `npm run lint` (0 errors) ·
  `npm run build`; em onda com migration/Edge, smoke adicional via API
  (anônimo 401 nas protegidas, `billing-webhook` público segue 200 `ignored`) e
  smoke logado da org matriz (checklist já usado em 2026-12-14).
- Migration aplicada = registrada no ato (`supabase migration repair` se for via
  SQL Editor por qualquer motivo); nunca deixar o histórico divergir de novo.
- Rollback por onda: restaurar definições literais salvas na Onda 0 (policies/
  grants/funções), `EDGE_AUTH_MODE=dual` temporário p/ Edge, revert do commit do
  frontend. Nenhum rollback pode reabrir anon nas Edges nem religar o sync.
- Nenhum segredo novo é necessário: o token de Management API já está no
  `.env.local` (gitignored); valores de segredo nunca são exibidos em log/doc.

## 6. Critérios globais de pronto

- `reader` não escreve via REST; `pendente` não acessa o tenant; anon sem grants
  diretos e sem `search_path` faltante nas SECURITY DEFINER (recheck da Onda 0 = 0).
- Nenhuma UNIQUE global de negócio (org é parte de toda chave de unicidade).
- Tokens públicos só com hash+expiry+revogação; RPCs públicas com escopo mínimo.
- Falha no meio de troca/motor/publicação reverte tudo (teste em staging).
- CI verde com testes de policy+fluxos críticos; precache dentro do budget;
  `sync_*` e plaintext legados removidos do schema.
- `AUDITORIA.md` com Estado atual final espelhando este plano (feito × pendente).


