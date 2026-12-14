# Tutorial de Produção — Onda P0/P1/P2 (somente etapas que exigem acesso)

Este documento cobre **apenas** o que não pode ser feito localmente: aplicar
migrations, secrets, redeploy de Edge Functions/Apps Script, virar buckets
privados, deploy de frontend e smoke/rollback em produção.
Todo o código já foi implementado e validado localmente:
`tsc` OK · testes 19/19 · lint 0 errors · build OK (pdf.js em chunk lazy).

> **Ordem importa.** Algumas Edge Functions novas gravam colunas que só existem
> após as migrations. Siga a ordem deste guia exatamente.

---

## 0. Pré-requisitos

- Acesso ao projeto Supabase `lsxsbvtacopsvhwbdkhx` (Dashboard + SQL Editor ou CLI linkada).
- Acesso ao Vercel do frontend e ao projeto Google (Apps Script — somente envio de e-mail do BC; Onda P0-Sync removeu Sheets/Calendar, sem acesso a planilhas).
- Backup/snapshot do projeto Supabase antes de começar (Dashboard → Database → Backups).
- Código mergeado na `main` e pushado (todas as branches de onda já foram apagadas após o merge).

## 1. Migrations (Supabase → SQL Editor, nesta ordem)

### 1.1 P0 (se ainda não aplicadas)

Rode, um arquivo por vez, conferindo o retorno de cada um:

`20261219_p0_helper_ativo_policies.sql` →
`20261220_p0_conferencia_itens_tenant.sql` →
`20261221_p0_tenant_settings_select_org.sql` →
`20261222_p0_profiles_guard_insert_manager.sql` →
`20261223_p0_storage_remove_anon_upload.sql`

> **Onda P0-Sync (Sheets/Calendar removidos):** se `20261224`/`20261225` ainda **não** foram aplicadas, **pule as duas**. Em vez delas, aplique a `20261232_remove_google_sync.sql` (item 1.2.1 abaixo) antes de undeployar as Edges.

### 1.2 P1 — colunas e tabelas novas (aditivas, sem destrutivas)

1. `20261232_remove_google_sync.sql` — derruba os triggers/funções pg_net do
   sync Google (escalas/daily_missions) e garante defaults seguros nas colunas
   `sync_*` (preservadas nesta onda). **Obrigatória antes** de undeployar
   `sync-sheets`/`sync-calendar` e antes do deploy do frontend novo. Substitui
   a antiga `20261225` (claim/backoff do scheduler — removido junto).
2. `20261229_p1_billing_events.sql` — tabela de idempotência do webhook.
   **Antes** do deploy de `billing-webhook`.
3. `20261228_p1_bc_tokens_hash_expiry.sql` — `token_hash`/`expires_at` em
   `bc_access_tokens` + RPCs dual-mode. **Antes** do deploy de `processar-ciclo-bc`.
4. `20261226_p1_escalas_conferencia_org_unique.sql` — UNIQUEs por organização.
   ⚠️ Antes de rodar, verifique duplicatas legadas (a migration **falha de propósito** se houver):

   ```sql
   SELECT organization_id, data, equipe, count(*)
     FROM public.escalas
    WHERE equipe IS NOT NULL
    GROUP BY 1,2,3 HAVING count(*) > 1;

   SELECT organization_id, data_conferencia, equipamento_id, count(*)
     FROM public.conferencia_itens
    WHERE equipamento_id IS NOT NULL
    GROUP BY 1,2,3 HAVING count(*) > 1;
   ```

   Se retornar linhas: deduplique manualmente (manter a mais recente) e rode de novo.
5. `20261227_p1_storage_private_buckets.sql` — buckets sensíveis **privados**.
   Rode **depois** do deploy do frontend novo (passo 4), para as URLs assinadas
   já estejam em produção. `tenant-assets` permanece público.

## 2. Secrets das Edge Functions (Dashboard → Edge Functions → Secrets)

