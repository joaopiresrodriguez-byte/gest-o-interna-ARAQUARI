import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const GROQ_API_KEY = Deno.env.get('GROQ_API_KEY') || '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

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

    const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: userErr } = await userClient.auth.getUser();
    if (userErr || !user) {
      return new Response(JSON.stringify({ error: 'Sessão inválida.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Buscar perfil, organização e plano do usuário
    const { data: profile } = await adminClient
      .from('profiles')
      .select('organization_id, status')
      .eq('id', user.id)
      .single();

    if (!profile || profile.status !== 'ativo') {
      return new Response(JSON.stringify({ error: 'Perfil inativo.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const orgId = profile.organization_id;

    const body = await req.json().catch(() => ({} as Record<string, unknown>));

    if (body.action === 'web_search') {
      const query = String(body.query || '').slice(0, 500).trim();
      if (!query) {
        return new Response(JSON.stringify({ error: 'Parâmetro query é obrigatório.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const googleKey = Deno.env.get('GOOGLE_SEARCH_API_KEY') || '';
      const searchEngineId = Deno.env.get('GOOGLE_SEARCH_ENGINE_ID') || '';
      if (!googleKey || !searchEngineId) {
        return new Response(
          JSON.stringify({ error: 'SEARCH_NOT_CONFIGURED', message: 'Busca web não configurada no servidor.' }),
          { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      const searchResp = await fetch(
        `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(googleKey)}&cx=${encodeURIComponent(searchEngineId)}&q=${encodeURIComponent(`site:cbm.sc.gov.br ${query}`)}`
      );
      const searchData = await searchResp.json().catch(() => ({}));
      if (!searchResp.ok) {
        return new Response(
          JSON.stringify({ error: searchData?.error?.message || 'Erro na busca web.' }),
          { status: searchResp.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      const results = (Array.isArray(searchData.items) ? searchData.items : []).slice(0, 5).map((item: { title?: string; snippet?: string; link?: string }) => ({
        title: item.title || '',
        snippet: item.snippet || '',
        url: item.link || '',
      }));
      await adminClient.from('ai_usage_logs').insert({
        organization_id: orgId,
        user_id: user.id,
        feature: 'web_search',
        tokens_estimate: 0,
      });
      return new Response(JSON.stringify({ results }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!GROQ_API_KEY) {
      return new Response(
        JSON.stringify({ error: 'GROQ_KEY_MISSING', message: 'GROQ_API_KEY não configurada no servidor.' }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    const { data: org } = await adminClient
      .from('organizations')
      .select('id, name, plan_tier, subscription_status, trial_ends_at, is_active, segment, integrations_config')
      .eq('id', orgId)
      .single();

    const { data: plan } = await adminClient
      .from('saas_plans')
      .select('limits, features')
      .eq('id', org?.plan_tier || 'starter')
      .single();

    const isLifetime = org?.subscription_status === 'lifetime' || orgId === '00000000-0000-0000-0000-000000000001';
    let aiLimit: number | null = null; // null = ilimitado (lifetime/matriz)

    if (!isLifetime) {
      if (!org?.is_active || org?.subscription_status === 'canceled') {
        return new Response(JSON.stringify({ error: 'SUBSCRIPTION_INACTIVE' }), {
          status: 402,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (org?.subscription_status === 'trialing' && org?.trial_ends_at && new Date(org.trial_ends_at) < new Date()) {
        return new Response(JSON.stringify({ error: 'TRIAL_EXPIRED' }), {
          status: 402,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const maxAi = Number(plan?.limits?.max_ai_monthly ?? 0);
      aiLimit = maxAi;
      if (maxAi === 0) {
        return new Response(JSON.stringify({ error: 'FEATURE_LOCKED', message: 'Recursos de IA disponíveis a partir do Plano Pro.' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (maxAi > 0) {
        const startOfMonth = new Date();
        startOfMonth.setDate(1);
        startOfMonth.setHours(0, 0, 0, 0);
        const { count } = await adminClient
          .from('ai_usage_logs')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', orgId)
          .gte('created_at', startOfMonth.toISOString());

        if ((count || 0) >= maxAi) {
          return new Response(JSON.stringify({ error: 'AI_QUOTA_EXCEEDED', message: `Limite mensal de ${maxAi} análises de IA atingido.` }), {
            status: 429,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }
    }

    const ALLOWED_MODELS = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'gemma2-9b-it'];
    const { feature = 'ssci_chat', messages: rawMessages = [], model: rawModel = 'llama-3.3-70b-versatile', temperature: rawTemperature = 0.2, max_tokens: rawMaxTokens = 2048 } = body;
    const temperature = typeof rawTemperature === 'number' && Number.isFinite(rawTemperature)
      ? Math.min(Math.max(rawTemperature, 0), 1)
      : 0.2;
    const model = ALLOWED_MODELS.includes(rawModel) ? rawModel : 'llama-3.3-70b-versatile';
    const max_tokens = Math.min(Math.max(Number(rawMaxTokens) || 1024, 64), 2048);
    const messages = Array.isArray(rawMessages) ? rawMessages.slice(-30) : [];

    const groqResp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${GROQ_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ model, messages, temperature, max_tokens }),
    });

    const groqData = await groqResp.json();
    if (!groqResp.ok) {
      return new Response(JSON.stringify({ error: groqData?.error?.message || 'Erro na API Groq' }), {
        status: groqResp.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const content = groqData.choices?.[0]?.message?.content || '';
    const tokensEstimate = groqData.usage?.total_tokens || Math.ceil(content.length / 4);

    // Registrar consumo de forma atômica: a RPC serializa por org+mês e só
    // grava o log se houver vaga no limite (o count prévio acima é só o
    // rejeite rápido; a garantia contra a corrida está aqui).
    const { data: consumed, error: quotaErr } = await adminClient.rpc('consumir_quota_ia', {
      p_organization_id: orgId,
      p_user_id: user.id,
      p_feature: feature,
      p_tokens_estimate: tokensEstimate,
      p_limite: aiLimit,
    });
    if (!quotaErr && consumed === false) {
      return new Response(JSON.stringify({ error: 'AI_QUOTA_EXCEEDED', message: `Limite mensal de ${aiLimit} análises de IA atingido.` }), {
        status: 429,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (quotaErr) {
      console.error('ai-gateway: falha ao registrar uso de IA (best-effort):', quotaErr.message);
    }

    return new Response(
      JSON.stringify({ content, model: groqData.model || model, usage: groqData.usage }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message || 'Erro interno no ai-gateway' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
