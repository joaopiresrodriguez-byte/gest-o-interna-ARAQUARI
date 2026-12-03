import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../services/supabase';
import { toast } from 'sonner';

interface OnboardingChecklistProps {
  fleetCount: number;
  personnelCount: number;
  missionsCount: number;
  onRefresh?: () => void;
}

export const OnboardingChecklist: React.FC<OnboardingChecklistProps> = ({
  fleetCount,
  personnelCount,
  missionsCount,
  onRefresh,
}) => {
  const { organization, tenantSettings, profile, refreshTenantSettings } = useAuth();
  const navigate = useNavigate();
  const [dismissing, setDismissing] = useState(false);

  // Nunca exibir para quem já concluiu (inclui PBM ARAQUARI) ou para não-gestores
  if (!profile?.is_manager || tenantSettings?.onboarding_completed) {
    return null;
  }

  const steps = [
    {
      id: 'brand',
      label: 'Personalizar logo e identidade da organização',
      done: Boolean(tenantSettings?.logo_url) || Boolean(tenantSettings?.onboarding_steps?.brand),
      action: () => navigate('/gestao'),
      actionLabel: 'Configurar',
    },
    {
      id: 'invite',
      label: 'Copiar link de convite para sua equipe',
      done: Boolean(tenantSettings?.onboarding_steps?.member),
      action: async () => {
        if (!organization?.slug) return;
        const inviteUrl = `${window.location.origin}/login?convite=${organization.slug}`;
        await navigator.clipboard.writeText(inviteUrl);
        toast.success('Link de convite copiado! Envie no WhatsApp da sua equipe.');
        await supabase
          .from('tenant_settings')
          .update({
            onboarding_steps: { ...(tenantSettings.onboarding_steps || {}), member: true },
          })
          .eq('organization_id', organization.id);
        refreshTenantSettings();
      },
      actionLabel: 'Copiar Link',
    },
    {
      id: 'fleet',
      label: 'Cadastrar 1ª viatura ou local operacional',
      done: fleetCount > 0,
      action: () => navigate('/logistica'),
      actionLabel: 'Ir para Logística',
    },
    {
      id: 'team',
      label: 'Cadastrar efetivo ou publicar 1ª missão/escala',
      done: personnelCount > 0 || missionsCount > 0,
      action: () => navigate('/pessoal'),
      actionLabel: 'Ir para Pessoal',
    },
  ];

  const completedCount = steps.filter(s => s.done).length;
  const progress = Math.round((completedCount / steps.length) * 100);

  const handleCompleteOnboarding = async () => {
    if (!organization?.id) return;
    setDismissing(true);
    try {
      await supabase
        .from('tenant_settings')
        .update({ onboarding_completed: true })
        .eq('organization_id', organization.id);
      await refreshTenantSettings();
      onRefresh?.();
    } finally {
      setDismissing(false);
    }
  };

  return (
    <section className="bg-white rounded-2xl border border-primary/20 shadow-xs p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary-tint text-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined">rocket_launch</span>
          </div>
          <div>
            <h2 className="text-sm font-black text-stone-900 uppercase tracking-wide">
              Primeiros Passos da Sua Organização ({completedCount}/{steps.length})
            </h2>
            <p className="text-xs text-stone-500">
              Complete as etapas abaixo para colocar toda a equipe em operação em menos de 3 minutos.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCompleteOnboarding}
          disabled={dismissing}
          className="text-xs font-bold text-stone-400 hover:text-stone-700 self-start sm:self-center"
        >
          {completedCount === steps.length ? 'Concluir Guia ✓' : 'Ocultar guia'}
        </button>
      </div>

      <div className="w-full h-2 bg-stone-100 rounded-full overflow-hidden">
        <div
          className="h-full bg-primary transition-all duration-500 rounded-full"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {steps.map(step => (
          <div
            key={step.id}
            className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-xs ${
              step.done
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                : 'bg-stone-50 border-stone-200 text-stone-800'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`material-symbols-outlined text-[18px] shrink-0 ${
                  step.done ? 'text-emerald-600' : 'text-stone-400'
                }`}
              >
                {step.done ? 'check_circle' : 'radio_button_unchecked'}
              </span>
              <span className={`truncate ${step.done ? 'line-through opacity-75 font-medium' : 'font-bold'}`}>
                {step.label}
              </span>
            </div>

            {!step.done && (
              <button
                type="button"
                onClick={step.action}
                className="px-2.5 py-1 bg-primary text-on-primary text-[10px] font-black rounded-lg shrink-0 hover:brightness-110 transition-all active:scale-95"
              >
                {step.actionLabel}
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
};
