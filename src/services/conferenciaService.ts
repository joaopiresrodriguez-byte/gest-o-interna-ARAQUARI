import { supabase } from './supabase';
import * as Sentry from '@sentry/react';

// Definição dos status disponíveis:
export const STATUS_CONFERENCIA = {
  ok: {
    label: 'Tem / Ok',
    icone: '✅',
    cor: '#166534',
    fundo: '#dcfce7',
  },
  avariado: {
    label: 'Avariado',
    icone: '⚠️',
    cor: '#92400e',
    fundo: '#fef3c7',
  },
  nao_encontrado: {
    label: 'Não Tem',
    icone: '❌',
    cor: '#991b1b',
    fundo: '#fee2e2',
  },
} as const;

export type StatusConferencia = keyof typeof STATUS_CONFERENCIA;

// Cache em localStorage escopado por dia + organização + usuário (evita vazamento entre guarnições/tenants no mesmo aparelho)
let cachedStorageKey: string | null = null;

async function resolveStorageKey(): Promise<string> {
  if (cachedStorageKey) return cachedStorageKey;
  const hoje = new Date().toISOString().split('T')[0];
  let orgId = 'sem-org';
  let userId = 'anon';
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (user?.id) {
      userId = user.id;
      const { data: profile } = await supabase
        .from('profiles')
        .select('organization_id')
        .eq('id', user.id)
        .maybeSingle();
      if (profile?.organization_id) orgId = profile.organization_id;
    }
  } catch { /* fallback p/ chave anon */ }
  cachedStorageKey = `conferencia_diaria_${hoje}_${orgId}_${userId}`;
  return cachedStorageKey;
}