| Secret | Obrigatório p/ | Observação |
|---|---|---|
| `INTERNAL_CRON_SECRET` | crons internos (`processar-ciclo-bc`, `notificar-b4`, `daily-risk-digest`) | `openssl rand -hex 32`. O mesmo valor vai no header `x-internal-secret` dos jobs de `pg_cron` |
| `EDGE_AUTH_MODE` | todas as Edges com dual-mode | Comece em `dual`. `legacy` = rollback. `enforce` só após smoke (passo 5) |
| `GOOGLE_SEARCH_API_KEY` + `GOOGLE_SEARCH_ENGINE_ID` | busca web do SSCI via `ai-gateway` | A chave **não** vai mais no frontend |
| `GROQ_API_KEY` | `ai-gateway` | Já deve existir; confira |
| `APPS_SCRIPT_WEBHOOK_URL`, `APPS_SCRIPT_SHARED_SECRET` | `apps-script-proxy` | URL nova do redeploy do passo 3 (somente `sendEmail` — Onda P0-Sync) |
| `ASAAS_API_KEY`/`ASAAS_WEBHOOK_TOKEN` ou `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET`, `PAYMENT_GATEWAY_PROVIDER`, `PUBLIC_APP_URL` | `billing-checkout`/`billing-webhook` | Manter os atuais |
| `Z_API_*` | demais funções | Manter os atuais. **Revogar** `GOOGLE_SERVICE_ACCOUNT_KEY`, `GOOGLE_SHEET_ID`, `GOOGLE_CALENDAR_ID` após undeployar as Edges de sync (Onda P0-Sync) |

## 3. Deploy das Edge Functions

```bash
npx supabase link --project-ref lsxsbvtacopsvhwbdkhx
npx supabase functions deploy ai-gateway apps-script-proxy \
  notificar-b4 daily-risk-digest
# Onda P0-Sync: sync-sheets/sync-calendar foram removidas do código — não deployar.
# No Dashboard, deletar as duas funções (depois da migration 20261232) e revogar
# GOOGLE_SERVICE_ACCOUNT_KEY / GOOGLE_SHEET_ID / GOOGLE_CALENDAR_ID.
npx supabase functions deploy billing-checkout
npx supabase functions deploy billing-webhook     # depois da migration 20261229
npx supabase functions deploy processar-ciclo-bc  # depois da migration 20261228
```

Confira no Dashboard (Edge Functions → cada função → Settings):

- `billing-webhook`: **Verify JWT desabilitado** (é chamada pelo provedor).
- Demais: Verify JWT habilitado (o dual-mode por secret é a segunda camada).

### Apps Script

1. Abra o projeto Apps Script → cole o `scripts/google-apps-script.js` atual
   (enxuto: **somente `sendEmail`**, Onda P0-Sync) → **Implantar → Nova implantação → App da web**
   (nova versão, execução "como eu", quem acessa "qualquer pessoa" conforme o script).
2. Copie a nova URL `/exec` para o secret `APPS_SCRIPT_WEBHOOK_URL`.
3. Dispare um e-mail de teste pelo fluxo de publicação do BC e confira a caixa de entrada.
   Não é mais preciso compartilhar planilha alguma com a conta.

### Crons (`pg_cron`)

Confira os jobs existentes (cron dia 15 do BC, `notificar-b4`, `daily-risk-digest`)
enviando o header `x-internal-secret: <INTERNAL_CRON_SECRET>` — a migration
`20261224` já ajusta o formato; apenas confirme que o secret do item 2 bate.

## 4. Deploy do frontend (Vercel)

1. Na Vercel, **remova** env vars legadas do cliente (não são mais usadas):
   `VITE_GROQ_API_KEY`, `VITE_GOOGLE_SEARCH_API_KEY`, `VITE_SEARCH_ENGINE_ID`, `VITE_GEMINI_API_KEY` (se existirem).
2. Confirme/mantenha: `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` e `VITE_SENTRY_DSN`
   (sem DSN, produção só loga aviso no console).
