import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || ''
const SUPABASE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || ''
const INTERNAL_SECRET = Deno.env.get('INTERNAL_CRON_SECRET') || ''
const AUTH_MODE = (Deno.env.get('EDGE_AUTH_MODE') || 'enforce').toLowerCase()
const APP_URL = Deno.env.get('PUBLIC_APP_URL') || 'https://gest-o-interna-araquari.vercel.app'
const ORG_MATRIZ = '00000000-0000-0000-0000-000000000001'

// Z-API Omni (compatibilidade): canal + token do canal na URL e
// Authorization Bearer <secret-key> no cabeçalho (mesmo formato de envio
// das demais funções). Z_API_CLIENT_TOKEN não é mais usado.
const Z_INSTANCE = Deno.env.get('Z_API_INSTANCE_ID') || ''
const Z_TOKEN = Deno.env.get('Z_API_TOKEN') || ''
const Z_SECRET = Deno.env.get('Z_API_SECRET_KEY') || ''

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-internal-secret',
    'Content-Type': 'application/json',
  }
}

async function enviarWhatsApp(telefone: string, mensagem: string): Promise<boolean> {
  if (!Z_INSTANCE || !Z_TOKEN || !Z_SECRET) {
    console.warn('[MP] Z-API não configurada — mensagem não enviada.')
    return false
  }
  let num = telefone.replace(/\D/g, '')
  if (num.length === 10 || num.length === 11) num = '55' + num

  const url = `https://zapi.omni.z-api.io/channels/${Z_INSTANCE}/token/${Z_TOKEN}/send-text`
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${Z_SECRET}` }

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ phone: num, message: mensagem }),
    })
    console.log('[MP] WhatsApp: HTTP', resp.status)
    return resp.ok
  } catch (err) {
    console.error('[MP] Erro no envio WhatsApp:', String(err).slice(0, 200))
    return false
  }
}

async function sha256Hex(texto: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto))
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('')
}

function gerarToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)))
    .map(b => b.toString(16).padStart(2, '0')).join('')
}

async function authorize(req: Request): Promise<{ ok: true } | { ok: false; response: Response }> {
  const deny = (status: number, msg: string) => ({
    ok: false as const,
    response: new Response(JSON.stringify({ ok: false, error: msg }), { status, headers: corsHeaders() }),
  })
  if (AUTH_MODE === 'legacy') return { ok: true }

  const bearer = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim()
  const internalHeader = req.headers.get('x-internal-secret') || ''
  if ((INTERNAL_SECRET && internalHeader === INTERNAL_SECRET) || (SUPABASE_KEY && bearer === SUPABASE_KEY)) {
    return { ok: true }
  }

  if (bearer && bearer !== ANON_KEY) {
    try {
      const userClient = createClient(SUPABASE_URL, ANON_KEY || SUPABASE_KEY)
      const { data: u } = await userClient.auth.getUser(bearer)
      if (u?.user) {
        const svc = createClient(SUPABASE_URL, SUPABASE_KEY)
        const { data: p } = await svc
          .from('profiles')
          .select('status, is_manager, is_super_admin')
          .eq('id', u.user.id)
          .maybeSingle()
        if (p?.status === 'ativo' && (p.is_manager || p.is_super_admin)) return { ok: true }
      }
    } catch (_) { /* cai no deny abaixo */ }
  }
  return deny(401, 'Chamada não autorizada.')
}

// Envio mensal (pg_cron dia 30, 12:00 UTC = 09:00 America/Sao_Paulo):
// para cada militar/BC ativo da org matriz com telefone, envia o link do
// portal "Meu Plantão" por WhatsApp. Reaproveita o link em texto quando ele
// existe e está dentro da validade; quando não (hash-only, expirado ou
// inexistente), gera um token novo de 90 dias (só o hash fica gravado).
// body: { action: 'enviar_mensal', dry_run?: true } — dry_run só conta,
// não envia nem altera tokens. Resposta sem PII (só contadores).
serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders() })
  }

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)
    let body: Record<string, any> = {}
    try { body = await req.json(); } catch (_) {}

    if ((body.action || '') !== 'enviar_mensal') {
      return new Response(JSON.stringify({ ok: false, error: 'Ação inválida.' }), { status: 400, headers: corsHeaders() })
    }
    const auth = await authorize(req)
    if (!auth.ok) return auth.response

    const dryRun = body.dry_run === true
    const agora = new Date()

    const { data: pessoas, error } = await supabase
      .from('personnel')
      .select('id, name, war_name, phone, portal_token, portal_token_expires_at')
      .eq('organization_id', ORG_MATRIZ)
      .eq('status', 'Ativo')
      .order('name')
    if (error) throw new Error(`Falha ao listar efetivo: ${error.message}`)

    let comTelefone = 0
    let enviados = 0
    let falhasEnvio = 0
    let reutilizados = 0
    let geradosNovos = 0
    let semTelefone = 0

    for (const p of (pessoas || [])) {
      if (!p.phone || !String(p.phone).replace(/\D/g, '')) { semTelefone++; continue }
      comTelefone++

      const expiresAt = p.portal_token_expires_at ? new Date(p.portal_token_expires_at) : null
      const valido = !!expiresAt && expiresAt > agora
      const reutilizar = !!p.portal_token && valido

      if (dryRun) {
        if (reutilizar) reutilizados++; else geradosNovos++
        continue
      }

      let token: string
      if (reutilizar) {
        token = p.portal_token as string
        reutilizados++
      } else {
        token = gerarToken()
        const novoExpiresAt = new Date(agora.getTime() + 90 * 24 * 60 * 60 * 1000)
        const { error: updErr } = await supabase
          .from('personnel')
          .update({
            portal_token: null,
            portal_token_hash: await sha256Hex(token),
            portal_token_expires_at: novoExpiresAt.toISOString(),
            portal_token_rotated_at: agora.toISOString(),
          })
          .eq('id', p.id)
        if (updErr) {
          console.error('[MP] Falha ao gravar token novo:', updErr.message)
          falhasEnvio++
          continue
        }
        geradosNovos++
      }

      const validade = (reutilizar && expiresAt ? expiresAt : new Date(agora.getTime() + 90 * 24 * 60 * 60 * 1000))
        .toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' })
      const nome = p.war_name || p.name
      const msg =
        `🔥 *SIGORA — Meu Plantão*\n\n` +
        `Olá, *${nome}*! Seu link do portal Meu Plantão deste mês:\n` +
        `${APP_URL}/meu-plantao?token=${token}\n\n` +
        `Acesse para ver sua escala, plantões, férias e avisos. Guarde este link — ele é pessoal. Válido até ${validade}.\n` +
        `Se você não reconhece esta mensagem, avise o B1.\n` +
        `CBMSC Araquari`

      const enviado = await enviarWhatsApp(String(p.phone), msg)
      if (enviado) enviados++; else falhasEnvio++
      await new Promise(r => setTimeout(r, 250))
    }

    const resultado = {
      ok: true,
      dry_run: dryRun,
      elegiveis: (pessoas || []).length,
      com_telefone: comTelefone,
      sem_telefone: semTelefone,
      reutilizados,
      gerados_novos: geradosNovos,
      enviados,
      falhas_envio: falhasEnvio,
    }
    console.log('[MP] enviar_mensal:', JSON.stringify(resultado))
    return new Response(JSON.stringify(resultado), { headers: corsHeaders() })
  } catch (err: any) {
    console.error('[MP] Erro:', err?.message || String(err))
    return new Response(JSON.stringify({ ok: false, error: 'Erro interno no envio mensal.' }), { status: 500, headers: corsHeaders() })
  }
})
