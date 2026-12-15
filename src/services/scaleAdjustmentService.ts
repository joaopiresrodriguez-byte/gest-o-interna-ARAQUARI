import { supabase } from './supabase';
import { ScaleException, ScaleAudit } from './types';

// Escrita transacional (20261250): exceção, trocas, transferência,
// desligamento e reversão rodam em RPCs atômicas no banco — escala(s),
// histórico e audit na mesma transação, com limite de trocas conferido
// no servidor. Este service só monta a chamada e traduz o retorno.
export const ScaleAdjustmentService = {
    getExceptions: async (month?: string): Promise<ScaleException[]> => {
        let query = supabase.from('scale_exceptions').select('*');
        if (month) {
            const startDate = `${month}-01`;
            const [year, m] = month.split('-').map(Number);
            const endDate = `${year}-${String(m).padStart(2, '0')}-${new Date(year, m, 0).getDate()}`;
            query = query.gte('date', startDate).lte('date', endDate);
        }
        const { data, error } = await query;
        if (error) throw error;
        return data || [];
    },

    addException: async (exception: Omit<ScaleException, 'id' | 'created_at'>): Promise<ScaleException> => {
        // RPC transacional (20261250): exceção + reflexo na escala do dia +
        // audit na mesma operação no banco (sem compensação manual no cliente).
        const { data, error } = await supabase.rpc('adicionar_excecao_escala', {
            p_payload: {
                personnel_id: exception.personnel_id,
                date: exception.date,
                type: exception.type,
                reason: exception.reason,
                performed_by: exception.performed_by,
                audit: { personnel_name: 'Militar' },
            },
        });
        if (error) throw error;
        return data as ScaleException;
    },

    removeException: async (id: string): Promise<boolean> => {
        const { error } = await supabase
            .from('scale_exceptions')
            .delete()
            .eq('id', id);
        if (error) throw error;
        return true;
    },

    logAudit: async (log: Omit<ScaleAudit, 'id' | 'performed_at'>): Promise<void> => {
        const { error } = await supabase.from('scale_audit_log').insert(log);
        if (error) throw error;
    },

    getAuditLogs: async (month?: string): Promise<ScaleAudit[]> => {
        let query = supabase.from('scale_audit_log').select('*').order('performed_at', { ascending: false });
        if (month) {
            const startDate = `${month}-01`;
            const [year, m] = month.split('-').map(Number);
            const endDate = `${year}-${String(m).padStart(2, '0')}-${new Date(year, m, 0).getDate()}`;
            query = query.gte('scale_date', startDate).lte('scale_date', endDate);
        }
        const { data, error } = await query;
        if (error) throw error;
        return data || [];
    },

    // ─── BLOCO 3: 3 MODALIDADES DE ALTERAÇÃO DE ESCALA ─────────────────────────

    /**
     * Obter quantidade de trocas de serviço já realizadas por um militar em determinado mês (YYYY-MM).
     * Considera trocas mútuas e trocas individuais registradas em escala_alteracoes.
     */
    getTrocasMilitaresNoMes: async (militarId: number, monthRef: string): Promise<{ total: number; trocas: any[] }> => {
        try {
            const { data, error } = await supabase
                .from('escala_alteracoes')
                .select('*')
                .in('tipo_alteracao', ['troca_militares', 'troca_individual']);

            if (error) throw new Error(`Erro ao consultar trocas do militar no mês: ${error.message}`);

            const trocasDoMilitar = data.filter(ea => {
                const envolviaMilitar = Number(ea.militar_a_id) === Number(militarId) || Number(ea.militar_b_id) === Number(militarId);
                if (!envolviaMilitar) return false;

                // Verificar se a data original de serviço ou execução pertence ao mês informado (YYYY-MM)
                const diaA = ea.dia_original_a;
                const diaB = ea.dia_original_b;
                const dataVigencia = ea.data_vigencia;
                const criadoEm = (ea.criado_em || '').substring(0, 7);

                const noMes = (diaA && diaA.startsWith(monthRef)) ||
                              (diaB && diaB.startsWith(monthRef)) ||
                              (dataVigencia && dataVigencia.startsWith(monthRef)) ||
                              (criadoEm === monthRef);

                return noMes;
            });

            return { total: trocasDoMilitar.length, trocas: trocasDoMilitar };
        } catch (err) {
            console.error('Erro ao consultar limite de trocas do militar:', err);
            throw err;
        }
    },

    /**
     * MODALIDADE 1 — TROCA DE SERVIÇO ENTRE DOIS MILITARES
     * Troca os dias de serviço entre Militar A (dia A) e Militar B (dia B)
     */
    registrarTrocaMutua: async (params: {
        militarAId: number;
        diaA: string;
        militarBId: number;
        diaB: string;
        usuario: string;
        detalhes?: string;
    }) => {
        const { data, error } = await supabase.rpc('registrar_troca_mutua_escala', {
            p_payload: {
                militar_a_id: params.militarAId,
                militar_b_id: params.militarBId,
                dia_a: params.diaA,
                dia_b: params.diaB,
                usuario: params.usuario,
                detalhes: params.detalhes ?? null,
            },
        });
        if (error) throw error;
        return { numTrocaA: data.num_troca_a as number, numTrocaB: data.num_troca_b as number };
    },

    /**
     * MODALIDADE 2 — TROCA INDIVIDUAL DE DIA DE SERVIÇO
     * Move um militar do dia de saída para o dia de entrada
     */
    registrarTrocaIndividual: async (params: {
        militarId: number;
        diaSaida: string;
        diaEntrada: string;
        militarSubstitudoId?: number;
        usuario: string;
        detalhes?: string;
    }) => {
        const { data, error } = await supabase.rpc('registrar_troca_individual_escala', {
            p_payload: {
                militar_id: params.militarId,
                dia_saida: params.diaSaida || null,
                dia_entrada: params.diaEntrada || null,
                militar_substituto_id: params.militarSubstitudoId ?? null,
                usuario: params.usuario,
                detalhes: params.detalhes ?? null,
            },
        });
        if (error) throw error;
        return { numTroca: data.num_troca as number };
    },

    /**
     * MODALIDADE 3 — TRANSFERÊNCIA DE GUARNIÇÃO DO MILITAR
     * Transfere permanentemente o militar para nova guarnição a partir da data de vigência
     */
    registrarTransferenciaGuarnicao: async (params: {
        militarId: number;
        guarnicaoOrigemId?: string;
        guarnicaoDestinoId: string;
        dataVigencia: string;
        usuario: string;
        detalhes?: string;
    }) => {
        const { error } = await supabase.rpc('registrar_transferencia_guarnicao_escala', {
            p_payload: {
                militar_id: params.militarId,
                guarnicao_origem_id: params.guarnicaoOrigemId ?? null,
                guarnicao_destino_id: params.guarnicaoDestinoId,
                data_vigencia: params.dataVigencia,
                usuario: params.usuario,
                detalhes: params.detalhes ?? null,
            },
        });
        if (error) throw error;
        return true;
    },

    /**
     * MODALIDADE 4 — EXCLUSÃO DEFINITIVA / DESLIGAMENTO DA ESCALA
     * Remove o militar da escala e da sua guarnição a partir de uma data específica (ex: transferência para outra unidade),
     * preservando 100% dos serviços anteriores e cancelando apenas férias/afastamentos futuros após a data de corte.
     */
    registrarDesligamentoEscala: async (params: {
        militarId: number;
        dataCorte: string;
        motivo: string;
        novoStatus?: 'Cedido' | 'Afastado' | 'Licença' | 'Ativo';
        usuario: string;
    }): Promise<{ totalEscalasRemovidas: number; totalFeriasCanceladas: number }> => {
        const { data, error } = await supabase.rpc('registrar_desligamento_escala', {
            p_payload: {
                militar_id: params.militarId,
                data_corte: params.dataCorte,
                motivo: params.motivo,
                novo_status: params.novoStatus ?? null,
                usuario: params.usuario,
            },
        });
        if (error) throw error;
        return {
            totalEscalasRemovidas: data.total_escalas_removidas as number,
            totalFeriasCanceladas: data.total_ferias_canceladas as number,
        };
    },

    /**
     * Busca o histórico unificado de alterações da escala
     */
    getHistoricoAlteracoes: async (): Promise<any[]> => {
        const { data, error } = await supabase
            .from('escala_alteracoes')
            .select(`
                *,
                militar_a:personnel!militar_a_id (id, name, war_name, graduation),
                militar_b:personnel!militar_b_id (id, name, war_name, graduation),
                guarnicao_origem:guarnicoes!guarnicao_origem_id (id, nome),
                guarnicao_destino:guarnicoes!guarnicao_destino_id (id, nome)
            `)
            .order('criado_em', { ascending: false });

        if (error) {
            // Se falhar o select com joins (por exemplo RLS ou relação), tenta select simples
            const { data: simpleData, error: simpleErr } = await supabase
                .from('escala_alteracoes')
                .select('*')
                .order('criado_em', { ascending: false });

            if (simpleErr || !simpleData) {
                // Fallback audit log
                const logs = await ScaleAdjustmentService.getAuditLogs();
                return logs.map(l => ({
                    id: l.id,
                    tipo_alteracao: l.action_type,
                    detalhes: l.reason,
                    criado_por: l.performed_by,
                    criado_em: l.performed_at
                }));
            }
            return simpleData;
        }
        return data || [];
    },

    /**
     * CANCELAR / REVERTER UMA ALTERAÇÃO DE ESCALA COM ERRO (Gere reversão atômica no banco)
     */
    reverterAlteracaoEscala: async (alteracaoId: string, motivoReversao: string, usuario: string) => {
        const { data, error } = await supabase.rpc('reverter_alteracao_escala', {
            p_alteracao_id: alteracaoId,
            p_motivo: motivoReversao,
            p_usuario: usuario,
        });
        if (error) throw error;
        return { success: (data?.success ?? true) as boolean };
    },

};
