import React, { useMemo, useState } from 'react';
import { Vehicle } from '../../services/types';
import { FormWindow } from '../ui/FormWindow';
import { supabase } from '../../services/supabase';
import { toast } from 'sonner';

interface FrotaViaturasB4Props {
  fleet: Vehicle[];
  isEditor: boolean;
  onNovaViatura: () => void;
  onVerMateriais: (viatura: Vehicle) => void;
  onGerenciarCompartimentos: (viatura: Vehicle) => void;
  onAbrirQrCode: (viatura: Vehicle) => void;
  onEditarViatura: (viatura: Vehicle) => void;
  onReload?: () => void;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  active: { label: 'QAP (Operante)', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  maintenance: { label: 'Manutenção', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  down: { label: 'Baixada', cls: 'bg-red-100 text-red-800 border-red-200' },
  cautelado: { label: 'Cautelado', cls: 'bg-blue-100 text-blue-800 border-blue-200' },
};

export const FrotaViaturasB4: React.FC<FrotaViaturasB4Props> = ({
  fleet,
  isEditor,
  onNovaViatura,
  onVerMateriais,
  onGerenciarCompartimentos,
  onAbrirQrCode,
  onEditarViatura,
  onReload,
}) => {
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<string>('todos');
  const [manutencaoViatura, setManutencaoViatura] = useState<Vehicle | null>(null);
  const [manutStatus, setManutStatus] = useState<Vehicle['status']>('active');
  const [manutKm, setManutKm] = useState<string>('');
  const [manutRevisao, setManutRevisao] = useState<string>('');
  const [manutOleo, setManutOleo] = useState<string>('');
  const [manutDescricao, setManutDescricao] = useState<string>('');
  const [manutEmpenho, setManutEmpenho] = useState<string>('');
  const [manutValor, setManutValor] = useState<string>('');
  const [salvandoManut, setSalvandoManut] = useState(false);

  const abrirManutencao = (v: Vehicle) => {
    setManutencaoViatura(v);
    setManutStatus(v.status || 'active');
    setManutKm(v.current_km !== undefined && v.current_km !== null ? String(v.current_km) : '');
    setManutRevisao(v.last_revision || '');
    setManutOleo(v.oil_type || '');
    setManutDescricao('');
    setManutEmpenho('');
    setManutValor('');
  };

  const salvarManutencao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manutencaoViatura) return;
    setSalvandoManut(true);
    try {
      const resumoManut = [
        manutDescricao.trim() ? `Serviço: ${manutDescricao.trim()}` : '',
        manutEmpenho.trim() ? `Empenho: ${manutEmpenho.trim()}` : '',
        manutValor.trim() ? `Valor: R$ ${manutValor.trim()}` : '',
      ].filter(Boolean).join(' | ');

      const updatedDetails = resumoManut
        ? `${manutencaoViatura.details ? manutencaoViatura.details + '\n' : ''}[Manutenção ${new Date().toLocaleDateString('pt-BR')}] ${resumoManut}`
        : manutencaoViatura.details;

      const { error } = await supabase
        .from('fleet')
        .update({
          status: manutStatus,
          current_km: manutKm ? Number(manutKm) : null,
          last_revision: manutRevisao || null,
          oil_type: manutOleo.trim() || null,
          details: updatedDetails || null,
        })
        .eq('id', manutencaoViatura.id);

      if (error) throw error;
      toast.success(`Manutenção de ${manutencaoViatura.name} atualizada!`);
      setManutencaoViatura(null);
      onReload?.();
    } catch (err: any) {
      toast.error('Erro ao salvar manutenção: ' + (err?.message || err));
    } finally {
      setSalvandoManut(false);
    }
  };

  const excluirViatura = async (v: Vehicle) => {
    if (!window.confirm(`Tem certeza que deseja excluir a viatura "${v.name}"? Esta ação não pode ser desfeita.`)) return;
    try {
      const { error } = await supabase.from('fleet').delete().eq('id', v.id);
      if (error) throw error;
      toast.success(`Viatura ${v.name} excluída com sucesso!`);
      onReload?.();
    } catch (err: any) {
      toast.error('Erro ao excluir viatura: ' + (err?.message || err));
    }
  };

  const viaturas = useMemo(
    () => fleet.filter((item) => item.type === 'Viatura'),
    [fleet]
  );

