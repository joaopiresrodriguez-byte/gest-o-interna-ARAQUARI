#!/bin/bash
# =============================================================
# deploy-bc-function.sh — Deploy da Edge Function processar-ciclo-bc
# Uso: SUPABASE_ACCESS_TOKEN=<token> bash scripts/deploy-bc-function.sh
# Token só via variável de ambiente (nunca digitado/interativo nem
# usado como Bearer em ping). Requer supabase CLI atual via npx.
# =============================================================
set -euo pipefail

PROJECT_REF="lsxsbvtacopsvhwbdkhx"

if [ -z "${SUPABASE_ACCESS_TOKEN:-}" ]; then
  echo "ERRO: defina SUPABASE_ACCESS_TOKEN no ambiente (token de acesso do Supabase)." >&2
  echo "Obtenha em: https://supabase.com/dashboard/account/tokens" >&2
  exit 1
fi

cd "$(cd "$(dirname "$0")/.." && pwd)"

echo "Deployando processar-ciclo-bc em ${PROJECT_REF}..."
npx --yes supabase@latest functions deploy processar-ciclo-bc --project-ref "$PROJECT_REF"
echo "✅ Edge Function processar-ciclo-bc deployada."
echo "URL: https://${PROJECT_REF}.supabase.co/functions/v1/processar-ciclo-bc"
