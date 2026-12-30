import React, { useEffect, useState } from 'react';
import { Personnel } from '../../services/types';
import { GuarnicoesConfig } from './GuarnicoesConfig';
import { listarMesesDoPeriodo } from '../../utils/escalaProjection';
import { toast } from 'sonner';

type PeriodoOption = 'atual' | '3meses' | '6meses' | 'custom';

const PERIODOS: { value: PeriodoOption; label: string }[] = [
  { value: 'atual', label: 'Mês selecionado (1 mês)' },
  { value: '3meses', label: 'Próximos 3 meses' },
  { value: '6meses', label: 'Próximos 6 meses' },
  { value: 'custom', label: 'Intervalo personalizado' },
];

interface ScaleConfigPanelProps {
    personnelList: Personnel[];
    initialAnchorDate?: string;
    onPublish: (month: string, shiftType: string, anchorDate: string, monthsToPublish: { mes: number; ano: number }[]) => void;
}

const ScaleConfigPanel: React.FC<ScaleConfigPanelProps> = ({
    personnelList: _personnelList,
    initialAnchorDate,
    onPublish,
}) => {
    const [month, setMonth] = useState(() => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    });
    const [prevInitialAnchorDate, setPrevInitialAnchorDate] = useState(initialAnchorDate);
    const [anchorDate, setAnchorDate] = useState(() => initialAnchorDate || new Date().toISOString().split('T')[0]);

    if (initialAnchorDate !== prevInitialAnchorDate) {
        setPrevInitialAnchorDate(initialAnchorDate);
        setAnchorDate(initialAnchorDate || new Date().toISOString().split('T')[0]);
    }

    const [shiftType, setShiftType] = useState('24x72');
    const [stats, setStats] = useState({ guarnicoes: 0, membros: 0 });

    const [periodo, setPeriodo] = useState<PeriodoOption>('3meses');
    const [customStart, setCustomStart] = useState(month);
    const [customEnd, setCustomEnd] = useState(() => {
        const d = new Date();
        d.setMonth(d.getMonth() + 5);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    });

    useEffect(() => {
        if (periodo === 'custom') {
            if (month > customEnd) setCustomEnd(month);
            return;
        }
        setCustomStart(month);
        const meses = listarMesesDoPeriodo(month, periodo);
        const ultimo = meses[meses.length - 1];
        if (ultimo) {
            setCustomEnd(`${ultimo.ano}-${String(ultimo.mes).padStart(2, '0')}`);
        }
    }, [month, periodo]);

    const monthsToPublish = listarMesesDoPeriodo(month, periodo, customStart, customEnd);

    const getMonthsForPeriodo = (): { mes: number; ano: number }[] => monthsToPublish;

    const periodoLabel = () => {
        if (monthsToPublish.length === 1) return '1 mês';
        return `${monthsToPublish.length} meses`;
    };

    return (
        <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div>
                    <label className="text-[10px] font-black uppercase text-gray-500 block mb-1">Mês de Referência (Inicial)</label>
                    <input
                        type="month"
                        value={month}
                        onChange={e => setMonth(e.target.value)}
                        className="w-full h-11 px-4 rounded-xl border border-stone-200 text-sm font-bold"
                    />
                </div>
                <div>
                    <label className="text-[10px] font-black uppercase text-gray-400 block mb-1 flex items-center gap-1">
                        Data Âncora (Início Ciclo A) <span className="material-symbols-outlined text-[12px]">help_outline</span>
                    </label>
                    <input
                        type="date"
                        value={anchorDate}
                        onChange={e => setAnchorDate(e.target.value)}
                        className="w-full h-11 px-4 rounded-xl border border-stone-200 text-sm font-bold text-primary"
                    />
                </div>
                <div>
                    <label className="text-[10px] font-black uppercase text-gray-500 block mb-1">Regime de Serviço</label>
                    <select
                        value={shiftType}
                        onChange={e => setShiftType(e.target.value)}
                        className="w-full h-11 px-4 rounded-xl border border-stone-200 text-sm font-bold"
                    >
                        <option value="24x72">24x72 (Padrão)</option>
                        <option value="12x36">12x36</option>
                        <option value="administrative">Administrativo</option>
                    </select>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-end">
                <div>
                    <label className="text-[10px] font-black uppercase text-gray-500 block mb-1">Período de Projeção</label>
                    <select
                        value={periodo}
                        onChange={e => setPeriodo(e.target.value as PeriodoOption)}
                        className="w-full h-11 px-4 rounded-xl border border-stone-200 text-sm font-bold"
                    >
                        {PERIODOS.map(p => (
                            <option key={p.value} value={p.value}>{p.label}</option>
                        ))}
                    </select>
                </div>
                {periodo === 'custom' && (
                    <>
                        <div>
                            <label className="text-[10px] font-black uppercase text-gray-500 block mb-1">Mês Inicial</label>
                            <input
                                type="month"
                                value={customStart}
                                onChange={e => setCustomStart(e.target.value)}
                                className="w-full h-11 px-4 rounded-xl border border-stone-200 text-sm font-bold"
                            />
                        </div>
                        <div>
                            <label className="text-[10px] font-black uppercase text-gray-500 block mb-1">Mês Final</label>
                            <input
                                type="month"
                                value={customEnd}
                                onChange={e => setCustomEnd(e.target.value)}
                                className="w-full h-11 px-4 rounded-xl border border-stone-200 text-sm font-bold"
                            />
                        </div>
                    </>
                )}
            </div>

            {monthsToPublish.length > 0 && (
                <div className="text-xs text-stone-500 bg-stone-50 border border-stone-200 rounded-xl p-3">
                    <strong className="text-stone-700">Meses a projetar:</strong>{' '}
                    {monthsToPublish.map(m => `${String(m.mes).padStart(2, '0')}/${m.ano}`).join(' · ')}
                </div>
            )}

            <GuarnicoesConfig onDataChange={(g, m) => setStats({ guarnicoes: g, membros: m })} />

            {stats.membros === 0 ? (
                <div className="flex items-center gap-2 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">
                    <span className="material-symbols-outlined text-[16px] text-amber-500">warning</span>
                    <span><strong>Atenção:</strong> Nenhuma turma possui militares. Adicione militares às turmas antes de publicar a escala.</span>
                </div>
            ) : (
                <div className="flex items-center gap-2 p-3 bg-green-50 border border-green-200 rounded-xl text-xs text-green-800">
                    <span className="material-symbols-outlined text-[16px] text-green-500">check_circle</span>
                    <span><strong>✅ {stats.guarnicoes} guarnições configuradas com {stats.membros} militares</strong></span>
                </div>
            )}

            <div className="flex justify-end gap-3 pt-4 border-t border-stone-100">
                <button
                    onClick={() => {
                        if (stats.membros === 0) {
                            toast.error('Adicione integrantes às equipes/guarnições antes de publicar!');
                            return;
                        }
                        if (monthsToPublish.length === 0) {
                            toast.error('Selecione um período válido para projetar a escala!');
                            return;
                        }
                        onPublish(month, shiftType, anchorDate, getMonthsForPeriodo());
                    }}
                    disabled={stats.membros === 0 || monthsToPublish.length === 0}
                    className={`px-8 py-3.5 font-black text-xs rounded-xl transition-all uppercase tracking-widest ${stats.membros === 0 || monthsToPublish.length === 0 ? 'bg-stone-300 text-stone-500 cursor-not-allowed' : 'bg-primary text-white hover:shadow-lg shadow-primary/20'}`}
                >
                    Projetar e Publicar Escala ({periodoLabel()})
                </button>
            </div>
        </div>
    );
};

export default ScaleConfigPanel;
