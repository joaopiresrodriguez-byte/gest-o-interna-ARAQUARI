import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ── P0/F4-01: proxy autenticado para o Apps Script ───────────────────────────
// O frontend NÃO conhece mais a URL do Web App do Apps Script (ela vai só para
// o secret de servidor). Toda chamada exige usuário ativo (JWT) lido do
// profiles no servidor; sendEmail/delete/createSpreadsheet exigem
// manager/super_admin. Chamada de sistema: INTERNAL_CRON_SECRET/service_role.
// Sem modo anon legado — esta função nasce em enforce.
// Rollback: EDGE_AUTH_MODE=legacy (aceita qualquer chamador) + redeploy, ou
// apontar o frontend de volta para a URL do Apps Script (versão anterior).
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const INTERNAL_SECRET = Deno.env.get('INTERNAL_CRON_SECRET') || '';
const AUTH_MODE = (Deno.env.get('EDGE_AUTH_MODE') || 'enforce').toLowerCase();
const APPS_SCRIPT_URL = Deno.env.get('APPS_SCRIPT_WEBHOOK_URL') || '';
const APPS_SCRIPT_SECRET = Deno.env.get('APPS_SCRIPT_SHARED_SECRET') || '';
const APPS_SCRIPT_FOLDER_ID = Deno.env.get('APPS_SCRIPT_FOLDER_ID') || '';
const ALLOWED_SHEET_IDS = (Deno.env.get('APPS_SCRIPT_ALLOWED_SHEET_IDS') || '')
  .split(',').map((s) => s.trim()).filter(Boolean);

const ADMIN_ACTIONS = new Set(['sendEmail', 'delete', 'createSpreadsheet']);

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-internal-secret',
    'Content-Type': 'application/json',
  };
}

type AuthResult =
  | { ok: true; isAdmin: boolean }
  | { ok: false; response: Response };

async function authorize(req: Request, action: string): Promise<AuthResult> {
  const deny = (status: number, msg: string): AuthResult => ({
    ok: false,
    response: new Response(JSON.stringify({ ok: false, error: msg }), { status, headers: corsHeaders() }),
  });
  if (AUTH_MODE === 'legacy') return { ok: true, isAdmin: true };

  const bearer = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  const internalHeader = req.headers.get('x-internal-secret') || '';
  if ((INTERNAL_SECRET && internalHeader === INTERNAL_SECRET) || (SERVICE_ROLE_KEY && bearer === SERVICE_ROLE_KEY)) {
    return { ok: true, isAdmin: true };
  }

  if (!bearer || bearer === ANON_KEY) return deny(401, 'Não autorizado.');
  try {
    const userClient = createClient(SUPABASE_URL, ANON_KEY || SERVICE_ROLE_KEY);
    const { data: u } = await userClient.auth.getUser(bearer);
    if (!u?.user) return deny(401, 'Não autorizado.');
    const svc = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
    const { data: p } = await svc
      .from('profiles')
      .select('status, is_manager, is_super_admin')
      .eq('id', u.user.id)
      .maybeSingle();
    if (p?.status !== 'ativo') return deny(403, 'Usuário pendente/inativo.');
    const isAdmin = !!(p.is_manager || p.is_super_admin);
    if (ADMIN_ACTIONS.has(action) && !isAdmin) {
      return deny(403, 'Ação restrita a gestor (manager/super_admin) autenticado.');
    }
    return { ok: true, isAdmin };
  } catch (_) {
    return deny(401, 'Não autorizado.');
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders() });
  }
  try {
    const payload = await req.json().catch(() => ({}));
    const action = payload.action || 'sync';

    const auth = await authorize(req, action);
    if (!auth.ok && 'response' in auth) return auth.response;

    if (!APPS_SCRIPT_URL || !APPS_SCRIPT_SECRET) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Proxy do Apps Script não configurado (APPS_SCRIPT_WEBHOOK_URL/APPS_SCRIPT_SHARED_SECRET).' }),
        { status: 503, headers: corsHeaders() },
      );
    }

    if (payload.spreadsheetId && ALLOWED_SHEET_IDS.length > 0 && !ALLOWED_SHEET_IDS.includes(String(payload.spreadsheetId))) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Planilha fora da allowlist desta organização.' }),
        { status: 403, headers: corsHeaders() },
      );
    }

    const forward: Record<string, unknown> = { ...payload, secret: APPS_SCRIPT_SECRET };
    if (action === 'createSpreadsheet' && APPS_SCRIPT_FOLDER_ID) {
      forward.folderId = APPS_SCRIPT_FOLDER_ID;
    }

    // GET com payload na query: o redirect (302) do Apps Script preserva GET,
    // enquanto um POST viraria GET sem corpo no destino.
    const target = `${APPS_SCRIPT_URL}${APPS_SCRIPT_URL.includes('?') ? '&' : '?'}payload=${encodeURIComponent(JSON.stringify(forward))}`;
    const res = await fetch(target, { method: 'GET', redirect: 'follow' });
    const text = await res.text();
    let data: unknown;
    try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 500) }; }

    return new Response(JSON.stringify(data), {
      status: res.ok ? 200 : 502,
      headers: corsHeaders(),
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ ok: false, error: err?.message || 'Erro interno.' }), { status: 500, headers: corsHeaders() });
  }
});
