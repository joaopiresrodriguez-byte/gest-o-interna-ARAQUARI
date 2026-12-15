import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// NOTA: o envio por WhatsApp (Z-API) foi removido; o aviso é apenas
// calculado/logado (preparado). Replugar um provedor oficial aqui depois.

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

      // Sem provedor de WhatsApp (Z-API removida): aviso apenas preparado/logado.
      console.log('[notificar-b4] mensagem preparada (envio desativado) org:', org.name, '| pendencias:', pendencias.length);
      results.push({ org: org.name, pendencias: pendencias.length });
    }

    return new Response(
      JSON.stringify({ ok: true, envioDesativado: true, results }),
      { headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    console.error('Execution error:', err);
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
})
