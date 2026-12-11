import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CALENDAR_ID = Deno.env.get('GOOGLE_CALENDAR_ID') || '16_22chsocorrista@cbm.sc.gov.br';
const SERVICE_ACCOUNT = Deno.env.get('GOOGLE_SERVICE_ACCOUNT_KEY') || '';

// ── Auth P0 (dual-mode): usuário ativo ou segredo interno; anon só no dual ────
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const INTERNAL_SECRET = Deno.env.get('INTERNAL_CRON_SECRET') || '';
const AUTH_MODE = (Deno.env.get('EDGE_AUTH_MODE') || 'dual').toLowerCase();
const DEFAULT_ORG_ID = '00000000-0000-0000-0000-000000000001';

async function authorizeSync(req: Request, corsHeaders: Record<string, string>) {
  const deny = (status: number, msg: string) => ({
    ok: false as const,
    response: new Response(JSON.stringify({ ok: false, error: msg }), { status, headers: corsHeaders }),
  });
  if (AUTH_MODE === 'legacy') return { ok: true as const, kind: 'legacy' as const, orgId: null as string | null };
  const bearer = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  const internalHeader = req.headers.get('x-internal-secret') || '';
  if ((INTERNAL_SECRET && internalHeader === INTERNAL_SECRET) || (SERVICE_ROLE_KEY && bearer === SERVICE_ROLE_KEY)) {
    return { ok: true as const, kind: 'internal' as const, orgId: null as string | null };
  }
  if (bearer && bearer !== ANON_KEY) {
    try {
      const userClient = createClient(SUPABASE_URL, ANON_KEY || SERVICE_ROLE_KEY);
      const { data: u } = await userClient.auth.getUser(bearer);
      if (u?.user) {
        const svc = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
        const { data: p } = await svc
          .from('profiles')
          .select('status, organization_id')
          .eq('id', u.user.id)
          .maybeSingle();
        if (p?.status === 'ativo') return { ok: true as const, kind: 'user' as const, orgId: (p.organization_id as string | null) ?? null };
        return deny(403, 'Usuário pendente/inativo não pode sincronizar.');
      }
    } catch (_) { /* cai no deny/legado abaixo */ }
  }
  if (AUTH_MODE === 'dual' && bearer && bearer === ANON_KEY) {
    console.warn('[sync-calendar][auth] anon legado aceito em dual-mode — migrar chamadores p/ sessão do usuário.');
    return { ok: true as const, kind: 'legacy-anon' as const, orgId: null as string | null };
  }
  return deny(401, 'Não autorizado.');
}

// ─── JWT / OAuth ──────────────────────────────────────────────────────────────

async function getAccessToken(): Promise<string> {
  if (!SERVICE_ACCOUNT) throw new Error('GOOGLE_SERVICE_ACCOUNT_KEY não configurado');
  const creds = JSON.parse(SERVICE_ACCOUNT);

  const now = Math.floor(Date.now() / 1000);
  const claim = {
    iss: creds.client_email,
    scope: 'https://www.googleapis.com/auth/calendar',
    aud: 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now,
  };

  const encoder = new TextEncoder();
  const sHeader = btoa(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const sClaim = btoa(JSON.stringify(claim));
  const signatureInput = `${sHeader}.${sClaim}`;

  const pemContents = creds.private_key
    .replace('-----BEGIN PRIVATE KEY-----', '')
    .replace('-----END PRIVATE KEY-----', '')
    .replace(/\s/g, '');

  const binaryDer = Uint8Array.from(atob(pemContents), c => c.charCodeAt(0));

  const key = await crypto.subtle.importKey(
    'pkcs8',
    binaryDer.buffer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(signatureInput));

  const sSignature = btoa(String.fromCharCode(...new Uint8Array(signature)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  const jwt = `${signatureInput}.${sSignature}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}`,
  });

  const data = await res.json();
  if (!data.access_token) throw new Error('Falha ao obter access token: ' + JSON.stringify(data));
  return data.access_token;
}

// ─── Tipos ────────────────────────────────────────────────────────────────────

interface EscalaItem {
  data: string;
  turma?: string;
  equipe?: string;
  militares?: (number | string)[];
}

interface PersonnelItem {
  id: number | string;
  name: string;
  war_name?: string;
  rank?: string;
}

// ─── Helpers de Calendar ──────────────────────────────────────────────────────

async function listEventsInRange(token: string, timeMin: string, timeMax: string): Promise<{ id: string; summary: string }[]> {
  const items: { id: string; summary: string }[] = [];
  let pageToken = '';
  for (let page = 0; page < 20; page++) {
    const params = new URLSearchParams({
      timeMin,
      timeMax,
      maxResults: '250',
      singleEvents: 'true',
    });
    if (pageToken) params.set('pageToken', pageToken);

    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(CALENDAR_ID)}/events?${params}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );

    if (!res.ok) throw new Error(`listEventsInRange: HTTP ${res.status}`);
    const data = await res.json();
    for (const e of data.items || []) items.push({ id: e.id, summary: e.summary || '' });
    pageToken = data.nextPageToken || '';
    if (!pageToken) break;
  }
  return items;
}

async function deleteEvent(token: string, eventId: string): Promise<void> {
  await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(CALENDAR_ID)}/events/${eventId}`,
    { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
  );
}

async function createEvent(token: string, eventPayload: Record<string, unknown>): Promise<boolean> {
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(CALENDAR_ID)}/events`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(eventPayload),
    }
  );
  return res.ok;
}

