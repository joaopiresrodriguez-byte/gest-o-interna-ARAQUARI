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
    let numero_cautela = await this.gerarProximoNumeroCautela();

    const buildPayload = (numero: string): any => ({
      numero_cautela: numero,
      item_id: payload.item_id,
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
      status: 'ativo',
    });

    let data: Cautela | null = null;
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 3 && !data; attempt++) {
      const res = await supabase
        .from('cautelas')
        .insert(buildPayload(numero_cautela))
        .select()
        .single();
      if (!res.error) {
        data = res.data as Cautela;
        break;
      }
      lastError = res.error;
      if ((res.error as { code?: string }).code !== '23505') break;
      numero_cautela = await this.gerarProximoNumeroCautela();
    }

    if (!data) {
      console.error('Erro ao registrar nova cautela:', lastError);
      throw lastError;
    }

    // Atualizar status do item na tabela `fleet` do B4 (somente por ID)
    if (payload.item_id) {
      const { error: itemError } = await supabase
        .from('fleet')
        .update({
          status: 'cautelado',
        })
        .eq('id', payload.item_id);

      if (itemError) {
        throw new Error(`Cautela ${numero_cautela} criada, mas o status do item não foi atualizado: ${itemError.message}`);
      }
    }

    return data;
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

    const { data, error } = await supabase
      .from('cautelas')
      .update({
        status: 'devolvido',
        data_devolucao_real: dataReal,
        condicao_devolucao: condicao,
        observacoes_devolucao: observacoesDevolucao || null,
        conferencia_devolucao: conferenciaDevol || null,
        devolvido_por: devolvidoPor || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', cautelaId)
      .eq('status', 'ativo')
      .select()
      .single();

    if (error) {
      console.error('Erro ao registrar devolução:', error);
      throw new Error('Cautela não encontrada ou já devolvida/cancelada.');
    }

    // Retornar item no catálogo B4 (`fleet`) para disponível (active), pelo item_id do registro
    const effectiveItemId = data?.item_id || itemId;
    if (effectiveItemId) {
      const { error: itemError } = await supabase
        .from('fleet')
        .update({
          status: 'active',
        })
        .eq('id', effectiveItemId);

      if (itemError) {
        throw new Error(`Devolução registrada, mas o status do item não foi atualizado: ${itemError.message}`);
      }
    }

    return data;
  },

  async cancelarCautela(cautelaId: string, itemId: string, motivo: string): Promise<Cautela> {
    if (!motivo || !motivo.trim()) {
      throw new Error('O motivo do cancelamento é obrigatório.');
    }

    const { data, error } = await supabase
      .from('cautelas')
      .update({
        status: 'cancelado',
        motivo_cancelamento: motivo,
        updated_at: new Date().toISOString(),
      })
      .eq('id', cautelaId)
      .eq('status', 'ativo')
      .select()
      .single();

    if (error) {
      console.error('Erro ao cancelar cautela:', error);
      throw new Error('Cautela não encontrada ou já devolvida/cancelada.');
    }

    // Retornar item no catálogo B4 (`fleet`) para disponível (active), pelo item_id do registro
    const effectiveItemId = data?.item_id || itemId;
    if (effectiveItemId) {
      const { error: itemError } = await supabase
        .from('fleet')
        .update({
          status: 'active',
        })
        .eq('id', effectiveItemId);

      if (itemError) {
        throw new Error(`Cancelamento registrado, mas o status do item não foi atualizado: ${itemError.message}`);
      }
    }

    return data;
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
