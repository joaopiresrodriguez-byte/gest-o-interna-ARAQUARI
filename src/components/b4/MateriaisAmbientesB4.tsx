import React, { useMemo, useState } from 'react';
import { LocalEquipamento, Personnel, Vehicle } from '../../services/types';
import { ATIVIDADES_B4, getAtividadeMeta } from '../../config/atividadesB4';

interface MateriaisAmbientesB4Props {
  fleet: Vehicle[];
  locais: LocalEquipamento[];
  personnelList: Personnel[];
  isEditor: boolean;
  onNovoMaterial: () => void;
  onNovoAmbiente: () => void;
  onVerLocal: (local: LocalEquipamento) => void;
  onVerViatura?: (viatura: Vehicle) => void;
  onAbrirQrCodeLocal: (local: LocalEquipamento) => void;
  onEditarItem: (item: Vehicle) => void;
}

const semPatrimonioValido = (pat?: string) => {
  if (!pat || !pat.trim()) return true;
  const num = Number(pat.trim());
  if (!Number.isNaN(num) && num <= 0) return true;
  return false;
};

export const MateriaisAmbientesB4: React.FC<MateriaisAmbientesB4Props> = ({
  fleet,
  locais,
  personnelList,
  isEditor,
  onNovoMaterial,
  onNovoAmbiente,
  onVerLocal,
  onAbrirQrCodeLocal,
  onEditarItem,
}) => {
  const [viewMode, setViewMode] = useState<'ambiente' | 'atividade'>('ambiente');
  const [busca, setBusca] = useState('');
  const [filtroAmbiente, setFiltroAmbiente] = useState<string>('todos');
  const [filtroAtividade, setFiltroAtividade] = useState<string>('todas');

  // Apenas equipamentos/materiais (sem viaturas) e com patrimônio vazio, 0 ou <= 0
  const materiais = useMemo(
    () => fleet.filter((item) => item.type !== 'Viatura' && semPatrimonioValido(item.patrimonio_number)),
    [fleet]
  );

  const materiaisFiltrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return materiais.filter((m) => {
      if (filtroAmbiente !== 'todos' && m.local_id !== filtroAmbiente) return false;
      if (filtroAtividade !== 'todas' && !(m.atividades || []).includes(filtroAtividade)) return false;
      if (!q) return true;
      return (
        (m.name || '').toLowerCase().includes(q) ||
        (m.brand || '').toLowerCase().includes(q) ||
        (m.local?.nome || m.location || '').toLowerCase().includes(q)
      );
    });
  }, [materiais, busca, filtroAmbiente, filtroAtividade]);

  const getResponsaveisAtividade = (ativId: string) =>
    personnelList.filter((p) => (p.atividades_responsavel || []).includes(ativId));

  return (
    <div className="space-y-6">
      {/* Toolbar + View Switcher */}
      <div className="bg-white p-4 rounded-xl border border-rustic-border flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative w-full sm:w-64">
              <span className="material-symbols-outlined absolute left-3 top-2.5 text-stone-400 text-[18px]">search</span>
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar material, marca ou ambiente..."
                className="w-full h-10 pl-9 pr-4 rounded-lg border border-rustic-border text-xs font-medium focus:outline-none focus:border-primary"
              />
            </div>

            <select
              value={filtroAmbiente}
              onChange={(e) => setFiltroAmbiente(e.target.value)}
              className="w-full sm:w-48 h-10 px-3 rounded-lg border border-rustic-border text-xs font-bold text-stone-700 bg-white"
            >
              <option value="todos">Todos os Ambientes ({locais.length})</option>
              {locais.map((loc) => (
                <option key={loc.id} value={loc.id}>{loc.nome}</option>
              ))}
            </select>

            <select
              value={filtroAtividade}
              onChange={(e) => setFiltroAtividade(e.target.value)}
              className="w-full sm:w-56 h-10 px-3 rounded-lg border border-rustic-border text-xs font-bold text-stone-700 bg-white"
            >
              <option value="todas">Todas as Atividades</option>
              {ATIVIDADES_B4.map((ativ) => {
                const resps = getResponsaveisAtividade(ativ);
                const respLabel = resps.length > 0 ? ` — Resp: ${resps.map((r) => r.war_name || r.name).join(', ')}` : '';
                return (
                  <option key={ativ} value={ativ}>
                    {ativ}{respLabel}
                  </option>
                );
              })}
            </select>
          </div>

          {isEditor && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onNovoAmbiente}
                className="px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">add_location_alt</span>
                Novo Ambiente
              </button>
              <button
                type="button"
                onClick={onNovoMaterial}
                className="px-4 py-2.5 bg-primary text-on-primary rounded-xl text-xs font-black uppercase tracking-wider shadow-md hover:brightness-110 transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">add</span>
                Novo Material
              </button>
            </div>
          )}
        </div>

        {/* View Switcher */}
        <div className="flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-stone-100">
          <div className="flex bg-stone-100 p-1 rounded-xl border border-stone-200 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setViewMode('ambiente')}
              className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                viewMode === 'ambiente' ? 'bg-white text-primary shadow-xs' : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">domain</span>
              Por Ambiente ({locais.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('atividade')}
              className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                viewMode === 'atividade' ? 'bg-white text-primary shadow-xs' : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">local_fire_department</span>
              Por Atividade & Responsável
            </button>
          </div>
          <span className="text-xs font-bold text-stone-500">
            {materiaisFiltrados.length} material(is) sem tombamento
          </span>
        </div>
      </div>

      {/* MODO 1: Por Ambiente */}
      {viewMode === 'ambiente' && (
        <div className="space-y-6">
          {/* Ambientes Físicos */}
          <div className="bg-white rounded-2xl border border-rustic-border p-5 space-y-4">
            <h3 className="text-sm font-black uppercase tracking-wider text-stone-800 flex items-center gap-2">
              <span className="material-symbols-outlined text-emerald-600">apartment</span>
              Ambientes Físicos ({locais.length})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {locais.map((loc) => {
                const count = materiaisFiltrados.filter((m) => m.local_id === loc.id).length;
                return (
                  <div
                    key={loc.id}
                    className={`p-3.5 rounded-xl border flex items-center justify-between gap-2 transition-all ${
                      filtroAmbiente === loc.id
                        ? 'border-primary bg-primary-tint/30'
                        : 'border-stone-200 hover:border-emerald-400 bg-stone-50/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setFiltroAmbiente(filtroAmbiente === loc.id ? 'todos' : loc.id)}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <p className="text-xs font-black text-stone-900 truncate">{loc.nome}</p>
                      <p className="text-[11px] font-bold text-emerald-700">{count} item(ns)</p>
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onVerLocal(loc)}
                        title="Filtrar na listagem"
                        className="p-1.5 rounded-lg hover:bg-stone-200 text-stone-500 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px]">open_in_new</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onAbrirQrCodeLocal(loc)}
                        title="QR Code do Ambiente"
                        className="p-1.5 rounded-lg hover:bg-stone-200 text-stone-500 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px]">qr_code_2</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Lista de Materiais Filtrados (exibida ao selecionar um ambiente ou buscar) */}
          {(filtroAmbiente !== 'todos' || busca.trim() !== '' || filtroAtividade !== 'todas') && (
            <div className="bg-white rounded-2xl border border-rustic-border overflow-hidden shadow-xs">
              <div className="px-5 py-3.5 bg-stone-50 border-b border-stone-200 flex items-center justify-between">
                <h4 className="text-xs font-black uppercase tracking-wider text-stone-700">
                  Equipamentos & Materiais ({materiaisFiltrados.length})
                </h4>
                {filtroAmbiente !== 'todos' && (
                  <button
                    type="button"
                    onClick={() => setFiltroAmbiente('todos')}
                    className="text-xs font-bold text-primary hover:underline cursor-pointer"
                  >
                    Fechar lista do ambiente
                  </button>
                )}
              </div>
              <div className="divide-y divide-stone-100">
                {materiaisFiltrados.length === 0 ? (
                  <div className="p-8 text-center text-xs text-stone-400 italic">
                    Nenhum material encontrado com os filtros atuais.
                  </div>
                ) : (
                  materiaisFiltrados.map((item) => (
                    <div key={item.id} className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-stone-50/70">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-stone-900 truncate">{item.name}</p>
                        <p className="text-[11px] text-stone-500">
                          Ambiente: {item.local?.nome || item.location || 'Não definido'} • Qtd: {item.quantidade ?? 1}
                          {item.brand ? ` • Marca: ${item.brand}` : ''}
                        </p>
                      </div>
                      {isEditor && (
                        <button
                          type="button"
                          onClick={() => onEditarItem(item)}
                          className="px-2.5 py-1.5 rounded-lg border border-stone-200 hover:bg-stone-100 text-xs font-bold text-stone-700 cursor-pointer shrink-0"
                        >
                          Editar
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODO 2: Por Atividade Operacional */}
      {viewMode === 'atividade' && (
        <div className="space-y-4">
          {ATIVIDADES_B4.filter((a) => filtroAtividade === 'todas' || a === filtroAtividade).map((ativ) => {
            const meta = getAtividadeMeta(ativ);
            const itensDaAtividade = materiaisFiltrados.filter((m) =>
              (m.atividades || []).includes(ativ)
            );
            const responsaveis = getResponsaveisAtividade(ativ);

            return (
              <div key={ativ} className="bg-white rounded-2xl border border-rustic-border overflow-hidden shadow-xs">
                <div className="px-5 py-4 bg-stone-50 border-b border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="material-symbols-outlined text-primary">{meta?.icon || 'category'}</span>
                    <div>
                      <h4 className="text-sm font-black text-stone-900">{ativ}</h4>
                      <p className="text-[11px] text-stone-500 font-medium">
                        {itensDaAtividade.length} equipamento(s) / material(is)
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-black uppercase text-stone-400">Responsável:</span>
                    {responsaveis.length > 0 ? (
                      responsaveis.map((r) => (
                        <span
                          key={r.id}
                          className="px-2.5 py-0.5 rounded-full bg-primary-tint text-primary text-[11px] font-bold"
                        >
                          {r.rank} {r.war_name || r.name}
                        </span>
                      ))
                    ) : (
                      <span className="text-[11px] text-stone-400 italic">Não definido</span>
                    )}
                  </div>
                </div>

                {itensDaAtividade.length > 0 ? (
                  <div className="divide-y divide-stone-100">
                    {itensDaAtividade.map((item) => (
                      <div key={item.id} className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-stone-50/70">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-stone-900 truncate">{item.name}</p>
                          <p className="text-[11px] text-stone-500">
                            Ambiente: {item.local?.nome || item.location || 'Não definido'} • Qtd: {item.quantidade ?? 1}
                          </p>
                        </div>
                        {isEditor && (
                          <button
                            type="button"
                            onClick={() => onEditarItem(item)}
                            className="px-2.5 py-1.5 rounded-lg border border-stone-200 hover:bg-stone-100 text-xs font-bold text-stone-700 cursor-pointer shrink-0"
                          >
                            Editar
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 text-xs text-stone-400 italic">Nenhum material vinculado a esta atividade.</div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default MateriaisAmbientesB4;
