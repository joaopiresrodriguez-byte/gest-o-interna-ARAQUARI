import { describe, it, expect } from 'vitest';
import {
    aggregateEscalasByDate,
    calcularCodigoDoDia,
    listarMesesDoPeriodo,
    mapNomeToCodigo,
    projetarEscalas,
    type GuarnicaoProjetada,
} from '../utils/escalaProjection';
import type { Escala } from '../services/types';

const guarnicoes: GuarnicaoProjetada[] = [
    { id: 'g-a', codigo: 'A', membrosIds: [1, 2], dataAncora: '2026-12-01' },
    { id: 'g-b', codigo: 'B', membrosIds: [3, 4], dataAncora: '2026-12-02' },
    { id: 'g-c', codigo: 'C', membrosIds: [5, 6], dataAncora: '2026-12-03' },
    { id: 'g-d', codigo: 'D', membrosIds: [7, 8], dataAncora: '2026-12-04' },
];

describe('listarMesesDoPeriodo', () => {
    it('projeta meses cruzando a virada do ano sem travar em 1 mês', () => {
        expect(listarMesesDoPeriodo('2026-12', 'atual')).toEqual([{ mes: 12, ano: 2026 }]);
        expect(listarMesesDoPeriodo('2026-12', '3meses')).toEqual([
            { mes: 12, ano: 2026 }, { mes: 1, ano: 2027 }, { mes: 2, ano: 2027 },
        ]);
        expect(listarMesesDoPeriodo('2026-12', '6meses')).toEqual([
            { mes: 12, ano: 2026 }, { mes: 1, ano: 2027 }, { mes: 2, ano: 2027 },
            { mes: 3, ano: 2027 }, { mes: 4, ano: 2027 }, { mes: 5, ano: 2027 },
        ]);
    });

    it('respeita intervalo personalizado e rejeita intervalo invertido', () => {
        expect(listarMesesDoPeriodo('2026-12', 'custom', '2027-02', '2027-04')).toEqual([
            { mes: 2, ano: 2027 }, { mes: 3, ano: 2027 }, { mes: 4, ano: 2027 },
        ]);
        expect(listarMesesDoPeriodo('2026-12', 'custom', '2027-05', '2027-02')).toEqual([]);
    });
});

describe('calcularCodigoDoDia / mapNomeToCodigo', () => {
    it('mantém o ciclo 24x72 contínuo a partir da âncora', () => {
        expect(calcularCodigoDoDia('2026-12-01', '2026-12-01')).toBe('A');
        expect(calcularCodigoDoDia('2026-12-02', '2026-12-01')).toBe('B');
        expect(calcularCodigoDoDia('2027-02-01', '2026-12-01')).toBe('C');
    });

    it('não atribui guarnição A silenciosamente a nomes desconhecidos', () => {
        expect(mapNomeToCodigo('Guarnição Alpha')).toBe('A');
        expect(mapNomeToCodigo('Guarnição Bravo')).toBe('B');
        expect(mapNomeToCodigo('CHARLIE')).toBe('C');
        expect(mapNomeToCodigo('Delta')).toBe('D');
        expect(mapNomeToCodigo('Escala Especial')).toBeNull();
    });
});

describe('projetarEscalas', () => {
    it('gera todos os dias de fevereiro de 2027 em diante', () => {
        const entries = projetarEscalas({
            targetMonths: listarMesesDoPeriodo('2027-02', '3meses'),
            anchorDate: '2026-12-01',
            guarnicoes,
            shiftType: '24x72',
        });
        expect(entries).toHaveLength(28 + 31 + 30);
        expect(entries[0].data).toBe('2027-02-01');
        expect(entries[0].turma).toBe('C');
        expect(entries[0].militares).toEqual([5, 6]);
        expect(entries[entries.length - 1].data).toBe('2027-04-30');
    });

    it('reaplica transferência respeitando a data de vigência', () => {
        const entries = projetarEscalas({
            targetMonths: [{ mes: 2, ano: 2027 }],
            anchorDate: '2026-12-01',
            guarnicoes,
            alteracoes: [{
                tipo_alteracao: 'transferencia_guarnicao',
                militar_a_id: 3,
                guarnicao_origem_id: 'g-b',
                guarnicao_destino_id: 'g-d',
                data_vigencia: '2027-02-15',
                detalhes: 'Transferência para Guarnição D',
            }],
        });
        const diaAntes = entries.find(e => e.data === '2027-02-12')!;
        const diaDepois = entries.find(e => e.data === '2027-02-18')!;
        expect(diaAntes.turma).toBe('B');
        expect(diaAntes.militares).toContain(3);
        expect(diaDepois.turma).toBe('D');
        expect(diaDepois.militares).toContain(3);
        expect(diaDepois.manual_override).toBe(true);
    });

    it('reaplica exceções manuais e evita dupla aplicação de troca mútua', () => {
        const entries = projetarEscalas({
            targetMonths: [{ mes: 2, ano: 2027 }],
            anchorDate: '2026-12-01',
            guarnicoes,
            alteracoes: [{
                tipo_alteracao: 'troca_militares',
                militar_a_id: 3,
                militar_b_id: 7,
                dia_original_a: '2027-02-12',
                dia_original_b: '2027-02-14',
            }],
            swaps: [{
                approval_status: 'Aprovado',
                personnel_id: 3,
                swap_with_personnel_id: 7,
                date_a_gives_to_b: '2027-02-12',
                date_b_gives_to_a: '2027-02-14',
                reason: 'Troca legada',
            }],
            exceptions: [
                { date: '2027-02-12', personnel_id: 99, type: 'ADD', reason: 'Reforço' },
                { date: '2027-02-14', personnel_id: 7, type: 'REMOVE', reason: 'Dispensa' },
            ],
        });
        const diaA = entries.find(e => e.data === '2027-02-12')!;
        const diaB = entries.find(e => e.data === '2027-02-14')!;
        expect(diaA.militares).toContain(7);
        expect(diaA.militares).toContain(99);
        expect(diaA.militares).not.toContain(3);
        expect(diaB.militares).not.toContain(7);
        expect(diaB.militares).toContain(3);
    });
});

describe('aggregateEscalasByDate', () => {
    it('unifica linha BM e linha BC na mesma data e descarta linha BC fantasma', () => {
        const rows: Escala[] = [
            { data: '2027-02-01', equipe: 'BC', turma: '', militares: [] },
            { data: '2027-02-01', equipe: 'Turma B', turma: 'B', militares: [3, 4] },
            { data: '2027-02-01', equipe: 'BC', turma: '', militares: [30, 31] },
        ];
        const agg = aggregateEscalasByDate(rows);
        expect(agg).toHaveLength(1);
        expect(agg[0].turma).toBe('B');
        expect(agg[0].equipe).toBe('Turma B');
        expect(agg[0].militares).toEqual([3, 4, 30, 31]);
    });
});
