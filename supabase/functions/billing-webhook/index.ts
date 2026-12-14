import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

/**
 * Webhook receptor para eventos de assinatura do Asaas ou Stripe.
 * Atualiza organizations.plan_tier, subscription_status e current_period_end automaticamente.
 * Idempotência: cada evento (provider + id do evento/pagamento) é registrado em billing_events
 * ANTES de aplicar; reentregas duplicadas retornam 200 sem reaplicar os efeitos.
 */

// Comparação em tempo constante p/ não vazar o token por timing.
function tokenEquals(provided: string, expected: string): boolean {
  let diff = provided.length ^ expected.length;
  const len = Math.max(provided.length, expected.length);
  for (let i = 0; i < len; i++) {
    diff |= (provided.charCodeAt(i) || 0) ^ (expected.charCodeAt(i) || 0);
  }
  return diff === 0;
}
serve(async (req) => {
  let claim: { provider: string; provider_event_id: string } | null = null;
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const admin = createClient(supabaseUrl, serviceKey);

    const rawBody = await req.text();
    const payload = JSON.parse(rawBody);

    // Registra o evento p/ idempotência. Retorna 'duplicate' se já processado.
    async function claimEvent(provider: string, eventId: string, organizationId: string | null, eventType: string): Promise<'duplicate' | 'claimed' | 'unavailable'> {
      const { error } = await admin.from('billing_events').insert({
        provider,
        provider_event_id: eventId,
        organization_id: organizationId,
        event_type: eventType,
        payload,
      });
      if (!error) {
        claim = { provider, provider_event_id: eventId };
        return 'claimed';
      }
      if (error.code === '23505') return 'duplicate';
      if (['42P01', 'PGRST204', 'PGRST202', 'PGRST205'].includes(error.code || '') || /does not exist|schema cache|could not find/i.test(error.message || '')) {
        // Fail-closed: sem billing_events não há garantia anti-duplicidade,
        // então NÃO aplica efeito financeiro — responde 503 p/ o provedor
        // reenviar depois que a infraestrutura estiver saudável.
        console.error('billing_events indisponível — recusando aplicar evento (fail-closed):', error.message);
        return 'unavailable';
      }
      throw error;
    }

    async function updOrg(builder: PromiseLike<{ error: any }>) {
      const { error } = await builder;
      if (error) throw error;
    }

    // 1. Eventos Asaas
    if (payload.event && payload.payment) {
      const asaasToken = Deno.env.get('ASAAS_WEBHOOK_TOKEN');
      if (!asaasToken || !tokenEquals(req.headers.get('asaas-access-token') || '', asaasToken)) {
        return new Response('Unauthorized', { status: 401 });
      }

      const extRef = payload.payment.externalReference || '';
      const [orgId, planId, billingCycle] = extRef.split('|');
      const eventId = `${payload.event}:${payload.payment.id || payload.id || ''}`;

      const claimRes = await claimEvent('asaas', eventId, orgId || null, payload.event);
      if (claimRes === 'duplicate') {
        return new Response(JSON.stringify({ received: true, duplicate: true }), { status: 200 });
      }
      if (claimRes === 'unavailable') {
        return new Response(JSON.stringify({ error: 'billing_events indisponível; reenviando depois.' }), { status: 503 });
      }

      if (orgId) {
        if (['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED'].includes(payload.event)) {
          const nextEnd = new Date();
          nextEnd.setDate(nextEnd.getDate() + (billingCycle === 'yearly' ? 365 : 31));
          await updOrg(admin.from('organizations').update({
            plan_tier: planId || 'pro',
            subscription_status: 'active',
            billing_cycle: billingCycle || 'monthly',
            is_active: true,
            current_period_end: nextEnd.toISOString(),
            updated_at: new Date().toISOString(),
          }).eq('id', orgId));
        } else if (['PAYMENT_OVERDUE'].includes(payload.event)) {
          await updOrg(admin.from('organizations').update({
            subscription_status: 'past_due',
            updated_at: new Date().toISOString(),
          }).eq('id', orgId));
        } else if (['SUBSCRIPTION_DELETED', 'PAYMENT_DELETED'].includes(payload.event)) {
          await updOrg(admin.from('organizations').update({
            subscription_status: 'canceled',
            updated_at: new Date().toISOString(),
          }).eq('id', orgId));
        }
      }
      return new Response(JSON.stringify({ received: true }), { status: 200 });
    }

    // 2. Eventos Stripe (validação obrigatória de assinatura HMAC-SHA256)
    if (payload.type && payload.data?.object) {
      const stripeSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
      const sigHeader = req.headers.get('stripe-signature') || '';
      if (!stripeSecret || !sigHeader) {
        return new Response('Unauthorized: missing stripe signature', { status: 401 });
      }
      const parts = Object.fromEntries(sigHeader.split(',').map((p) => p.split('=')));
      const timestamp = parts['t'];
      const v1 = parts['v1'];
      if (!timestamp || !v1) {
        return new Response('Unauthorized: invalid stripe signature format', { status: 401 });
      }
      // Anti-replay: assinatura só vale por 5 minutos (relógio do provedor em segundos)
      const tsSeconds = Number(timestamp);
      if (!Number.isFinite(tsSeconds) || Math.abs(Date.now() / 1000 - tsSeconds) > 300) {
        return new Response('Unauthorized: stale stripe signature', { status: 401 });
      }
      const encoder = new TextEncoder();
      const key = await crypto.subtle.importKey(
        'raw',
        encoder.encode(stripeSecret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      );
      const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(`${timestamp}.${rawBody}`));
      const expectedHex = Array.from(new Uint8Array(mac)).map((b) => b.toString(16).padStart(2, '0')).join('');
      if (expectedHex !== v1) {
        return new Response('Unauthorized: invalid stripe signature', { status: 401 });
      }
      const obj = payload.data.object;
      const meta = obj.metadata || {};
      const orgId = meta.organization_id;

      const claimRes = await claimEvent('stripe', payload.id || `${payload.type}:${obj.id}`, orgId || null, payload.type);
      if (claimRes === 'duplicate') {
        return new Response(JSON.stringify({ received: true, duplicate: true }), { status: 200 });
      }
      if (claimRes === 'unavailable') {
        return new Response(JSON.stringify({ error: 'billing_events indisponível; reenviando depois.' }), { status: 503 });
      }

      if (orgId && payload.type === 'checkout.session.completed') {
        const nextEnd = new Date();
        nextEnd.setDate(nextEnd.getDate() + (meta.billing_cycle === 'yearly' ? 365 : 31));
        await updOrg(admin.from('organizations').update({
          plan_tier: meta.plan_id || 'pro',
          subscription_status: 'active',
          billing_cycle: meta.billing_cycle || 'monthly',
          gateway_provider: 'stripe',
          gateway_customer_id: obj.customer || null,
          gateway_subscription_id: obj.subscription || null,
          is_active: true,
          current_period_end: nextEnd.toISOString(),
          updated_at: new Date().toISOString(),
        }).eq('id', orgId));
      } else if (payload.type === 'customer.subscription.deleted' && obj.id) {
        await updOrg(admin.from('organizations').update({
          subscription_status: 'canceled',
          updated_at: new Date().toISOString(),
        }).eq('gateway_subscription_id', obj.id));
      }
      return new Response(JSON.stringify({ received: true }), { status: 200 });
    }

    return new Response(JSON.stringify({ ignored: true }), { status: 200 });
  } catch (err: any) {
    // Libera a reivindicação p/ a reentrega do provedor poder reaplicar os efeitos
    if (claim) {
      try {
        const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
        const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
        const admin = createClient(supabaseUrl, serviceKey);
        await admin.from('billing_events').delete()
          .eq('provider', claim.provider)
          .eq('provider_event_id', claim.provider_event_id);
      } catch { /* best-effort */ }
    }
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
});
