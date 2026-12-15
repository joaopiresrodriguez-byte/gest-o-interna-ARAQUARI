import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const Z_INSTANCE = Deno.env.get('Z_API_INSTANCE_ID') || ''
const Z_TOKEN    = Deno.env.get('Z_API_TOKEN') || ''
const Z_SECRET   = Deno.env.get('Z_API_SECRET_KEY') || ''
const APP_URL    = Deno.env.get('PUBLIC_APP_URL') || 'https://gest-o-interna-araquari.vercel.app'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || ''
const SUPABASE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''

// ── WhatsApp via Z-API Omni (compatibilidade): base zapi.omni.z-api.io,
//    path /channels/{id}/token/{token}/send-text, auth Bearer <secret-key>.
//    O corpo {phone, message} é o mesmo do formato clássico. ──
async function enviarWhatsApp(telefone: string, mensagem: string): Promise<boolean> {
  if (!Z_INSTANCE || !Z_TOKEN || !Z_SECRET) {
    console.warn('[BC] Z_API não configurado — mensagem não enviada para', telefone);
    return false;
  }

  let num = telefone.replace(/\D/g, '');
  if (num.length === 10 || num.length === 11) num = '55' + num;

  const url = `https://zapi.omni.z-api.io/channels/${Z_INSTANCE}/token/${Z_TOKEN}/send-text`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${Z_SECRET}` };

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ phone: num, message: mensagem }),
    });
    const resJson = await resp.json().catch(() => ({}));
    console.log(`[BC] WhatsApp → ${num}: HTTP ${resp.status}`, resJson);
    return resp.ok;
  } catch (err) {
    console.error(`[BC] Erro envio WhatsApp ${num}:`, err);
    return false;
  }
}

// ── Geração de token ──────────────────────────────────────────────────────────
function gerarToken(): string {
  return crypto.randomUUID().replace(/-/g, '');
}

async function sha256Hex(texto: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// Expiração do token: fim do mês seguinte ao da referência (leitura liberada no ciclo seguinte)
function expiracaoToken(mesRef: string): string {
  const [ano, mes] = mesRef.split('-').map(Number);
  return new Date(Date.UTC(ano, mes + 1, 1)).toISOString(); // mesRef é YYYY-MM (1-indexed): +1 vira fim do mês seguinte
}

async function novoTokenRow(mesRef: string, token: string) {
  return {
    token_hash: await sha256Hex(token),
    expires_at: expiracaoToken(mesRef),
  };
}

// ── CORS helper ───────────────────────────────────────────────────────────────
function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-internal-secret',
    'Content-Type': 'application/json',
  };
}

// ── Auth P0 (dual-mode): manager p/ ações admin; segredo interno p/ cron ──────
// EDGE_AUTH_MODE=legacy (rollback) | dual (padrão: anon só nas ações de sistema)
// | enforce (sem anon). `verify_jwt` ligado não basta: a anon key é JWT válido.
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || '';
const INTERNAL_SECRET = Deno.env.get('INTERNAL_CRON_SECRET') || '';
const AUTH_MODE = (Deno.env.get('EDGE_AUTH_MODE') || 'dual').toLowerCase();
const ADMIN_ACTIONS = new Set(['abrir_ciclo_manual', 'enviar_links', 'buscar_tokens', 'notificar_selecionados', 'rodar_motor_selecao', 'teste_envio_link_bc']);
const SYSTEM_ACTIONS = new Set(['abrir_ciclo_dia15', 'abrir_ciclo_dia20', 'auto', 'encerrar_ciclo_dia26']);

async function authorizeBC(req: Request, acao: string): Promise<{ ok: true } | { ok: false; response: Response }> {
  const deny = (status: number, msg: string) => ({
    ok: false as const,
    response: new Response(JSON.stringify({ ok: false, error: msg }), { status, headers: corsHeaders() }),
  });
  if (AUTH_MODE === 'legacy') return { ok: true };

  const bearer = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  const internalHeader = req.headers.get('x-internal-secret') || '';
  if ((INTERNAL_SECRET && internalHeader === INTERNAL_SECRET) || (SUPABASE_KEY && bearer === SUPABASE_KEY)) {
    return { ok: true };
  }

  let isAdmin = false;
  let userOk = false;
  if (bearer && bearer !== ANON_KEY) {
    try {
      const userClient = createClient(SUPABASE_URL, ANON_KEY || SUPABASE_KEY);
      const { data: u } = await userClient.auth.getUser(bearer);
      if (u?.user) {
        const svc = createClient(SUPABASE_URL, SUPABASE_KEY);
        const { data: p } = await svc
          .from('profiles')
          .select('status, is_manager, is_super_admin')
          .eq('id', u.user.id)
          .maybeSingle();
        userOk = p?.status === 'ativo';
        isAdmin = userOk && !!(p?.is_manager || p?.is_super_admin);
      }
    } catch (_) { /* cai no deny abaixo */ }
  }

  if (isAdmin) return { ok: true };
  if (SYSTEM_ACTIONS.has(acao) && AUTH_MODE === 'dual' && bearer && bearer === ANON_KEY) {
    console.warn(`[BC][auth] anon legado aceito em dual-mode para ação de sistema "${acao}" — migrar o cron p/ INTERNAL_CRON_SECRET.`);
    return { ok: true };
  }
  return deny(
    userOk ? 403 : 401,
    ADMIN_ACTIONS.has(acao)
      ? 'Ação restrita a gestor (manager/super_admin) autenticado.'
      : 'Chamada não autorizada para esta ação.',
  );
}

// ── Calcular mês de referência seguinte ───────────────────────────────────────
function calcularMesRefSeguinte(agora: Date): string {
  let proxAno = agora.getFullYear();
  let proxMes = agora.getMonth() + 2; // +1 zero-indexed, +1 próx mês
  if (proxMes > 12) { proxMes = 1; proxAno += 1; }
  return `${proxAno}-${String(proxMes).padStart(2, '0')}`;
}

// ── Abrir/atualizar ciclo sem ON CONFLICT ────────────────────────────────────
// bc_ciclos tem UNIQUE composta (organization_id, mes_referencia); upsert com
// onConflict só em 'mes_referencia' falha ("no unique or exclusion constraint
// matching the ON CONFLICT specification"). Select + insert/update (service
// role enxerga todos os tenants — desempate pela matriz).
async function abrirOuAtualizarCiclo(
  supabase: any,
  mesRef: string,
  dataAbertura: string,
  dataEncerramento: string,
): Promise<any> {
  const ORG_MATRIZ = '00000000-0000-0000-0000-000000000001';

  const buscarExistente = async () => {
    const { data } = await supabase
      .from('bc_ciclos')
      .select('*')
      .eq('mes_referencia', mesRef)
      .limit(5);
    const lista = data || [];
    return lista.find((c: any) => c.organization_id === ORG_MATRIZ) || lista[0] || null;
  };

  const atualizar = async (id: string) => {
    const { data, error } = await supabase
      .from('bc_ciclos')
      .update({ data_abertura: dataAbertura, data_encerramento: dataEncerramento, status: 'aberto' })
      .eq('id', id)
      .select()
      .single();
    if (error || !data) throw new Error(`Falha ao criar/atualizar ciclo: ${error?.message}`);
    return data;
  };

  const existente = await buscarExistente();
  if (existente) return atualizar(existente.id);

  const { data, error } = await supabase
    .from('bc_ciclos')
    .insert({
      mes_referencia: mesRef,
      data_abertura: dataAbertura,
      data_encerramento: dataEncerramento,
      status: 'aberto',
    })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      const criado = await buscarExistente();
      if (criado) return atualizar(criado.id);
    }
    throw new Error(`Falha ao criar/atualizar ciclo: ${error.message}`);
  }
  return data;
}

// ═════════════════════════════════════════════════════════════════════════════
serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders() });
  }

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
    let body: Record<string, any> = {};
    try { body = await req.json(); } catch (_) {}

    const acao = body.action || 'auto';
    const auth = await authorizeBC(req, acao);
    if (!auth.ok && 'response' in auth) return auth.response;
    const agora = new Date();
    const diaAtual = agora.getDate();

    console.log(`[BC] Ação recebida: "${acao}" | Dia atual: ${diaAtual}`);

    // ─────────────────────────────────────────────────────────────────────────
    // AÇÃO: teste_envio_link_bc  (diagnóstico manual, ação de admin)
    // Envia UM WhatsApp de teste para o telefone informado, com o link de
    // intenção de um token EM TEXTO do ciclo aberto mais recente (não altera
    // o token nem marca whatsapp_enviado do bombeiro dono do link).
    // body: { telefone: string, bombeiro_id?: number }
    // ─────────────────────────────────────────────────────────────────────────
    if (acao === 'teste_envio_link_bc') {
      const telefone = String(body.telefone || '').replace(/\D/g, '');
      if (telefone.length < 10) {
        return new Response(JSON.stringify({ ok: false, error: 'Telefone de teste inválido.' }), { status: 400, headers: corsHeaders() });
      }

      const { data: ciclo } = await supabase
        .from('bc_ciclos')
        .select('id, mes_referencia')
        .eq('status', 'aberto')
        .order('mes_referencia', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!ciclo) {
        return new Response(JSON.stringify({ ok: false, error: 'Nenhum ciclo BC aberto para teste.' }), { status: 404, headers: corsHeaders() });
      }

      let queryTokens = supabase
        .from('bc_access_tokens')
        .select('token, bombeiro_id')
        .eq('ciclo_id', ciclo.id)
        .not('token', 'is', null)
        .order('criado_em', { ascending: false })
        .limit(1);
      if (body.bombeiro_id) queryTokens = queryTokens.eq('bombeiro_id', body.bombeiro_id);
      const { data: tok } = await queryTokens.maybeSingle();
      if (!tok?.token) {
        return new Response(JSON.stringify({ ok: false, error: 'Nenhum token BC em texto no ciclo aberto para o teste.' }), { status: 404, headers: corsHeaders() });
      }

      const msg =
        `🧪 *TESTE — SIGORA Bombeiro Comunitário*\n\n` +
        `O envio automático do link de intenção de serviço está sendo testado. É assim que a mensagem mensal chega para cada BC (todo dia 15, com prazo até o dia 25):\n\n` +
        `${APP_URL}/bc-intencao?token=${tok.token}`;

      const enviado = await enviarWhatsApp(telefone, msg);
      return new Response(JSON.stringify({ ok: true, enviado, ciclo: ciclo.mes_referencia, bombeiro_id: tok.bombeiro_id }), { headers: corsHeaders() });
    }

    // ─────────────────────────────────────────────────────────────────────────
    // AÇÃO: abrir_ciclo_dia15  (automático via pg_cron dia 15 ou manual via botão)
    // abrir_ciclo_dia20 aceito como alias legado (cron antigo/manual)
    // Janela: abre dia 15, encerra dia 25 às 23:59:59; motor roda dia 26.
    // ─────────────────────────────────────────────────────────────────────────
    if (acao === 'abrir_ciclo_dia15' || acao === 'abrir_ciclo_dia20' || (acao === 'auto' && diaAtual >= 15 && diaAtual < 26)) {
      const mesRef = body.mesRef || calcularMesRefSeguinte(agora);
      const [anoRef, mesStr] = mesRef.split('-');
      const mesAnoFormat = `${mesStr}/${anoRef}`;

      // Datas: abertura dia 15, encerramento dia 25 às 23:59:59 (mês atual corrente)
      const dataAbertura     = new Date(agora.getFullYear(), agora.getMonth(), 15, 0, 0, 0).toISOString();
      const dataEncerramento = new Date(agora.getFullYear(), agora.getMonth(), 25, 23, 59, 59).toISOString();
      const prazoMes = String(agora.getMonth() + 1).padStart(2, '0');

      const ciclo = await abrirOuAtualizarCiclo(supabase, mesRef, dataAbertura, dataEncerramento);

      // Buscar todos os BCs ativos com telefone
      const { data: bcs } = await supabase
        .from('personnel')
        .select('*')
        .eq('type', 'BC')
        .eq('status', 'Ativo');

      let tokensGerados    = 0;
      let mensagensEnviadas = 0;
      const linksGerados: Array<{ bombeiro_id: number; nome: string; token: string; link: string }> = [];

      for (const bc of (bcs || [])) {
        // Verificar se já existe token para este ciclo/bombeiro
        const { data: tokenExistente } = await supabase
          .from('bc_access_tokens')
          .select('token')
          .eq('ciclo_id', ciclo.id)
          .eq('bombeiro_id', bc.id)
          .maybeSingle();

        let token = tokenExistente?.token;

        if (!token) {
          token = gerarToken();
          await supabase.from('bc_access_tokens').insert({
            ciclo_id:      ciclo.id,
            bombeiro_id:   bc.id,
            mes_referencia: mesRef,
            ...(await novoTokenRow(mesRef, token)),
          });
          tokensGerados++;
        }

        const link = `${APP_URL}/bc-intencao?token=${token}`;
        linksGerados.push({ bombeiro_id: bc.id, nome: bc.name, token, link });

        if (bc.phone) {
          const msg =
            `🔥 *SIGORA — Bombeiro Comunitário*\n\n` +
            `Olá, *${bc.war_name || bc.name}*! As intenções de serviço para o mês de *${mesAnoFormat}* estão abertas.\n\n` +
            `📅 Prazo para preenchimento: *até o dia 25/${prazoMes.replace(/^0/, '')}*\n\n` +
            `Acesse o link abaixo e informe seus dias de disponibilidade:\n${link}\n\n` +
            `⏰ Serviço de 12h ou 24h. Você pode editar suas escolhas até o prazo.`;

          const enviado = await enviarWhatsApp(bc.phone, msg);
          if (enviado) {
            mensagensEnviadas++;
            await supabase
              .from('bc_access_tokens')
              .update({ whatsapp_enviado: true, whatsapp_enviado_em: new Date().toISOString() })
              .eq('token', token);
          }
        }
      }

      return new Response(JSON.stringify({
        ok:               true,
        acao:             'abrir_ciclo_dia15',
        mesRef,
        cicloId:          ciclo.id,
        tokensGerados,
        mensagensEnviadas,
        links:            linksGerados,
      }), { headers: corsHeaders() });
    }

    // ─────────────────────────────────────────────────────────────────────────
    // AÇÃO: abrir_ciclo_manual  (botão ⚡ Abertura Manual — prazo 1 dia)
    // ─────────────────────────────────────────────────────────────────────────
    if (acao === 'abrir_ciclo_manual') {
      const mesRef = body.mesRef;
      if (!mesRef) throw new Error('mesRef é obrigatório para abrir_ciclo_manual');

      const [anoRef, mesStr] = mesRef.split('-');
      const mesAnoFormat = `${mesStr}/${anoRef}`;

      const dataAbertura     = agora.toISOString();
      const dataEncerramento = new Date(agora.getTime() + 24 * 60 * 60 * 1000).toISOString();

      const ciclo = await abrirOuAtualizarCiclo(supabase, mesRef, dataAbertura, dataEncerramento);

      const { data: bcs } = await supabase
        .from('personnel')
        .select('*')
        .eq('type', 'BC')
        .eq('status', 'Ativo');

      let tokensGerados    = 0;
      let mensagensEnviadas = 0;
      const linksGerados: Array<{ bombeiro_id: number; nome: string; token: string; link: string }> = [];

      for (const bc of (bcs || [])) {
        // Reutilizar token existente ou gerar novo
        const { data: tokenExistente } = await supabase
          .from('bc_access_tokens')
          .select('token')
          .eq('ciclo_id', ciclo.id)
          .eq('bombeiro_id', bc.id)
          .maybeSingle();

        let token = tokenExistente?.token;
        if (!token) {
          token = gerarToken();
          await supabase.from('bc_access_tokens').insert({
            ciclo_id:      ciclo.id,
            bombeiro_id:   bc.id,
            mes_referencia: mesRef,
            ...(await novoTokenRow(mesRef, token)),
          });
          tokensGerados++;
        }

        const link = `${APP_URL}/bc-intencao?token=${token}`;
        linksGerados.push({ bombeiro_id: bc.id, nome: bc.name, token, link });

        if (bc.phone) {
          const msg =
            `🔥 *SIGORA — Bombeiro Comunitário*\n\n` +
            `Olá, *${bc.war_name || bc.name}*! ⚡ Abertura MANUAL das intenções de serviço para *${mesAnoFormat}*.\n\n` +
            `⏰ *Prazo: 24 horas* (abertura emergencial pelo gestor)\n\n` +
            `Acesse agora e informe sua disponibilidade:\n${link}`;

          const enviado = await enviarWhatsApp(bc.phone, msg);
          if (enviado) {
            mensagensEnviadas++;
            await supabase
              .from('bc_access_tokens')
              .update({ whatsapp_enviado: true, whatsapp_enviado_em: new Date().toISOString() })
              .eq('token', token);
          }
        }
      }

      return new Response(JSON.stringify({
        ok:               true,
        acao:             'abrir_ciclo_manual',
        mesRef,
        cicloId:          ciclo.id,
        tokensGerados,
        mensagensEnviadas,
        links:            linksGerados,
      }), { headers: corsHeaders() });
    }

    // ─────────────────────────────────────────────────────────────────────────
    // AÇÃO: enviar_links  (re-disparo de WhatsApp com links JÁ existentes)
    // Não recria ciclo nem tokens — apenas re-envia para os BCs
    // ─────────────────────────────────────────────────────────────────────────
    if (acao === 'enviar_links') {
      const mesRef = body.mesRef;
      if (!mesRef) throw new Error('mesRef é obrigatório para enviar_links');

      const [anoRef, mesStr] = mesRef.split('-');
      const mesAnoFormat = `${mesStr}/${anoRef}`;

      // Buscar ciclo
      const { data: ciclo } = await supabase
        .from('bc_ciclos')
        .select('*')
        .eq('mes_referencia', mesRef)
        .maybeSingle();

      if (!ciclo) throw new Error(`Nenhum ciclo encontrado para ${mesRef}. Abra o ciclo primeiro.`);

      // Buscar todos os tokens do ciclo com dados do bombeiro
      let { data: tokens } = await supabase
        .from('bc_access_tokens')
        .select('*, personnel(*)')
        .eq('mes_referencia', mesRef);

      // Se nenhum token foi gerado ainda para este ciclo, gerar automaticamente para os BCs ativos
      if (!tokens || tokens.length === 0) {
        const { data: bcs } = await supabase
          .from('personnel')
          .select('*')
          .eq('type', 'BC')
          .eq('status', 'Ativo');

        for (const bc of (bcs || [])) {
          const token = gerarToken();
          try {
            await supabase.from('bc_access_tokens').insert({
              ciclo_id: ciclo.id,
              bombeiro_id: bc.id,
              mes_referencia: mesRef,
              ...(await novoTokenRow(mesRef, token)),
            });
          } catch (_) {
            // Caso tabela não exista ou erro RLS
          }
        }

        const { data: novosTokens } = await supabase
          .from('bc_access_tokens')
          .select('*, personnel(*)')
          .eq('mes_referencia', mesRef);
        tokens = novosTokens || [];
      }

      const [anoEnc, mesEnc, diaEnc] = (ciclo.data_encerramento || '').split('T')[0].split('-');
      const prazoStr = `${diaEnc || '25'}/${mesStr}`;
      const ehManual = new Date(ciclo.data_encerramento).getTime() - new Date(ciclo.data_abertura).getTime() < 2 * 24 * 60 * 60 * 1000;

      let enviados = 0;
      const linksList: Array<{ bombeiro_id: number; nome: string; token: string; link: string; enviado: boolean }> = [];

      for (const tk of (tokens || [])) {
        const bc = (tk as any).personnel;
        if (!bc) continue;

        const link = `${APP_URL}/bc-intencao?token=${tk.token}`;
        let enviado = false;

        if (bc.phone) {
          const msg = ehManual
            ? `🔥 *SIGORA — Bombeiro Comunitário*\n\n` +
              `Olá, *${bc.war_name || bc.name}*! ⚡ Link de intenção para *${mesAnoFormat}* (abertura emergencial).\n\n` +
              `⏰ *Prazo: ${prazoStr}*\n\nAcesse:\n${link}`
            : `🔥 *SIGORA — Bombeiro Comunitário*\n\n` +
              `Olá, *${bc.war_name || bc.name}*! 📋 Lembrete: intenções de serviço para *${mesAnoFormat}*.\n\n` +
              `⏰ Prazo: *até dia ${prazoStr}*\n\nAcesse:\n${link}`;

          enviado = await enviarWhatsApp(bc.phone, msg);
          if (enviado) {
            enviados++;
            await supabase
              .from('bc_access_tokens')
              .update({ whatsapp_enviado: true, whatsapp_enviado_em: new Date().toISOString() })
              .eq('id', tk.id);
          }
        }

        linksList.push({ bombeiro_id: bc.id, nome: bc.name, token: tk.token, link, enviado });
      }

      return new Response(JSON.stringify({
        ok:     true,
        acao:   'enviar_links',
        mesRef,
        total:  (tokens || []).length,
        enviados,
        links:  linksList,
      }), { headers: corsHeaders() });
    }

    // ─────────────────────────────────────────────────────────────────────────
    // AÇÃO: encerrar_ciclo_dia26  (automático via pg_cron ou manual)
    // ─────────────────────────────────────────────────────────────────────────
    if (acao === 'encerrar_ciclo_dia26' || (acao === 'auto' && diaAtual >= 26)) {
      const mesRef = body.mesRef || calcularMesRefSeguinte(agora);

      await supabase
        .from('bc_ciclos')
        .update({ status: 'encerrado' })
        .eq('mes_referencia', mesRef)
        .eq('status', 'aberto');

      return new Response(JSON.stringify({
        ok:     true,
        acao:   'encerrar_ciclo_dia26',
        mesRef,
      }), { headers: corsHeaders() });
    }

    // ─────────────────────────────────────────────────────────────────────────
    // AÇÃO: rodar_motor_selecao  (automático via pg_cron ou manual gestor)
    // ─────────────────────────────────────────────────────────────────────────
    if (acao === 'rodar_motor_selecao') {
      const mesRef = body.mesRef || calcularMesRefSeguinte(agora);

      // Encerrar ciclo se ainda estiver aberto (CAS por status: reexecução
      // não encontra linha e sai sem repetir efeito — idempotente).
      const { data: encerrados } = await supabase
        .from('bc_ciclos')
        .update({ status: 'processado' })
        .eq('mes_referencia', mesRef)
        .in('status', ['aberto', 'encerrado'])
        .select('id');
      if (!encerrados || encerrados.length === 0) {
        const { data: cicloAtual } = await supabase
          .from('bc_ciclos')
          .select('status')
          .eq('mes_referencia', mesRef)
          .limit(1)
          .maybeSingle();
        if (cicloAtual && ['processado', 'publicado', 'publicando'].includes(cicloAtual.status)) {
          return new Response(JSON.stringify({
            ok: true,
            acao: 'rodar_motor_selecao',
            mesRef,
            jaProcessado: true,
            statusAtual: cicloAtual.status,
          }), { headers: corsHeaders() });
        }
      }

      // Buscar intenções do mês (exclui placeholders — apenas intenções com status 'confirmada' ou 'pendente' com dia real)
      const { data: intencoesBrutas, error: errInt } = await supabase
        .from('bc_intencoes')
        .select('*')
        .eq('mes_referencia', mesRef)
        .neq('dia', `${mesRef}-01`); // Ignora placeholders legados

      if (errInt) throw errInt;

      const total = (intencoesBrutas || []).length;
      if (total === 0) {
        return new Response(JSON.stringify({
          ok:             true,
          acao:           'rodar_motor_selecao',
          mesRef,
          processados:    0,
          diasComEscala:  0,
          aviso:          'Nenhuma intenção real encontrada para este mês.',
        }), { headers: corsHeaders() });
      }

      // Processamento será feito no frontend (bcEscalaService.rodarMotorSelecao)
      // A Edge Function apenas encerra o ciclo — o motor completo roda via RPC
      return new Response(JSON.stringify({
        ok:             true,
        acao:           'rodar_motor_selecao',
        mesRef,
        intencoesMes:   total,
        nota:           'Ciclo encerrado. Motor de seleção deve ser iniciado via painel de gestão ou RPC.',
      }), { headers: corsHeaders() });
    }

    // ─────────────────────────────────────────────────────────────────────────
    // AÇÃO: buscar_tokens  (listar links existentes de um ciclo)
    // ─────────────────────────────────────────────────────────────────────────
    if (acao === 'buscar_tokens') {
      const mesRef = body.mesRef;
      if (!mesRef) throw new Error('mesRef é obrigatório para buscar_tokens');

      const { data: tokens } = await supabase
        .from('bc_access_tokens')
        .select('*, personnel(*)')
        .eq('mes_referencia', mesRef);

      const links = (tokens || []).map((tk: any) => ({
        bombeiro_id:        tk.bombeiro_id,
        nome:               tk.personnel?.name || `ID #${tk.bombeiro_id}`,
        war_name:           tk.personnel?.war_name,
        token:              tk.token,
        link:               `${APP_URL}/bc-intencao?token=${tk.token}`,
        whatsapp_enviado:   tk.whatsapp_enviado,
        whatsapp_enviado_em: tk.whatsapp_enviado_em,
      }));

      return new Response(JSON.stringify({
        ok:    true,
        acao:  'buscar_tokens',
        mesRef,
        total: links.length,
        links,
      }), { headers: corsHeaders() });
    }

    // ─────────────────────────────────────────────────────────────────────────
    // AÇÃO: notificar_selecionados  (após gestor publicar escala)
    // ─────────────────────────────────────────────────────────────────────────
    if (acao === 'notificar_selecionados') {
      const mesRef = body.mesRef;
      if (!mesRef) throw new Error('mesRef não informado');

      const [anoStr, mesStr] = mesRef.split('-');
      const mesAnoFormat = `${mesStr}/${anoStr}`;

      const { data: selecionados } = await supabase
        .from('bc_selecionados')
        .select('*, personnel(*)')
        .order('dia');

      const selecionadosMes = (selecionados || []).filter((s: any) => s.dia.startsWith(mesRef));

      // Idempotência por ciclo (digest_envios): a mesma publicação não
      // dispara o WhatsApp duas vezes. Org = a dos selecionados do mês.
      const orgIdNotificacao = selecionadosMes[0]?.organization_id;
      if (orgIdNotificacao) {
        const { error: claimErr } = await supabase.from('digest_envios').insert({
          organization_id: orgIdNotificacao,
          tipo: 'bc_publicacao',
          janela: mesRef,
        });
        if (claimErr?.code === '23505') {
          return new Response(JSON.stringify({
            ok: true,
            acao: 'notificar_selecionados',
            notificadosCount: 0,
            duplicado: true,
          }), { headers: corsHeaders() });
        }
        if (claimErr) {
          console.error('[BC] digest_envios indisponível (seguindo sem idempotência):', claimErr.message);
        }
      }

      const porBombeiro: Record<number, { bc: any; dias: Array<{ dia: string; inicio: string; fim: string }> }> = {};
      selecionadosMes.forEach((s: any) => {
        if (!porBombeiro[s.bombeiro_id]) {
          porBombeiro[s.bombeiro_id] = { bc: s.personnel, dias: [] };
        }
        porBombeiro[s.bombeiro_id].dias.push({ dia: s.dia, inicio: s.horario_inicio, fim: s.horario_fim });
      });

      let notificadosCount = 0;
      let destinosCount = 0;
      for (const { bc, dias } of Object.values(porBombeiro)) {
        if (!bc || !bc.phone) continue;
        destinosCount++;
        const listaDiasStr = dias
          .map((d: any) => {
            const [, m, diaNum] = d.dia.split('-');
            return `• ${diaNum}/${m}: das ${d.inicio} às ${d.fim}`;
          })
          .join('\n');

        const msg =
          `🔥 *SIGORA — Escala BC Publicada*\n\n` +
          `Olá, *${bc.war_name || bc.name}*! Você foi escalado para o serviço de Bombeiro Comunitário em *${mesAnoFormat}*:\n\n` +
          `${listaDiasStr}\n\n` +
          `Em caso de dúvidas, entre em contato com a seção B1.`;

        const enviado = await enviarWhatsApp(bc.phone, msg);
        if (enviado) notificadosCount++;
      }

      // Nenhum envio vingou: libera a reivindicação p/ nova tentativa do ciclo
      if (orgIdNotificacao && destinosCount > 0 && notificadosCount === 0) {
        await supabase.from('digest_envios').delete()
          .eq('organization_id', orgIdNotificacao)
          .eq('tipo', 'bc_publicacao')
          .eq('janela', mesRef);
      }

      return new Response(JSON.stringify({
        ok:              true,
        acao:            'notificar_selecionados',
        notificadosCount,
      }), { headers: corsHeaders() });
    }

    return new Response(JSON.stringify({ ok: true, status: 'Nenhuma ação executada', acao }), {
      headers: corsHeaders(),
    });

  } catch (err: any) {
    console.error('[BC] Erro na Edge Function:', err);
    return new Response(JSON.stringify({ error: err.message || String(err) }), {
      status: 500,
      headers: corsHeaders(),
    });
  }
});