3. Deploy da `main` (frontend já em produção desde 2026-12-14; re-promova pelo push ou rollback da Vercel).
4. Agora sim, rode a migration `20261227_p1_storage_private_buckets.sql` (passo 1.2 item 5).

> CSP: o `vercel.json` sobe em **Report-Only**. Observe violações no console de
> produção por 24–48h; se houver zero violações reais, troque a chave para
> `Content-Security-Policy` em PR seguinte.

## 5. Enforce gradual do auth das Edges

Com tudo em `EDGE_AUTH_MODE=dual` e smoke OK (passo 6), suba função a função:

`notificar-b4` → `daily-risk-digest` →
`processar-ciclo-bc` → `ai-gateway` → `apps-script-proxy` → `billing-checkout`

(alterar o secret da função ou redeployar com `EDGE_AUTH_MODE=enforce`).
Entre cada passo, rode o smoke rápido da função (login + ação principal).

## 6. Smoke test (organização `00000000-0000-0000-0000-000000000001`)

- [ ] Login normal entra; usuário com `status` diferente de `ativo` **não** entra.
- [ ] Conferência diária: salvar ocorrência grava no servidor (sem toast de erro local);
  foto de evidência anexa e recarrega (URL assinada).
- [ ] Upload de foto de produto (Operacional) e de documento (PessoalB1/SSCI): salvar,
  sair e recarregar a página — imagem/documento abre normalmente.
- [ ] Busca web no SSCI retorna resultados (via `ai-gateway`).
- [ ] Cautela: criar e devolver um item.
- [ ] Troca de escala (individual e mútua) e notificação por e-mail do BC.
- [ ] Link de intenção BC antigo (token legado) e novo (token recém-gerado) abrem.
- [ ] Billing: checkout gera URL; reentregar o mesmo webhook 2× não duplica o efeito
  (segunda resposta `{received:true, duplicate:true}`).
- [ ] Backup mensal: em Pessoal → Exportações → “Backup Mensal do Banco (CSV)”,
  gerar os CSVs do mês e conferir a abertura (Excel/LibreOffice) de ao menos escalas e efetivo.
- [ ] Onda P0-Sync: `sync-sheets`/`sync-calendar` ausentes no Dashboard e triggers
  `trg_sync_*` derrubados (migration 20261232 aplicada sem erro).

## 7. Rollback

| Problema | Ação |
|---|---|
| Edge rejeitando chamadas legítimas | `EDGE_AUTH_MODE=legacy` na função (ou redeploy da versão anterior) |
| Webhook de billing duplicando | Reaplicar o estado anterior = redeployar `billing-webhook` antigo; `billing_events` pode ficar (é aditiva) |
| Tokens BC novos quebrados | Redeployar `processar-ciclo-bc` antigo (as colunas hash/expiry são ignoradas por ele) |
| Imagens quebradas após buckets privados | SQL: `UPDATE storage.buckets SET public=true WHERE id IN ('produto-fotos','documentos-b1','ssci-documentos-normativos','conference-evidences');` e recriar a policy de 20261202 |
| Frontend | Rollback do deploy anterior na Vercel (as migrations são aditivas e não quebram o frontend antigo — exceto o item acima, que é reversível pelo SQL) |
| Frontend sem scheduler (P0-Sync) | Nada a fazer no banco: a 20261232 preserva as colunas `sync_*`; voltar exigiria reaplicar a 20261224 + redeploy das Edges antigas (histórico git) — não recomendado |

## 8. Scripts locais (guardas adicionadas)

- `scripts/deploy-bc-function.sh`: pede token com
  `read -s` e confirma o `PROJECT_REF` — não cola mais token em comando versionado.
- `scripts/apply-staging.mjs`: recusa produção sem `I_UNDERSTAND_PROD=SIM` +
  `STAGING_TARGET_CONFIRMED=<PGHOST>`.
- `scripts/staging-validate.mjs` exige `ALLOW_TEST_DATA=1`.
