import { supabase } from './supabase';
import { ScaleException, ScaleAudit } from './types';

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
        const { data, error } = await supabase
            .from('scale_exceptions')
            .insert(exception)
            .select()
            .single();
        if (error) throw error;

        // Atualizar também a tabela de escalas publicada para que o movimento reflita no calendário
        const { data: esc, error: escErr } = await supabase.from('escalas').select('*').eq('data', exception.date).maybeSingle();
        if (escErr) {
            await supabase.from('scale_exceptions').delete().eq('id', data.id);
            throw escErr;
        }
        if (esc) {
            let mils: number[] = Array.isArray(esc.militares) ? esc.militares.map(Number) : [];
            if (exception.type === 'ADD') {
                if (!mils.includes(Number(exception.personnel_id))) {
                    mils.push(Number(exception.personnel_id));
                }
            } else if (exception.type === 'REMOVE') {
                mils = mils.filter(id => id !== Number(exception.personnel_id));
            }
            const { error: updErr } = await supabase.from('escalas').update({
                militares: mils,
                manual_override: true,
                override_reason: exception.reason,
                updated_at: new Date().toISOString()
            }).eq('id', esc.id);
            if (updErr) {
                await supabase.from('scale_exceptions').delete().eq('id', data.id);
                throw updErr;
            }
        }

        // Log audit
        await ScaleAdjustmentService.logAudit({
            action_type: exception.type === 'ADD' ? 'Adição Manual' : 'Remoção Manual',
            scale_date: exception.date,
            personnel_id: exception.personnel_id,
            personnel_name: 'Militar', // Ideally pass name from UI
            reason: exception.reason,
            performed_by: exception.performed_by
        });

        return data;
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
        const { militarAId, diaA, militarBId, diaB, usuario, detalhes } = params;

        const mesA = diaA.substring(0, 7);
        const mesB = diaB.substring(0, 7);

        // 0. Validar Limite de no máximo 2 trocas no mês para cada militar
        const trocasA = await ScaleAdjustmentService.getTrocasMilitaresNoMes(militarAId, mesA);
        if (trocasA.total >= 2) {
            throw new Error(`Limite atingido: O 1º militar já atingiu o limite máximo de 2 trocas no mês ${mesA}.`);
        }

        const trocasB = await ScaleAdjustmentService.getTrocasMilitaresNoMes(militarBId, mesB);
        if (trocasB.total >= 2) {
            throw new Error(`Limite atingido: O 2º militar já atingiu o limite máximo de 2 trocas no mês ${mesB}.`);
        }

        const numTrocaA = trocasA.total + 1;
        const numTrocaB = trocasB.total + 1;

        // 1. Buscar escalas dos dois dias
        const { data: escA, error: escAErr } = await supabase.from('escalas').select('*').eq('data', diaA).maybeSingle();
        const { data: escB, error: escBErr } = await supabase.from('escalas').select('*').eq('data', diaB).maybeSingle();
        if (escAErr) throw escAErr;
        if (escBErr) throw escBErr;
        if (!escA || !escB) {
            throw new Error(`Escala não publicada para ${!escA ? diaA : diaB}. Troca abortada.`);
        }

        const originalMilsA = (escA.militares || []).slice();
        const originalMilsB = (escB.militares || []).slice();
        const milsA = originalMilsA.map((id: number) => id === militarAId ? militarBId : id);
        const milsB = originalMilsB.map((id: number) => id === militarBId ? militarAId : id);

        const { error: updAErr } = await supabase.from('escalas').update({ militares: milsA, updated_at: new Date().toISOString() }).eq('id', escA.id);
        if (updAErr) throw updAErr;
        const { error: updBErr } = await supabase.from('escalas').update({ militares: milsB, updated_at: new Date().toISOString() }).eq('id', escB.id);
        if (updBErr) {
            await supabase.from('escalas').update({ militares: originalMilsA, updated_at: new Date().toISOString() }).eq('id', escA.id);
            throw updBErr;
        }

        // 2. Registrar no Histórico escala_alteracoes com identificação do número da troca
        const rotuloTroca = `[Troca ${numTrocaA}ª (Militar 1) / ${numTrocaB}ª (Militar 2) de 2 no mês]`;
        const record = {
            tipo_alteracao: 'troca_militares',
            militar_a_id: militarAId,
            militar_b_id: militarBId,
            dia_original_a: diaA,
            dia_original_b: diaB,
            detalhes: detalhes 
                ? `${rotuloTroca} ${detalhes}`
                : `${rotuloTroca} Troca mútua de serviço: Militar #${militarAId} (Dia ${diaA}) por Militar #${militarBId} (Dia ${diaB})`,
            criado_por: usuario,
            criado_em: new Date().toISOString()
        };

        const { error } = await supabase.from('escala_alteracoes').insert(record);
        if (error) {
            try {
                await ScaleAdjustmentService.logAudit({
                    action_type: 'Troca Mútua',
                    scale_date: diaA,
                    personnel_id: militarAId,
                    personnel_name: `Militar ${militarAId} <-> ${militarBId}`,
                    reason: record.detalhes,
                    performed_by: usuario
                });
            } catch { /* mantém erro original abaixo */ }
            await supabase.from('escalas').update({ militares: originalMilsA, updated_at: new Date().toISOString() }).eq('id', escA.id);
            await supabase.from('escalas').update({ militares: originalMilsB, updated_at: new Date().toISOString() }).eq('id', escB.id);
            throw error;
        }
        return { numTrocaA, numTrocaB };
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
        const { militarId, diaSaida, diaEntrada, militarSubstitudoId, usuario, detalhes } = params;

        const mesRef = (diaSaida || diaEntrada).substring(0, 7);

        // 0. Validar Limite de no máximo 2 trocas no mês para o militar solicitante
        const trocasMil = await ScaleAdjustmentService.getTrocasMilitaresNoMes(militarId, mesRef);
        if (trocasMil.total >= 2) {
            throw new Error(`Limite atingido: O militar já atingiu o limite máximo de 2 trocas no mês ${mesRef}.`);
        }

        // Se houver militar substituído, verificar também se ele não excedeu limite
        if (militarSubstitudoId) {
            const trocasSub = await ScaleAdjustmentService.getTrocasMilitaresNoMes(militarSubstitudoId, mesRef);
            if (trocasSub.total >= 2) {
                throw new Error(`Limite atingido: O militar substituído (#${militarSubstitudoId}) já atingiu o limite de 2 trocas no mês ${mesRef}.`);
            }
        }

        const numTroca = trocasMil.total + 1;

        // 1. Remover militar do dia de saída
        let escSaida: { id: string; militares?: number[] } | null = null;
        let originalSaida: number[] = [];
        if (diaSaida) {
            const { data, error: escErr } = await supabase.from('escalas').select('*').eq('data', diaSaida).maybeSingle();
            if (escErr) throw escErr;
            if (!data) throw new Error(`Escala não publicada para o dia de saída ${diaSaida}. Troca abortada.`);
            escSaida = data;
            originalSaida = (data.militares || []).slice();
            const mils = originalSaida.filter((id: number) => id !== militarId);
            const { error: updErr } = await supabase.from('escalas').update({ militares: mils, updated_at: new Date().toISOString() }).eq('id', data.id);
            if (updErr) throw updErr;
        }

        // 2. Adicionar militar no dia de entrada (substituindo se informado)
        let escEntrada: { id: string; militares?: number[] } | null = null;
        let originalEntrada: number[] = [];
        if (diaEntrada) {
            const { data, error: escErr } = await supabase.from('escalas').select('*').eq('data', diaEntrada).maybeSingle();
            if (escErr) throw escErr;
            if (!data) {
                if (escSaida) await supabase.from('escalas').update({ militares: originalSaida, updated_at: new Date().toISOString() }).eq('id', escSaida.id);
                throw new Error(`Escala não publicada para o dia de entrada ${diaEntrada}. Troca abortada.`);
            }
            escEntrada = data;
            originalEntrada = (data.militares || []).slice();
            let mils = originalEntrada.slice();
            if (militarSubstitudoId) {
                mils = mils.map((id: number) => id === militarSubstitudoId ? militarId : id);
            } else if (!mils.includes(militarId)) {
                mils.push(militarId);
            }
            const { error: updErr } = await supabase.from('escalas').update({ militares: mils, updated_at: new Date().toISOString() }).eq('id', data.id);
            if (updErr) {
                if (escSaida) await supabase.from('escalas').update({ militares: originalSaida, updated_at: new Date().toISOString() }).eq('id', escSaida.id);
                throw updErr;
            }
        }

        // 3. Registrar no Histórico escala_alteracoes com número da troca
        const rotuloTroca = `[Troca ${numTroca}ª de 2 no mês]`;
        const record = {
            tipo_alteracao: 'troca_individual',
            militar_a_id: militarId,
            militar_b_id: militarSubstitudoId || null,
            dia_original_a: diaSaida,
            dia_original_b: diaEntrada,
            detalhes: detalhes
                ? `${rotuloTroca} ${detalhes}`
                : `${rotuloTroca} Troca individual: Militar #${militarId} saiu do dia ${diaSaida} e entrou no dia ${diaEntrada}`,
            criado_por: usuario,
            criado_em: new Date().toISOString()
        };

        const { error } = await supabase.from('escala_alteracoes').insert(record);
        if (error) {
            try {
                await ScaleAdjustmentService.logAudit({
                    action_type: 'Troca Individual',
                    scale_date: diaEntrada || diaSaida,
                    personnel_id: militarId,
                    personnel_name: `Militar #${militarId}`,
                    reason: record.detalhes,
                    performed_by: usuario
                });
            } catch { /* mantém erro original abaixo */ }
            if (escSaida) await supabase.from('escalas').update({ militares: originalSaida, updated_at: new Date().toISOString() }).eq('id', escSaida.id);
            if (escEntrada) await supabase.from('escalas').update({ militares: originalEntrada, updated_at: new Date().toISOString() }).eq('id', escEntrada.id);
            throw error;
        }
        return { numTroca };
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
        const { militarId, guarnicaoOrigemId, guarnicaoDestinoId, dataVigencia, usuario, detalhes } = params;

        const { data: membershipsBefore } = await supabase.from('guarnicao_membros').select('guarnicao_id').eq('militar_id', militarId);
        const restaurarMemberships = async () => {
            await supabase.from('guarnicao_membros').delete().eq('militar_id', militarId);
            const originals = (membershipsBefore || []).map(m => ({ guarnicao_id: m.guarnicao_id, militar_id: militarId, created_at: new Date().toISOString() }));
            if (originals.length > 0) await supabase.from('guarnicao_membros').insert(originals);
        };

        // 1. Atualizar vinculo na tabela guarnicao_membros
        if (guarnicaoOrigemId) {
            const { error: delErr } = await supabase.from('guarnicao_membros').delete().eq('militar_id', militarId).eq('guarnicao_id', guarnicaoOrigemId);
            if (delErr) throw delErr;
        } else {
            const { error: delErr } = await supabase.from('guarnicao_membros').delete().eq('militar_id', militarId);
            if (delErr) throw delErr;
        }

        const { error: insErr } = await supabase.from('guarnicao_membros').insert({
            guarnicao_id: guarnicaoDestinoId,
            militar_id: militarId,
            created_at: new Date().toISOString()
        });
        if (insErr) {
            await restaurarMemberships();
            throw insErr;
        }

        // Buscar dados da guarnição destino para saber o código/letra (A, B, C ou D)
        const { data: gData } = await supabase.from('guarnicoes').select('*').eq('id', guarnicaoDestinoId).maybeSingle();
        const nomeDestino = gData?.nome || guarnicaoDestinoId;

        const mapNomeToCodigo = (nome: string): string => {
            const normalizado = nome.trim().toUpperCase();
            if (normalizado.includes('ALPHA')   || normalizado.includes('AZUL'))     return 'A';
            if (normalizado.includes('BRAVO')   || normalizado.includes('VERMELH'))  return 'B';
            if (normalizado.includes('CHARLIE') || normalizado.includes('AMAREL'))   return 'C';
            if (normalizado.includes('DELTA')   || normalizado.includes('BRANC'))    return 'D';
            const ultimaPalavra = normalizado.split(/\s+/).pop() || '';
            if (['A', 'B', 'C', 'D'].includes(ultimaPalavra)) return ultimaPalavra;
            const ultimoChar = normalizado.slice(-1);
            if (['A', 'B', 'C', 'D'].includes(ultimoChar)) return ultimoChar;
            return 'A';
        };

        const codigoDestino = mapNomeToCodigo(nomeDestino);

        // 2. Projetar a transferência nas escalas publicadas já existentes a partir da dataVigencia
        const { data: escalasPublicadas, error: escPubErr } = await supabase
            .from('escalas')
            .select('*')
            .gte('data', dataVigencia);
        if (escPubErr) {
            await restaurarMemberships();
            throw escPubErr;
        }

        if (escalasPublicadas && escalasPublicadas.length > 0) {
            for (const esc of escalasPublicadas) {
                const codigoDia = mapNomeToCodigo(esc.turma || esc.equipe || '');
                let mils: number[] = Array.isArray(esc.militares) ? esc.militares.map(Number) : [];
                let alterado = false;

                if (codigoDia === codigoDestino) {
                    // Militar deve estar de serviço neste dia (se pertencer à guarnição destino)
                    if (!mils.includes(militarId)) {
                        mils.push(militarId);
                        alterado = true;
                    }
                } else {
                    // Militar sai de serviço neste dia (pertencia a outra guarnição)
                    if (mils.includes(militarId)) {
                        mils = mils.filter(id => id !== militarId);
                        alterado = true;
                    }
                }

                if (alterado) {
                    const { error: updErr } = await supabase.from('escalas').update({
                        militares: mils,
                        manual_override: true,
                        override_reason: `Transferência para Guarnição ${codigoDestino} a partir de ${dataVigencia}`,
                        updated_at: new Date().toISOString()
                    }).eq('id', esc.id);
                    if (updErr) {
                        await restaurarMemberships();
                        throw updErr;
                    }
                }
            }
        }

        // 3. Registrar no Histórico escala_alteracoes
        const record = {
            tipo_alteracao: 'transferencia_guarnicao',
            militar_a_id: militarId,
            guarnicao_origem_id: guarnicaoOrigemId || null,
            guarnicao_destino_id: guarnicaoDestinoId,
            data_vigencia: dataVigencia,
            detalhes: detalhes || `Transferência de guarnição do Militar #${militarId} para Guarnição ${nomeDestino} a partir de ${dataVigencia}`,
            criado_por: usuario,
            criado_em: new Date().toISOString()
        };

        const { error } = await supabase.from('escala_alteracoes').insert(record);
        if (error) {
            try {
                await ScaleAdjustmentService.logAudit({
                    action_type: 'Transferência Guarnição',
                    scale_date: dataVigencia,
                    personnel_id: militarId,
                    personnel_name: `Militar #${militarId}`,
                    reason: record.detalhes,
                    performed_by: usuario
                });
            } catch { /* mantém erro original abaixo */ }
            await restaurarMemberships();
            throw error;
        }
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
        const { militarId, dataCorte, motivo, novoStatus = 'Cedido', usuario } = params;

        // 1. Remover militar da tabela guarnicao_membros (para não entrar mais em publicações de escalas)
        const { error: gmErr } = await supabase.from('guarnicao_membros').delete().eq('militar_id', militarId);
        if (gmErr) throw gmErr;

        // 2. Atualizar status do militar na tabela personnel
        const { error: persErr } = await supabase.from('personnel').update({
            status: novoStatus,
        }).eq('id', militarId);
        if (persErr) throw persErr;

        // 3. Remover militar de todas as escalas publicadas a partir da data de corte (>= dataCorte)
        const { data: escalasFuturas } = await supabase
            .from('escalas')
            .select('*')
            .gte('data', dataCorte);

        let totalEscalasRemovidas = 0;
        if (escalasFuturas && escalasFuturas.length > 0) {
            for (const esc of escalasFuturas) {
                const mils: number[] = Array.isArray(esc.militares) ? esc.militares.map(Number) : [];
                if (mils.includes(militarId)) {
                    const novosMils = mils.filter(id => id !== militarId);
                    const { error: updErr } = await supabase.from('escalas').update({
                        militares: novosMils,
                        manual_override: true,
                        override_reason: `Desligamento/Transferência a partir de ${dataCorte}: ${motivo}`,
                        updated_at: new Date().toISOString()
                    }).eq('id', esc.id);
                    if (updErr) throw updErr;
                    totalEscalasRemovidas++;
                }
            }
        }

        // 4. Cancelar períodos de férias/afastamentos futuros que começam ou terminam a partir da data de corte
        // Mantém os registros no banco para histórico, marcando status = 'cancelado' e anotando o motivo da transferência
        const { data: feriasFuturas } = await supabase
            .from('personnel_vacations')
            .select('*')
            .eq('personnel_id', militarId)
            .gte('end_date', dataCorte);

        let totalFeriasCanceladas = 0;
        if (feriasFuturas && feriasFuturas.length > 0) {
            for (const f of feriasFuturas) {
                // Se o período começou estritamente após a data de corte, cancela
                if (f.start_date >= dataCorte) {
                    const { error: vacErr } = await supabase.from('personnel_vacations').update({
                        status: 'cancelado',
                        notes: (f.notes ? `${f.notes} | ` : '') + `Cancelado por transferência/desligamento em ${dataCorte}: ${motivo}`
                    }).eq('id', f.id);
                    if (vacErr) throw vacErr;
                    totalFeriasCanceladas++;
                } else if (f.start_date < dataCorte && f.end_date >= dataCorte) {
                    // Se o período iniciou antes e terminaria depois, encurta o fim para a véspera do desligamento
                    const vespera = new Date(dataCorte + 'T00:00:00');
                    vespera.setDate(vespera.getDate() - 1);
                    const novaDataFim = vespera.toISOString().split('T')[0];
                    const inicioMs = new Date(f.start_date + 'T00:00:00').getTime();
                    const fimMs = new Date(novaDataFim + 'T00:00:00').getTime();
                    const novoDayCount = Math.max(0, Math.round((fimMs - inicioMs) / 86400000) + 1);
                    const { error: vacErr } = await supabase.from('personnel_vacations').update({
                        end_date: novaDataFim,
                        day_count: novoDayCount,
                        notes: (f.notes ? `${f.notes} | ` : '') + `Encurtado até ${novaDataFim} devido a transferência em ${dataCorte}`
                    }).eq('id', f.id);
                    if (vacErr) throw vacErr;
                    totalFeriasCanceladas++;
                }
            }
        }

        // 5. Registrar no Histórico de Alterações Auditável
        const record = {
            tipo_alteracao: 'desligamento_transferencia',
            militar_a_id: militarId,
            data_vigencia: dataCorte,
            detalhes: `Desligamento definitivo da escala a partir de ${dataCorte}. Motivo: ${motivo}. Novo status: ${novoStatus}.`,
            criado_por: usuario,
            criado_em: new Date().toISOString()
        };

        const { error } = await supabase.from('escala_alteracoes').insert(record);
        if (error) {
            try {
                await ScaleAdjustmentService.logAudit({
                    action_type: 'Desligamento/Transferência',
                    scale_date: dataCorte,
                    personnel_id: militarId,
                    personnel_name: `Militar #${militarId}`,
                    reason: record.detalhes,
                    performed_by: usuario
                });
            } catch { /* mantém erro original abaixo */ }
            throw error;
        }

        return { totalEscalasRemovidas, totalFeriasCanceladas };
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
        // 1. Buscar a alteração
        const { data: alt, error: altErr } = await supabase
            .from('escala_alteracoes')
            .select('*')
            .eq('id', alteracaoId)
            .single();

        if (altErr || !alt) {
            throw new Error('Alteração de escala não encontrada para reversão.');
        }

        // 2. Desfazer de acordo com o tipo
        if (alt.tipo_alteracao === 'troca_militares') {
            const { militar_a_id, militar_b_id, dia_original_a, dia_original_b } = alt;

            if (dia_original_a && dia_original_b && militar_a_id && militar_b_id) {
                const { data: escA } = await supabase.from('escalas').select('*').eq('data', dia_original_a).single();
                const { data: escB } = await supabase.from('escalas').select('*').eq('data', dia_original_b).single();

                if (escA) {
                    // No dia A, militar_a deve voltar e militar_b deve sair
                    let milsA = (escA.militares || []).map((id: number) => id === militar_b_id ? militar_a_id : id);
                    if (!milsA.includes(militar_a_id)) milsA.push(militar_a_id);
                    milsA = milsA.filter((id: number) => id !== militar_b_id);
                    const { error: revUpdErr } = await supabase.from('escalas').update({ militares: milsA, updated_at: new Date().toISOString() }).eq('id', escA.id);
                    if (revUpdErr) throw revUpdErr;
                }

                if (escB) {
                    // No dia B, militar_b deve voltar e militar_a deve sair
                    let milsB = (escB.militares || []).map((id: number) => id === militar_a_id ? militar_b_id : id);
                    if (!milsB.includes(militar_b_id)) milsB.push(militar_b_id);
                    milsB = milsB.filter((id: number) => id !== militar_a_id);
                    const { error: revUpdErr } = await supabase.from('escalas').update({ militares: milsB, updated_at: new Date().toISOString() }).eq('id', escB.id);
                    if (revUpdErr) throw revUpdErr;
                }
            }
        } else if (alt.tipo_alteracao === 'troca_individual') {
            const { militar_a_id, militar_b_id, dia_original_a, dia_original_b } = alt;
            // dia_original_a é o dia de saída; dia_original_b é o dia de entrada
            if (dia_original_a && militar_a_id) {
                // Devolver militar_a para dia de saída
                const { data: escSaida } = await supabase.from('escalas').select('*').eq('data', dia_original_a).single();
                if (escSaida) {
                    const mils = escSaida.militares || [];
                    if (!mils.includes(militar_a_id)) mils.push(militar_a_id);
                    const { error: revUpdErr } = await supabase.from('escalas').update({ militares: mils, updated_at: new Date().toISOString() }).eq('id', escSaida.id);
                    if (revUpdErr) throw revUpdErr;
                }
            }
            if (dia_original_b && militar_a_id) {
                // Remover militar_a do dia de entrada e restaurar substituto se houver
                const { data: escEntrada } = await supabase.from('escalas').select('*').eq('data', dia_original_b).single();
                if (escEntrada) {
                    const mils = (escEntrada.militares || []).filter((id: number) => id !== militar_a_id);
                    if (militar_b_id && !mils.includes(militar_b_id)) mils.push(militar_b_id);
                    const { error: revUpdErr } = await supabase.from('escalas').update({ militares: mils, updated_at: new Date().toISOString() }).eq('id', escEntrada.id);
                    if (revUpdErr) throw revUpdErr;
                }
            }
        } else {
            throw new Error(`Reversão automática não suportada para o tipo "${alt.tipo_alteracao}". O registro foi preservado para tratamento manual.`);
        }

        // 3. Registrar o estorno no histórico e remover o registro revertido
        const { error: delAltErr } = await supabase
            .from('escala_alteracoes')
            .delete()
            .eq('id', alteracaoId);
        if (delAltErr) throw delAltErr;

        // Registrar auditoria do estorno
        await ScaleAdjustmentService.logAudit({
            action_type: 'Estorno de Troca',
            scale_date: alt.dia_original_a || alt.data_vigencia || new Date().toISOString().split('T')[0],
            personnel_id: alt.militar_a_id || 0,
            personnel_name: `Reversão #${alteracaoId}`,
            reason: `Reversão efetuada por ${usuario}: ${motivoReversao}. Dados originais: ${alt.detalhes}`,
            performed_by: usuario
        });

        return { success: true };
    }
};
