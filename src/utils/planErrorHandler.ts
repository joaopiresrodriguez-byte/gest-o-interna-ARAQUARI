import { toast } from 'sonner';

export type SaasErrorCode = 'PLAN_LIMIT_REACHED' | 'SUBSCRIPTION_INACTIVE' | 'FEATURE_LOCKED';

/**
 * Intercepta erros padronizados de paywall/limite do Supabase e Edge Functions,
 * exibindo feedback claro ao operador.
 */
export function handleSaasError(error: any, fallbackMessage = 'Erro ao processar solicitação.'): boolean {
  const msg = String(error?.message || error?.error || error || '');

  if (msg.includes('PLAN_LIMIT_REACHED')) {
    toast.error('Limite do seu plano atual atingido. Acesse Assinatura & Plano para fazer upgrade.');
    return true;
  }
  if (msg.includes('SUBSCRIPTION_INACTIVE')) {
    toast.error('Sua assinatura está inativa ou expirada. Regularize em Assinatura & Plano.');
    return true;
  }
  if (msg.includes('FEATURE_LOCKED')) {
    toast.error('Recurso exclusivo de planos superiores. Faça upgrade em Assinatura & Plano.');
    return true;
  }

  toast.error(fallbackMessage);
  return false;
}
