import { Escala } from '../services/types';

export type CodigoGuarnicao = 'A' | 'B' | 'C' | 'D';

const CODIGOS: CodigoGuarnicao[] = ['A', 'B', 'C', 'D'];
const MS_POR_DIA = 1000 * 60 * 60 * 24;

export const mapNomeToCodigo = (nome?: string | null): CodigoGuarnicao | null => {
  const normalizado = (nome || '').trim().toUpperCase();
  if (!normalizado) return null;
  if (normalizado.includes('ALPHA') || normalizado.includes('AZUL')) return 'A';
  if (normalizado.includes('BRAVO') || normalizado.includes('VERMELH')) return 'B';
  if (normalizado.includes('CHARLIE') || normalizado.includes('AMAREL')) return 'C';
  if (normalizado.includes('DELTA') || normalizado.includes('BRANC')) return 'D';
  const ultimaPalavra = normalizado.split(/\s+/).pop() || '';
  if (CODIGOS.includes(ultimaPalavra as CodigoGuarnicao)) return ultimaPalavra as CodigoGuarnicao;
  const ultimoChar = normalizado.slice(-1);
  if (CODIGOS.includes(ultimoChar as CodigoGuarnicao)) return ultimoChar as CodigoGuarnicao;
  return null;
};

export const calcularCodigoDoDia = (dataStr: string, anchorDate: string): CodigoGuarnicao => {
  const [ay, am, ad] = anchorDate.split('-').map(Number);
  const [y, m, d] = dataStr.split('-').map(Number);
  const diffDays = Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(ay, am - 1, ad)) / MS_POR_DIA);
  return CODIGOS[((diffDays % 4) + 4) % 4];
};

export const listarMesesDoPeriodo = (
  mesInicial: string,
  periodo: 'atual' | '3meses' | '6meses' | 'custom',
  customStart?: string,
  customEnd?: string,
): { mes: number; ano: number }[] => {
  const [anoBase, mesBase] = mesInicial.split('-').map(Number);
  if (!anoBase || !mesBase) return [];
  const quantidade = periodo === '3meses' ? 3 : periodo === '6meses' ? 6 : 1;
  const inicio = periodo === 'custom' && customStart ? customStart : mesInicial;
  const [anoInicio, mesInicioNum] = inicio.split('-').map(Number);
  if (!anoInicio || !mesInicioNum) return [];

  let fim = customEnd || '';
  if (periodo !== 'custom' || !fim) {
    const dFim = new Date(anoInicio, mesInicioNum - 1 + quantidade - 1, 1);
    fim = `${dFim.getFullYear()}-${String(dFim.getMonth() + 1).padStart(2, '0')}`;
  }
  const [anoFim, mesFimNum] = fim.split('-').map(Number);
  if (!anoFim || !mesFimNum) return [];

  const resultado: { mes: number; ano: number }[] = [];
  let atual = new Date(anoInicio, mesInicioNum - 1, 1);
  const limite = new Date(anoFim, mesFimNum - 1, 1);
  if (atual > limite) return [];
  const maxMeses = periodo === 'custom' ? 24 : quantidade;
  while (atual <= limite && resultado.length < maxMeses) {
    resultado.push({ mes: atual.getMonth() + 1, ano: atual.getFullYear() });
    atual = new Date(atual.getFullYear(), atual.getMonth() + 1, 1);
  }
  return resultado;
};

const codigoDaLinha = (e: Partial<Escala>): CodigoGuarnicao | null =>
  mapNomeToCodigo(e.turma) || mapNomeToCodigo(e.equipe);

const isLinhaBC = (e: Partial<Escala>): boolean =>
  (e.equipe || '').trim().toUpperCase() === 'BC' || (e.turma || '').trim().toUpperCase() === 'BC';

export const aggregateEscalasByDate = (rows: Escala[] | null | undefined): Escala[] => {
  const porData = new Map<string, Escala[]>();
  (rows || []).forEach(row => {
    if (!row?.data) return;
    const lista = porData.get(row.data) || [];
    lista.push(row);
    porData.set(row.data, lista);
  });

  const resultado: Escala[] = [];
  porData.forEach((linhas, data) => {
    const prioridade = (e: Escala) => (isLinhaBC(e) ? 2 : codigoDaLinha(e) ? 0 : 1);
    const ordenadas = [...linhas].sort((a, b) => {
      const pa = prioridade(a);
      const pb = prioridade(b);
      if (pa !== pb) return pa - pb;
      return (b.militares?.length || 0) - (a.militares?.length || 0);
    });
    const principal = ordenadas[0];
    const militares = Array.from(
      new Set(
        ordenadas
          .flatMap(e => (Array.isArray(e.militares) ? e.militares : []).map(Number))
          .filter(id => !isNaN(id)),
      ),
    );
    const warnings = ordenadas.flatMap(e => (Array.isArray(e.warnings) ? e.warnings : []));
    const motivos = Array.from(
      new Set(ordenadas.map(e => e.override_reason).filter(Boolean) as string[]),
    );
    resultado.push({
      ...principal,
      data,
      militares,
      manual_override: ordenadas.some(e => e.manual_override) || undefined,
      override_reason: motivos.length ? motivos.join(' | ') : principal.override_reason,
      warnings: warnings.length ? warnings : undefined,
    });
  });
  return resultado.sort((a, b) => a.data.localeCompare(b.data));
};

