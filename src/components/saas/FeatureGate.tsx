import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth, SaasFeatureKey } from '../../context/AuthContext';

interface FeatureGateProps {
  feature: SaasFeatureKey;
  title?: string;
  description?: string;
  requiredPlan?: 'Pro' | 'Enterprise';
  children: React.ReactNode;
  blurPreview?: boolean;
}

export const FeatureGate: React.FC<FeatureGateProps> = ({
  feature,
  title = 'Recurso Exclusivo',
  description = 'Desbloqueie este recurso para automatizar sua operação e ganhar escala.',
  requiredPlan = 'Pro',
  children,
  blurPreview = true,
}) => {
  const { canUseFeature } = useAuth();
  const navigate = useNavigate();

  if (canUseFeature(feature)) {
    return <>{children}</>;
  }

  return (
    <div className="relative rounded-2xl overflow-hidden border border-black/[0.08] bg-white">
      {blurPreview && (
        <div className="pointer-events-none select-none opacity-35 blur-[4px] max-h-[380px] overflow-hidden">
          {children}
        </div>
      )}

      <div
        className={`${
          blurPreview ? 'absolute inset-0 bg-white/80 backdrop-blur-xs' : 'p-10'
        } flex flex-col items-center justify-center text-center p-6 z-10`}
      >
        <div className="w-14 h-14 rounded-2xl bg-primary-tint text-primary flex items-center justify-center mb-4 border border-primary/20 shadow-xs">
          <span className="material-symbols-outlined text-3xl">workspace_premium</span>
        </div>

        <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200 mb-2">
          Disponível no Plano {requiredPlan}
        </span>

        <h3 className="text-lg font-black text-stone-900 max-w-md">{title}</h3>
        <p className="text-xs sm:text-sm text-stone-600 mt-1.5 max-w-md leading-relaxed">{description}</p>

        <button
          type="button"
          onClick={() => navigate('/assinatura')}
          className="mt-5 px-6 py-3 bg-primary text-on-primary text-xs sm:text-sm font-black rounded-xl shadow-md hover:brightness-110 transition-all active:scale-[0.98] flex items-center gap-2"
        >
          <span className="material-symbols-outlined text-base">bolt</span>
          Fazer Upgrade para {requiredPlan}
        </button>
      </div>
    </div>
  );
};
