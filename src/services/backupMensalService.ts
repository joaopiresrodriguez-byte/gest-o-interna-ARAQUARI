/**
 * backupMensalService.ts — Backup mensal sob demanda (CSV), substituto da antiga
 * sincronização Google Sheets/Calendar (Onda P0-Sync, ver AUDITORIA.md).
 *
 * O banco (Supabase) é a fonte única; este serviço apenas EXPORTA, sob demanda,
 * um retrato do mês em CSVs com allowlist explícita de colunas por tabela:
 * nunca inclui `portal_token`, colunas `sync_*` ou segredos. As leituras passam
 * pela RLS do tenant (cliente `supabase` do usuário logado).
 */
import { supabase } from './supabase';

type Registro = Record<string, unknown>;

function celulaCSV(valor: unknown): string {
    let texto = '';
    if (valor === null || valor === undefined) texto = '';
    else if (Array.isArray(valor)) texto = valor.join(', ');
    else if (typeof valor === 'object') texto = JSON.stringify(valor);
    else texto = String(valor);
    const seguro = texto.replace(/"/g, '""');
    return `"${seguro}"`;
}

/** Monta CSV com separador `;` (padrão já usado nas exportações do B1). Pura/testável. */
export function montarCSV(colunas: string[], registros: Registro[]): string {
    const linhas = [colunas.map(celulaCSV).join(';')];
    for (const reg of registros) {
        linhas.push(colunas.map((c) => celulaCSV(reg[c])).join(';'));
    }
    return linhas.join('\n');
}

function baixarCSV(nomeArquivo: string, csv: string): void {
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', nomeArquivo);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface TabelaBackup {
    tabela: string;
    arquivo: string;
    colunas: string[];
    buscar: (inicio: string, fim: string) => Promise<Registro[]>;
}

function intervaloDoMes(mes: string): { inicio: string; fim: string } {
    const [ano, m] = mes.split('-').map(Number);
    const ultimoDia = new Date(ano, m, 0).getDate();
    return {
        inicio: `${mes}-01`,
        fim: `${mes}-${String(ultimoDia).padStart(2, '0')}`,
    };
}

async function selecionar(
    tabela: string,
    colunas: string[],
    aplicar: (q: any) => any,
): Promise<Registro[]> {
    let query = supabase.from(tabela).select(colunas.join(','));
    query = aplicar(query);
    const { data, error } = await query;
    if (error) throw error;
    return (data as unknown as Registro[]) || [];
}

const TABELAS: TabelaBackup[] = [
    {
        tabela: 'escalas',
        arquivo: 'escalas',
        colunas: ['id', 'data', 'equipe', 'turma', 'militares', 'shift_type', 'manual_override'],
        buscar: (inicio, fim) =>
            selecionar('escalas', ['id', 'data', 'equipe', 'turma', 'militares', 'shift_type', 'manual_override'], (q) =>
                q.gte('data', inicio).lte('data', fim).order('data', { ascending: true }),
            ),
    },
    {
        tabela: 'personnel_vacations',
        arquivo: 'ferias',
        colunas: ['id', 'personnel_id', 'full_name', 'start_date', 'end_date', 'day_count', 'leave_type', 'status'],
        buscar: (inicio, fim) =>
            selecionar('personnel_vacations', ['id', 'personnel_id', 'full_name', 'start_date', 'end_date', 'day_count', 'leave_type', 'status'], (q) =>
                q.lte('start_date', fim).gte('end_date', inicio).order('start_date', { ascending: true }),
            ),
    },
    {
        tabela: 'training_schedule',
        arquivo: 'instrucoes',
        colunas: ['id', 'date', 'time', 'location', 'instructor', 'tema', 'status', 'observacoes'],
        buscar: (inicio, fim) =>
            selecionar('training_schedule', ['id', 'date', 'time', 'location', 'instructor', 'tema', 'status', 'observacoes'], (q) =>
                q.gte('date', inicio).lte('date', fim).order('date', { ascending: true }),
            ),
    },
    {
        tabela: 'daily_missions',
        arquivo: 'missoes',
        colunas: ['id', 'title', 'status', 'mission_date', 'start_time', 'end_time', 'responsible_name', 'priority'],
        buscar: (inicio, fim) =>
            selecionar('daily_missions', ['id', 'title', 'status', 'mission_date', 'start_time', 'end_time', 'responsible_name', 'priority'], (q) =>
                q.gte('mission_date', inicio).lte('mission_date', fim).order('mission_date', { ascending: true }),
            ),
    },
    {
        tabela: 'personnel',
        arquivo: 'efetivo',
        colunas: ['id', 'matricula', 'name', 'war_name', 'rank', 'status', 'type', 'email', 'phone'],
        buscar: () =>
            selecionar('personnel', ['id', 'matricula', 'name', 'war_name', 'rank', 'status', 'type', 'email', 'phone'], (q) =>
                q.order('name', { ascending: true }),
            ),
    },
    {
        tabela: 'fleet',
        arquivo: 'frota',
        colunas: ['id', 'name', 'type', 'plate', 'status', 'patrimonio_number', 'location', 'brand', 'year'],
        buscar: () =>
            selecionar('fleet', ['id', 'name', 'type', 'plate', 'status', 'patrimonio_number', 'location', 'brand', 'year'], (q) =>
                q.order('name', { ascending: true }),
            ),
    },
];

export interface ResultadoBackupMensal {
    mes: string;
    arquivos: { nome: string; total: number }[];
    falhas: string[];
}

/**
 * Baixa um CSV por tabela referente ao mês (escalas/férias/instruções/missões
 * filtrados pelo mês; efetivo/frota = retrato atual). Uma tabela que falhe não
 * interrompe as demais — o retorno lista o que foi gerado e o que falhou.
 */
export async function gerarBackupMensal(mes: string): Promise<ResultadoBackupMensal> {
    const { inicio, fim } = intervaloDoMes(mes);
    const resultado: ResultadoBackupMensal = { mes, arquivos: [], falhas: [] };

    for (const tab of TABELAS) {
        try {
            const registros = await tab.buscar(inicio, fim);
            baixarCSV(`backup_${tab.arquivo}_${mes}.csv`, montarCSV(tab.colunas, registros));
            resultado.arquivos.push({ nome: tab.arquivo, total: registros.length });
        } catch (err) {
            console.warn(`[BackupMensal] Falha ao exportar ${tab.tabela}:`, err);
            resultado.falhas.push(tab.tabela);
        }
        // Pequena pausa: alguns navegadores bloqueiam downloads simultâneos.
        await new Promise((resolve) => setTimeout(resolve, 350));
    }

    return resultado;
}