export interface GuarnicaoProjetada {
  id: string;
  codigo: CodigoGuarnicao;
  membrosIds: number[];
  dataAncora?: string | null;
}

export interface RegistroAlteracaoEscala {
  tipo_alteracao?: string;
  militar_a_id?: number | string | null;
  militar_b_id?: number | string | null;
  guarnicao_origem_id?: string | null;
  guarnicao_destino_id?: string | null;
  dia_original_a?: string | null;
  dia_original_b?: string | null;
  data_vigencia?: string | null;
  detalhes?: string | null;
}

export interface RegistroSwapEscala {
  approval_status?: string | null;
  personnel_id?: number | string | null;
  swap_with_personnel_id?: number | string | null;
  date_a_gives_to_b?: string | null;
  date_b_gives_to_a?: string | null;
  reason?: string | null;
}

export interface RegistroExcecaoEscala {
  date?: string | null;
  personnel_id?: number | string | null;
  type?: string | null;
  reason?: string | null;
}

export interface ProjecaoEscalaParams {
  targetMonths: { mes: number; ano: number }[];
  anchorDate?: string;
  guarnicoes: GuarnicaoProjetada[];
  shiftType?: string;
  alteracoes?: RegistroAlteracaoEscala[];
  swaps?: RegistroSwapEscala[];
  exceptions?: RegistroExcecaoEscala[];
}