  const kpis = useMemo(() => {
    const total = viaturas.length;
    const qap = viaturas.filter((v) => v.status === 'active').length;
    const manutencao = viaturas.filter((v) => v.status === 'maintenance').length;
    const baixadas = viaturas.filter((v) => v.status === 'down').length;
    return { total, qap, manutencao, baixadas };
  }, [viaturas]);

  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return viaturas.filter((v) => {
      if (filtroStatus !== 'todos' && v.status !== filtroStatus) return false;
      if (!q) return true;
      return (
        (v.name || '').toLowerCase().includes(q) ||
        (v.plate || '').toLowerCase().includes(q) ||
        (v.brand || '').toLowerCase().includes(q)
      );
    });
  }, [viaturas, busca, filtroStatus]);

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-rustic-border shadow-xs">
          <p className="text-[10px] font-black uppercase text-stone-400">Total de Viaturas</p>
          <p className="text-2xl font-black text-stone-900 mt-1">{kpis.total}</p>
        </div>
        <div className="bg-emerald-50/70 p-4 rounded-xl border border-emerald-200 shadow-xs">
          <p className="text-[10px] font-black uppercase text-emerald-700">Operantes (QAP)</p>
          <p className="text-2xl font-black text-emerald-900 mt-1">{kpis.qap}</p>
        </div>
        <div className="bg-amber-50/70 p-4 rounded-xl border border-amber-200 shadow-xs">
          <p className="text-[10px] font-black uppercase text-amber-700">Em Manutenção</p>
          <p className="text-2xl font-black text-amber-900 mt-1">{kpis.manutencao}</p>
        </div>
        <div className="bg-red-50/70 p-4 rounded-xl border border-red-200 shadow-xs">
          <p className="text-[10px] font-black uppercase text-red-700">Baixadas</p>
          <p className="text-2xl font-black text-red-900 mt-1">{kpis.baixadas}</p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-rustic-border">
        <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full sm:w-auto">
          <div className="relative w-full sm:w-72">
            <span className="material-symbols-outlined absolute left-3 top-2.5 text-stone-400 text-[18px]">search</span>
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar prefixo, placa ou marca..."
              className="w-full h-10 pl-9 pr-4 rounded-lg border border-rustic-border text-xs font-medium focus:outline-none focus:border-primary"
            />
          </div>
          <select
            value={filtroStatus}
            onChange={(e) => setFiltroStatus(e.target.value)}
            className="w-full sm:w-44 h-10 px-3 rounded-lg border border-rustic-border text-xs font-bold text-stone-700 bg-white"
          >
            <option value="todos">Todos os Status</option>
            <option value="active">QAP (Operante)</option>
            <option value="maintenance">Em Manutenção</option>
            <option value="down">Baixada</option>
          </select>
        </div>

        {isEditor && (
          <button
            type="button"
            onClick={onNovaViatura}
            className="px-4 py-2.5 bg-primary text-on-primary rounded-xl text-xs font-black uppercase tracking-wider shadow-md hover:brightness-110 transition-all flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]">add</span>
            Nova Viatura
          </button>
        )}
      </div>

      {/* Grid de Viaturas */}
      {filtradas.length === 0 ? (
        <div className="py-16 text-center bg-stone-50 rounded-2xl border-2 border-dashed border-stone-200 text-stone-400 text-sm font-medium">
          Nenhuma viatura encontrada com os filtros atuais.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtradas.map((v) => {
            const st = STATUS_BADGE[v.status] || STATUS_BADGE.active;
            return (
              <div
                key={v.id}
                className="bg-white rounded-2xl border border-rustic-border shadow-xs hover:shadow-md transition-all p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-lg font-black text-stone-900 truncate">{v.name}</h3>
                      <p className="text-xs text-stone-500 font-medium truncate">
                        {[v.brand, v.year].filter(Boolean).join(' • ') || 'Viatura Operacional'}
                      </p>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase border shrink-0 ${st.cls}`}>
                      {st.label}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {v.plate && (
                      <span className="px-2.5 py-1 rounded-md bg-slate-900 text-white font-mono text-xs font-bold tracking-widest border border-slate-700">
                        {v.plate.toUpperCase()}
                      </span>
                    )}
                    {v.current_km !== undefined && v.current_km !== null && (
                      <span className="px-2.5 py-1 rounded-md bg-stone-100 text-stone-700 text-xs font-bold">
                        {Number(v.current_km).toLocaleString('pt-BR')} km
                      </span>
                    )}
                    {v.oil_type && (
                      <span className="px-2.5 py-1 rounded-md bg-amber-50 text-amber-800 text-[11px] font-bold">
                        Óleo: {v.oil_type}
                      </span>
                    )}
                    {v.last_revision && (
                      <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 text-[11px] font-bold">
                        Revisão: {new Date(v.last_revision + 'T12:00:00').toLocaleDateString('pt-BR')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-stone-100 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onVerMateriais(v)}
                    className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">inventory_2</span>
                    Materiais
                  </button>
                  <button
                    type="button"
                    onClick={() => onGerenciarCompartimentos(v)}
                    className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">view_module</span>
                    Compartimentos
                  </button>
                  <button
                    type="button"
                    onClick={() => onAbrirQrCode(v)}
                    className="px-3 py-2 rounded-xl border border-stone-200 hover:bg-stone-50 text-stone-700 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">qr_code_2</span>
                    QR Code
                  </button>
                  {isEditor && (
                    <button
                      type="button"
                      onClick={() => abrirManutencao(v)}
                      className="px-3 py-2 rounded-xl border border-amber-200 bg-amber-50/70 hover:bg-amber-100 text-amber-900 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]">build</span>
                      Manutenção
                    </button>
                  )}
                  {isEditor && (
                    <>
                      <button
                        type="button"
                        onClick={() => onEditarViatura(v)}
                        className="px-3 py-2 rounded-xl border border-stone-200 hover:bg-stone-50 text-stone-700 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[16px]">edit</span>
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => excluirViatura(v)}
                        className="px-3 py-2 rounded-xl border border-red-200 bg-red-50/60 hover:bg-red-100 text-red-700 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[16px]">delete</span>
                        Excluir
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de Manutenção Periódica */}
      <FormWindow
        isOpen={Boolean(manutencaoViatura)}
        onClose={() => setManutencaoViatura(null)}
        variant="modal"
        size="md"
        title={`Manutenção Periódica — ${manutencaoViatura?.name || ''}`}
        subtitle="Atualize status operacional, quilometragem, última revisão e óleo"
        icon="build"
        onSubmit={salvarManutencao}
        submitLabel="Salvar Manutenção"
        isSubmitting={salvandoManut}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">Status Operacional</label>
            <select
              value={manutStatus}
              onChange={(e) => setManutStatus(e.target.value as Vehicle['status'])}
              className="w-full h-10 px-3 rounded-lg border border-stone-300 text-sm font-bold text-stone-800 bg-white"
            >
              <option value="active">QAP (Operante)</option>
              <option value="maintenance">Em Manutenção</option>
              <option value="down">Baixada</option>
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">KM Atual</label>
              <input
                type="number"
                value={manutKm}
                onChange={(e) => setManutKm(e.target.value)}
                placeholder="Ex: 45200"
                className="w-full h-10 px-3 rounded-lg border border-stone-300 text-sm font-medium"
              />
            </div>
            <div>
              <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">Última Revisão</label>
              <input
                type="date"
                value={manutRevisao}
                onChange={(e) => setManutRevisao(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-stone-300 text-sm font-medium"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">Tipo de Óleo / Especificação</label>
            <input
              type="text"
              value={manutOleo}
              onChange={(e) => setManutOleo(e.target.value)}
              placeholder="Ex: 5W30 Sintético"
              className="w-full h-10 px-3 rounded-lg border border-stone-300 text-sm font-medium"
            />
          </div>
          <div>
            <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">O que foi manutenido (Descrição do Serviço)</label>
            <textarea
              rows={3}
              value={manutDescricao}
              onChange={(e) => setManutDescricao(e.target.value)}
              placeholder="Descreva as peças trocadas ou serviços realizados..."
              className="w-full p-3 rounded-lg border border-stone-300 text-sm font-medium resize-none"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">Nº do Empenho</label>
              <input
                type="text"
                value={manutEmpenho}
                onChange={(e) => setManutEmpenho(e.target.value)}
                placeholder="Ex: 2026NE00123"
                className="w-full h-10 px-3 rounded-lg border border-stone-300 text-sm font-medium"
              />
            </div>
            <div>
              <label className="block text-[11px] font-black uppercase text-stone-500 mb-1">Valor da Manutenção (R$)</label>
              <input
                type="text"
                value={manutValor}
                onChange={(e) => setManutValor(e.target.value)}
                placeholder="Ex: 1.450,00"
                className="w-full h-10 px-3 rounded-lg border border-stone-300 text-sm font-medium"
              />
            </div>
          </div>
        </div>
      </FormWindow>
    </div>
  );
};

export default FrotaViaturasB4;
