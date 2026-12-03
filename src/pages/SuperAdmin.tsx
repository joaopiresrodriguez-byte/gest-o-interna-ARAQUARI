import React, { useEffect, useState } from 'react';
import { supabase } from '../services/supabase';
import { toast } from 'sonner';

interface AdminOrgRow {
  id: string;
  name: string;
  slug: string;
  plan_tier: 'starter' | 'pro' | 'enterprise';
  subscription_status: string;
  trial_ends_at: string | null;
  is_active: boolean;
  segment: string;
  created_at: string;
  users_count: number;
  personnel_count: number;
  fleet_count: number;
  ai_month_count: number;
}

const PLAN_PRICES: Record<string, number> = {
  starter: 197,
  pro: 497,
  enterprise: 1290,
};

const SuperAdmin: React.FC = () => {
  const [orgs, setOrgs] = useState<AdminOrgRow[]>([]);
  const [totalAi, setTotalAi] = useState(0);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('get_super_admin_overview');
      if (error) throw error;
      setOrgs(data?.organizations || []);
      setTotalAi(data?.total_ai_month || 0);
    } catch (err: any) {
      toast.error('Erro ao carregar painel Super Admin: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleUpdateOrg = async (
    org: AdminOrgRow,
    changes: Partial<{ plan_tier: string; subscription_status: string; is_active: boolean }>
  ) => {
    setSavingId(org.id);
    try {
      const { error } = await supabase.rpc('super_admin_update_org', {
        p_org_id: org.id,
        p_plan_tier: changes.plan_tier ?? org.plan_tier,
        p_subscription_status: changes.subscription_status ?? org.subscription_status,
        p_is_active: changes.is_active ?? org.is_active,
      });
      if (error) throw error;
      toast.success(`Organização "${org.name}" atualizada!`);
      loadOverview();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSavingId(null);
    }
  };

  const mrrEstimado = orgs
    .filter(o => o.is_active && o.subscription_status === 'active')
    .reduce((acc, o) => acc + (PLAN_PRICES[o.plan_tier] || 0), 0);

  const emTrial = orgs.filter(o => o.subscription_status === 'trialing').length;

  return (
    <div className="flex-1 h-full overflow-y-auto bg-slate-50/70 p-4 md:p-8 font-display">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full bg-purple-100 text-purple-800">
              Super Admin Console
            </span>
            <h1 className="text-2xl font-black text-stone-900 mt-1">Governança Multi-Tenant & Receita (MRR)</h1>
            <p className="text-xs text-stone-500">Visão consolidada de todas as organizações, planos, consumo de IA e status.</p>
          </div>
          <button
            type="button"
            onClick={loadOverview}
            className="px-4 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold text-stone-700 hover:bg-stone-50 self-start"
          >
            Atualizar Métricas
          </button>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="saas-card p-5">
            <span className="text-[10px] font-black uppercase text-stone-400">MRR Ativo Estimado</span>
            <p className="text-2xl font-black text-emerald-700 mt-1">
              {mrrEstimado.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })}
            </p>
          </div>
          <div className="saas-card p-5">
            <span className="text-[10px] font-black uppercase text-stone-400">Total de Organizações</span>
            <p className="text-2xl font-black text-stone-900 mt-1">{orgs.length}</p>
          </div>
          <div className="saas-card p-5">
            <span className="text-[10px] font-black uppercase text-stone-400">Em Trial (Conversão)</span>
            <p className="text-2xl font-black text-amber-600 mt-1">{emTrial}</p>
          </div>
          <div className="saas-card p-5">
            <span className="text-[10px] font-black uppercase text-stone-400">Chamadas IA (Mês Global)</span>
            <p className="text-2xl font-black text-primary mt-1">{totalAi}</p>
          </div>
        </div>

        {/* Tabela de Organizações */}
        <div className="saas-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-stone-50 border-b border-stone-200 text-[10px] font-black uppercase text-stone-500">
                <tr>
                  <th className="p-3.5">Organização / Slug</th>
                  <th className="p-3.5">Segmento</th>
                  <th className="p-3.5">Plano</th>
                  <th className="p-3.5">Status Assinatura</th>
                  <th className="p-3.5">Uso (Logins / Efetivo / Vtrs / IA)</th>
                  <th className="p-3.5 text-center">Ativa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-stone-400">Carregando organizações...</td>
                  </tr>
                ) : (
                  orgs.map((org) => (
                    <tr key={org.id} className="hover:bg-stone-50/70">
                      <td className="p-3.5">
                        <p className="font-black text-stone-900">{org.name}</p>
                        <p className="text-[10px] text-stone-400 font-mono">{org.slug}</p>
                      </td>
                      <td className="p-3.5 uppercase font-bold text-stone-600">{org.segment || 'bombeiros'}</td>
                      <td className="p-3.5">
                        <select
                          disabled={savingId === org.id}
                          value={org.plan_tier}
                          onChange={(e) => handleUpdateOrg(org, { plan_tier: e.target.value })}
                          className="px-2.5 py-1.5 rounded-lg border border-stone-200 font-bold text-xs bg-white"
                        >
                          <option value="starter">Starter</option>
                          <option value="pro">Pro</option>
                          <option value="enterprise">Enterprise</option>
                        </select>
                      </td>
                      <td className="p-3.5">
                        <select
                          disabled={savingId === org.id}
                          value={org.subscription_status}
                          onChange={(e) => handleUpdateOrg(org, { subscription_status: e.target.value })}
                          className="px-2.5 py-1.5 rounded-lg border border-stone-200 font-bold text-xs bg-white"
                        >
                          <option value="trialing">Trial</option>
                          <option value="active">Ativa (Paga)</option>
                          <option value="past_due">Inadimplente</option>
                          <option value="canceled">Cancelada</option>
                          <option value="lifetime">Vitalícia (Matriz)</option>
                        </select>
                      </td>
                      <td className="p-3.5 font-mono text-[11px] text-stone-700">
                        {org.users_count}u • {org.personnel_count}ef • {org.fleet_count}vtr • {org.ai_month_count}ia
                      </td>
                      <td className="p-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={org.is_active}
                          disabled={savingId === org.id || org.id === '00000000-0000-0000-0000-000000000001'}
                          onChange={(e) => handleUpdateOrg(org, { is_active: e.target.checked })}
                          className="rounded text-primary focus:ring-primary cursor-pointer"
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SuperAdmin;
