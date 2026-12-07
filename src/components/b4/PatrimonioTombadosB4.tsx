import React, { useMemo, useState } from 'react';
import { Vehicle } from '../../services/types';
import BaixaPatrimonio from './BaixaPatrimonio';

interface PatrimonioTombadosB4Props {
  fleet: Vehicle[];
  isEditor: boolean;
  onCadastrarPatrimonio: () => void;
  onEditarItem: (item: Vehicle) => void;
}

export const PatrimonioTombadosB4: React.FC<PatrimonioTombadosB4Props> = ({
  fleet,
  isEditor,
  onCadastrarPatrimonio,
  onEditarItem,
}) => {
  const [subTab, setSubTab] = useState<'tombados' | 'baixa'>('tombados');
  const [busca, setBusca] = useState('');
  const [filtroTipo, setFiltroTipo] = useState<string>('todos');
  const [apenasComPatrimonio, setApenasComPatrimonio] = useState(true);

  const kpis = useMemo(() => {
    const comPatrimonio = fleet.filter((f) => Boolean(f.patrimonio_number?.trim()));
    const semPatrimonio = fleet.filter((f) => !f.patrimonio_number?.trim());
    const viaturasTombadas = comPatrimonio.filter((f) => f.type === 'Viatura').length;
    const equipamentosTombados = comPatrimonio.filter((f) => f.type !== 'Viatura').length;
    return {
      totalTombados: comPatrimonio.length,
      viaturasTombadas,
      equipamentosTombados,
      semPatrimonio: semPatrimonio.length,
    };
  }, [fleet]);

  const itensFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return fleet.filter((item) => {
      const temPatrimonio = Boolean(item.patrimonio_number?.trim());
      if (apenasComPatrimonio && !temPatrimonio) return false;
      if (!apenasComPatrimonio && temPatrimonio) return false;

      if (filtroTipo !== 'todos' && item.type !== filtroTipo) return false;
      if (!q) return true;
      return (
        (item.patrimonio_number || '').toLowerCase().includes(q) ||
        (item.name || '').toLowerCase().includes(q) ||
        (item.nf_number || '').toLowerCase().includes(q) ||
        (item.brand || '').toLowerCase().includes(q)
      );
    });
  }, [fleet, busca, filtroTipo, apenasComPatrimonio]);

  return (
    <div className="space-y-6">
      {/* Sub-navegação interna */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex bg-stone-100 p-1 rounded-xl border border-stone-200 w-fit">
          <button
            type="button"
            onClick={() => setSubTab('tombados')}
            className={`px-4 py-2 rounded-lg text-xs font-black uppercase transition-all cursor-pointer ${
              subTab === 'tombados' ? 'bg-white text-primary shadow-xs' : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            Bens Tombados
          </button>
          <button
            type="button"
            onClick={() => setSubTab('baixa')}
            className={`px-4 py-2 rounded-lg text-xs font-black uppercase transition-all cursor-pointer ${
              subTab === 'baixa' ? 'bg-white text-primary shadow-xs' : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            Baixa de Patrimônio
          </button>
        </div>

        {isEditor && subTab === 'tombados' && (
          <button
            type="button"
            onClick={onCadastrarPatrimonio}
            className="px-4 py-2.5 bg-primary text-on-primary rounded-xl text-xs font-black uppercase tracking-wider shadow-md hover:brightness-110 transition-all flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
          >
            <span className="material-symbols-outlined text-[18px]">add</span>
            Cadastrar Patrimônio
          </button>
        )}
      </div>

      {subTab === 'baixa' ? (
        <BaixaPatrimonio />
      ) : (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-xl border border-rustic-border shadow-xs">
              <p className="text-[10px] font-black uppercase text-stone-400">Com Nº de Patrimônio</p>
              <p className="text-2xl font-black text-stone-900 mt-1">{kpis.totalTombados}</p>
            </div>
            <div className="bg-blue-50/70 p-4 rounded-xl border border-blue-200 shadow-xs">
              <p className="text-[10px] font-black uppercase text-blue-700">Viaturas Tombadas</p>
              <p className="text-2xl font-black text-blue-900 mt-1">{kpis.viaturasTombadas}</p>
            </div>
            <div className="bg-emerald-50/70 p-4 rounded-xl border border-emerald-200 shadow-xs">
              <p className="text-[10px] font-black uppercase text-emerald-700">Equip./Materiais Tombados</p>
              <p className="text-2xl font-black text-emerald-900 mt-1">{kpis.equipamentosTombados}</p>
            </div>
            <div className="bg-amber-50/70 p-4 rounded-xl border border-amber-200 shadow-xs">
              <p className="text-[10px] font-black uppercase text-amber-700">Sem Nº de Patrimônio</p>
              <p className="text-2xl font-black text-amber-900 mt-1">{kpis.semPatrimonio}</p>
            </div>
          </div>

          {/* Filtros */}
          <div className="bg-white p-4 rounded-xl border border-rustic-border flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-center gap-2.5 flex-1">
              <div className="relative w-full sm:w-80">
                <span className="material-symbols-outlined absolute left-3 top-2.5 text-stone-400 text-[18px]">search</span>
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar por Nº Patrimônio, Nome ou NF..."
                  className="w-full h-10 pl-9 pr-4 rounded-lg border border-rustic-border text-xs font-medium focus:outline-none focus:border-primary"
                />
              </div>
              <select
                value={filtroTipo}
                onChange={(e) => setFiltroTipo(e.target.value)}
                className="w-full sm:w-44 h-10 px-3 rounded-lg border border-rustic-border text-xs font-bold text-stone-700 bg-white"
              >
                <option value="todos">Todos os Tipos</option>
                <option value="Viatura">Viatura</option>
                <option value="Equipamento">Equipamento</option>
                <option value="Material">Material</option>
                <option value="Outro">Outro</option>
              </select>
            </div>

            <label className="flex items-center gap-2 text-xs font-bold text-stone-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={apenasComPatrimonio}
                onChange={(e) => setApenasComPatrimonio(e.target.checked)}
                className="rounded text-primary focus:ring-primary"
              />
              <span>Exibir apenas itens COM Nº de Patrimônio</span>
            </label>
          </div>

          {/* Tabela Executiva Auditável */}
          <div className="bg-white rounded-2xl border border-rustic-border overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200 text-[10px] font-black uppercase tracking-wider text-stone-500">
                    <th className="px-4 py-3">Nº Patrimônio</th>
                    <th className="px-4 py-3">Nome do Item</th>
                    <th className="px-4 py-3">Tipo</th>
                    <th className="px-4 py-3">Marca</th>
                    <th className="px-4 py-3">Nota Fiscal</th>
                    <th className="px-4 py-3">Localização Atual</th>
                    <th className="px-4 py-3">Status</th>
                    {isEditor && <th className="px-4 py-3 text-right">Ações</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs">
                  {itensFiltrados.length === 0 ? (
                    <tr>
                      <td colSpan={isEditor ? 8 : 7} className="px-4 py-12 text-center text-stone-400 italic">
                        Nenhum bem encontrado com os filtros atuais.
                      </td>
                    </tr>
                  ) : (
                    itensFiltrados.map((item) => (
                      <tr key={item.id} className="hover:bg-stone-50/70">
                        <td className="px-4 py-3 font-mono font-bold">
                          {item.patrimonio_number ? (
                            <span className="px-2 py-0.5 rounded bg-primary-tint text-primary">
                              {item.patrimonio_number}
                            </span>
                          ) : (
                            <span className="text-amber-600 font-sans text-[11px]">Pendente</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-bold text-stone-900">{item.name}</td>
                        <td className="px-4 py-3 text-stone-600">{item.patrimonio_type || item.type}</td>
                        <td className="px-4 py-3 text-stone-600">{item.brand || '—'}</td>
                        <td className="px-4 py-3 font-mono text-stone-600">{item.nf_number || '—'}</td>
                        <td className="px-4 py-3 text-stone-700">{item.local?.nome || item.location || '—'}</td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-stone-100 text-stone-700 uppercase">
                            {item.status}
                          </span>
                        </td>
                        {isEditor && (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => onEditarItem(item)}
                              className="px-2.5 py-1 rounded-lg border border-stone-200 hover:bg-stone-100 text-[11px] font-bold text-stone-700 cursor-pointer"
                            >
                              Editar
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default PatrimonioTombadosB4;
