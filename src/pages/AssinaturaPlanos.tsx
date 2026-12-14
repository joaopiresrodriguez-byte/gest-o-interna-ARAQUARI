import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { SigoraLogo } from '../components/SigoraLogo';
import { supabase } from '../services/supabase';
import { SaasPlan } from '../services/types';
import { toast } from 'sonner';

const PLAN_FEATURES_MAP: Record<string, string[]> = {
  starter: [
    'Até 20 membros no efetivo',
    'Até 3 gestores / operadores logados',
    'Até 3 viaturas / locais ativos',
    'Painel de Avisos, Missões e Escala Básica',
    'Conferência diária pelo celular',
  ],
  pro: [
    'Até 80 membros no efetivo',
    'Até 25 gestores / operadores logados',
    'Até 15 viaturas / locais ativos',
    'White-Label Total (cores, logo e remoção de marca)',
    'QR Codes Públicos de viaturas & Link Público de Escala',
    'Portal do Colaborador por Link Mágico',
    '30 análises de IA/mês (SSCI & Press Release B5) + PDF Executivo',
  ],
  enterprise: [
    'Efetivo, usuários e viaturas ilimitados',
    'Domínio Personalizado (ex: portal.suaempresa.com.br)',
    'Motor Algorítmico de Escala de Voluntários / BC',
    'WhatsApp Automático Dedicado & Google Sheets/Calendar',
    '250 análises de IA/mês + Suporte Prioritário',
  ],
};

