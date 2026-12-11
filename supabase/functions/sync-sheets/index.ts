import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SHEET_ID = Deno.env.get('GOOGLE_SHEET_ID') || '';
const SERVICE_ACCOUNT = Deno.env.get('GOOGLE_SERVICE_ACCOUNT_KEY') || '';

// ── Auth P0 (dual-mode): usuário ativo ou segredo interno; anon só no dual ────
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const INTERNAL_SECRET = Deno.env.get('INTERNAL_CRON_SECRET') || '';
const AUTH_MODE = (Deno.env.get('EDGE_AUTH_MODE') || 'dual').toLowerCase();

async function authorizeSync(req: Request) {
  const deny = (status: number, msg: string) => ({
    ok: false as const,
    response: new Response(JSON.stringify({ ok: false, error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
  });
  if (AUTH_MODE === 'legacy') return { ok: true as const, kind: 'legacy' as const };
  const bearer = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  const internalHeader = req.headers.get('x-internal-secret') || '';
  if ((INTERNAL_SECRET && internalHeader === INTERNAL_SECRET) || (SERVICE_ROLE_KEY && bearer === SERVICE_ROLE_KEY)) {
    return { ok: true as const, kind: 'internal' as const };
  }
  if (bearer && bearer !== ANON_KEY) {
    try {
      const userClient = createClient(SUPABASE_URL, ANON_KEY || SERVICE_ROLE_KEY);
      const { data: u } = await userClient.auth.getUser(bearer);
      if (u?.user) {
        const svc = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
        const { data: p } = await svc
          .from('profiles')
          .select('status, organization_id, is_super_admin')
          .eq('id', u.user.id)
          .maybeSingle();
        if (p?.status === 'ativo') {
          return { ok: true as const, kind: 'user' as const, orgId: p.organization_id as string | null, isSuper: !!p.is_super_admin };
        }
        return deny(403, 'Usuário pendente/inativo não pode sincronizar.');
      }
    } catch (_) { /* cai no deny/legado abaixo */ }
  }
  if (AUTH_MODE === 'dual' && bearer && bearer === ANON_KEY) {
    console.warn('[sync-sheets][auth] anon legado aceito em dual-mode — migrar chamadores p/ sessão do usuário.');
    return { ok: true as const, kind: 'legacy-anon' as const };
  }
  return deny(401, 'Não autorizado.');
}

async function okOrThrow(res: Response, ctx: string): Promise<void> {
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`${ctx}: HTTP ${res.status} ${body.slice(0, 300)}`);
  }
}

async function getAccessToken(): Promise<string> {
  if (!SERVICE_ACCOUNT) throw new Error('GOOGLE_SERVICE_ACCOUNT_KEY não configurado');
  const creds = JSON.parse(SERVICE_ACCOUNT);
  
  const now = Math.floor(Date.now() / 1000);
  const claim = {
    iss: creds.client_email,
    scope: 'https://www.googleapis.com/auth/spreadsheets',
    aud: 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now,
  };

  const encoder = new TextEncoder();
  const header = { alg: 'RS256', typ: 'JWT' };
  const sHeader = btoa(JSON.stringify(header));
  const sClaim = btoa(JSON.stringify(claim));
  const signatureInput = `${sHeader}.${sClaim}`;

  // Simple JWT generation via WebCrypto / SubtleCrypto or API
  const pemHeader = "-----BEGIN PRIVATE KEY-----";
  const pemFooter = "-----END PRIVATE KEY-----";
  const pemContents = creds.private_key.substring(
    pemHeader.length,
    creds.private_key.length - pemFooter.length
  ).replace(/\s/g, '');
  
  const binaryDerString = atob(pemContents);
  const binaryDer = new Uint8Array(binaryDerString.length);
  for (let i = 0; i < binaryDerString.length; i++) {
    binaryDer[i] = binaryDerString.charCodeAt(i);
  }

  const key = await crypto.subtle.importKey(
    "pkcs8",
    binaryDer.buffer,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    encoder.encode(signatureInput)
  );

  const sSignature = btoa(String.fromCharCode(...new Uint8Array(signature)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const jwt = `${signatureInput}.${sSignature}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}`,
  });

  const data = await res.json();
  return data.access_token;
}

// BLOCO B — FUNÇÃO buscarLinhaNoSheet
async function buscarLinhaNoSheet(
  token: string,
  aba: string,
  id: string
): Promise<number | null> {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${aba}!A:A`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  await okOrThrow(res, 'buscarLinhaNoSheet');
  const data = await res.json();
  const valores: string[][] = data.values || [];

  for (let i = 1; i < valores.length; i++) {
    if (valores[i][0] === id) {
      return i + 1;
    }
  }

  return null;
}

async function appendToSheet(token: string, aba: string, rows: any[][]) {
  return await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${aba}!A1:append?valueInputOption=USER_ENTERED`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values: rows }),
    }
  );
}

async function updateSheetRow(token: string, aba: string, linhaSheet: number, row: any[]) {
  return await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${aba}!A${linhaSheet}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values: [row] }),
    }
  );
}

