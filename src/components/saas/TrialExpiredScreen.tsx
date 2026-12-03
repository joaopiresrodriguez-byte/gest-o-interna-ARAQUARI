import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNavigate } from 'react-router-dom';

export const TrialExpiredScreen: React.FC = () => {
  const { organization, profile, signOut } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen w-full bg-brand-dark flex items-center justify-center p-4">
      <div className="max-w-lg w-full bg-white rounded-2xl shadow-2xl p-8 text-center space-y-5">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
          <span className="material-symbols-outlined text-4xl">credit_card_off</span>
        </div>

        <div className="space-y-2">
          <span className="text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full bg-amber-100 text-amber-800">
            {organization?.subscription_status === 'trialing' ? 'Período de Teste Encerrado' : 'Assinatura Suspensa'}
          </span>
          <h1 className="text-2xl font-black text-stone-900">
            Sua operação está aguardando renovação
          </h1>
          <p className="text-sm text-stone-600 leading-relaxed">
            Todos os seus dados da organização <strong>{organization?.name}</strong> estão 100% preservados e seguros.
            {profile?.is_manager
              ? ' Escolha um plano para liberar o acesso imediato de toda a sua equipe.'
              : ' Solicite ao gestor da sua unidade a ativação da assinatura.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-2 justify-center">
          {profile?.is_manager && (
            <button
              type="button"
              onClick={() => navigate('/assinatura')}
              className="px-6 py-3 bg-primary text-on-primary font-black text-sm rounded-xl shadow-md hover:brightness-110 transition-all active:scale-[0.98] flex items-center justify-center gap-2"
            >
              <span className="material-symbols-outlined text-lg">workspace_premium</span>
              Ver Planos & Reativar Agora
            </button>
          )}
          <button
            type="button"
            onClick={signOut}
            className="px-6 py-3 border border-stone-300 text-stone-700 font-bold text-sm rounded-xl hover:bg-stone-50 transition-colors"
          >
            Sair da Conta
          </button>
        </div>
      </div>
    </div>
  );
};