const AssinaturaPlanos: React.FC = () => {
  const { organization, plan, aiUsageCount, daysLeftInTrial, refreshOrganization } = useAuth();
  const [plans, setPlans] = useState<SaasPlan[]>([]);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('yearly');
  const [usage, setUsage] = useState({ personnel: 0, fleet: 0, users: 0 });
  const [loadingCheckout, setLoadingCheckout] = useState<string | null>(null);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('preco');
  const [processingCancel, setProcessingCancel] = useState(false);

  useEffect(() => {
    const load = async () => {
      const { data: plansData } = await supabase
        .from('saas_plans')
        .select('*')
        .order('sort_order', { ascending: true });
      if (plansData) setPlans(plansData as SaasPlan[]);

      if (organization?.id) {
        const [pRes, fRes, uRes] = await Promise.all([
          supabase.from('personnel').select('id', { count: 'exact', head: true }).eq('organization_id', organization.id).eq('status', 'Ativo'),
          supabase.from('fleet').select('id', { count: 'exact', head: true }).eq('organization_id', organization.id).eq('type', 'Viatura'),
          supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('organization_id', organization.id).eq('status', 'ativo'),
        ]);
        setUsage({
          personnel: pRes.count || 0,
          fleet: fRes.count || 0,
          users: uRes.count || 0,
        });
      }
    };
    load();
  }, [organization?.id]);

  const isLifetime = organization?.subscription_status === 'lifetime';

  const handleSubscribe = async (planId: 'starter' | 'pro' | 'enterprise') => {
    setLoadingCheckout(planId);
    try {
      const { data, error } = await supabase.functions.invoke('billing-checkout', {
        body: { plan_id: planId, billing_cycle: billingCycle },
      });
      if (error || data?.error) {
        throw new Error(data?.message || error?.message || 'Checkout indisponível no momento.');
      }
      if (data?.checkout_url) {
        window.location.href = data.checkout_url;
        return;
      }
      if (data?.existing_subscription) {
        toast.info('Você já tem uma assinatura ativa deste plano. Nenhuma cobrança nova foi criada.');
        await refreshOrganization();
        return;
      }
      toast.success('Solicitação de assinatura enviada!');
      await refreshOrganization();
    } catch (err: any) {
      toast.info(
        err.message?.includes('GATEWAY_NOT_CONFIGURED')
          ? 'Checkout automático em configuração. Entre em contato com o suporte comercial para ativar imediatamente via PIX/Boleto.'
          : err.message
      );
    } finally {
      setLoadingCheckout(null);
    }
  };

  const formatMoney = (cents: number) =>
    (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

  const renderMeter = (label: string, current: number, max: number) => {
    const unlimited = max < 0 || isLifetime;
    const pct = unlimited ? 15 : Math.min(100, Math.round((current / Math.max(1, max)) * 100));
    const danger = !unlimited && pct >= 85;
    return (
      <div className="bg-white rounded-2xl border border-black/[0.06] p-4 shadow-2xs">
        <div className="flex justify-between items-center text-xs mb-2">
          <span className="font-bold text-stone-600 uppercase">{label}</span>
          <span className={`font-black ${danger ? 'text-amber-600' : 'text-stone-900'}`}>
            {current} / {unlimited ? 'Ilimitado' : max}
          </span>
        </div>
        <div className="w-full h-2 bg-stone-100 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${danger ? 'bg-amber-500' : 'bg-primary'}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-50/70 p-4 md:p-8 space-y-6 font-display">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Cabeçalho */}
        <div
          className="text-white rounded-2xl p-6 md:p-8 shadow-lg border border-[#C59B38]/30 flex flex-col md:flex-row md:items-center justify-between gap-4"
          style={{ background: 'linear-gradient(135deg, #131B4D 0%, #0D133A 100%)' }}
        >
          <div className="flex items-start gap-4">
            <div className="hidden sm:flex p-2.5 rounded-2xl bg-[#080B1A]/60 border border-[#C59B38]/30 shrink-0">
              <SigoraLogo size={44} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <SigoraLogo size={18} className="sm:hidden shrink-0" />
                <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full bg-[#C59B38]/15 text-[#E5B84B] border border-[#C59B38]/30">
                  SIGORA • Assinatura & Limites da Organização
                </span>
              </div>
              <h1 className="text-2xl md:text-3xl font-black mt-2">{organization?.name}</h1>
              <p className="text-xs sm:text-sm text-white/75 mt-1">
                Plano Atual:{' '}
                <strong className="uppercase text-[#E5B84B]">{plan?.name || organization?.plan_tier}</strong>
                {isLifetime && ' • Conta Matriz Vitalícia (Isenta de Cobrança)'}
                {!isLifetime && daysLeftInTrial !== null && ` • Período de Teste (${daysLeftInTrial} dias restantes)`}
              </p>
            </div>
          </div>

          {!isLifetime && (
            <div className="bg-white/10 p-1.5 rounded-xl flex items-center gap-1 self-start">
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`px-4 py-2 rounded-lg text-xs font-black transition-all ${
                  billingCycle === 'monthly' ? 'bg-white text-stone-900 shadow-xs' : 'text-white/80 hover:text-white'
                }`}
              >
                Mensal
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('yearly')}
                className={`px-4 py-2 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 ${
                  billingCycle === 'yearly' ? 'bg-white text-stone-900 shadow-xs' : 'text-white/80 hover:text-white'
                }`}
              >
                Anual
                <span className="px-1.5 py-0.5 rounded bg-emerald-500 text-white text-[9px]">-17%</span>
              </button>
            </div>
          )}
        </div>

        {/* Medidores de Consumo */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {renderMeter('Efetivo Ativo', usage.personnel, plan?.limits?.max_personnel ?? -1)}
          {renderMeter('Viaturas / Locais', usage.fleet, plan?.limits?.max_fleet ?? -1)}
          {renderMeter('Logins / Usuários', usage.users, plan?.limits?.max_users ?? -1)}
          {renderMeter('Análises IA (Mês)', aiUsageCount, plan?.limits?.max_ai_monthly ?? 0)}
        </div>

        {/* Grade de Planos */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {plans.map((p) => {
            const isCurrent = organization?.plan_tier === p.id;
            const monthlyEquivalent =
              billingCycle === 'yearly' ? Math.round(p.price_yearly_cents / 12) : p.price_monthly_cents;
            const isPopular = p.id === 'pro';

            return (
              <div
                key={p.id}
                className={`saas-card p-6 flex flex-col justify-between relative ${
                  isPopular ? 'ring-2 ring-primary shadow-xl' : ''
                }`}
              >
                {isPopular && (
                  <span className="absolute -top-3 right-6 px-3 py-1 bg-primary text-on-primary text-[10px] font-black uppercase tracking-wider rounded-full shadow-md">
                    Mais Escolhido
                  </span>
                )}

                <div>
                  <h2 className="text-xl font-black text-stone-900">{p.name}</h2>
                  <p className="text-xs text-stone-500 mt-1 min-h-[32px]">{p.description}</p>

                  <div className="my-5 pb-5 border-b border-stone-100">
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-black text-stone-900">{formatMoney(monthlyEquivalent)}</span>
                      <span className="text-xs font-bold text-stone-400">/mês</span>
                    </div>
                    {billingCycle === 'yearly' && (
                      <p className="text-[11px] font-bold text-emerald-700 mt-1">
                        Cobrado anualmente ({formatMoney(p.price_yearly_cents)}/ano — 2 meses grátis)
                      </p>
                    )}
                  </div>

                  <ul className="space-y-2.5 text-xs text-stone-700 mb-6">
                    {(PLAN_FEATURES_MAP[p.id] || []).map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <span className="material-symbols-outlined text-base text-emerald-600 shrink-0">check_circle</span>
                        <span className="font-medium">{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {isLifetime ? (
                  <div className="w-full py-3 rounded-xl bg-stone-100 text-stone-600 font-black text-xs text-center">
                    {isCurrent ? 'Plano Vitalício Ativo ✓' : 'Incluído na Conta Matriz'}
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={loadingCheckout !== null}
                    onClick={() => handleSubscribe(p.id)}
                    className={`w-full py-3 rounded-xl text-xs font-black transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer ${
                      isPopular
                        ? 'bg-[#131B4D] text-[#E5B84B] shadow-md hover:bg-[#0D133A]'
                        : 'bg-stone-900 text-white hover:bg-stone-800'
                    }`}
                  >
                    {loadingCheckout === p.id ? 'Gerando checkout...' : isCurrent ? 'Renovar / Alterar Ciclo' : `Assinar ${p.name}`}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {!isLifetime && (
          <div className="bg-white rounded-2xl border border-stone-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-black text-stone-800">Gerenciar Assinatura</h3>
              <p className="text-xs text-stone-500">Precisa pausar a operação, reduzir para o plano Starter ou cancelar?</p>
            </div>
            <button
              type="button"
              onClick={() => setShowCancelModal(true)}
              className="px-4 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-600 hover:bg-stone-50 transition-colors self-start sm:self-auto"
            >
              Opções de Cancelamento / Pausa
            </button>
          </div>
        )}

        {showCancelModal && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4" onClick={() => setShowCancelModal(false)}>
            <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-stone-200" onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-black text-stone-900">Antes de cancelar...</h3>
                <button type="button" onClick={() => setShowCancelModal(false)} className="text-stone-400 hover:text-stone-700 font-bold text-lg">×</button>
              </div>
              <p className="text-xs text-stone-600">
                Você pode manter seus dados e histórico intactos fazendo downgrade para o <strong>Starter</strong> ou pausando por 30 dias.
              </p>
              <div>
                <label className="text-[10px] font-black uppercase text-stone-500 block mb-1">Motivo principal</label>
                <select
                  value={cancelReason}
                  onChange={e => setCancelReason(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-stone-200 text-xs font-bold bg-stone-50"
                >
                  <option value="preco">Valor da mensalidade acima do orçamento</option>
                  <option value="uso">Baixo uso da equipe no momento</option>
                  <option value="recursos">Faltou algum recurso específico</option>
                  <option value="outro">Outro motivo</option>
                </select>
              </div>
              <div className="space-y-2 pt-2">
                <button
                  type="button"
                  disabled={processingCancel}
                  onClick={async () => {
                    setShowCancelModal(false);
                    await handleSubscribe('starter');
                  }}
                  className="w-full py-2.5 rounded-xl bg-primary text-on-primary text-xs font-black hover:brightness-110 transition-all"
                >
                  Fazer Downgrade para Starter (Economizar)
                </button>
                <button
                  type="button"
                  disabled={processingCancel || !organization?.id}
                  onClick={async () => {
                    if (!organization?.id) return;
                    setProcessingCancel(true);
                    try {
                      await supabase.from('organizations').update({ subscription_status: 'canceled' }).eq('id', organization.id);
                      toast.success('Solicitação registrada. Seus dados permanecem preservados.');
                      await refreshOrganization();
                      setShowCancelModal(false);
                    } catch {
                      toast.error('Não foi possível registrar o cancelamento.');
                    } finally {
                      setProcessingCancel(false);
                    }
                  }}
                  className="w-full py-2.5 rounded-xl border border-red-200 text-red-600 text-xs font-bold hover:bg-red-50 transition-all"
                >
                  {processingCancel ? 'Processando...' : 'Confirmar Cancelamento'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AssinaturaPlanos;