// ─── Edge Function ─────────────────────────────────────────────────────────────

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-internal-secret',
      },
    });
  }

  const corsHeaders = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' };

  try {
    const auth = await authorizeSync(req, corsHeaders);
    if (!auth.ok && 'response' in auth) return auth.response;

    const payload = await req.json();
    // calendarId do chamador é ignorado de propósito: o destino é sempre o calendário da env.
    const { action, escalas, personnel } = payload;

    if (!SERVICE_ACCOUNT) {
      return new Response(
        JSON.stringify({ ok: false, error: 'GOOGLE_SERVICE_ACCOUNT_KEY não configurada nos Supabase Secrets.' }),
        { status: 400, headers: corsHeaders }
      );
    }

    const token = await getAccessToken();

    // ─── Mapa de militares ────────────────────────────────────────────────────
    const personnelMap = new Map<string | number, string>();

    const populateMap = (list: PersonnelItem[]) => {
      list.forEach((p) => {
        const label = `${p.rank ? p.rank + ' ' : ''}${p.war_name || p.name}`.trim();
        [p.id, String(p.id), Number(p.id)].forEach(k => {
          if (k !== null && k !== undefined && !isNaN(Number(k))) personnelMap.set(k, label);
        });
        personnelMap.set(p.id, label);
        personnelMap.set(String(p.id), label);
      });
    };

    if (Array.isArray(personnel) && personnel.length > 0) {
      populateMap(personnel);
    } else {
      // Fallback via REST apenas com service_role e sempre filtrando a org do chamador
      // (sem org conhecida — interno/legado — usa a matriz como padrão histórico).
      const supabaseUrl = SUPABASE_URL;
      const supabaseKey = SERVICE_ROLE_KEY;
      if (supabaseUrl && supabaseKey) {
        try {
          const orgFilter = auth.orgId || DEFAULT_ORG_ID;
          const pRes = await fetch(`${supabaseUrl}/rest/v1/personnel?select=id,name,war_name,rank,status=eq.Ativo&organization_id=eq.${orgFilter}`, {
            headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` },
          });
          if (pRes.ok) {
            const pData = await pRes.json();
            if (Array.isArray(pData)) populateMap(pData);
          }
        } catch (_) { /* ignora */ }
      }
    }

    // ─── Ação: upsert ─────────────────────────────────────────────────────────
    if (action === 'upsert' && Array.isArray(escalas)) {
      const escList = escalas as EscalaItem[];

      if (escList.length === 0) {
        return new Response(JSON.stringify({ ok: true, synced: 0, message: 'Nenhuma escala recebida.' }), { headers: corsHeaders });
      }

      // Determina o intervalo de datas
      const dates = escList.map(e => e.data).filter(Boolean).sort();
      const firstDate = dates[0];
      const lastDate = dates[dates.length - 1];

      // Apagar só eventos gerenciados pela integração (resumo de guarnição/escala),
      // nunca eventos manuais do calendário no mesmo intervalo.
      const isManaged = (summary: string) =>
        summary.startsWith('🚒') || /guarnição|escala operacional/i.test(summary);
      const existingEvents = (await listEventsInRange(
        token,
        `${firstDate}T00:00:00Z`,
        `${lastDate}T23:59:59Z`
      )).filter(ev => isManaged(ev.summary));

      for (const ev of existingEvents) {
        await deleteEvent(token, ev.id);
      }

      // Inserir eventos novos com os nomes dos militares
      let syncCount = 0;
      let failures = 0;
      for (const esc of escList) {
        if (!esc.data) continue;

        const turmaLabel = esc.turma || (esc.equipe ? esc.equipe.replace('Turma ', '') : '?');

        const militaresNomes: string[] = [];
        if (Array.isArray(esc.militares)) {
          for (const mId of esc.militares) {
            const nome = personnelMap.get(mId) || personnelMap.get(String(mId)) || personnelMap.get(Number(mId));
            if (nome) militaresNomes.push(nome);
          }
        }

        const listaMilitares = militaresNomes.length > 0 ? militaresNomes.join(' | ') : 'Serviço Operacional';
        const summary = `🚒 Guarnição ${turmaLabel} — ${listaMilitares}`;
        const description = [
          '📋 ESCALA OPERACIONAL — CBMSC 16BBM Araquari',
          `📅 Data: ${esc.data}`,
          `🔴 Guarnição: ${turmaLabel}`,
          '',
          '👨‍🚒 Militares de Serviço:',
          ...militaresNomes.map(n => `  • ${n}`),
          '',
          '⏰ Regime: 24x72h',
        ].join('\n');

        // Data de fim = dia seguinte (Google Calendar API: end date é exclusivo)
        const endDate = new Date(`${esc.data}T00:00:00Z`);
        endDate.setUTCDate(endDate.getUTCDate() + 1);
        const endDateStr = endDate.toISOString().split('T')[0];

        const ok = await createEvent(token, {
          summary,
          description,
          start: { date: esc.data },
          end: { date: endDateStr },
          colorId: turmaLabel === 'A' ? '9' : turmaLabel === 'B' ? '11' : turmaLabel === 'C' ? '5' : '8',
          transparency: 'transparent',
        });

        if (ok) syncCount++; else failures++;
      }

      if (failures > 0) {
        return new Response(
          JSON.stringify({ ok: false, error: `${failures} evento(s) falharam ao criar no Google Calendar.`, synced: syncCount, deleted: existingEvents.length }),
          { headers: corsHeaders }
        );
      }

      return new Response(
        JSON.stringify({ ok: true, synced: syncCount, deleted: existingEvents.length }),
        { headers: corsHeaders }
      );
    }

    return new Response(JSON.stringify({ ok: true, message: 'Ação não reconhecida.' }), { headers: corsHeaders });

  } catch (err: any) {
    return new Response(
      JSON.stringify({ ok: false, error: err.message }),
      { status: 500, headers: corsHeaders }
    );
  }
});
