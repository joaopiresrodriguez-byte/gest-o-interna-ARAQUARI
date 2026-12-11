#!/usr/bin/env bash
# ============================================================================
# AUDITORIA DE CALL SITES — SIGORA (READ-ONLY)
# Levanta tudo que precisa ser MIGRADO no frontend antes de "cortar" os
# acessos antigos (policies anon, target_org_id, functions sem auth).
#
# Uso:
#   bash scripts/audit_call_sites.sh | tee artifacts/audit-call-sites-$(date +%F).txt
# ============================================================================
set -uo pipefail
cd "$(dirname "$0")/.."

line() { printf '%s\n' "--------------------------------------------------------------"; }

echo "=============================================================="
echo " AUDITORIA DE CALL SITES — SIGORA"
echo " Data: $(date '+%F %T')"
echo "=============================================================="

echo
echo "[1] PÁGINAS PÚBLICAS — usam .from() direto? (= vão quebrar ao dropar policies anon)"
line
for f in src/pages/EscalaPublica.tsx src/pages/ExtratoPublico.tsx \
         src/pages/BcIntencaoPublica.tsx src/pages/SolicitarApoioPublico.tsx; do
  if [ -f "$f" ]; then
    nfrom=$(grep -c "\.from(" "$f" 2>/dev/null || true)
    nrpc=$(grep -c "\.rpc(" "$f" 2>/dev/null || true)
    printf '  %-42s .from=%-3s .rpc=%s\n' "$f" "$nfrom" "$nrpc"
    grep -n "\.from(" "$f" 2>/dev/null | sed 's/^/      /'
  fi
done

echo
echo "[2] .from('profiles') — impacto de ligar RLS em profiles (P0.2)"
line
grep -rn "\.from('profiles')" src/components src/pages 2>/dev/null | sed 's/^/  /'

echo
echo "[3] EDGE FUNCTIONS chamadas pelo frontend — quem envia qual header?"
line
grep -rn "functions/v1/" src --include="*.ts" --include="*.tsx" 2>/dev/null | grep -v node_modules | sed 's/^/  /'
echo "  --- headers Authorization usados nessas chamadas:"
grep -rn -A3 "functions/v1/" src --include="*.ts" --include="*.tsx" 2>/dev/null \
  | grep -i "authorization\|apikey" | sed 's/^/    /'

echo
echo "[4] target_org_id no frontend — fluxo de signup que depende dele (P0.1)"
line
grep -rn "target_org_id\|targetOrgId\|DEFAULT_TENANT_ID" src --include="*.ts" --include="*.tsx" 2>/dev/null | sed 's/^/  /'

echo
echo "[5] CASING DE STATUS no frontend — 'Ativo' vs 'ativo' (risco da normalização)"
line
echo "  Ocorrências de 'Ativo' (maiúsculo):"
grep -rn "'Ativo'" src --include="*.ts" --include="*.tsx" 2>/dev/null | sed 's/^/    /'
echo "  Total de ocorrências de 'ativo' (minúsculo): $(grep -rn "'ativo'" src --include='*.ts' --include='*.tsx' 2>/dev/null | wc -l)"

echo
echo "[6] TABELAS FANTASMA referenciadas no src (0 CREATE TABLE nas migrations)"
line
for t in bulletins occurrences militares courses equipamentos; do
  n=$(grep -rn "\.from('$t')" src --include="*.ts" --include="*.tsx" 2>/dev/null | wc -l)
  printf '  %-15s referencias: %s\n' "$t" "$n"
  [ "$n" -gt 0 ] && grep -rn "\.from('$t')" src --include="*.ts" --include="*.tsx" 2>/dev/null | sed 's/^/      /'
done

echo
echo "[7] MIGRAÇÕES com segredo hardcoded (JWT anon key)"
line
grep -rln "eyJhbGci" supabase/migrations/ 2>/dev/null | sed 's/^/  /'

echo
echo "[8] ARQUIVOS .env RASTREADOS NO GIT (P0.5)"
line
git ls-files | grep -E "^\.env" | sed 's/^/  /' || echo "  (nenhum .env rastreado)"

echo
echo "[9] CONTAGENS GERAIS (baseline para acompanhar o progresso)"
line
printf '  .from() direto em components/pages: %s chamadas em %s arquivos\n' \
  "$(grep -rn '\.from(' src/components src/pages 2>/dev/null | wc -l)" \
  "$(grep -rln '\.from(' src/components src/pages 2>/dev/null | wc -l)"
printf '  Ocorrências de any:                  %s\n' \
  "$(grep -rn ': any\|<any>\|as any' src --include='*.ts' --include='*.tsx' 2>/dev/null | wc -l)"
printf '  TODO/FIXME:                          %s\n' \
  "$(grep -rn 'TODO\|FIXME' src --include='*.ts' --include='*.tsx' 2>/dev/null | wc -l)"
printf '  console.log:                         %s\n' \
  "$(grep -rn 'console\.log' src --include='*.ts' --include='*.tsx' 2>/dev/null | wc -l)"

echo
echo "=============================================================="
echo " FIM DA AUDITORIA. Revise os itens [1]-[4] antes de qualquer corte."
echo "=============================================================="
