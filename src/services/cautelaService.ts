import { supabase } from './supabase';
import { Cautela, CondicaoDevolucao, Vehicle } from './types';

export const CautelaService = {
  async getCautelas(): Promise<Cautela[]> {
    const { data, error } = await supabase
      .from('cautelas')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Erro ao buscar cautelas:', error);
      throw error;
    }
    return data || [];
  },

  // Legado (max+1 no cliente): mantido apenas como previa visual. A criacao
  // real usa o contador atomico da RPC criar_cautela_atomica (20261245).
  async gerarProximoNumeroCautela(): Promise<string> {
    const anoAtual = new Date().getFullYear();
    const prefixo = `CAU-${anoAtual}-`;

    const { data, error } = await supabase
      .from('cautelas')
      .select('numero_cautela')
      .ilike('numero_cautela', `${prefixo}%`);

    if (error) {
      console.error('Erro ao buscar números de cautela:', error);
      throw error;
    }

    let maxSequencial = 0;
    if (data && data.length > 0) {
      data.forEach((c: { numero_cautela: string }) => {
        const partes = c.numero_cautela.split('-');
        if (partes.length >= 3) {
          const seq = parseInt(partes[2], 10);
          if (!isNaN(seq) && seq > maxSequencial) {
            maxSequencial = seq;
          }
        }
      });
    }

    const proximoSeq = String(maxSequencial + 1).padStart(4, '0');
    return `${prefixo}${proximoSeq}`;
  },

  async criarCautela(payload: {
    item_id: string;
    tipo_item: string;
    item_nome: string;
    solicitante: string;
    matricula_solicitante?: string | null;
    retirado_por: string;
    mtcl_cpf_retirada?: string | null;
    data_retirada: string;
    data_prevista_devolucao?: string | null;
    observacoes?: string | null;
    conferencia_retirada?: string | null;
  }): Promise<Cautela> {
    // Operacao unica no banco (20261245): gera o numero por contador da org,
    // grava a cautela e marca o item 'cautelado' na mesma transacao.
    const { data, error } = await supabase
      .rpc('criar_cautela_atomica', {
        p_payload: {
          item_id: payload.item_id || null,
          tipo_item: payload.tipo_item || 'equipamento',
          item_nome: payload.item_nome,
          solicitante: payload.solicitante,
          matricula_solicitante: payload.matricula_solicitante || null,
          retirado_por: payload.retirado_por,
          mtcl_cpf_retirada: payload.mtcl_cpf_retirada || null,
          data_retirada: payload.data_retirada || new Date().toISOString(),
          data_prevista_devolucao: payload.data_prevista_devolucao || null,
          observacoes: payload.observacoes || null,
          conferencia_retirada: payload.conferencia_retirada || null,
        },
      })
      .single();

    if (error || !data) {
      console.error('Erro ao registrar nova cautela:', error);
      throw error || new Error('Falha ao registrar cautela.');
    }

    return data as Cautela;
  },

  async registrarDevolucao(
    cautelaId: string,
    itemId: string,
    condicao: CondicaoDevolucao,
    observacoesDevolucao?: string,
    dataDevolucao?: string,
    devolvidoPor?: string,
    conferenciaDevol?: string
  ): Promise<Cautela> {
    const dataReal = dataDevolucao || new Date().toISOString();

    // Operacao unica no banco (20261245): devolve a cautela e libera o item
    // na mesma transacao; itemId fica por compatibilidade de assinatura.
    void itemId;
    const { data, error } = await supabase
      .rpc('registrar_devolucao_cautela', {
        p_cautela_id: cautelaId,
        p_condicao: condicao,
        p_observacoes_devolucao: observacoesDevolucao || null,
        p_data_devolucao: dataReal,
        p_devolvido_por: devolvidoPor || null,
        p_conferencia_devolucao: conferenciaDevol || null,
      })
      .single();

    if (error || !data) {
      console.error('Erro ao registrar devolução:', error);
      throw new Error('Cautela não encontrada ou já devolvida/cancelada.');
    }

    return data as Cautela;
  },

  async cancelarCautela(cautelaId: string, itemId: string, motivo: string): Promise<Cautela> {
    if (!motivo || !motivo.trim()) {
      throw new Error('O motivo do cancelamento é obrigatório.');
    }

    // Operacao unica no banco (20261245); itemId mantido por compatibilidade.
    void itemId;
    const { data, error } = await supabase
      .rpc('cancelar_cautela_atomica', {
        p_cautela_id: cautelaId,
        p_motivo: motivo,
      })
      .single();

    if (error || !data) {
      console.error('Erro ao cancelar cautela:', error);
      throw new Error('Cautela não encontrada ou já devolvida/cancelada.');
    }

    return data as Cautela;
  },

  async getItensDisponiveisCat(): Promise<Vehicle[]> {
    const { data, error } = await supabase
      .from('fleet')
      .select('*')
      .order('name', { ascending: true });

    if (error) {
      console.error('Erro ao buscar catálogo de itens fleet B4:', error);
      return [];
    }
    return data || [];
  }
};
