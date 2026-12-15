import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const Z_INSTANCE = Deno.env.get('Z_API_INSTANCE_ID') || '';
const Z_TOKEN = Deno.env.get('Z_API_TOKEN') || '';
const Z_CLIENT = Deno.env.get('Z_API_CLIENT_TOKEN') || '';

// ── Auth P0 (dual-mode): só sistema — segredo interno ou service_role ─────────
// O cron atual chama com a anon key; no dual ela ainda passa (com warn) e no
// enforce só INTERNAL_CRON_SECRET/service_role entram.
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const INTERNAL_SECRET = Deno.env.get('INTERNAL_CRON_SECRET') || '';
const AUTH_MODE = (Deno.env.get('EDGE_AUTH_MODE') || 'dual').toLowerCase();

function authorizeSystem(req: Request): Response | null {
  if (AUTH_MODE === 'legacy') return null;
  const bearer = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  const internalHeader = req.headers.get('x-internal-secret') || '';
  if ((INTERNAL_SECRET && internalHeader === INTERNAL_SECRET) || (SERVICE_ROLE_KEY && bearer === SERVICE_ROLE_KEY)) return null;
  if (AUTH_MODE === 'dual' && bearer && bearer === ANON_KEY) {
    console.warn('[daily-risk-digest][auth] anon legado aceito em dual-mode — migrar o cron p/ INTERNAL_CRON_SECRET.');
    return null;
  }
  return new Response(JSON.stringify({ ok: false, error: 'Não autorizado.' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
}

async function sendWhatsApp(phone: string, message: string) {
  if (!Z_INSTANCE || !Z_TOKEN || !phone) return false;
  let num = phone.replace(/\D/g, '');
  if (num.length === 10 || num.length === 11) num = '55' + num;

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (Z_CLIENT) headers['Client-Token'] = Z_CLIENT;

  const resp = await fetch(`https://api.z-api.io/instances/${Z_INSTANCE}/token/${Z_TOKEN}/send-text`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ phone: num, message }),
  });
  return resp.ok;
}

// Idempotência diária: reivindica (org, tipo, janela) em digest_envios ANTES
// de enviar; reexecução do cron no mesmo dia encontra o registro e pula.
// Se o envio falhar, a reivindicação é liberada p/ nova tentativa no dia.
// Sem a tabela (código antigo), segue sem idempotência com erro no log.
const JANELA_HOJE = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

async function claimDigest(supabase: any, orgId: string, janela: string): Promise<boolean> {
  const { error } = await supabase.from('digest_envios').insert({ organization_id: orgId, tipo: 'daily_risk', janela });
  if (!error) return true;
  if (error.code === '23505') return false;
  console.error('daily-risk-digest: digest_envios indisponível (seguindo sem idempotência):', error.message);
  return true;
}

async function releaseDigest(supabase: any, orgId: string, janela: string) {
  await supabase.from('digest_envios').delete()
    .eq('organization_id', orgId).eq('tipo', 'daily_risk').eq('janela', janela);
}

async function obterFalhasCron(supabase: any): Promise<string[]> {
  try {
    const { data, error } = await supabase.rpc('cron_falhas_24h');
    if (error || !Array.isArray(data)) return [];
    return data.slice(0, 5).map((f: any) =>
      `• 🤖 Tarefa automática "${f.job || 'desconhecida'}" falhou${f.inicio ? ` em ${new Date(f.inicio).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}` : ''}${f.erro ? ` (${String(f.erro).slice(0, 120)})` : ''}`
    );
  } catch {
    return [];
  }
}

/**
 * Cron Matinal de Retenção (Lock-in):
 * Varre organizações ativas (Pro/Enterprise/Lifetime) e envia resumo de riscos no WhatsApp do gestor:
 * CNH vencendo em 30 dias, Viaturas baixadas e Pendências B4 em aberto.
 */
serve(async (req) => {
  const denied = authorizeSystem(req);
  if (denied) return denied;
  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') || '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    );

    const { data: orgs } = await supabase
      .from('organizations')
      .select('id, name, plan_tier, subscription_status, is_active, integrations_config')
      .eq('is_active', true);

    const in30Days = new Date();
    in30Days.setDate(in30Days.getDate() + 30);
    const in30Str = in30Days.toISOString().split('T')[0];
    const janela = JANELA_HOJE();
    const linhasCron = await obterFalhasCron(supabase);

    let sentCount = 0;

    for (const org of orgs || []) {
      const whatsappDestino = org.integrations_config?.whatsapp_comandante || org.integrations_config?.whatsapp_chefe_socorro;
      if (!whatsappDestino) continue;
      if (!['pro', 'enterprise'].includes(org.plan_tier) && org.subscription_status !== 'lifetime') continue;

      const [{ count: cnhVencendo }, { count: vtrsBaixadas }, { count: pendenciasB4 }] = await Promise.all([
        supabase
          .from('personnel')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', org.id)
          .eq('status', 'Ativo')
          .lte('cnh_expiry_date', in30Str),
        supabase
          .from('fleet')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', org.id)
          .eq('type', 'Viatura')
          .neq('status', 'active'),
        supabase
          .from('historico_conferencias_b4')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', org.id)
          .eq('status_conferencia', 'ocorrencia')
          .eq('resolvido', false),
      ]);

      const totalAlertas = (cnhVencendo || 0) + (vtrsBaixadas || 0) + (pendenciasB4 || 0);
      if (totalAlertas === 0 && linhasCron.length === 0) continue;

      const msg = [
        `🛡️ *Resumo Matinal de Prontidão — ${org.name}*`,
        '',
        cnhVencendo ? `• 🪪 *${cnhVencendo}* CNH(s) vencida(s) ou vencendo em 30 dias` : null,
        vtrsBaixadas ? `• 🚒 *${vtrsBaixadas}* Viatura(s)/Ativo(s) baixado(s)` : null,
        pendenciasB4 ? `• ⚠️ *${pendenciasB4}* Avaria(s)/Pendência(s) de conferência em aberto` : null,
        ...(linhasCron.length ? ['', '⚠️ *Tarefas automáticas com falha nas últimas 24h:*', ...linhasCron] : []),
        '',
        `Acesse o sistema para gerenciar os alertas.`,
      ].filter(Boolean).join('\n');

      if (!(await claimDigest(supabase, org.id, janela))) continue;
      const ok = await sendWhatsApp(whatsappDestino, msg);
      if (ok) sentCount++;
      else await releaseDigest(supabase, org.id, janela);
    }

    return new Response(JSON.stringify({ ok: true, sentCount }), { status: 200 });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
});