async function getLocalConferencias(): Promise<Record<string, any>> {
  try {
    const raw = localStorage.getItem(await resolveStorageKey());
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

async function setLocalConferenciaItem(itemId: string, itemConf: any) {
  try {
    const mapa = await getLocalConferencias();
    mapa[itemId] = itemConf;
    localStorage.setItem(await resolveStorageKey(), JSON.stringify(mapa));
  } catch (e) {
    console.error('Erro ao salvar localmente:', e);
  }
}

// Buscar conferência do dia atual (incluindo pendências ativas não resolvidas):
export async function buscarConferenciaDia(): Promise<Record<string, any>> {
  const localMap = await getLocalConferencias();
  const hoje = new Date().toISOString().split('T')[0];

  try {
    const mapa: Record<string, any> = { ...localMap };

    // 1. Carregar todas as pendências em aberto (resolvido = false) de historico_conferencias_b4
    const { data: pendenciasData } = await supabase
      .from('historico_conferencias_b4')
      .select('*')
      .eq('resolvido', false);

    if (pendenciasData && pendenciasData.length > 0) {
      for (const pend of pendenciasData) {
        if (pend.item_id) {
          mapa[pend.item_id] = {
            id: pend.item_id,
            status: pend.status_conferencia || 'avariado',
            observacao: pend.observacao || '',
            observacao_ocorrencia: pend.observacao || '',
            conferido_por_nome: pend.conferido_por_nome || 'Militar',
            conferido_em: pend.conferido_em || pend.created_at,
            data_conferencia: pend.data_conferencia,
            origem_pendencia: true,
          };
        }
      }
    }

    // 2. Buscar registros específicos da conferência do dia atual em conferencia_itens
    const { data: dbData, error: dbError } = await supabase
      .from('conferencia_itens')
      .select('*')
      .eq('data_conferencia', hoje);

    if (!dbError && dbData && dbData.length > 0) {
      for (const item of dbData) {
        const chave = item.fleet_item_id || item.equipamento_id || item.material_id || item.viatura_id;
        if (chave) mapa[chave] = item;
      }
      return mapa;
    }

    // 3. Fallback: carregar dos dados persistidos da tabela fleet se conferencia_itens não retornar itens do dia
    const { data: fleetData, error: fleetError } = await supabase
      .from('fleet')
      .select('id, details');

    if (!fleetError && fleetData) {
      for (const f of fleetData) {
        if (f.details) {
          try {
            const parsed = typeof f.details === 'string' ? JSON.parse(f.details) : f.details;
            if (parsed && parsed.conferencia_data === hoje && parsed.conferencia_status) {
              mapa[f.id] = {
                id: f.id,
                status: parsed.conferencia_status,
                observacao: parsed.conferencia_observacao || '',
                conferido_por_nome: parsed.conferido_por_nome || 'Militar',
                conferido_em: parsed.conferido_em || new Date().toISOString(),
              };
            }
          } catch {
            // Ignora
          }
        }
      }
    }

    return mapa;
  } catch (e) {
    console.error('Erro ao buscar conferência do dia com pendências:', e);
    return localMap;
  }
}

// Salvar conferência do dia de forma ATÔMICA no servidor (F6-06):
// a RPC registrar_conferencia_atomica grava conferencia_itens + histórico B4 +
// baixa de estoque/baixa patrimonial/compras na mesma transação — ou tudo, ou nada.
// O cache local continua sendo gravado primeiro (rascunho offline do dia) e o
// chamador recebe `false` quando o servidor falha ("salvo apenas localmente").
export async function salvarConferencia(
  dados: {
    equipamento_id?: string;
    material_id?: string;
    viatura_id?: string;
    fleet_item_id?: string;
    status: StatusConferencia;
    observacao?: string;
    tipo_ocorrencia?: 'avariado' | 'falta' | string;
    sub_tipo_avaria?: 'devera_consertar' | 'sem_conserto_baixar' | string;
    quantidade_falta?: number;
    reposto_reserva?: boolean;
    observacao_ocorrencia?: string;
    item_nome?: string;
    viatura_nome?: string;
    compartimento_nome?: string;
    local_nome?: string;
    evidencia_foto_url?: string;
  }
) {
  const rawId = dados.fleet_item_id || dados.viatura_id || dados.equipamento_id || dados.material_id;
  if (!rawId) return false;
  const itemId = String(rawId);

  const { data: { user } } = await supabase.auth.getUser();
  const nomeUsuario = user?.email?.split('@')[0] || 'Militar';

  const hoje = new Date().toISOString().split('T')[0];
  const agora = new Date().toISOString();

  const itemConf = {
    id: itemId,
    status: dados.status,
    observacao: dados.observacao || '',
    tipo_ocorrencia: dados.tipo_ocorrencia || null,
    sub_tipo_avaria: dados.sub_tipo_avaria || null,
    quantidade_falta: dados.quantidade_falta || null,
    reposto_reserva: dados.reposto_reserva || false,
    observacao_ocorrencia: dados.observacao_ocorrencia || null,
    conferido_por_nome: nomeUsuario,
    conferido_em: agora,
    data_conferencia: hoje,
  };

  // 1. Rascunho local do dia (mesmo comportamento offline de antes)
  await setLocalConferenciaItem(itemId, itemConf);

  // 2. Gravação remota atômica
  const { error } = await supabase.rpc('registrar_conferencia_atomica', {
    p_dados: {
      item_id: itemId,
      equipamento_id: dados.equipamento_id || null,
      material_id: dados.material_id || null,
      viatura_id: dados.viatura_id || null,
      status: dados.status,
      observacao: dados.observacao || null,
      tipo_ocorrencia: dados.tipo_ocorrencia || null,
      sub_tipo_avaria: dados.sub_tipo_avaria || null,
      quantidade_falta: dados.quantidade_falta ?? null,
      reposto_reserva: !!dados.reposto_reserva,
      observacao_ocorrencia: dados.observacao_ocorrencia || null,
      item_nome: dados.item_nome || null,
      viatura_nome: dados.viatura_nome || null,
      compartimento_nome: dados.compartimento_nome || null,
      local_nome: dados.local_nome || null,
      evidencia_foto_url: dados.evidencia_foto_url || null,
    },
  });

  if (error) {
    console.error('Erro na gravação remota da conferência:', error);
    Sentry.captureException(new Error('registrar_conferencia_atomica falhou'), {
      tags: { acao: 'conferencia_diaria' },
      extra: { codigo: (error as { code?: string }).code || 'sem_codigo' },
    });
    return false;
  }
  return true;
}

export const NUMERO_CHEFE_SOCORRO = '554788911948';

export function formatarMensagemWhatsAppConferencia(dados: {
  dataConferencia: string;
  conferidoPor: string;
  horario: string;
  totalConferidos: number;
  totalOk: number;
  totalOcorrencias: number;
  ocorrencias: Array<{ item_nome: string; observacao: string; viatura_nome?: string; compartimento_nome?: string }>;
}): string {
  const dataFmt = new Date(dados.dataConferencia + 'T00:00:00').toLocaleDateString('pt-BR');
  
  let msg = `✅ *CONFERÊNCIA DIÁRIA — ${dataFmt}*\n\n`;
  msg += `*Realizada por:* ${dados.conferidoPor}\n`;
  msg += `*Horário:* ${dados.horario}\n\n`;
  msg += `━━━━━━━━━━━━━━━━━━━\n`;
  msg += `📋 *ITENS CONFERIDOS:* ${dados.totalConferidos}\n`;
  msg += `✅ *Itens OK:* ${dados.totalOk}\n`;
  msg += `⚠️ *Ocorrências:* ${dados.totalOcorrencias}\n`;
  msg += `━━━━━━━━━━━━━━━━━━━\n\n`;

  if (dados.ocorrencias.length > 0) {
    msg += `⚠️ *OCORRÊNCIAS ENCONTRADAS:*\n\n`;
    dados.ocorrencias.forEach(item => {
      const contexto = item.viatura_nome ? ` (${item.viatura_nome}${item.compartimento_nome ? ` - ${item.compartimento_nome}` : ''})` : '';
      msg += `• *${item.item_nome}*${contexto}: ${item.observacao}\n`;
    });
    msg += `\n━━━━━━━━━━━━━━━━━━━`;
  } else {
    msg += `Todos os itens foram conferidos e estão em conformidade.\n`;
    msg += `━━━━━━━━━━━━━━━━━━━`;
  }

  return msg;
}

export function enviarConferenciaWhatsApp(mensagem: string, targetPhone?: string | null): boolean {
  try {
    const rawNumber = targetPhone !== undefined ? targetPhone : NUMERO_CHEFE_SOCORRO;
    const cleanNumber = (rawNumber || '').replace(/\D/g, '');
    const encodedText = encodeURIComponent(mensagem);
    // Se a organização não cadastrou telefone de destino, abre seletor de contato do WhatsApp sem vazar número de outra org
    const waUrl = cleanNumber
      ? `https://wa.me/${cleanNumber}?text=${encodedText}`
      : `https://wa.me/?text=${encodedText}`;
    const win = window.open(waUrl, '_blank');
    return !!win;
  } catch (e) {
    console.error('Erro ao abrir WhatsApp:', e);
    return false;
  }
}
