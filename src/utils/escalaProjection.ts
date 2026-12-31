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

export interface ProjecaoEscalaConfig {
  startDate: string;
  teams: { name: string; personnelIds: number[] }[];
}

export const projetarEscalaMes = (
  month: string,
  config: ProjecaoEscalaConfig | null | undefined,
): Omit<Escala, 'id' | 'created_at'>[] => {
  if (!config || !config.teams || config.teams.length === 0) return [];
  const [ano, mes] = month.split('-').map(Number);
  if (!ano || !mes) return [];
  const daysInMonth = new Date(ano, mes, 0).getDate();
  const anchorDate = config.startDate || new Date().toISOString().split('T')[0];
  const teamCount = config.teams.length;
  const entries: Omit<Escala, 'id' | 'created_at'>[] = [];

  for (let d = 1; d <= daysInMonth; d++) {
    const dStr = `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    let idx: number | null = null;
    for (let i = 0; i < teamCount; i++) {
      const teamAnchor = new Date(anchorDate + 'T00:00:00');
      teamAnchor.setDate(teamAnchor.getDate() + i);
      const dayDate = new Date(dStr + 'T00:00:00');
      const diffDays = Math.floor((dayDate.getTime() - teamAnchor.getTime()) / MS_POR_DIA);
      const mod = ((diffDays % teamCount) + teamCount) % teamCount;
      if (mod === 0) { idx = i; break; }
    }
    if (idx === null) {
      const base = new Date(anchorDate + 'T00:00:00');
      const dayDate = new Date(dStr + 'T00:00:00');
      const diffDays = Math.floor((dayDate.getTime() - base.getTime()) / MS_POR_DIA);
      idx = ((diffDays % teamCount) + teamCount) % teamCount;
    }
    const team = config.teams[idx];
    const codigo = mapNomeToCodigo(team.name) || (String.fromCharCode(65 + idx) as CodigoGuarnicao);
    const membros = Array.isArray(team.personnelIds) ? team.personnelIds.map(Number).filter(n => !isNaN(n)) : [];
    entries.push({
      data: dStr,
      equipe: `Turma ${codigo}`,
      militares: membros,
      shift_type: '24x72',
      is_folga: false,
      turma: codigo,
    });
  }
  return entries;
};