export const projetarEscalas = (params: ProjecaoEscalaParams): Omit<Escala, 'id' | 'created_at'>[] => {
  const {
    targetMonths,
    guarnicoes,
    shiftType,
    alteracoes = [],
    swaps = [],
    exceptions = [],
  } = params;
  if (guarnicoes.length === 0) return [];

  const ancoras = guarnicoes
    .map(g => g.dataAncora)
    .filter((v): v is string => !!v)
    .sort();
  const anchorDate = params.anchorDate || ancoras[0] || new Date().toISOString().split('T')[0];
  const codigoPorId = new Map(guarnicoes.map(g => [g.id, g.codigo]));
  const transfers = alteracoes.filter(
    a => a?.tipo_alteracao === 'transferencia_guarnicao' && a.data_vigencia,
  );

  const chavesTroca = new Set<string>();
  alteracoes.forEach(a => {
    if (a?.tipo_alteracao === 'troca_militares' && a.dia_original_a && a.dia_original_b) {
      const [ma, mb, da, db] = [a.militar_a_id, a.militar_b_id, a.dia_original_a, a.dia_original_b].map(String);
      chavesTroca.add(`${ma}:${mb}:${da}:${db}`);
      chavesTroca.add(`${mb}:${ma}:${db}:${da}`);
    }
  });

  const allEntries: Omit<Escala, 'id' | 'created_at'>[] = [];

  for (const { mes, ano } of targetMonths) {
    const daysInMonth = new Date(ano, mes, 0).getDate();
    for (let d = 1; d <= daysInMonth; d++) {
      const dStr = `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const codigoDoDia = calcularCodigoDoDia(dStr, anchorDate);
      const guarnicaoDaVez =
        guarnicoes.find(g => g.codigo === codigoDoDia) ||
        guarnicoes[CODIGOS.indexOf(codigoDoDia) % guarnicoes.length];
      if (!guarnicaoDaVez) continue;

      const membrosPorCodigo = new Map<CodigoGuarnicao, number[]>();
      guarnicoes.forEach(g => membrosPorCodigo.set(g.codigo, [...g.membrosIds]));
      transfers.forEach(alt => {
        const militar = Number(alt.militar_a_id);
        if (!militar) return;
        const origem = alt.guarnicao_origem_id ? codigoPorId.get(alt.guarnicao_origem_id) : undefined;
        const destino = alt.guarnicao_destino_id ? codigoPorId.get(alt.guarnicao_destino_id) : undefined;
        const vigencia = alt.data_vigencia || '';
        const antesDaVigencia = dStr < vigencia;
        const codigoAlvo = antesDaVigencia ? origem : destino;
        if (codigoAlvo) {
          const lista = membrosPorCodigo.get(codigoAlvo) || [];
          if (!lista.includes(militar)) lista.push(militar);
          membrosPorCodigo.set(codigoAlvo, lista);
        }
        if (!antesDaVigencia && origem && origem !== destino) {
          membrosPorCodigo.set(
            origem,
            (membrosPorCodigo.get(origem) || []).filter(id => id !== militar),
          );
        }
      });

      let diaMilitars = [...(membrosPorCodigo.get(guarnicaoDaVez.codigo) || [])];
      let manualOverride = false;
      let overrideReason: string | undefined;
      const marcar = (motivo?: string) => {
        manualOverride = true;
        if (motivo) overrideReason = motivo;
      };

      transfers.forEach(alt => {
        const militar = Number(alt.militar_a_id);
        const destino = alt.guarnicao_destino_id ? codigoPorId.get(alt.guarnicao_destino_id) : undefined;
        if (alt.data_vigencia && dStr >= alt.data_vigencia && destino === guarnicaoDaVez.codigo && diaMilitars.includes(militar)) {
          marcar(alt.detalhes || `Transferência para Guarnição ${destino} a partir de ${alt.data_vigencia}`);
        }
      });

      alteracoes.forEach(alt => {
        if (!alt) return;
        if (alt.tipo_alteracao === 'troca_militares') {
          const a = Number(alt.militar_a_id);
          const b = Number(alt.militar_b_id);
          if (alt.dia_original_a === dStr) {
            diaMilitars = diaMilitars.map(id => (id === a ? b : id));
            marcar(alt.detalhes || 'Troca Mútua');
          } else if (alt.dia_original_b === dStr) {
            diaMilitars = diaMilitars.map(id => (id === b ? a : id));
            marcar(alt.detalhes || 'Troca Mútua');
          }
        } else if (alt.tipo_alteracao === 'troca_individual') {
          const a = Number(alt.militar_a_id);
          const b = alt.militar_b_id ? Number(alt.militar_b_id) : null;
          if (alt.dia_original_a === dStr) {
            diaMilitars = diaMilitars.filter(id => id !== a);
            marcar(alt.detalhes || 'Troca Individual (Saída)');
          }
          if (alt.dia_original_b === dStr) {
            if (b !== null) {
              const substituido = diaMilitars.includes(b);
              diaMilitars = diaMilitars.map(id => (id === b ? a : id));
              if (!substituido && !diaMilitars.includes(a)) diaMilitars.push(a);
            } else if (!diaMilitars.includes(a)) {
              diaMilitars.push(a);
            }
            marcar(alt.detalhes || 'Troca Individual (Entrada)');
          }
        } else if (alt.tipo_alteracao === 'desligamento_transferencia') {
          if (alt.data_vigencia && dStr >= alt.data_vigencia && alt.militar_a_id) {
            const a = Number(alt.militar_a_id);
            if (diaMilitars.includes(a)) {
              diaMilitars = diaMilitars.filter(id => id !== a);
              marcar(alt.detalhes || `Desligamento a partir de ${alt.data_vigencia}`);
            }
          }
        }
      });

      swaps.forEach(swap => {
        if (swap?.approval_status && swap.approval_status !== 'Aprovado') return;
        const pa = Number(swap.personnel_id);
        const pb = Number(swap.swap_with_personnel_id);
        const chave = `${pa}:${pb}:${String(swap.date_a_gives_to_b || '')}:${String(swap.date_b_gives_to_a || '')}`;
        if (chavesTroca.has(chave)) return;
        if (swap.date_a_gives_to_b === dStr) {
          diaMilitars = diaMilitars.filter(id => id !== pa);
          if (pb && !diaMilitars.includes(pb)) diaMilitars.push(pb);
          marcar(`Troca: ${swap.reason || 'aprovada'}`);
        }
        if (swap.date_b_gives_to_a === dStr) {
          diaMilitars = diaMilitars.filter(id => id !== pb);
          if (!diaMilitars.includes(pa)) diaMilitars.push(pa);
          marcar(`Troca: ${swap.reason || 'aprovada'}`);
        }
      });

      exceptions.forEach(exc => {
        if (!exc || exc.date !== dStr || !exc.personnel_id) return;
        const id = Number(exc.personnel_id);
        if (exc.type === 'ADD') {
          if (!diaMilitars.includes(id)) diaMilitars.push(id);
          marcar(exc.reason || 'Ajuste manual (adição)');
        } else if (exc.type === 'REMOVE') {
          diaMilitars = diaMilitars.filter(m => m !== id);
          marcar(exc.reason || 'Ajuste manual (remoção)');
        }
      });

      allEntries.push({
        data: dStr,
        equipe: `Turma ${guarnicaoDaVez.codigo}`,
        militares: Array.from(new Set(diaMilitars)),
        shift_type: shiftType as Escala['shift_type'],
        is_folga: false,
        manual_override: manualOverride || undefined,
        override_reason: overrideReason,
        turma: guarnicaoDaVez.codigo,
      });
    }
  }

  return allEntries;
};
