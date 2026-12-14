import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

/**
 * Edge Function agnóstica para criação de Checkout / Assinatura (Asaas ou Stripe).
 * Configure PAYMENT_GATEWAY_PROVIDER ('asaas' | 'stripe') e a respectiva API key nos secrets.
 */
serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Não autenticado.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseAnon = Deno.env.get('SUPABASE_ANON_KEY') || '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

    const userClient = createClient(supabaseUrl, supabaseAnon, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) {
      return new Response(JSON.stringify({ error: 'Sessão inválida.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const admin = createClient(supabaseUrl, serviceKey);
    const { data: profile } = await admin
      .from('profiles')
      .select('organization_id, is_manager, email, full_name')
      .eq('id', user.id)
      .single();

    if (!profile?.is_manager) {
      return new Response(JSON.stringify({ error: 'Apenas gestores podem alterar a assinatura.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { plan_id, billing_cycle = 'monthly', cpf_cnpj } = await req.json();
    // Chave de idempotência determinística: retries do cliente reusam a mesma sessão/assinatura (Stripe 24h, Asaas por header)
    const idempotencyKey = req.headers.get('Idempotency-Key') || `${profile.organization_id}-${plan_id}-${billing_cycle}`;
    const { data: plan } = await admin.from('saas_plans').select('*').eq('id', plan_id).single();
    if (!plan) {
      return new Response(JSON.stringify({ error: 'Plano inválido.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: org, error: orgErr } = await admin.from('organizations').select('*').eq('id', profile.organization_id).single();
    if (orgErr || !org) {
      return new Response(JSON.stringify({ error: 'Organização não encontrada.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const provider = Deno.env.get('PAYMENT_GATEWAY_PROVIDER') || 'asaas';
    const amountCents = billing_cycle === 'yearly' ? plan.price_yearly_cents : plan.price_monthly_cents;

    // Reuso: mesmo plano+ciclo já ativo no gateway → não cria nova cobrança/assinatura.
    const samePlanActive =
      !!org.gateway_subscription_id &&
      org.plan_tier === plan_id &&
      (org.billing_cycle || 'monthly') === billing_cycle &&
      ['active', 'trialing'].includes(org.subscription_status || '');

    if (provider === 'stripe' && Deno.env.get('STRIPE_SECRET_KEY')) {
      const stripeKey = Deno.env.get('STRIPE_SECRET_KEY')!;
      if (samePlanActive) {
        const curResp = await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(org.gateway_subscription_id)}`, {
          headers: { Authorization: `Bearer ${stripeKey}` },
        });
        const cur = await curResp.json().catch(() => ({}));
        if (curResp.ok && ['active', 'trialing'].includes(cur.status)) {
          return new Response(JSON.stringify({ existing_subscription: true, subscription_id: org.gateway_subscription_id, provider: 'stripe' }), {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }
      // PUBLIC_APP_URL é a única origem aceita p/ o retorno do pagamento
      // (nunca o header Origin do pedido); sem ela configurada, não abre checkout.
      const appUrl = (Deno.env.get('PUBLIC_APP_URL') || '').replace(/\/+$/, '');
      if (!appUrl) throw new Error('PUBLIC_APP_URL não configurada no servidor.');

      const formBody = new URLSearchParams({
        mode: 'subscription',
        'line_items[0][price_data][currency]': 'brl',
        'line_items[0][price_data][product_data][name]': `Gestão Interna SaaS — Plano ${plan.name} (${billing_cycle === 'yearly' ? 'Anual' : 'Mensal'})`,
        'line_items[0][price_data][unit_amount]': String(amountCents),
        'line_items[0][price_data][recurring][interval]': billing_cycle === 'yearly' ? 'year' : 'month',
        'line_items[0][quantity]': '1',
        customer_email: profile.email || user.email || '',
        'metadata[organization_id]': org.id,
        'metadata[plan_id]': plan.id,
        'metadata[billing_cycle]': billing_cycle,
        success_url: `${appUrl}/assinatura?status=sucesso`,
        cancel_url: `${appUrl}/assinatura?status=cancelado`,
      });

      const resp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stripeKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          'Idempotency-Key': idempotencyKey,
        },
        body: formBody,
      });
      const session = await resp.json();
      if (!resp.ok) throw new Error(session.error?.message || 'Erro ao criar checkout Stripe');

      return new Response(JSON.stringify({ checkout_url: session.url, provider: 'stripe' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (provider === 'asaas' && Deno.env.get('ASAAS_API_KEY')) {
      const asaasKey = Deno.env.get('ASAAS_API_KEY')!;
      const asaasBase = Deno.env.get('ASAAS_SANDBOX') === 'true'
        ? 'https://sandbox.asaas.com/api/v3'
        : 'https://api.asaas.com/v3';

      if (samePlanActive) {
        const curResp = await fetch(`${asaasBase}/subscriptions/${encodeURIComponent(org.gateway_subscription_id)}`, {
          headers: { access_token: asaasKey },
        });
        const cur = await curResp.json().catch(() => ({}));
        const curStatus = cur.status || cur.data?.status;
        if (curResp.ok && curStatus === 'ACTIVE') {
          const payResp = await fetch(`${asaasBase}/payments?subscription=${encodeURIComponent(org.gateway_subscription_id)}`, {
            headers: { access_token: asaasKey },
          });
          const payData = await payResp.json().catch(() => ({}));
          const invoiceUrl = payData.data?.find((p: any) => p?.invoiceUrl)?.invoiceUrl || null;
          return new Response(JSON.stringify({ checkout_url: invoiceUrl, existing_subscription: true, subscription_id: org.gateway_subscription_id, provider: 'asaas' }), {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }

      let customerId = org.gateway_customer_id;
      if (!customerId) {
        const custResp = await fetch(`${asaasBase}/customers`, {
          method: 'POST',
          headers: { access_token: asaasKey, 'Content-Type': 'application/json', 'idempotency-key': `${idempotencyKey}-customer` },
          body: JSON.stringify({
            name: org.name,
            email: profile.email || user.email,
            cpfCnpj: (cpf_cnpj || org.document || '').replace(/\D/g, '') || undefined,
            externalReference: org.id,
          }),
        });
        const cust = await custResp.json();
        if (!custResp.ok) throw new Error(cust.errors?.[0]?.description || 'Erro ao criar cliente no Asaas');
        customerId = cust.id;
        const { error: custUpdErr } = await admin.from('organizations').update({ gateway_provider: 'asaas', gateway_customer_id: customerId }).eq('id', org.id);
        if (custUpdErr) throw custUpdErr;
      }

      const nextDue = new Date();
      nextDue.setDate(nextDue.getDate() + 1);
      const subResp = await fetch(`${asaasBase}/subscriptions`, {
        method: 'POST',
        headers: { access_token: asaasKey, 'Content-Type': 'application/json', 'idempotency-key': idempotencyKey },
        body: JSON.stringify({
          customer: customerId,
          billingType: 'UNDEFINED', // Permite PIX, Boleto ou Cartão no link Asaas
          value: Number((amountCents / 100).toFixed(2)),
          nextDueDate: nextDue.toISOString().split('T')[0],
          cycle: billing_cycle === 'yearly' ? 'YEARLY' : 'MONTHLY',
          description: `Assinatura Plano ${plan.name} - ${org.name}`,
          externalReference: `${org.id}|${plan.id}|${billing_cycle}`,
        }),
      });
      const sub = await subResp.json();
      if (!subResp.ok) throw new Error(sub.errors?.[0]?.description || 'Erro ao criar assinatura Asaas');

      // Buscar primeira cobrança para obter invoiceUrl
      const payResp = await fetch(`${asaasBase}/payments?subscription=${sub.id}`, {
        headers: { access_token: asaasKey },
      });
      const payData = await payResp.json();
      const invoiceUrl = payData.data?.[0]?.invoiceUrl;

      const { error: subUpdErr } = await admin.from('organizations').update({ gateway_subscription_id: sub.id }).eq('id', org.id);
      if (subUpdErr) throw subUpdErr;

      return new Response(JSON.stringify({ checkout_url: invoiceUrl, subscription_id: sub.id, provider: 'asaas' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(
      JSON.stringify({
        error: 'GATEWAY_NOT_CONFIGURED',
        message: 'Gateway de pagamento ainda não configurado nas variáveis do servidor (ASAAS_API_KEY ou STRIPE_SECRET_KEY).',
      }),
      { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message || 'Erro no checkout' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
