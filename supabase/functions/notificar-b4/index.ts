import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const Z_INSTANCE = Deno.env.get('Z_API_INSTANCE_ID') || ''
const Z_TOKEN = Deno.env.get('Z_API_TOKEN') || ''
const Z_CLIENT = Deno.env.get('Z_API_CLIENT_TOKEN') || ''
const DEFAULT_B4_NUMERO = Deno.env.get('B4_WHATSAPP_NUMBER') || '554734817549'
const DEFAULT_ORG_ID = '00000000-0000-0000-0000-000000000001'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || ''
const SUPABASE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''

// ── Auth P0 (dual-mode): só sistema — segredo interno ou service_role ─────────
// O cron atual chama com a anon key; no dual ela ainda passa (com warn) e no
// enforce só INTERNAL_CRON_SECRET/service_role entram.
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || ''
const INTERNAL_SECRET = Deno.env.get('INTERNAL_CRON_SECRET') || ''
const AUTH_MODE = (Deno.env.get('EDGE_AUTH_MODE') || 'dual').toLowerCase()

function authorizeSystem(req: Request): Response | null {
  if (AUTH_MODE === 'legacy') return null
  const bearer = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim()
  const internalHeader = req.headers.get('x-internal-secret') || ''
  if ((INTERNAL_SECRET && internalHeader === INTERNAL_SECRET) || (SUPABASE_KEY && bearer === SUPABASE_KEY)) return null
  if (AUTH_MODE === 'dual' && bearer && bearer === ANON_KEY) {
    console.warn('[notificar-b4][auth] anon legado aceito em dual-mode — migrar o cron p/ INTERNAL_CRON_SECRET.')
    return null
  }
  return new Response(JSON.stringify({ ok: false, error: 'Não autorizado.' }), { status: 401, headers: { 'Content-Type': 'application/json' } })
}

async function enviarWhatsApp(numero: string, mensagem: string): Promise<boolean> {
  if (!Z_INSTANCE || !Z_TOKEN || !numero) {
    console.error('Z_API credentials or phone not configured');
    return false;
  }

  let phone = numero.replace(/\D/g, '');
  if (phone.length === 10 || phone.length === 11) phone = '55' + phone;

  const url = `https://api.z-api.io/instances/${Z_INSTANCE}/token/${Z_TOKEN}/send-text`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (Z_CLIENT) headers['Client-Token'] = Z_CLIENT;

  const resp = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ phone, message: mensagem }),
  });

  const resJson = await resp.json().catch(() => ({}));
  console.log('Z-API Response ->', phone, resp.status, resJson);
  return resp.ok;
}

// Idempotência diária: reivindica (org, tipo, janela) em digest_envios ANTES
// de enviar; reexecução do cron no mesmo dia encontra o registro e pula.
// Se o envio falhar, a reivindicação é liberada p/ nova tentativa no dia.
// Sem a tabela (código antigo), segue sem idempotência com erro no log.
const JANELA_HOJE = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

async function claimDigest(supabase: any, orgId: string, janela: string): Promise<boolean> {
  const { error } = await supabase.from('digest_envios').insert({ organization_id: orgId, tipo: 'notificar_b4', janela });
  if (!error) return true;
  if (error.code === '23505') return false;
  console.error('notificar-b4: digest_envios indisponível (seguindo sem idempotência):', error.message);
  return true;
}

async function releaseDigest(supabase: any, orgId: string, janela: string) {
  await supabase.from('digest_envios').delete()
    .eq('organization_id', orgId).eq('tipo', 'notificar_b4').eq('janela', janela);
}

serve(async (req) => {
  const denied = authorizeSystem(req)
  if (denied) return denied
  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

    const { data: orgs, error: orgsErr } = await supabase
      .from('organizations')
      .select('id, name, is_active, integrations_config')
      .eq('is_active', true);

    if (orgsErr) throw orgsErr;

    const results: Array<{ org: string; pendencias: number }> = [];
    const janela = JANELA_HOJE();

    for (const org of orgs || []) {
      const targetPhone =
        org.integrations_config?.whatsapp_b4 ||
        (org.id === DEFAULT_ORG_ID ? DEFAULT_B4_NUMERO : null);

      if (!targetPhone) continue;

      const { data: pendencias, error } = await supabase
        .from('historico_conferencias_b4')
        .select('*')
        .eq('organization_id', org.id)
        .eq('resolvido', false)
        .in('status_conferencia', ['avariado', 'nao_encontrado'])
        .order('data_conferencia', { ascending: false });

      if (error || !pendencias) continue;

      let mensagem: string;
      if (pendencias.length === 0) {
        mensagem = `✅ *CONFERÊNCIA B4 — ${org.name}*\n\nNenhuma pendência em aberto.\nTodos os itens estão regularizados.`;
      } else {

        const avariados = pendencias.filter(p => p.status_conferencia === 'avariado');
        const naoEncontrados = pendencias.filter(p => p.status_conferencia === 'nao_encontrado');

        const dataHoje = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
        let msg = `⚠️ *PENDÊNCIAS B4 (${org.name}) — ${dataHoje}*\n`;
        msg += `━━━━━━━━━━━━━━━━━━━━\n`;

        if (avariados.length > 0) {
          msg += `\n⚠️ *AVARIADOS (${avariados.length})*\n`;
          avariados.forEach((p, i) => {
            const local = p.viatura_nome
              ? `${p.viatura_nome}` + (p.compartimento_nome ? ` › ${p.compartimento_nome}` : '')
              : p.local_nome || 'Local n/i';
            const dataConf = new Date(p.data_conferencia).toLocaleDateString('pt-BR', { timeZone: 'UTC' });
            msg += `${i + 1}. ${p.item_nome}\n   📍 ${local}\n   📅 ${dataConf}\n`;
            if (p.observacao) msg += `   📝 ${p.observacao}\n`;
          });
        }

        if (naoEncontrados.length > 0) {
          msg += `\n❌ *NÃO ENCONTRADOS (${naoEncontrados.length})*\n`;
          naoEncontrados.forEach((p, i) => {
            const local = p.viatura_nome
              ? `${p.viatura_nome}` + (p.compartimento_nome ? ` › ${p.compartimento_nome}` : '')
              : p.local_nome || 'Local n/i';
            const dataConf = new Date(p.data_conferencia).toLocaleDateString('pt-BR', { timeZone: 'UTC' });
            msg += `${i + 1}. ${p.item_nome}\n   📍 ${local}\n   📅 ${dataConf}\n`;
            if (p.observacao) msg += `   📝 ${p.observacao}\n`;
          });
        }

        msg += `\n━━━━━━━━━━━━━━━━━━━━\nTotal: ${pendencias.length} pendência(s) em aberto.\nAcesse o sistema para resolver.`;

        mensagem = msg;
      }

      if (!(await claimDigest(supabase, org.id, janela))) continue;
      const ok = await enviarWhatsApp(targetPhone, mensagem);
      if (!ok) {
        await releaseDigest(supabase, org.id, janela);
        continue;
      }
      results.push({ org: org.name, pendencias: pendencias.length });
    }

    return new Response(
      JSON.stringify({ ok: true, results }),
      { headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    console.error('Execution error:', err);
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
})