async function clearSheetRow(token: string, aba: string, linhaSheet: number) {
  return await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${aba}!A${linhaSheet}:Z${linhaSheet}:clear`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    }
  );
}

const TABELA_CONFIG: Record<string, { aba: string; mapeamento: (record: any) => any[] }> = {
  personnel: {
    aba: 'Militares',
    mapeamento: (r) => [r.id, r.name, r.war_name, r.rank || r.graduation, r.status, r.email, r.phone, r.cpf],
  },
  militares: {
    aba: 'Militares',
    mapeamento: (r) => [r.id, r.nome_completo || r.name, r.nome_guerra || r.war_name, r.posto_graduacao || r.rank, r.status, r.email, r.telefone || r.phone, r.cpf],
  },
  fleet: {
    aba: 'Equipamentos',
    mapeamento: (r) => [r.id, r.name, r.type, r.patrimonio_number, r.status, r.location, r.details],
  },
  equipamentos: {
    aba: 'Equipamentos',
    mapeamento: (r) => [r.id, r.nome || r.name, r.tipo || r.type, r.numero_serie || r.patrimonio_number, r.status, r.observacoes || r.details],
  },
  materias_instrucao: {
    aba: 'Instrucoes B3',
    mapeamento: (r) => [r.id, r.name, r.category, r.level, r.credit_hours, r.instructor, r.description],
  },
  materias: {
    aba: 'Instrucoes B3',
    mapeamento: (r) => [r.id, r.nome || r.name, r.categoria || r.category, r.nivel || r.level, r.carga_horaria || r.credit_hours, r.instrutor || r.instructor, r.descricao || r.description],
  },
  compartimentos_viatura: {
    aba: 'Compartimentos',
    mapeamento: (r) => [r.id, r.viatura_id, r.nome, r.posicao, r.ordem, r.ativo],
  },
  materiais_consumo: {
    aba: 'Materiais Consumo',
    mapeamento: (r) => [
      r.id,
      r.nome,
      r.categoria,
      r.unidade,
      r.quantidade,
      r.estoque_minimo,
      r.status,
      r.local_id,
      r.viatura_id,
      r.compartimento_id,
    ],
  },
  // ─── Missões do Dia (Operacional) ────────────────────────────────────────────
  daily_missions: {
    aba: 'Missões',
    mapeamento: (r) => [
      r.id,
      r.title,
      r.status,
      r.observacoes ?? '',
      r.mission_date,
      r.start_time ?? '',
      r.end_time ?? '',
      r.responsible_name ?? '',
      r.priority ?? '',
      r.editado_por_nome ?? '',
      r.editado_em ? new Date(r.editado_em).toLocaleString('pt-BR') : '',
    ],
  },
  // ─── Escala Operacional (B1) ──────────────────────────────────────────────
  escalas: {
    aba: 'Escala Mensal',
    mapeamento: (r) => [
      r.id,
      r.data,
      r.turma || r.equipe || '',
      Array.isArray(r.militares) ? r.militares.join(', ') : '',
      r.shift_type || '24x72',
      r.manual_override ? 'Sim' : 'Não',
    ],
  },
};

serve(async (req) => {
  try {
    const auth = await authorizeSync(req);
    if (!auth.ok && 'response' in auth) return auth.response;

    const payload = await req.json().catch(() => ({}));
    const { type, table, record, action, keyValue } = payload;

    if (auth.kind === 'user' && record?.organization_id && !auth.isSuper && record.organization_id !== auth.orgId) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Registro de outra organização.' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      );
    }

    const config = TABELA_CONFIG[table];
    if (!config) {
      return new Response(
        JSON.stringify({ ok: false, skipped: true, error: `Tabela ${table} não possui webhook configurado.` }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      );
    }

    const token = await getAccessToken();

    if (action === 'delete' || type === 'DELETE') {
      const alvo = String(keyValue ?? record?.id ?? '');
      if (!alvo) {
        return new Response(JSON.stringify({ ok: false, error: 'delete sem keyValue/record.id.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      }
      const linhaSheet = await buscarLinhaNoSheet(token, config.aba, alvo);
      if (linhaSheet) await okOrThrow(await clearSheetRow(token, config.aba, linhaSheet), 'clearSheetRow');
      return new Response(JSON.stringify({ ok: true, table, type: 'DELETE', deleted: !!linhaSheet }), { headers: { 'Content-Type': 'application/json' } });
    }

    if (!record?.id) {
      return new Response(JSON.stringify({ ok: false, error: 'record.id obrigatório.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    }

    // O scheduler envia {table, record} sem `type` p/ registro já existente: tratar como UPDATE.
    const effectiveType = type || 'UPDATE';
    const linhaData = config.mapeamento(record);

    if (effectiveType === 'INSERT') {
      // Idempotência: retry de INSERT (webhook/scheduler) atualiza a linha existente em vez de duplicar.
      const linhaExistente = await buscarLinhaNoSheet(token, config.aba, String(record.id));
      if (linhaExistente) {
        await okOrThrow(await updateSheetRow(token, config.aba, linhaExistente, linhaData), 'updateSheetRow');
      } else {
        await okOrThrow(await appendToSheet(token, config.aba, [linhaData]), 'appendToSheet');
      }
    } else if (effectiveType === 'UPDATE') {
      const linhaSheet = await buscarLinhaNoSheet(token, config.aba, String(record.id));
      if (linhaSheet) {
        await okOrThrow(await updateSheetRow(token, config.aba, linhaSheet, linhaData), 'updateSheetRow');
      } else {
        await okOrThrow(await appendToSheet(token, config.aba, [linhaData]), 'appendToSheet');
      }
    } else {
      return new Response(
        JSON.stringify({ ok: false, error: `type não suportado: ${effectiveType}` }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      );
    }

    return new Response(JSON.stringify({ ok: true, table, type: effectiveType }), { headers: { 'Content-Type': 'application/json' } });
  } catch (err: any) {
    return new Response(JSON.stringify({ ok: false, error: err.message }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
});
