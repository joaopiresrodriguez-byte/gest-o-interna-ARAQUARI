import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ATIVIDADES_B4, getAtividadeMeta } from '../config/atividadesB4';
import { SupabaseService, Vehicle, PendingNotice, Purchase, DailyMission, Personnel, DailyChecklist, LocalEquipamento, CompartimentoViatura, Training } from '../services/SupabaseService';
import { toast } from 'sonner';
import { useRealtimeNotices } from '../hooks/useRealtimeNotices';
import { useAuth } from '../context/AuthContext';
import RelatoriosMensais from '../components/b4/RelatoriosMensais';
import ExtratoB4 from '../components/b4/ExtratoB4';
import GerenciarCompartimentos from '../components/b4/GerenciarCompartimentos';
import VisualizacaoViatura from '../components/b4/VisualizacaoViatura';
import HistoricoConferencias from '../components/b4/HistoricoConferencias';
import { FrotaViaturasB4 } from '../components/b4/FrotaViaturasB4';
import { MateriaisAmbientesB4 } from '../components/b4/MateriaisAmbientesB4';
import { PatrimonioTombadosB4 } from '../components/b4/PatrimonioTombadosB4';
import { FormWindow } from '../components/ui/FormWindow';
import SecaoCautelasB4 from '../components/b4/SecaoCautelasB4';
import BaixaPatrimonio from '../components/b4/BaixaPatrimonio';
import { SecaoEstoqueAph } from '../components/b4/SecaoEstoqueAph';
import { supabase } from '../services/supabase';

import { useEdicao } from '../hooks/useEdicao';
import { ModalEdicao } from '../components/shared/ModalEdicao';
import { ModalEditarItemB4 } from '../components/b4/ModalEditarItemB4';
import { ActionButton } from '../components/ui/Icons';
import { DailyMissionModal } from '../components/shared/DailyMissionModal';
import { ConcluirMissaoModal } from '../components/shared/ConcluirMissaoModal';


// ─── Helper sub-components ───────────────────────────────────────────────────

/**
 * Safely converts a details field to a displayable string.
 * Handles cases where Supabase returns JSONB fields as objects.
 */
const safeDetails = (details: any): string => {
  if (!details) return '';
  if (typeof details === 'string') {
    // If it looks like JSON and starts with '{', try to extract 'raw' field
    if (details.startsWith('{')) {
      try {
        const parsed = JSON.parse(details);
        return parsed.raw || parsed.descricao || parsed.details || '';
      } catch {
        return details;
      }
    }
    return details;
  }
  if (typeof details === 'object') {
    return (details as any).raw || (details as any).descricao || (details as any).details || '';
  }
  return String(details);
};

const Detail: React.FC<{ label: string; value?: string; icon?: string }> = ({ label, value, icon }) => (
  <div className="bg-stone-50 border border-rustic-border/60 rounded-lg p-3">
    <p className="text-[9px] font-black uppercase tracking-wider text-rustic-brown/40 mb-0.5">{label}</p>
    <p className="text-sm font-bold text-rustic-brown flex items-center gap-1">
      {icon && <span className="material-symbols-outlined text-[14px] text-rustic-brown/50">{icon}</span>}
      {value || '—'}
    </p>
  </div>
);

interface ItemCardProps {
  item: Vehicle;
  notices: PendingNotice[];
  pendenciasB4?: any[];
  isCautelado?: boolean;
  profile: any;
  onSelect: (item: Vehicle) => void;
  onEdit?: (item: Vehicle) => void;
  onDelete: (id: string) => void;
  onResolve: (id: string) => void;
  onGerenciarCompartimentos?: (item: Vehicle) => void;
  onVisualizarViatura?: (item: Vehicle) => void;
}

const ItemCard: React.FC<ItemCardProps> = ({
  item,
  notices,
  pendenciasB4 = [],
  isCautelado = false,
  profile,
  onSelect,
  onEdit,
  onDelete,
  onResolve,
  onGerenciarCompartimentos,
  onVisualizarViatura,
}) => {
  const itemNotices = notices.filter(n => n.status === 'pendente' && (n.viatura_id === item.id || (n.description && item.name && n.description.includes(item.name))));
  
  // Buscar pendências ativas de conferência diária B4 para este item/viatura
  const itemPendenciasB4 = pendenciasB4.filter(p => 
    p.item_id === item.id || 
    (p.item_nome && item.name && p.item_nome.toLowerCase().trim() === item.name.toLowerCase().trim()) ||
    (item.type === 'Viatura' && p.viatura_nome && p.viatura_nome.toLowerCase().includes(item.name.toLowerCase()))
  );

  const estaEmprestado = isCautelado || item.status === 'cautelado' || item.is_cautelado;

  return (
    <div
      className={`bg-white rounded-xl border p-5 hover:shadow-lg hover:-translate-y-0.5 transition-all cursor-pointer relative group ${
        estaEmprestado
          ? 'border-blue-400 ring-2 ring-blue-400/40 shadow-sm bg-blue-50/10'
          : itemPendenciasB4.length > 0
          ? 'border-red-400 ring-1 ring-red-300'
          : 'border-rustic-border'
      }`}
      onClick={() => onSelect(item)}
    >
      {/* Click hint */}
      <span className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity material-symbols-outlined text-rustic-brown/30 text-[18px]">open_in_full</span>

      <div className="flex justify-between items-start mb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`text-[10px] font-black px-2 py-0.5 rounded uppercase flex items-center gap-1 ${
            estaEmprestado
              ? 'bg-blue-600 text-white shadow-xs'
              : item.status === 'active'
              ? 'bg-green-100 text-green-700'
              : 'bg-red-100 text-red-700'
          }`}>
            {estaEmprestado ? '🔒 EMPRESTADO' : item.status === 'active' ? 'Ativo' : 'Inativo'}
          </span>
          {itemPendenciasB4.length > 0 && (
            <span className="text-[10px] font-black bg-red-600 text-white px-2 py-0.5 rounded shadow-xs flex items-center gap-1 animate-pulse">
              ⚠️ OCORRÊNCIA NA CONFERÊNCIA
            </span>
          )}
          <span className="text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded flex items-center gap-1">
            <span className="material-symbols-outlined text-[12px]">inventory_2</span>
            Qtd: {item.quantidade ?? 1}
          </span>
        </div>
        <div className="flex gap-2 items-center">
          <span className="text-[10px] font-bold text-rustic-brown/30 font-mono">{item.type}</span>
          {item.type === 'Viatura' && onVisualizarViatura && (
            <button
              onClick={e => { e.stopPropagation(); onVisualizarViatura(item); }}
              className="text-stone-600 hover:text-stone-900 transition-colors p-1 rounded hover:bg-stone-100"
              title="Visualizar Viatura e Compartimentos"
            >
              👁️
            </button>
          )}
          {item.type === 'Viatura' && onGerenciarCompartimentos && (
            <button
              onClick={e => { e.stopPropagation(); onGerenciarCompartimentos(item); }}
              className="text-amber-600 hover:text-amber-800 transition-colors p-1 rounded hover:bg-amber-50"
              title="Gerenciar Compartimentos"
            >
              📦
            </button>
          )}
          {onEdit && (
            <ActionButton
              variant="alteration"
              size="sm"
              onClick={e => { e.stopPropagation(); onEdit(item); }}
              title="Alterar/Editar Item B4"
            />
          )}
          <ActionButton
            variant="delete"
            size="sm"
            onClick={e => { e.stopPropagation(); onDelete(item.id); }}
            title="Excluir Item B4"
          />
        </div>

      </div>

      <h3 className="text-base font-bold mb-1 leading-tight">{item.name}</h3>
      <p className="text-xs text-rustic-brown/60 mb-3 line-clamp-2">{safeDetails(item.details) || 'Sem detalhes adicionais'}</p>

      {/* Atividades badges */}
      {item.atividades && item.atividades.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2 items-center">
          {item.atividades.slice(0, 2).map((at, idx) => {
            const meta = getAtividadeMeta(at);
            return (
              <span key={idx} className={`text-[9px] font-bold px-2 py-0.5 rounded-full border ${meta.color}`}>
                {meta.emoji} {at}
              </span>
            );
          })}
          {item.atividades.length > 2 && (
            <span className="text-[9px] font-bold bg-stone-100 text-stone-600 px-2 py-0.5 rounded-full border border-stone-200">
              +{item.atividades.length - 2} mais
            </span>
          )}
        </div>
      )}

      {/* Badges: placa, marca, local, ano */}
      <div className="flex flex-wrap gap-1.5 mb-3">
        {item.plate && <span className="text-[9px] font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded">{item.plate}</span>}
        {item.brand && <span className="text-[9px] font-bold bg-stone-100 text-gray-600 px-2 py-0.5 rounded">{item.brand}</span>}
        {item.location && (
          <span className="text-[9px] font-bold bg-green-50 text-green-700 px-2 py-0.5 rounded flex items-center gap-0.5">
            <span className="material-symbols-outlined text-[12px]">location_on</span>{item.location}
          </span>
        )}
        {item.year && <span className="text-[9px] font-bold bg-stone-100 text-gray-500 px-2 py-0.5 rounded">{item.year}</span>}
      </div>

      {/* Ocorrências B4 ativas registradas na conferência */}
      {itemPendenciasB4.length > 0 && (
        <div className="mt-2 space-y-1.5">
          {itemPendenciasB4.map(pend => (
            <div key={pend.id} className="bg-red-50 border border-red-300 rounded-lg p-2.5">
              <div className="flex items-start gap-2">
                <span className="material-symbols-outlined text-red-600 text-[16px] mt-0.5">report_problem</span>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase text-red-700">
                      Ocorrência em {pend.data_conferencia || 'Conferência'}
                    </span>
                    <span className="text-[9px] font-bold text-red-600 bg-red-100 px-1.5 py-0.5 rounded">
                      {pend.status_conferencia === 'nao_encontrado' ? 'Não Encontrado' : 'Avariado'}
                    </span>
                  </div>
                  <p className="text-[11px] font-bold text-red-900 mt-0.5">{pend.observacao || 'Sem observação registrada'}</p>
                  <p className="text-[9px] text-red-700 mt-0.5">Reportado por: {pend.conferido_por_nome || 'Militar'}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Alerts */}
      {itemNotices.length > 0 && (
        <div className="mt-2 space-y-2">
          {itemNotices.map(notice => (
            <div key={notice.id} className="bg-red-50 border border-primary/20 rounded-lg p-2">
              <div className="flex items-start gap-2">
                <span className="material-symbols-outlined text-primary text-[16px] mt-0.5">warning</span>
                <div className="flex-1">
                  <p className="text-[10px] font-bold text-primary">{notice.description}</p>
                  {profile?.p_logistica === 'editor' && (
                    <button
                      onClick={e => { e.stopPropagation(); onResolve(notice.id!); }}
                      className="mt-1 text-[9px] font-bold text-white bg-primary px-2 py-0.5 rounded hover:bg-red-700"
                    >
                      MARCAR COMO RESOLVIDO
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Botões proeminentes de Compartimentos para Viaturas */}
      {item.type === 'Viatura' && (
        <div className="mt-3 pt-3 border-t border-stone-200 flex items-center gap-2">
          {onVisualizarViatura && (
            <button
              onClick={e => { e.stopPropagation(); onVisualizarViatura(item); }}
              className="flex-1 py-1.5 px-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition-colors border border-stone-200"
            >
              <span>👁️</span> Ver Itens
            </button>
          )}
          {onGerenciarCompartimentos && (
            <button
              onClick={e => { e.stopPropagation(); onGerenciarCompartimentos(item); }}
              className="flex-1 py-1.5 px-2 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition-colors border border-amber-200"
            >
              <span>📦</span> Compartimentos
            </button>
          )}
        </div>
      )}
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────

const PatrimonioB4: React.FC = () => {
  const [isCadastroDrawerOpen, setIsCadastroDrawerOpen] = useState(false);
  const { profile, tenantSettings } = useAuth();
  const isGestorB4 = Boolean(profile?.is_manager || profile?.p_logistica === 'editor');
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<'frota' | 'materiais' | 'tombados' | 'cadastro' | 'listagem' | 'cautelas' | 'compras' | 'missoes' | 'conferencias' | 'relatorios' | 'baixa_patrimonio' | 'estoque_aph' | 'estoque_geral'>('missoes');
  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'listagem') {
      setActiveTab('frota');
      return;
    }
    if (t && ['frota', 'materiais', 'tombados', 'cadastro', 'cautelas', 'compras', 'missoes', 'conferencias', 'relatorios', 'baixa_patrimonio', 'estoque_aph', 'estoque_geral'].includes(t)) {
      setActiveTab(t as any);
    }
  }, [searchParams]);
  const [searchTerm, setSearchTerm] = useState("");
  const [fleet, setFleet] = useState<Vehicle[]>([]);
  const [locais, setLocais] = useState<LocalEquipamento[]>([]);
  const [initialNotices, setInitialNotices] = useState<PendingNotice[]>([]);
  const { notices } = useRealtimeNotices(initialNotices);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [dailyMissions, setDailyMissions] = useState<DailyMission[]>([]);
  const [trainings, setTrainings] = useState<Training[]>([]);
  const [personnel, setPersonnel] = useState<Personnel[]>([]);
  const [dailyChecklists, setDailyChecklists] = useState<DailyChecklist[]>([]);
  const [loading, setLoading] = useState(false);
  const [showEmptyLocais, setShowEmptyLocais] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  // Hook de edição universal para Equipamentos / Viaturas (fleet)
  const {
    itemEditando: fleetItemEditando,
    salvando: salvandoFleetItem,
    erro: erroFleetItem,
    abrirEdicao: abrirEdicaoFleetItem,
    cancelarEdicao: cancelarEdicaoFleetItem,
    atualizarCampo: atualizarCampoFleetItem,
    salvarEdicao: salvarEdicaoFleetItem,
    editando: editandoFleetItem,
  } = useEdicao<Vehicle>('fleet');

  const handleSalvarFleetItem = async () => {
    const ok = await salvarEdicaoFleetItem();
    if (ok) {
      toast.success('Item B4 atualizado!');
      loadData();
    }
  };

  // Hook de edição universal para Locais B4 (locais_equipamento)
  const {
    itemEditando: localEditando,
    salvando: salvandoLocal,
    erro: erroLocal,
    abrirEdicao: abrirEdicaoLocal,
    cancelarEdicao: cancelarEdicaoLocal,
    atualizarCampo: atualizarCampoLocal,
    salvarEdicao: salvarEdicaoLocal,
    editando: editandoLocal,
  } = useEdicao<LocalEquipamento>('locais_equipamento');

  const handleSalvarLocal = async () => {
    const ok = await salvarEdicaoLocal();
    if (ok) {
      toast.success('Local de equipamento atualizado!');
      loadData();
    }
  };

  // Hook de edição universal para Missões Diárias (daily_missions)
  const {
    itemEditando: missionEditando,
    salvando: salvandoMission,
    erro: erroMission,
    abrirEdicao: abrirEdicaoMission,
    cancelarEdicao: cancelarEdicaoMission,
    atualizarCampo: atualizarCampoMission,
    salvarEdicao: salvarEdicaoMission,
    editando: editandoMission,
  } = useEdicao<DailyMission>('daily_missions');

  const handleSalvarMission = async () => {
    const ok = await salvarEdicaoMission();
    if (ok) {
      toast.success('Missão atualizada com sucesso!');
      loadData();
    }
  };

  // Hook de edição universal para Compras / Solicitações (purchases)
  const {
    itemEditando: purchaseEditando,
    salvando: salvandoPurchase,
    erro: erroPurchase,
    abrirEdicao: abrirEdicaoPurchase,
    cancelarEdicao: cancelarEdicaoPurchase,
    atualizarCampo: atualizarCampoPurchase,
    salvarEdicao: salvarEdicaoPurchase,
    editando: editandoPurchase,
  } = useEdicao<Purchase>('purchases');

  const handleSalvarPurchase = async () => {
    const ok = await salvarEdicaoPurchase();
    if (ok) {
      toast.success('Solicitação de compra atualizada!');
      loadData();
    }
  };

  // Extrato modal state
  const [extratoLocal, setExtratoLocal] = useState<LocalEquipamento | null>(null);
  const [newLocalNome, setNewLocalNome] = useState("");
  const [newLocalTipo, setNewLocalTipo] = useState<'ambiente' | 'viatura'>('ambiente');
  const [showAddLocal, setShowAddLocal] = useState(false);

  // Manual Purchase State
  const [showManualPurchase, setShowManualPurchase] = useState(false);
  const [manualPurchaseItem, setManualPurchaseItem] = useState("");
  const [manualPurchaseReason, setManualPurchaseReason] = useState("");

  // Form State for Manual Entry (Vehicles)
  const [newItemName, setNewItemName] = useState("");
  const [newItemQuantidade, setNewItemQuantidade] = useState<number>(1);
  const [newItemType, setNewItemType] = useState<Vehicle['type']>('Equipamento');
  const [newItemStatus] = useState<Vehicle['status']>('active');
  const [newItemDetails, setNewItemDetails] = useState("");
  const [newItemViaturaId, setNewItemViaturaId] = useState("");
  const [tipoLocal, setTipoLocal] = useState<'ambiente' | 'viatura' | ''>('');
  const [newItemCompartimentoId, setNewItemCompartimentoId] = useState('');
  const [compartimentos, setCompartimentos] = useState<CompartimentoViatura[]>([]);
  const [allCompartimentos, setAllCompartimentos] = useState<CompartimentoViatura[]>([]);
  const [gerenciarCompViatura, setGerenciarCompViatura] = useState<Vehicle | null>(null);
  const [visualizarViaturaObj, setVisualizarViaturaObj] = useState<Vehicle | null>(null);

  // Buscar compartimentos ao selecionar viatura:
  async function onSelecionarViatura(id: string) {
    setNewItemViaturaId(id);
    setNewItemCompartimentoId('');

    if (!id) {
      setCompartimentos([]);
      return;
    }

    const { data } = await supabase
      .from('compartimentos_viatura')
      .select('*')
      .eq('viatura_id', id)
      .eq('ativo', true)
      .order('ordem');

    setCompartimentos(data || []);
  }

  // Viatura-specific fields
  const [newItemBrand, setNewItemBrand] = useState("");
  const [newItemPlate, setNewItemPlate] = useState("");
  const [newItemRenavam, setNewItemRenavam] = useState("");
  const [newItemChassis, setNewItemChassis] = useState("");
  const [newItemYear, setNewItemYear] = useState("");
  const [newItemOilType, setNewItemOilType] = useState("");
  const [newItemLocation, setNewItemLocation] = useState("");
  const [newItemLocalId, setNewItemLocalId] = useState("");
  // Equipamento-specific fields
  const [newItemNfNumber, setNewItemNfNumber] = useState("");
  // Common patrimônio fields
  const [newItemPatrimonioNumber, setNewItemPatrimonioNumber] = useState("");
  const [newItemPatrimonioType, setNewItemPatrimonioType] = useState("");
  const [newItemAtividades, setNewItemAtividades] = useState<string[]>([]);

  // Plate mask (AAA-0A00 Mercosul format)
  const applyPlateMask = (value: string) => {
    return value.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^([A-Z]{3})(\d.*)$/, '$1-$2').slice(0, 8);
  };

  // Mission Form State
  const [missionTitle, setMissionTitle] = useState("");
  const [missionDesc, setMissionDesc] = useState("");
  const [missionDate, setMissionDate] = useState(new Date().toISOString().split('T')[0]);
  const [missionStart, setMissionStart] = useState("");
  const [missionEnd, setMissionEnd] = useState("");
  const [missionRespId, setMissionRespId] = useState("");
  const [missionPriority, setMissionPriority] = useState<DailyMission['priority']>('media');
  const [missionStatus, setMissionStatus] = useState<DailyMission['status']>('agendada');
  const [missionObs, setMissionObs] = useState("");

  // Filters for Missions (Padrão: apenas agendada)
  const [missionFilterStatus, setMissionFilterStatus] = useState<string>("agendada");
  const [missionFilterPriority, setMissionFilterPriority] = useState<string>("todos");

  const unifiedMissions = useMemo(() => {
    const missionItems = dailyMissions
      .filter(m => (missionFilterStatus === 'todos' || m.status === missionFilterStatus))
      .filter(m => (missionFilterPriority === 'todos' || m.priority === missionFilterPriority))
      .map(m => ({ type: 'mission' as const, data: m }));

    const trainingItems = trainings
      .filter(t => {
        if (missionFilterStatus === 'todos') return true;
        if (missionFilterStatus === 'agendada' && (t.status === 'Scheduled' || !t.status)) return true;
        if (missionFilterStatus === 'cancelada' && (t.status === 'Canceled' || t.status === 'Cancelado')) return true;
        return false;
      })
      .map(t => ({ type: 'training' as const, data: t }));

    const all = [...missionItems, ...trainingItems];

    return all.sort((a, b) => {
      const dateA = a.type === 'mission'
        ? (a.data.mission_date ? `${a.data.mission_date.split('T')[0]}T${a.data.start_time || '00:00'}` : '9999-99-99')
        : (a.data.date ? `${a.data.date}T${a.data.time || '00:00'}` : '9999-99-99');
      const dateB = b.type === 'mission'
        ? (b.data.mission_date ? `${b.data.mission_date.split('T')[0]}T${b.data.start_time || '00:00'}` : '9999-99-99')
        : (b.data.date ? `${b.data.date}T${b.data.time || '00:00'}` : '9999-99-99');
      return dateA.localeCompare(dateB);
    });
  }, [dailyMissions, trainings, missionFilterStatus, missionFilterPriority]);

  // Modais Unificados de Missão
  const [isNewMissionModalOpen, setIsNewMissionModalOpen] = useState(false);
  const [missionToEdit, setMissionToEdit] = useState<DailyMission | null>(null);
  const [selectedMissionForConclusion, setSelectedMissionForConclusion] = useState<DailyMission | null>(null);

  // Listing filters & grouping
  const [filterAtividade, setFilterAtividade] = useState<string>("todos");
  const [filterLocation, setFilterLocation] = useState<string>("todos");
  const [groupByAtividade, setGroupByAtividade] = useState<boolean>(false);

  // Detail modal
  const [selectedItem, setSelectedItem] = useState<Vehicle | null>(null);

  useEffect(() => {
    loadData();
  }, [activeTab]);

  useEffect(() => {
    SupabaseService.getLocaisEquipamento().then(setLocais).catch(() => {});
    supabase.from('compartimentos_viatura').select('*').eq('ativo', true).then(({ data }) => setAllCompartimentos(data || []));
  }, []);

  const [pendenciasB4, setPendenciasB4] = useState<any[]>([]);
  const [cautelasAtivas, setCautelasAtivas] = useState<any[]>([]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [fleetData, noticesData, purchasesData, missionsData, personnelData, checklistsData, trainingsData, histB4Res, cautelasRes] = await Promise.all([
        SupabaseService.getFleet(),
        SupabaseService.getPendingNotices(),
        SupabaseService.getPurchases(),
        SupabaseService.getDailyMissions(),
        SupabaseService.getPersonnel(),
        SupabaseService.getDailyChecklists(),
        SupabaseService.getTrainings(),
        supabase.from('historico_conferencias_b4').select('*').eq('resolvido', false),
        supabase.from('cautelas').select('id, item_id, item_nome, status').eq('status', 'ativo')
      ]);
      setFleet(fleetData);
      setInitialNotices(noticesData);
      setPurchases(purchasesData);
      setDailyMissions(missionsData);
      setPersonnel(personnelData);
      setDailyChecklists(checklistsData);
      setTrainings(trainingsData.filter(t => t.status === 'Scheduled' || t.status === 'Canceled' || t.status === 'Cancelado'));
      setPendenciasB4(histB4Res.data || []);
      setCautelasAtivas(cautelasRes.data || []);
    } catch (error) {
      console.error("Error loading B4 data:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleAddLocal = async () => {
    if (!newLocalNome.trim()) return toast.error("Nome do local é obrigatório");
    try {
      const created = await SupabaseService.addLocalEquipamento({
        nome: newLocalNome.trim(),
        tipo: newLocalTipo,
        ativo: true,
      });
      setLocais(prev => [...prev, created].sort((a, b) => a.nome.localeCompare(b.nome)));
      setNewLocalNome("");
      setShowAddLocal(false);
      toast.success(`Local "${created.nome}" cadastrado!`);
    } catch {
      toast.error("Erro ao cadastrar local.");
    }
  };

  const handleResolveNotice = async (id: string) => {
    try {
      await SupabaseService.resolveNotice(id);
      toast.success("Pendência marcada como resolvida!");
      loadData();
    } catch {
      toast.error("Erro ao resolver pendência.");
    }
  };

  const handleCreatePurchaseRequest = async (notice: PendingNotice) => {
    try {
      await SupabaseService.addPurchase({
        item: notice.description.replace('Faltante: ', '').replace(' reportado na conferência diária.', ''),
        quantity: 1,
        unit_price: 0,
        status: 'Pendente',
        requester: 'Sistema Automático (B4)'
      });
      await SupabaseService.resolveNotice(notice.id!);
      toast.success("Solicitação de compra criada!");
      setActiveTab('compras');
      loadData();
    } catch {
      toast.error("Erro ao criar solicitação.");
    }
  };

  const handleManualPurchase = async () => {
    if (!manualPurchaseItem) return toast.error("Nome do item é obrigatório");

    try {
      await SupabaseService.addPurchase({
        item: manualPurchaseItem,
        quantity: 1,
        unit_price: 0,
        status: 'Pendente',
        requester: `Manual (B4) - ${manualPurchaseReason || 'Sem motivo'}`
      });
      toast.success("Solicitação de compra manual criada!");
      setManualPurchaseItem("");
      setManualPurchaseReason("");
      setShowManualPurchase(false);
      loadData();
    } catch {
      toast.error("Erro ao criar solicitação manual.");
    }
  };

  const handleSaveItem = async () => {
    if (!newItemName) return toast.error("Nome é obrigatório!");

    const itemId = `ITEM-${Date.now()}`;

    // 1. Add to Fleet (Patrimony)
    const localSelecionado = locais.find(l => l.id === newItemLocalId);

    const newItem: Vehicle = {
      id: itemId,
      name: newItemName,
      type: newItemType,
      status: newItemStatus,
      details: newItemDetails || "Sem detalhes adicionais",
      quantidade: newItemQuantidade,
      brand: newItemBrand || undefined,
      plate: newItemPlate || undefined,
      renavam: newItemRenavam || undefined,
      chassis: newItemChassis || undefined,
      year: newItemYear || undefined,
      oil_type: newItemOilType || undefined,
      location: localSelecionado?.nome || newItemLocation || undefined,
      local_id: newItemLocalId || undefined,
      nf_number: newItemNfNumber || undefined,
      patrimonio_number: newItemPatrimonioNumber || undefined,
      patrimonio_type: newItemPatrimonioType || undefined,
      atividades: newItemAtividades,
      compartimento_id: newItemCompartimentoId || undefined, // vínculo com compartimento da viatura
    };

    try {
      await SupabaseService.addVehicle(newItem);

      // Também insere na tabela equipamentos se for equipamento
      if (newItemType === 'Equipamento' || newItemType === 'Material') {
        try {
          await supabase.from('equipamentos').insert({
            nome: newItemName,
            tipo: newItemType,
            numero_serie: newItemPatrimonioNumber || undefined,
            quantidade: newItemQuantidade,
            status: 'Ok',
            viatura_id: newItemViaturaId || undefined,
            compartimento_id: newItemCompartimentoId || undefined,
            local_id: newItemLocalId || undefined,
          });
        } catch (e) {
          console.warn('Inserção direta em equipamentos ignorada se tabela não existir:', e);
        }
      }

      // Sync is triggered automatically via Supabase DB webhook → Edge Function

      // 2. If it's an Equipment, Viatura or Material, also add to Daily Conference (itens_conferencia)
      // This links it to the Operational module
      if (newItemType === 'Equipamento' || newItemType === 'Viatura' || newItemType === 'Material') {
        let categoryValue: 'materiais' | 'equipamentos' | 'viaturas' = 'materiais';
        if (newItemType === 'Equipamento') categoryValue = 'equipamentos';
        else if (newItemType === 'Viatura') categoryValue = 'viaturas';

        await SupabaseService.addChecklistItem({
          item_name: newItemName,
          category: categoryValue,
          viatura_id: newItemViaturaId || undefined,
          is_active: true,
          description: newItemDetails
        });
      }

      toast.success("Item salvo com sucesso!");
      setNewItemName("");
      setNewItemQuantidade(1);
      setNewItemDetails("");
      setNewItemViaturaId("");
      setTipoLocal("");
      setNewItemCompartimentoId("");
      setCompartimentos([]);
      setNewItemBrand("");
      setNewItemPlate("");
      setNewItemRenavam("");
      setNewItemChassis("");
      setNewItemYear("");
      setNewItemOilType("");
      setNewItemLocation("");
      setNewItemLocalId("");
      setNewItemNfNumber("");
      setNewItemPatrimonioNumber("");
      setNewItemPatrimonioType("");
      setNewItemAtividades([]);
      setActiveTab('listagem');
      loadData();
    } catch (error: any) {
      console.error("Error saving item:", error);
      toast.error(`Erro ao salvar item: ${error.message || error.details || JSON.stringify(error)}`);
    }
  };

  const handleCreateMission = async () => {
    if (!missionTitle || !missionDate) return toast.error("Título e Data são obrigatórios!");

    const resp = personnel.find(p => p.id?.toString() === missionRespId);

    const newMission: DailyMission = {
      title: missionTitle,
      description: missionDesc,
      mission_date: missionDate,
      start_time: missionStart || undefined,
      end_time: missionEnd || undefined,
      responsible_id: missionRespId || undefined,
      responsible_name: resp ? `${resp.graduation || resp.rank || ''} ${resp.name}`.trim() : undefined,
      priority: missionPriority,
      status: missionStatus,
      notes: missionObs,
      created_by: "Administrador B4"
    };

    setLoading(true);
    try {
      await SupabaseService.addDailyMission(newMission);
      toast.success("Missão cadastrada com sucesso!");
      setMissionTitle("");
      setMissionDesc("");
      setMissionObs("");
      setMissionStart("");
      setMissionEnd("");
      setMissionRespId("");
      loadData();
    } catch (error) {
      console.error('Error creating mission:', error);
      toast.error("Erro ao cadastrar missão.");
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateMissionStatus = async (id: string, status: DailyMission['status']) => {
    try {
      await SupabaseService.updateDailyMission(id, { status });
      toast.success(`Status atualizado para ${status.replace('_', ' ')}.`);
      loadData();
    } catch {
      toast.error("Erro ao atualizar status.");
    }
  };

  const handleDeleteMission = async (id: string) => {
    if (!confirm("Excluir esta missão?")) return;
    try {
      await SupabaseService.deleteDailyMission(id);
      toast.success('Missão excluída.');
      loadData();
    } catch {
      toast.error("Erro ao excluir missão.");
    }
  };

  const handleDeleteItem = async (id: string) => {
    if (!confirm(`Remover item ${id} permanentemente?`)) return;
    try {
      await SupabaseService.deleteVehicle(id);
      toast.success('Item removido do patrimônio.');
      loadData();
    } catch {
      toast.error("Erro ao remover item.");
    }
  };

  const handleDeletePurchase = async (id: string) => {
    if (!confirm("Excluir registro de compra?")) return;
    try {
      await SupabaseService.deletePurchase(id);
      toast.success('Registro de compra excluído.');
      loadData();
    } catch {
      toast.error("Erro ao excluir compra.");
    }
  };

  // Usa a lista canônica centralizada (mesma do B1 e ModalEditarItemB4)
  const ATIVIDADES_LIST = [...ATIVIDADES_B4];

  const uniqueLocations = Array.from(
    new Set(fleet.map(i => i.location).filter(Boolean) as string[])
  ).sort();

  const filteredFleet = fleet.filter(item => {
    const matchSearch =
      item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.type.toLowerCase().includes(searchTerm.toLowerCase());
    const matchAtividade =
      filterAtividade === 'todos' ||
      (item.atividades && item.atividades.includes(filterAtividade));
    const matchLocation =
      filterLocation === 'todos' ||
      (item.location && item.location === filterLocation);
    return matchSearch && matchAtividade && matchLocation;
  });

  // Identifica o militar logado e suas atividades de responsabilidade
  const militarLogado = useMemo(() => {
    if (!profile?.email) return null;
    return personnel.find(p => p.email?.toLowerCase() === profile.email!.toLowerCase()) || null;
  }, [personnel, profile]);

  const atividadesResponsavel: string[] = militarLogado?.atividades_responsavel || [];

  // Divide filteredFleet em: itens das atividades do logado vs demais
  const meusItens = useMemo(() =>
    atividadesResponsavel.length === 0
      ? []
: filteredFleet.filter(item =>
          item.atividades && item.atividades.some(at => atividadesResponsavel.includes(at))
      )
  , [filteredFleet, atividadesResponsavel]);

  const meusItensIds = useMemo(() => new Set(meusItens.map(i => i.id)), [meusItens]);
  const demaisItens = useMemo(() => filteredFleet.filter(i => !meusItensIds.has(i.id)), [filteredFleet, meusItensIds]);

  // Group items by atividade
  const groupedFleet: Record<string, Vehicle[]> = {};
  if (groupByAtividade) {
    const semAtividade: Vehicle[] = [];
    filteredFleet.forEach(item => {
      if (!item.atividades || item.atividades.length === 0) {
        semAtividade.push(item);
      } else {
        item.atividades.forEach(at => {
          if (!groupedFleet[at]) groupedFleet[at] = [];
          groupedFleet[at].push(item);
        });
      }
    });
    if (semAtividade.length > 0) groupedFleet['Sem Atividade'] = semAtividade;
  }

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-background-light relative text-rustic-brown">
      {/* Top Header */}
      <header className="h-16 bg-surface border-b border-rustic-border flex items-center justify-between px-8 flex-shrink-0 shadow-sm z-10">
        <div className="flex items-center gap-2 text-sm">
          <span className="text-rustic-brown font-bold px-2 py-0.5 rounded-md bg-stone-100 border border-rustic-border/50">Logística e Patrimônio B4</span>
        </div>
        <div className="flex items-center gap-4">
          <button onClick={loadData} className="w-8 h-8 flex items-center justify-center rounded-full bg-stone-100 text-rustic-brown hover:bg-stone-200 transition-all">
            <span className={`material-symbols-outlined text-[20px] ${loading ? 'animate-spin' : ''}`}>refresh</span>
          </button>
          <div className="relative">
            <span className="material-symbols-outlined text-rustic-brown/60">notifications</span>
            {notices.filter(n => n.status === 'pendente').length + dailyMissions.filter(m => m.priority === 'urgente' && m.status !== 'concluida').length > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 bg-primary text-white text-[10px] flex items-center justify-center rounded-full border border-white font-bold">
                {notices.filter(n => n.status === 'pendente').length + dailyMissions.filter(m => m.priority === 'urgente' && m.status !== 'concluida').length}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Extrato B4 Modal */}
      {extratoLocal && (
        <ExtratoB4
          local={extratoLocal}
          items={fleet.filter(item => {
            // Se o local for uma Viatura (tipo === 'viatura')
            if (extratoLocal.tipo === 'viatura') {
              // 1. Se for a própria viatura
              if (item.id === extratoLocal.id) return true;
              // 2. Se for um item alocado em um dos compartimentos desta viatura
              const compIdsDaViatura = allCompartimentos.filter(c => c.viatura_id === extratoLocal.id).map(c => c.id);
              if (item.compartimento_id && compIdsDaViatura.includes(item.compartimento_id)) return true;
              // 3. Fallback por local_id ou location
              if (item.local_id) return item.local_id === extratoLocal.id;
              return item.location?.toLowerCase() === extratoLocal.nome.toLowerCase();
            }

            // Para ambientes normais
            if (item.local_id) return item.local_id === extratoLocal.id;
            return item.location?.toLowerCase() === extratoLocal.nome.toLowerCase();
          })}
          onClose={() => setExtratoLocal(null)}
        />
      )}

      <div className="flex-1 overflow-y-auto p-3 sm:p-6 md:p-8">
        <div className="max-w-[1200px] mx-auto flex flex-col gap-4 sm:gap-6 md:gap-8">

          {/* Page Heading */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h1 className="text-xl sm:text-2xl md:text-3xl font-black tracking-tight text-[#3e2723]">Gestão Patrimonial</h1>
              <p className="text-rustic-brown/70 mt-1 text-xs sm:text-sm max-w-2xl">Visualização de ativos, pendências operacionais e logística de compras.</p>
            </div>
          </div>

          {/* Tabs */}
          <div className="bg-surface rounded-xl shadow-sm border border-rustic-border overflow-hidden">
            <div className="border-b border-rustic-border bg-stone-50/50 px-3 md:px-6 pt-3 md:pt-4 flex gap-4 md:gap-8 tabs-mobile-scroll">
              {(['missoes', 'frota', 'materiais', 'tombados', 'estoque_aph', 'estoque_geral', 'cautelas', 'compras', 'conferencias', 'relatorios'] as const)
                .filter(tab => {
                  // Abas 'compras' e 'conferencias' acessadas apenas por gestores
                  if ((tab === 'compras' || tab === 'conferencias') && !isGestorB4) {
                    return false;
                  }
                  const urlTab = searchParams.get('tab') || 'missoes';
                  if (urlTab === 'missoes') return tab === 'missoes';
                  if (urlTab === 'frota') return tab === 'frota';
                  if (urlTab === 'materiais') return tab === 'materiais';
                  if (urlTab === 'tombados' || urlTab === 'baixa_patrimonio') return tab === 'tombados';
                  if (urlTab === 'listagem' || urlTab === 'cadastro') {
                    return ['frota', 'materiais', 'tombados'].includes(tab);
                  }
                  if (urlTab === 'estoque_aph' || urlTab === 'estoque_geral') {
                    return tab === 'estoque_aph' || tab === 'estoque_geral';
                  }
                  if (urlTab === 'cautelas' || urlTab === 'conferencias') {
                    return tab === 'cautelas' || tab === 'conferencias';
                  }
                  if (urlTab === 'compras') {
                    return tab === 'compras';
                  }
                  if (urlTab === 'relatorios') return tab === 'relatorios';
                  return true;
                })
                .map(tab => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`flex flex-col items-center gap-1 pb-3 border-b-[3px] font-bold text-xs uppercase tracking-widest transition-all shrink-0 whitespace-nowrap ${activeTab === tab ? 'border-primary text-primary' : 'border-transparent text-rustic-brown/40 hover:text-rustic-brown'}`}
                >
                  <span className="material-symbols-outlined">
                    {tab === 'missoes' ? 'assignment' : tab === 'frota' ? 'directions_car' : tab === 'materiais' ? 'inventory_2' : tab === 'tombados' ? 'verified' : tab === 'estoque_aph' ? 'medical_services' : tab === 'estoque_geral' ? 'warehouse' : tab === 'cautelas' ? 'folder_shared' : tab === 'compras' ? 'shopping_basket' : tab === 'relatorios' ? 'analytics' : 'checklist'}
                  </span>
                  {tab === 'missoes' ? 'Missões Diárias' : tab === 'frota' ? 'Frota & Viaturas' : tab === 'materiais' ? 'Materiais & Ambientes' : tab === 'tombados' ? 'Patrimônio & Tombados' : tab === 'estoque_aph' ? 'APH' : tab === 'estoque_geral' ? 'Estoque' : tab === 'cautelas' ? 'Cautelas' : tab === 'conferencias' ? 'Conferências' : tab === 'relatorios' ? 'Relatórios' : tab}
                </button>
              ))}
            </div>

            <div className="p-6 bg-surface min-h-[500px]">

              {activeTab === 'missoes' && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-4 rounded-xl border border-rustic-border shadow-sm">
                    <div className="flex gap-4 items-center flex-wrap">
                      <select value={missionFilterStatus} onChange={e => setMissionFilterStatus(e.target.value)} className="h-9 px-3 rounded-lg border border-rustic-border text-xs font-bold bg-white focus:ring-2 focus:ring-primary">
                        <option value="agendada">Apenas Agendadas (Padrão)</option>
                        <option value="concluida">Concluídas</option>
                        <option value="todos">Todas (Agendadas, Concluídas, etc.)</option>
                        <option value="em_andamento">Em Andamento</option>
                        <option value="parcialmente_concluida">Parcialmente Concluídas</option>
                        <option value="nao_realizada">Não Realizadas</option>
                        <option value="cancelada">Canceladas</option>
                      </select>
                      <select value={missionFilterPriority} onChange={e => setMissionFilterPriority(e.target.value)} className="h-9 px-3 rounded-lg border border-rustic-border text-xs font-bold bg-white">
                        <option value="todos">Todas Prioridades</option>
                        <option value="baixa">Baixa</option>
                        <option value="media">Média</option>
                        <option value="alta">Alta</option>
                        <option value="urgente">Urgente</option>
                      </select>
                      <div className="text-[10px] font-black uppercase text-gray-400">Total: {unifiedMissions.length} Missões / Instruções</div>
                    </div>

                    {profile?.p_logistica === 'editor' && (
                      <button
                        onClick={() => {
                          setMissionToEdit(null);
                          setIsNewMissionModalOpen(true);
                        }}
                        className="px-4 py-2 bg-primary text-white text-xs font-bold rounded-lg shadow-md hover:bg-red-700 transition-all flex items-center gap-1.5 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px]">add_task</span>
                        Cadastrar Nova Missão
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 overflow-y-auto max-h-[800px] pr-2">
                    {unifiedMissions.map((item, idx) => {
                      if (item.type === 'training') {
                        const t = item.data as Training;
                        const materiaName = t.tema || (t.materia as any)?.tema || (t.materia as any)?.name || t.materia_id || 'Instrução';
                        const isCanceled = t.status === 'Canceled' || t.status === 'Cancelado';
                        return (
                          <div key={`training-${t.id || idx}`} className={`bg-white border rounded-xl p-4 hover:shadow-md transition-all flex flex-col gap-3 ${isCanceled ? 'border-gray-200 opacity-60' : 'border-blue-200 bg-blue-50/20'}`}>
                            <div className="flex justify-between items-start">
                              <span className={`text-[9px] font-black px-2 py-0.5 rounded uppercase ${isCanceled ? 'bg-gray-100 text-gray-600' : 'bg-blue-100 text-blue-700'}`}>
                                {isCanceled ? 'Instrução Cancelada' : 'Instrução Agendada'}
                              </span>
                              <span className="text-[9px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-100">
                                Módulo B3
                              </span>
                            </div>

                            <div>
                              <h4 className={`font-bold text-sm leading-tight mb-1 ${isCanceled ? 'text-gray-500 line-through' : 'text-blue-900'}`}>{materiaName}</h4>
                              <p className="text-[11px] text-gray-500 mt-1">Treinamento cadastrado em B3 (Instrução)</p>
                            </div>

                            <div className="flex items-center gap-3 text-[10px] font-bold text-gray-500 mt-auto flex-wrap pt-2 border-t border-stone-100">
                              <span className="flex items-center gap-1">
                                <span className="material-symbols-outlined text-[14px]">calendar_today</span>
                                {t.date ? new Date(t.date + 'T12:00:00').toLocaleDateString('pt-BR') : 'S/D'}
                              </span>
                              {t.time && (
                                <span className="flex items-center gap-1">
                                  <span className="material-symbols-outlined text-[14px]">schedule</span>
                                  {t.time}
                                </span>
                              )}
                              {t.instructor && (
                                <span className="flex items-center gap-1">
                                  <span className="material-symbols-outlined text-[14px]">person</span>
                                  {t.instructor}
                                </span>
                              )}
                              {t.location && (
                                <span className="flex items-center gap-1">
                                  <span className="material-symbols-outlined text-[14px]">location_on</span>
                                  {t.location}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      }

                      const mission = item.data as DailyMission;
                      return (
                        <div key={mission.id} className="bg-white border border-rustic-border rounded-xl p-4 hover:shadow-md transition-all flex flex-col gap-3">
                          <div className="flex justify-between items-start">
                            <span className={`text-[9px] font-black px-2 py-0.5 rounded uppercase ${mission.priority === 'urgente' ? 'bg-red-100 text-red-600' :
                              mission.priority === 'alta' ? 'bg-orange-100 text-orange-600' :
                                mission.priority === 'media' ? 'bg-yellow-100 text-yellow-700' : 'bg-green-100 text-green-600'
                              }`}>
                              {mission.priority}
                            </span>
                            <div className="flex gap-1 items-center">
                              {profile?.p_logistica === 'editor' && (
                                <>
                                  <button
                                    onClick={() => {
                                      setMissionToEdit(mission);
                                      setIsNewMissionModalOpen(true);
                                    }}
                                    className="text-xs font-bold text-blue-600 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 p-1.5 rounded transition-colors flex items-center gap-1 cursor-pointer"
                                    title="Editar dados completos da missão"
                                  >
                                    <span className="material-symbols-outlined text-[16px]">edit</span>
                                  </button>
                                  <button
                                    onClick={() => setSelectedMissionForConclusion(mission)}
                                    className="text-xs font-bold text-slate-600 hover:text-slate-900 bg-gray-100 hover:bg-gray-200 px-2 py-1 rounded transition-colors flex items-center gap-0.5"
                                    title="Registrar Resultado / Observação"
                                  >
                                    <span className="material-symbols-outlined text-[14px]">edit_note</span>
                                    Resultado
                                  </button>
                                </>
                              )}
                              <ActionButton
                                variant="delete"
                                size="sm"
                                onClick={() => handleDeleteMission(mission.id!)}
                                title="Excluir Missão"
                              />
                            </div>
                          </div>

                          <div>
                            <h4 className="font-bold text-sm leading-tight mb-1">{mission.title}</h4>
                            {mission.description && <p className="text-[11px] text-gray-600 mt-1 whitespace-pre-wrap leading-relaxed">{mission.description}</p>}
                          </div>

                          {/* Endereço / Localização */}
                          {(mission.location_address || mission.is_pbm_araquari) && (
                            <div className="flex items-center gap-2 flex-wrap text-[10px]">
                              <span className="font-bold text-red-700 bg-red-50 px-2 py-0.5 rounded border border-red-100 flex items-center gap-1">
                                <span className="material-symbols-outlined text-[12px]">location_on</span>
                                {mission.is_pbm_araquari ? (tenantSettings?.terminology?.base_label || tenantSettings?.station_name || 'Sede') : mission.location_address}
                              </span>
                              {(mission.location_link || mission.location_address) && (
                                <a
                                  href={mission.location_link || `https://maps.google.com/?q=${encodeURIComponent(mission.location_address!)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-blue-600 hover:underline font-bold flex items-center gap-0.5 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100"
                                >
                                  <span className="material-symbols-outlined text-[12px]">map</span>
                                  Maps
                                </a>
                              )}
                              <a
                                href={mission.is_pbm_araquari
                                  ? 'https://waze.com/ul?ll=-26.3752,-48.7214&navigate=yes'
                                  : `https://waze.com/ul?q=${encodeURIComponent(mission.location_address!)}&navigate=yes`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-cyan-700 hover:underline font-bold flex items-center gap-0.5 bg-cyan-50 px-1.5 py-0.5 rounded border border-cyan-100"
                              >
                                <span className="material-symbols-outlined text-[12px]">navigation</span>
                                Waze
                              </a>
                            </div>
                          )}

                          <div className="flex items-center gap-3 text-[10px] font-bold text-gray-400 mt-1 flex-wrap">
                            <span className="flex items-center gap-1"><span className="material-symbols-outlined text-[14px]">calendar_today</span> {mission.mission_date ? new Date(mission.mission_date + (mission.mission_date.includes('T') ? '' : 'T12:00:00')).toLocaleDateString('pt-BR') : ''}</span>
                            {mission.start_time && <span className="flex items-center gap-1"><span className="material-symbols-outlined text-[14px]">schedule</span> {mission.start_time}</span>}
                            {mission.responsible_name && <span className="flex items-center gap-1"><span className="material-symbols-outlined text-[14px]">person</span> {mission.responsible_name}</span>}
                            {mission.completed_by && (
                              <span className="text-[10px] font-bold text-emerald-700 flex items-center gap-1 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-100">
                                Concluído por: {mission.completed_by}
                              </span>
                            )}
                          </div>

                          {mission.observacoes && (
                            <div className="p-2 bg-amber-50 border border-amber-200/60 rounded text-[10px] text-amber-900">
                              <strong>Obs:</strong> {mission.observacoes}
                            </div>
                          )}

                          <div className="border-t border-stone-50 pt-3 flex items-center justify-between mt-auto">
                            <select
                              value={mission.status}
                              onChange={e => handleUpdateMissionStatus(mission.id!, e.target.value as any)}
                              className={`text-[10px] font-black border-none bg-stone-100 rounded-md px-2 py-1 outline-none ${mission.status === 'concluida' ? 'text-green-600' :
                                mission.status === 'em_andamento' ? 'text-blue-600' :
                                  mission.status === 'cancelada' ? 'text-red-400' : 'text-gray-600'
                                }`}
                            >
                              <option value="agendada">AGENDADA</option>
                              <option value="em_andamento">EM ANDAMENTO</option>
                              <option value="concluida">CONCLUÍDA</option>
                              <option value="parcialmente_concluida">PARCIALMENTE CONCLUÍDA</option>
                              <option value="nao_realizada">NÃO REALIZADA</option>
                              <option value="cancelada">CANCELADA</option>
                            </select>
                            <span className="text-[9px] text-gray-300 italic">Cadastrado em {mission.created_at ? new Date(mission.created_at).toLocaleDateString() : 'N/A'}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeTab === 'frota' && (
                <FrotaViaturasB4
                  fleet={fleet}
                  isEditor={isGestorB4}
                  onNovaViatura={() => {
                    setNewItemType('Viatura');
                    setIsCadastroDrawerOpen(true);
                  }}
                  onVerMateriais={(v) => setVisualizarViaturaObj(v)}
                  onGerenciarCompartimentos={(v) => setGerenciarCompViatura(v)}
                  onAbrirQrCode={(v) => setVisualizarViaturaObj(v)}
                  onEditarViatura={(v) => iniciarEdicaoFleetItem(v)}
                  onReload={loadData}
                />
              )}

              {activeTab === 'materiais' && (
                <MateriaisAmbientesB4
                  fleet={fleet}
                  locais={locais}
                  personnelList={personnel}
                  isEditor={isGestorB4}
                  onNovoMaterial={() => {
                    setNewItemType('Equipamento');
                    setIsCadastroDrawerOpen(true);
                  }}
                  onNovoAmbiente={() => {
                    setActiveTab('listagem');
                    setShowAddLocal(true);
                  }}
                  onVerLocal={(loc) => {
                    setSelectedLocation(loc.nome);
                    setActiveTab('listagem');
                  }}
                  onVerViatura={(v) => setVisualizarViaturaObj(v)}
                  onAbrirQrCodeLocal={(loc) => {
                    setSelectedLocation(loc.nome);
                    setActiveTab('listagem');
                  }}
                  onEditarItem={(item) => iniciarEdicaoFleetItem(item)}
                />
              )}

              {activeTab === 'tombados' && (
                <PatrimonioTombadosB4
                  fleet={fleet}
                  isEditor={isGestorB4}
                  onCadastrarPatrimonio={() => {
                    setNewItemType('Equipamento');
                    setIsCadastroDrawerOpen(true);
                  }}
                  onEditarItem={(item) => iniciarEdicaoFleetItem(item)}
                />
              )}

              {activeTab === 'listagem' && (
                <div className="space-y-6">
                  {/* Filter Bar */}
                  <div className="flex flex-wrap gap-3 items-center p-4 bg-stone-50 border border-rustic-border rounded-xl">
                    {/* Search */}
                    <div className="relative flex-1 min-w-[200px]">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-rustic-brown/40 material-symbols-outlined text-[18px]">search</span>
                      <input
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full pl-9 pr-4 py-2 rounded-lg border border-rustic-border bg-white text-sm"
                        placeholder="Buscar por nome ou tipo..."
                        type="text"
                      />
                    </div>

                    {/* Location Filter — relacional */}
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-green-600 material-symbols-outlined text-[16px]">location_on</span>
                      <select
                        value={filterLocation}
                        onChange={e => setFilterLocation(e.target.value)}
                        className="pl-8 pr-3 h-10 rounded-lg border border-rustic-border bg-white text-xs font-bold text-rustic-brown appearance-none cursor-pointer"
                      >
                        <option value="todos">Todas Localizações</option>
                        {locais.map(loc => (
                          <option key={loc.id} value={loc.nome}>{loc.nome}</option>
                        ))}
                        {/* fallback: locais ainda não na tabela */}
                        {uniqueLocations.filter(ul => !locais.find(l => l.nome.toLowerCase() === ul.toLowerCase())).map(loc => (
                          <option key={loc} value={loc}>{loc} ⚠</option>
                        ))}
                      </select>
                    </div>

                    {/* Atividade Filter */}
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-amber-600 material-symbols-outlined text-[16px]">local_fire_department</span>
                      <select
                        value={filterAtividade}
                        onChange={e => setFilterAtividade(e.target.value)}
                        className="pl-8 pr-3 h-10 rounded-lg border border-rustic-border bg-white text-xs font-bold text-rustic-brown appearance-none cursor-pointer"
                      >
                        <option value="todos">Todas Atividades</option>
                        {ATIVIDADES_LIST.map(at => (
                          <option key={at} value={at}>{at}</option>
                        ))}
                      </select>
                    </div>

                    {/* Group toggle */}
                    <button
                      onClick={() => setGroupByAtividade(p => !p)}
                      className={`flex items-center gap-1.5 px-3 h-10 rounded-lg border text-xs font-bold transition-all ${
                        groupByAtividade
                          ? 'bg-amber-600 border-amber-600 text-white shadow-sm'
                          : 'border-rustic-border bg-white text-rustic-brown hover:border-amber-400'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[16px]">category</span>
                      Agrupar por Atividade
                    </button>

                    <span className="ml-auto text-[10px] font-black uppercase text-gray-400">
                      {filteredFleet.length} item(s)
                    </span>
                  </div>

                  {/* Painel: Locais Cadastrados com botão de Extrato */}
                  <div className="bg-white border border-rustic-border rounded-xl overflow-hidden">
                    <div className="flex items-center justify-between px-5 py-3 border-b border-rustic-border bg-stone-50">
                      <div className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-green-700 text-[18px]">location_city</span>
                        <h3 className="font-black text-xs uppercase tracking-widest text-rustic-brown">Extrato por Local / Viatura</h3>
                      </div>
                      {profile?.p_logistica === 'editor' && (
                        <button
                          onClick={() => setShowAddLocal(p => !p)}
                          className="flex items-center gap-1 text-[10px] font-bold text-green-700 hover:text-green-900 transition-colors"
                        >
                          <span className="material-symbols-outlined text-[14px]">add</span>
                          {showAddLocal ? 'Cancelar' : 'Novo Local'}
                        </button>
                      )}
                    </div>

                    {/* Mini-form para cadastrar novo local */}
                    {showAddLocal && (
                      <div className="flex gap-2 p-3 border-b border-rustic-border bg-green-50 items-end">
                        <div className="flex-1">
                          <label className="text-[10px] font-bold text-gray-500 uppercase ml-1">Nome</label>
                          <input
                            value={newLocalNome}
                            onChange={e => setNewLocalNome(e.target.value)}
                            placeholder="Ex: Sala de Treinamento, ABT-01"
                            className="w-full h-9 px-3 rounded-lg border border-rustic-border text-sm bg-white mt-0.5"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-gray-500 uppercase ml-1">Tipo</label>
                          <select
                            value={newLocalTipo}
                            onChange={e => setNewLocalTipo(e.target.value as 'ambiente' | 'viatura')}
                            className="h-9 px-3 rounded-lg border border-rustic-border text-sm bg-white mt-0.5"
                          >
                            <option value="ambiente">Ambiente</option>
                            <option value="viatura">Viatura</option>
                          </select>
                        </div>
                        <button
                          onClick={handleAddLocal}
                          className="h-9 px-4 bg-green-700 text-white text-xs font-bold rounded-lg hover:bg-green-800 transition-colors"
                        >
                          Cadastrar
                        </button>
                      </div>
                    )}

                    <div className="p-4">
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        {/* COLUNA ESQUERDA — LOCAIS */}
                        <div className="bg-stone-50/50 rounded-xl p-4 border border-rustic-border/60">
                          <div className="flex items-center gap-2 mb-4 pb-2 border-b border-rustic-border">
                            <span className="material-symbols-outlined text-green-700 font-bold">location_city</span>
                            <h3 className="font-bold text-sm text-rustic-brown uppercase tracking-wider">Locais</h3>
                            <span className="text-[10px] font-black bg-green-100 text-green-800 px-2 py-0.5 rounded-full ml-auto">
                              {locais.length}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {locais.map(local => {
                              const count = fleet.filter(item =>
                                item.local_id === local.id ||
                                (!item.local_id && item.location?.toLowerCase() === local.nome.toLowerCase())
                              ).length;
                              const ocoCount = pendenciasB4.filter(p =>
                                (p.local_nome && p.local_nome.toLowerCase().includes(local.nome.toLowerCase())) ||
                                (p.item_nome && fleet.some(f => (f.local_id === local.id || f.location?.toLowerCase() === local.nome.toLowerCase()) && f.name.toLowerCase().trim() === p.item_nome.toLowerCase().trim()))
                              ).length;

                              return (
                                <div key={local.id} className={`flex items-center justify-between p-3 rounded-xl border bg-white hover:shadow-sm transition-all group ${
                                  ocoCount > 0 ? 'border-red-400 ring-1 ring-red-300' : 'border-rustic-border hover:border-green-400'
                                }`}>
                                  <button
                                    onClick={() => setExtratoLocal(local)}
                                    className="flex items-center gap-2 text-left flex-1 min-w-0"
                                  >
                                    <span className="material-symbols-outlined text-[18px] text-green-600 group-hover:text-green-700 shrink-0">
                                      {local.tipo === 'viatura' ? 'local_shipping' : 'location_city'}
                                    </span>
                                    <div className="truncate">
                                      <div className="flex items-center gap-1.5 truncate">
                                        <span className="text-xs font-bold text-rustic-brown group-hover:text-green-800 truncate">{local.nome}</span>
                                        {ocoCount > 0 && (
                                          <span className="text-[9px] font-black bg-red-600 text-white px-1.5 py-0.5 rounded animate-pulse shrink-0">
                                            ⚠️ {ocoCount}
                                          </span>
                                        )}
                                      </div>
                                      <span className="text-[10px] text-gray-500 font-semibold">{count} item(ns)</span>
                                    </div>
                                  </button>
                                  <div className="flex items-center gap-1 shrink-0 ml-1">
                                    <button
                                      onClick={() => setExtratoLocal(local)}
                                      className="p-1 text-gray-400 hover:text-green-700 transition-colors"
                                      title="Ver extrato de itens"
                                    >
                                      <span className="material-symbols-outlined text-[16px]">receipt_long</span>
                                    </button>
                                    {profile?.p_logistica === 'editor' && (
                                      <ActionButton
                                        variant="alteration"
                                        size="sm"
                                        onClick={() => abrirEdicaoLocal(local)}
                                        title="Alterar/Editar Local"
                                      />
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* COLUNA DIREITA — VIATURAS */}
                        <div className="bg-blue-50/30 rounded-xl p-4 border border-blue-200/60">
                          <div className="flex items-center gap-2 mb-4 pb-2 border-b border-blue-200">
                            <span className="material-symbols-outlined text-blue-700 font-bold">local_shipping</span>
                            <h3 className="font-bold text-sm text-blue-950 uppercase tracking-wider">Viaturas</h3>
                            <span className="text-[10px] font-black bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full ml-auto">
                              {fleet.filter(v => v.type === 'Viatura').length}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {fleet.filter(v => v.type === 'Viatura').map(vtr => {
                              const compIds = allCompartimentos.filter(c => c.viatura_id === vtr.id).map(c => c.id);
                              const count = fleet.filter(item =>
                                (item.compartimento_id && compIds.includes(item.compartimento_id)) ||
                                item.local_id === vtr.id ||
                                item.location?.toLowerCase() === vtr.name.toLowerCase()
                              ).length;
                              const ocoCount = pendenciasB4.filter(p =>
                                (p.viatura_nome && p.viatura_nome.toLowerCase().includes(vtr.name.toLowerCase())) ||
                                p.item_id === vtr.id ||
                                (p.item_nome && p.item_nome.toLowerCase().trim() === vtr.name.toLowerCase().trim())
                              ).length;

                              const vtrLocalObj: LocalEquipamento = {
                                id: vtr.id,
                                nome: `${vtr.name}${vtr.plate ? ` (${vtr.plate})` : ''}`,
                                tipo: 'viatura',
                                ativo: true
                              };

                              return (
                                <div key={`vtr-${vtr.id}`} className={`flex items-center justify-between p-3 rounded-xl border bg-white hover:shadow-sm transition-all group ${
                                  ocoCount > 0 ? 'border-red-400 ring-1 ring-red-300' : 'border-blue-200 hover:border-blue-400'
                                }`}>
                                  <button
                                    onClick={() => setExtratoLocal(vtrLocalObj)}
                                    className="flex items-center gap-2 text-left flex-1 min-w-0"
                                  >
                                    <span className="material-symbols-outlined text-[18px] text-blue-600 group-hover:text-blue-800 shrink-0">
                                      local_shipping
                                    </span>
                                    <div className="truncate">
                                      <div className="flex items-center gap-1.5 truncate">
                                        <span className="text-xs font-bold text-blue-900 group-hover:text-blue-950 truncate">{vtr.name}</span>
                                        {ocoCount > 0 && (
                                          <span className="text-[9px] font-black bg-red-600 text-white px-1.5 py-0.5 rounded animate-pulse shrink-0">
                                            ⚠️ {ocoCount}
                                          </span>
                                        )}
                                      </div>
                                      <span className="text-[10px] text-blue-600 font-semibold">{count} item(ns)</span>
                                    </div>
                                  </button>
                                  <button
                                    onClick={() => setExtratoLocal(vtrLocalObj)}
                                    className="p-1 text-blue-400 hover:text-blue-700 transition-colors shrink-0"
                                    title="Ver extrato de itens"
                                  >
                                    <span className="material-symbols-outlined text-[16px]">receipt_long</span>
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Listing — flat or grouped com limite de 6 itens e botão Ver Mais */}
                  {groupByAtividade ? (
                    <div className="space-y-8">
                      {Object.entries(groupedFleet).map(([atividade, items]) => {
                        const isExpanded = expandedGroups[atividade] || false;
                        const visibleItems = isExpanded ? items : items.slice(0, 6);
                        const remainingCount = items.length - 6;
                        const meta = getAtividadeMeta(atividade);

                        return (
                          <div key={atividade}>
                            <div className="flex items-center gap-3 mb-4">
                              <span className="text-xl leading-none">{meta.emoji}</span>
                              <h3 className="font-black text-sm uppercase tracking-widest text-rustic-brown">{atividade}</h3>
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.color}`}>{items.length}</span>
                              <div className="flex-1 h-px bg-rustic-border/40" />
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                              {visibleItems.map(item => {
                                const isItemCautelado = item.status === 'cautelado' || item.is_cautelado || cautelasAtivas.some(c =>
                                  (c.item_id && c.item_id === item.id) ||
                                  (c.item_nome && item.name && c.item_nome.toLowerCase().trim() === item.name.toLowerCase().trim())
                                );

                                return (
                                  <ItemCard
                                    key={item.id}
                                    item={item}
                                    notices={notices}
                                    pendenciasB4={pendenciasB4}
                                    isCautelado={isItemCautelado}
                                    profile={profile}
                                    onSelect={setSelectedItem}
                                    onEdit={abrirEdicaoFleetItem}
                                    onDelete={handleDeleteItem}
                                    onResolve={handleResolveNotice}
                                    onGerenciarCompartimentos={setGerenciarCompViatura}
                                    onVisualizarViatura={setVisualizarViaturaObj}
                                  />
                                );
                              })}
                            </div>
                            {!isExpanded && remainingCount > 0 && (
                              <div className="mt-4 text-center">
                                <button
                                  onClick={() => setExpandedGroups(prev => ({ ...prev, [atividade]: true }))}
                                  className="px-5 py-2 bg-stone-100 hover:bg-stone-200 text-rustic-brown font-bold text-xs rounded-xl transition-all border border-stone-200 inline-flex items-center gap-1.5 shadow-sm"
                                >
                                  <span className="material-symbols-outlined text-[16px]">expand_more</span>
                                  Ver mais ({remainingCount}) itens em {atividade}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {Object.keys(groupedFleet).length === 0 && (
                        <div className="text-center py-16 text-gray-400">
                          <span className="material-symbols-outlined text-[48px] mb-2">inventory_2</span>
                          <p className="text-sm font-bold">Nenhum item encontrado.</p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div>
                      {/* — Bloco: Meus Itens (atividades de responsabilidade) — */}
                      {meusItens.length > 0 && !groupByAtividade && (
                        <div className="mb-8">
                          <div className="flex items-center gap-3 mb-4">
                            <span className="material-symbols-outlined text-red-600">shield_person</span>
                            <h3 className="font-black text-sm uppercase tracking-widest text-red-800">
                              Meus Itens
                            </h3>
                            <span className="text-[10px] font-bold bg-red-100 text-red-700 px-2 py-0.5 rounded-full border border-red-200">
                              {meusItens.length} item{meusItens.length > 1 ? 'ns' : ''}
                            </span>
                            <div className="flex-1 h-px bg-red-200/60" />
                            <span className="text-[10px] text-red-600/70 font-semibold">Suas atividades de responsabilidade</span>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                            {meusItens.map(item => {
                              const isItemCautelado = item.status === 'cautelado' || item.is_cautelado || cautelasAtivas.some(c =>
                                (c.item_id && c.item_id === item.id) ||
                                (c.item_nome && item.name && c.item_nome.toLowerCase().trim() === item.name.toLowerCase().trim())
                              );

                              return (
                                <div key={item.id} className="ring-2 ring-red-400/50 ring-offset-2 rounded-2xl">
                                  <ItemCard
                                    item={item}
                                    notices={notices}
                                    pendenciasB4={pendenciasB4}
                                    isCautelado={isItemCautelado}
                                    profile={profile}
                                    onSelect={setSelectedItem}
                                    onEdit={abrirEdicaoFleetItem}
                                    onDelete={handleDeleteItem}
                                    onResolve={handleResolveNotice}
                                    onGerenciarCompartimentos={setGerenciarCompViatura}
                                    onVisualizarViatura={setVisualizarViaturaObj}
                                  />
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* — Bloco: Demais Itens — */}
                      {(() => {
                        const listToRender = meusItens.length > 0 ? demaisItens : filteredFleet;
                        const sectionLabel = meusItens.length > 0 ? 'Demais Itens' : null;
                        const isExpanded = expandedGroups['all'] || false;
                        const visibleItems = isExpanded ? listToRender : listToRender.slice(0, 6);
                        const remainingCount = listToRender.length - 6;

                        return (
                          <div className="space-y-6">
                            {sectionLabel && listToRender.length > 0 && (
                              <div className="flex items-center gap-3 mb-4">
                                <span className="material-symbols-outlined text-stone-400">inventory_2</span>
                                <h3 className="font-black text-sm uppercase tracking-widest text-stone-500">{sectionLabel}</h3>
                                <span className="text-[10px] font-bold bg-stone-100 text-stone-500 px-2 py-0.5 rounded-full border border-stone-200">
                                  {listToRender.length}
                                </span>
                                <div className="flex-1 h-px bg-stone-200/60" />
                              </div>
                            )}
                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                              {visibleItems.map(item => {
                                const isItemCautelado = item.status === 'cautelado' || item.is_cautelado || cautelasAtivas.some(c =>
                                  (c.item_id && c.item_id === item.id) ||
                                  (c.item_nome && item.name && c.item_nome.toLowerCase().trim() === item.name.toLowerCase().trim())
                                );

                                return (
                                  <ItemCard
                                    key={item.id}
                                    item={item}
                                    notices={notices}
                                    pendenciasB4={pendenciasB4}
                                    isCautelado={isItemCautelado}
                                    profile={profile}
                                    onSelect={setSelectedItem}
                                    onEdit={abrirEdicaoFleetItem}
                                    onDelete={handleDeleteItem}
                                    onResolve={handleResolveNotice}
                                    onGerenciarCompartimentos={setGerenciarCompViatura}
                                    onVisualizarViatura={setVisualizarViaturaObj}
                                  />
                                );
                              })}
                              {filteredFleet.length === 0 && (
                                <div className="col-span-3 text-center py-16 text-gray-400">
                                  <span className="material-symbols-outlined text-[48px] mb-2">search_off</span>
                                  <p className="text-sm font-bold">Nenhum item encontrado.</p>
                                </div>
                              )}
                            </div>

                            {!isExpanded && remainingCount > 0 && (
                              <div className="text-center pt-2">
                                <button
                                  onClick={() => setExpandedGroups(prev => ({ ...prev, all: true }))}
                                  className="px-6 py-2.5 bg-stone-100 hover:bg-stone-200 text-rustic-brown font-black text-xs rounded-xl transition-all border border-rustic-border inline-flex items-center gap-2 shadow-sm"
                                >
                                  <span className="material-symbols-outlined text-[18px]">expand_more</span>
                                  Ver mais ({remainingCount}) itens de patrimônio
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Detail Modal */}
                  {selectedItem && (
                    <div
                      className="fixed inset-0 z-50 flex items-center justify-center p-4"
                      style={{ background: 'rgba(30,15,10,0.55)', backdropFilter: 'blur(4px)' }}
                      onClick={() => setSelectedItem(null)}
                    >
                      <div
                        className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
                        onClick={e => e.stopPropagation()}
                      >
                        {/* Modal Header */}
                        <div className="flex items-start justify-between p-6 border-b border-rustic-border">
                          <div>
                            <span className={`text-[10px] font-black px-2 py-0.5 rounded uppercase mb-2 inline-block ${
                              selectedItem.status === 'active' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                            }`}>{selectedItem.status === 'active' ? 'Ativo' : 'Inativo'}</span>
                            <h2 className="text-2xl font-black text-[#3e2723] mt-1">{selectedItem.name}</h2>
                            <p className="text-xs text-rustic-brown/50 mt-0.5 font-mono">{selectedItem.id}</p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {selectedItem.type === 'Viatura' && (
                              <>
                                <button
                                  onClick={() => {
                                    const v = selectedItem;
                                    setSelectedItem(null);
                                    setVisualizarViaturaObj(v);
                                  }}
                                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-stone-100 text-stone-700 hover:bg-stone-200 font-bold text-xs transition-colors"
                                >
                                  👁️ Ver Itens
                                </button>
                                <button
                                  onClick={() => {
                                    const v = selectedItem;
                                    setSelectedItem(null);
                                    setGerenciarCompViatura(v);
                                  }}
                                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-50 text-amber-800 hover:bg-amber-100 font-bold text-xs transition-colors"
                                >
                                  📦 Compartimentos
                                </button>
                              </>
                            )}
                            <ActionButton
                              variant="alteration"
                              size="sm"
                              label="Alterar/Editar"
                              onClick={() => {
                                const itemToEdit = selectedItem;
                                setSelectedItem(null);
                                abrirEdicaoFleetItem(itemToEdit);
                              }}
                              title="Alterar/Editar Viatura"
                            />

                            <button
                              onClick={() => setSelectedItem(null)}
                              className="p-2 rounded-lg hover:bg-stone-100 text-gray-400 hover:text-gray-600 transition-colors"
                            >
                              <span className="material-symbols-outlined">close</span>
                            </button>
                          </div>
                        </div>

                        {/* Modal Body */}
                        <div className="p-6 space-y-6">

                          {/* Identificação */}
                          <section>
                            <h4 className="text-[10px] font-black uppercase tracking-widest text-primary/70 mb-3 flex items-center gap-1.5">
                              <span className="material-symbols-outlined text-[14px]">info</span> Identificação
                            </h4>
                            <div className="grid grid-cols-2 gap-3">
                              <Detail label="Tipo" value={selectedItem.type} />
                              <Detail label="Quantidade" value={String(selectedItem.quantidade ?? 1)} icon="inventory_2" />
                              {selectedItem.brand && <Detail label="Marca" value={selectedItem.brand} />}
                              {selectedItem.plate && <Detail label="Placa" value={selectedItem.plate} icon="directions_car" />}
                              {selectedItem.year && <Detail label="Ano" value={selectedItem.year} />}
                              {selectedItem.renavam && <Detail label="RENAVAM" value={selectedItem.renavam} />}
                              {selectedItem.chassis && <Detail label="Chassi" value={selectedItem.chassis} />}
                              {selectedItem.oil_type && <Detail label="Tipo de Óleo" value={selectedItem.oil_type} />}
                              {selectedItem.nf_number && <Detail label="Nº NF Compra" value={selectedItem.nf_number} />}
                            </div>
                          </section>

                          {/* Patrimônio */}
                          {(selectedItem.patrimonio_number || selectedItem.patrimonio_type) && (
                            <section>
                              <h4 className="text-[10px] font-black uppercase tracking-widest text-primary/70 mb-3 flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[14px]">inventory</span> Patrimônio
                              </h4>
                              <div className="grid grid-cols-2 gap-3">
                                {selectedItem.patrimonio_number && <Detail label="Número" value={selectedItem.patrimonio_number} />}
                                {selectedItem.patrimonio_type && <Detail label="Tipo" value={selectedItem.patrimonio_type} />}
                              </div>
                            </section>
                          )}

                          {/* Localização */}
                          {selectedItem.location && (
                            <section>
                              <h4 className="text-[10px] font-black uppercase tracking-widest text-green-700/80 mb-3 flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[14px]">location_on</span> Localização Atual
                              </h4>
                              <div className="bg-green-50 border border-green-200 rounded-xl p-4 flex items-center gap-3">
                                <span className="material-symbols-outlined text-green-600 text-[28px]">location_on</span>
                                <span className="font-bold text-green-800 text-sm">{selectedItem.location}</span>
                              </div>
                            </section>
                          )}

                          {/* Atividades Operacionais */}
                          {selectedItem.atividades && selectedItem.atividades.length > 0 && (
                            <section>
                              <h4 className="text-[10px] font-black uppercase tracking-widest text-amber-700/80 mb-3 flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[14px]">local_fire_department</span> Atividades Operacionais
                              </h4>
                              <div className="flex flex-wrap gap-2">
                                {selectedItem.atividades.map((at, i) => (
                                  <span key={i} className="text-xs font-bold bg-amber-50 border border-amber-200 text-amber-800 px-3 py-1 rounded-full">{at}</span>
                                ))}
                              </div>
                            </section>
                          )}

                          {/* Detalhes */}
                          {safeDetails(selectedItem.details) && (
                            <section>
                              <h4 className="text-[10px] font-black uppercase tracking-widest text-rustic-brown/60 mb-3 flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[14px]">description</span> Observações
                              </h4>
                              <p className="text-sm text-rustic-brown/80 bg-stone-50 rounded-xl p-4 border border-rustic-border leading-relaxed">{safeDetails(selectedItem.details)}</p>
                            </section>
                          )}

                        </div>

                        {/* Modal Footer */}
                        <div className="p-6 border-t border-rustic-border flex justify-between items-center">
                          <span className="text-[10px] text-gray-400 font-mono">{selectedItem.id}</span>
                          {profile?.p_logistica === 'editor' && (
                            <button
                              onClick={() => { handleDeleteItem(selectedItem.id); setSelectedItem(null); }}
                              className="flex items-center gap-1.5 px-4 py-2 bg-red-50 hover:bg-red-100 text-red-600 font-bold rounded-lg text-xs transition-colors"
                            >
                              <span className="material-symbols-outlined text-[16px]">delete</span>
                              Remover Item
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

                  <FormWindow
                    isOpen={isCadastroDrawerOpen}
                    onClose={() => setIsCadastroDrawerOpen(false)}
                    variant="drawer"
                    size="lg"
                    title="Novo Cadastro"
                    subtitle="Cadastre equipamentos, viaturas ou materiais"
                    icon="add_circle"
                    hideFooter
                  >
                    <div className="space-y-4 text-left">
                    <div>
                      <label className="text-xs font-bold text-gray-500 uppercase ml-1 block mb-1">Nome do Item *</label>
                      <input value={newItemName} onChange={e => setNewItemName(e.target.value)} className="w-full h-11 px-4 rounded-lg border border-rustic-border" placeholder="Nome do Item" />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-gray-500 uppercase ml-1 block mb-1">Quantidade *</label>
                      <input
                        type="number"
                        min={1}
                        value={newItemQuantidade}
                        onChange={e => setNewItemQuantidade(Math.max(1, parseInt(e.target.value) || 1))}
                        className="w-full h-11 px-4 rounded-lg border border-rustic-border font-bold text-amber-900 bg-white"
                        placeholder="Quantidade"
                        required
                      />
                    </div>
                    <select value={newItemType} onChange={e => setNewItemType(e.target.value as any)} className="w-full h-11 px-4 rounded-lg border border-rustic-border">
                      <option value="Equipamento">Equipamento</option>
                      <option value="Material">Material (Conserto/Consumo)</option>
                      <option value="Viatura">Viatura</option>
                    </select>

                    {/* Viatura-specific fields */}
                    {newItemType === 'Viatura' && (
                      <div className="space-y-4 p-4 bg-white border border-rustic-border/50 rounded-xl shadow-sm">
                        <h4 className="text-[10px] font-black uppercase tracking-widest text-primary/60 border-b border-primary/10 pb-2">Dados da Viatura</h4>
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-gray-500 uppercase ml-1">Marca</label>
                            <input value={newItemBrand} onChange={e => setNewItemBrand(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-rustic-border bg-stone-50 text-sm" placeholder="Ex: Iveco, Ford" />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-gray-500 uppercase ml-1">Placa</label>
                            <input value={newItemPlate} onChange={e => setNewItemPlate(applyPlateMask(e.target.value))} className="w-full h-10 px-3 rounded-lg border border-rustic-border bg-stone-50 text-sm" placeholder="ABC-1D23" maxLength={8} />
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-gray-500 uppercase ml-1">RENAVAM</label>
                            <input value={newItemRenavam} onChange={e => setNewItemRenavam(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-rustic-border bg-stone-50 text-sm" placeholder="Número RENAVAM" />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-gray-500 uppercase ml-1">Chassi</label>
                            <input value={newItemChassis} onChange={e => setNewItemChassis(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-rustic-border bg-stone-50 text-sm" placeholder="Número do Chassi" />
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-gray-500 uppercase ml-1">Ano</label>
                            <input value={newItemYear} onChange={e => setNewItemYear(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-rustic-border bg-stone-50 text-sm" placeholder="Ex: 2023" maxLength={4} />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-gray-500 uppercase ml-1">Tipo de Óleo</label>
                            <input value={newItemOilType} onChange={e => setNewItemOilType(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-rustic-border bg-stone-50 text-sm" placeholder="Ex: 15W40" />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-gray-500 uppercase ml-1">Localização Atual da Viatura</label>
                          <select
                            value={newItemLocalId}
                            onChange={e => setNewItemLocalId(e.target.value)}
                            className="w-full h-10 px-3 rounded-lg border border-rustic-border bg-stone-50 text-sm font-medium"
                          >
                            <option value="">Selecione um local...</option>
                            {locais.map(l => (
                              <option key={l.id} value={l.id}>
                                {l.nome} ({l.tipo === 'viatura' ? 'Viatura' : 'Ambiente'})
                              </option>
                            ))}
                          </select>
                          <p className="text-[10px] text-gray-400 italic">Se o local desejado não existir, cadastre-o primeiro no painel da aba Listagem.</p>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-gray-500 uppercase ml-1">Número de Patrimônio</label>
                            <input value={newItemPatrimonioNumber} onChange={e => setNewItemPatrimonioNumber(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-rustic-border bg-stone-50 text-sm" placeholder="Nº de Patrimônio" />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-gray-500 uppercase ml-1">Tipo de Patrimônio</label>
                            <select value={newItemPatrimonioType} onChange={e => setNewItemPatrimonioType(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-rustic-border bg-stone-50 text-sm">
                              <option value="">Selecione...</option>
                              <option value="Municipal">Municipal</option>
                              <option value="Estadual">Estadual</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Equipamento / Material specific fields */}
                    {(newItemType === 'Equipamento' || newItemType === 'Material') && (
                      <div className="space-y-4 p-4 bg-white border border-rustic-border/50 rounded-xl shadow-sm">
                        <h4 className="text-[10px] font-black uppercase tracking-widest text-primary/60 border-b border-primary/10 pb-2">
                          {newItemType === 'Equipamento' ? 'Dados do Equipamento' : 'Dados do Material (Conserto/Consumo)'}
                        </h4>
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-gray-500 uppercase ml-1">Marca</label>
                            <input value={newItemBrand} onChange={e => setNewItemBrand(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-rustic-border bg-stone-50 text-sm" placeholder="Marca / Fabricante" />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-gray-500 uppercase ml-1">Nº NF de Compra</label>
                            <input value={newItemNfNumber} onChange={e => setNewItemNfNumber(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-rustic-border bg-stone-50 text-sm" placeholder="Número da Nota Fiscal" />
                          </div>
                        </div>
                        {/* BLOCO C: Seleção de Tipo de Localização / Ambiente / Viatura / Compartimento */}
                        <div className="space-y-4 pt-2">
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-gray-500 uppercase ml-1">Tipo de Localização</label>
                            <select
                              value={tipoLocal}
                              onChange={e => {
                                setTipoLocal(e.target.value as any);
                                setNewItemViaturaId('');
                                setNewItemCompartimentoId('');
                                setNewItemLocalId('');
                                setCompartimentos([]);
                              }}
                              className="w-full h-10 px-3 rounded-lg border border-rustic-border bg-stone-50 text-sm font-medium"
                            >
                              <option value="">Selecione...</option>
                              <option value="ambiente">🏠 Ambiente</option>
                              <option value="viatura">🚒 Viatura</option>
                            </select>
                          </div>

                          {tipoLocal === 'ambiente' && (
                            <div className="space-y-1">
                              <label className="text-[11px] font-bold text-gray-500 uppercase ml-1">Ambiente</label>
                              <select
                                value={newItemLocalId}
                                onChange={e => setNewItemLocalId(e.target.value)}
                                className="w-full h-10 px-3 rounded-lg border border-rustic-border bg-stone-50 text-sm font-medium"
                              >
                                <option value="">Selecione o ambiente...</option>
                                {locais.map(l => (
                                  <option key={l.id} value={l.id}>
                                    {l.nome}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          {tipoLocal === 'viatura' && (
                            <>
                              <div className="space-y-1">
                                <label className="text-[11px] font-bold text-gray-500 uppercase ml-1">Viatura</label>
                                <select
                                  value={newItemViaturaId}
                                  onChange={e => onSelecionarViatura(e.target.value)}
                                  className="w-full h-10 px-3 rounded-lg border border-rustic-border bg-stone-50 text-sm font-medium"
                                >
                                  <option value="">Selecione a viatura...</option>
                                  {fleet.filter(v => v.type === 'Viatura').map(v => (
                                    <option key={v.id} value={v.id}>
                                      {v.name} {v.plate ? `— ${v.plate}` : ''}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              {newItemViaturaId && (
                                <div className="space-y-1">
                                  <label className="text-[11px] font-bold text-gray-500 uppercase ml-1">
                                    Compartimento
                                    <span style={{ fontSize: '12px', color: '#64748b', marginLeft: '8px' }}>
                                      (opcional)
                                    </span>
                                  </label>

                                  {compartimentos.length === 0 ? (
                                    <div style={{
                                      padding: '10px',
                                      background: '#fef9c3',
                                      borderRadius: '6px',
                                      fontSize: '13px',
                                      color: '#854d0e',
                                    }}>
                                      ⚠️ Esta viatura não tem compartimentos cadastrados.{' '}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const v = fleet.find(item => item.id === newItemViaturaId);
                                          if (v) setGerenciarCompViatura(v);
                                        }}
                                        className="underline font-bold hover:text-amber-900"
                                      >
                                        Cadastrar agora
                                      </button>
                                    </div>
                                  ) : (
                                    <select
                                      value={newItemCompartimentoId}
                                      onChange={e => setNewItemCompartimentoId(e.target.value)}
                                      className="w-full h-10 px-3 rounded-lg border border-rustic-border bg-stone-50 text-sm font-medium"
                                    >
                                      <option value="">Sem compartimento específico</option>
                                      {compartimentos.map(c => (
                                        <option key={c.id} value={c.id}>
                                          {c.nome} {c.posicao && ` — ${c.posicao}`}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </div>
                              )}
                            </>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-gray-500 uppercase ml-1">Número de Patrimônio</label>
                            <input value={newItemPatrimonioNumber} onChange={e => setNewItemPatrimonioNumber(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-rustic-border bg-stone-50 text-sm" placeholder="Nº de Patrimônio (opcional)" />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-gray-500 uppercase ml-1">Tipo de Patrimônio</label>
                            <select value={newItemPatrimonioType} onChange={e => setNewItemPatrimonioType(e.target.value)} className="w-full h-10 px-3 rounded-lg border border-rustic-border bg-stone-50 text-sm">
                              <option value="">Selecione...</option>
                              <option value="Municipal">Municipal</option>
                              <option value="Estadual">Estadual</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    )}



                    {/* Atividades checkboxes */}
                    <div className="space-y-1 p-3 bg-white border border-rustic-border/50 rounded-xl shadow-sm">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="material-symbols-outlined text-primary text-sm">construction</span>
                        <label className="text-xs font-bold text-rustic-brown">Atividades Operacionais</label>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {ATIVIDADES_LIST.map(at => {
                          const hasAt = newItemAtividades.includes(at);
                          return (
                            <label key={at} className="flex items-center gap-2 text-xs font-medium cursor-pointer hover:text-primary transition-colors">
                              <input
                                type="checkbox"
                                checked={hasAt}
                                onChange={e => {
                                  if (e.target.checked) {
                                    setNewItemAtividades(prev => [...prev, at]);
                                  } else {
                                    setNewItemAtividades(prev => prev.filter(x => x !== at));
                                  }
                                }}
                                className="h-4 w-4 rounded border-rustic-border text-primary focus:ring-primary/20"
                              />
                              {at}
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <textarea value={newItemDetails} onChange={e => setNewItemDetails(e.target.value)} className="w-full h-32 p-4 rounded-lg border border-rustic-border" placeholder="Detalhes" />
                    {profile?.p_logistica === 'editor' ? (
                      <button onClick={handleSaveItem} className="w-full py-3 bg-primary text-white font-bold rounded-xl shadow-lg hover:brightness-110">Salvar no Patrimônio e Conferência</button>
                    ) : (
                      <div className="p-4 bg-amber-50 border border-amber-100 rounded-xl text-center">
                        <span className="material-symbols-outlined text-amber-500 mb-2">lock</span>
                        <p className="text-xs font-black uppercase text-amber-700">Apenas leitura</p>
                      </div>
                    )}
                    </div>
                  </FormWindow>


              {activeTab === 'compras' && (
                <div className="space-y-8">
                  {/* Notifications Section */}
                  <div className="bg-orange-50 border border-orange-200 rounded-xl p-6">
                    <h3 className="text-lg font-bold text-orange-900 mb-4 flex items-center justify-between">
                      <span className="flex items-center gap-2">
                        <span className="material-symbols-outlined">notification_important</span>
                        Solicitações e Pendências
                      </span>
                      {profile?.p_logistica === 'editor' && (
                        <button onClick={() => setShowManualPurchase(!showManualPurchase)} className="text-xs bg-white border border-orange-200 text-orange-800 px-3 py-1 rounded hover:bg-orange-50 font-bold transition-colors">
                          {showManualPurchase ? 'CANCELAR MANUAL' : '+ NOVA COMPRA MANUAL'}
                        </button>
                      )}
                    </h3>

                    {showManualPurchase && (
                      <div className="bg-white p-4 rounded-lg border border-orange-200 mb-4 animate-in fade-in slide-in-from-top-2">
                        <h4 className="font-bold text-sm mb-2 text-rustic-brown">Nova Solicitação Manual</h4>
                        <div className="flex gap-2 mb-2">
                          <input
                            value={manualPurchaseItem}
                            onChange={e => setManualPurchaseItem(e.target.value)}
                            placeholder="Nome do item/material"
                            className="flex-1 h-9 px-3 text-sm border border-rustic-border rounded-md"
                          />
                          <input
                            value={manualPurchaseReason}
                            onChange={e => setManualPurchaseReason(e.target.value)}
                            placeholder="Motivo/Justificativa"
                            className="flex-1 h-9 px-3 text-sm border border-rustic-border rounded-md"
                          />
                        </div>
                        <button onClick={handleManualPurchase} className="w-full h-9 bg-orange-600 text-white font-bold text-xs rounded-md hover:bg-orange-700">
                          ADICIONAR SOLICITAÇÃO
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {notices.filter(n => n.type === 'material' && n.status === 'pendente').map(notice => (
                        <div key={notice.id} className="bg-white border border-orange-200 p-4 rounded-lg shadow-sm flex items-start justify-between gap-4">
                          <div>
                            <p className="text-sm font-bold text-rustic-brown">{notice.description}</p>
                            <span className="text-[10px] text-gray-500">{new Date(notice.created_at!).toLocaleDateString('pt-BR')}</span>
                          </div>
                          {profile?.p_logistica === 'editor' && (
                            <button
                              onClick={() => handleCreatePurchaseRequest(notice)}
                              className="flex flex-col items-center gap-1 p-2 bg-orange-100 text-orange-800 rounded-lg hover:bg-orange-200 transition-colors"
                            >
                              <span className="material-symbols-outlined text-[20px]">add_shopping_cart</span>
                              <span className="text-[9px] font-black">GERAR PEDIDO</span>
                            </button>
                          )}
                        </div>
                      ))}
                      {notices.filter(n => n.type === 'material' && n.status === 'pendente').length === 0 && (
                        <p className="text-sm text-orange-700 italic col-span-2">Nenhuma nova necessidade de material reportada.</p>
                      )}
                    </div>
                  </div>

                  {/* Existing Purchases List */}
                  <div className="bg-white border border-rustic-border rounded-xl p-6">
                    <h3 className="text-lg font-bold mb-4">Histórico de Aquisições</h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-rustic-border text-xs font-bold uppercase text-rustic-brown/50">
                          <tr>
                            <th className="py-3 px-4">Item</th>
                            <th className="py-3 px-4">Qtd</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">P. Unit</th>
                            <th className="py-3 px-4 text-right">Ação</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-rustic-border/30">
                          {purchases.map(p => (
                            <tr key={p.id}>
                              <td className="py-3 px-4 font-bold">{p.item}</td>
                              <td className="py-3 px-4">{p.quantity}</td>
                              <td className="py-3 px-4">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${p.status === 'Aprovado' ? 'bg-green-100 text-green-700' : 'bg-orange-100 text-orange-700'}`}>
                                  {p.status}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right">R$ {(p.unit_price || 0).toFixed(2)}</td>
                              <td className="py-3 px-4 text-right">
                                <div className="flex gap-1.5 justify-end items-center">
                                  <ActionButton
                                    variant="alteration"
                                    size="sm"
                                    onClick={() => abrirEdicaoPurchase(p)}
                                    title="Alterar/Editar Solicitação"
                                  />
                                  <ActionButton
                                    variant="delete"
                                    size="sm"
                                    onClick={() => handleDeletePurchase(p.id!)}
                                    title="Excluir Solicitação"
                                  />
                                </div>

                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'conferencias' && (
                <div className="bg-white border border-rustic-border rounded-xl p-6">
                  <HistoricoConferencias />
                </div>
              )}

              {activeTab === 'relatorios' && (
                <RelatoriosMensais />
              )}

              {activeTab === 'cautelas' && (
                <SecaoCautelasB4 />
              )}

              {activeTab === 'estoque_aph' && (
                <SecaoEstoqueAph modo="aph" />
              )}

              {activeTab === 'estoque_geral' && (
                <SecaoEstoqueAph modo="estoque" />
              )}

              {activeTab === 'baixa_patrimonio' && (
                <BaixaPatrimonio />
              )}

            </div>
          </div>
        </div>
      </div>

      {/* Modal de Edição de Equipamento / Viatura B4 */}
      <ModalEditarItemB4
        item={fleetItemEditando}
        isOpen={editandoFleetItem}
        onClose={cancelarEdicaoFleetItem}
        onSaved={() => {
          loadData();
          toast.success('Item B4 atualizado!');
        }}
      />

      {/* Modal de Edição de Local B4 */}
      <ModalEdicao
        titulo={`Editar Local B4: ${localEditando?.nome || ''}`}
        aberto={editandoLocal}
        salvando={salvandoLocal}
        erro={erroLocal}
        onSalvar={handleSalvarLocal}
        onCancelar={cancelarEdicaoLocal}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Nome do Local</label>
            <input
              value={localEditando?.nome || ''}
              onChange={e => atualizarCampoLocal('nome', e.target.value)}
              style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Tipo de Local</label>
            <select
              value={localEditando?.tipo || 'ambiente'}
              onChange={e => atualizarCampoLocal('tipo', e.target.value as any)}
              style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
            >
              <option value="ambiente">Ambiente / Setor do Quartel</option>
              <option value="viatura">Viatura</option>
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Descrição / Detalhes</label>
            <input
              value={localEditando?.descricao || ''}
              onChange={e => atualizarCampoLocal('descricao', e.target.value)}
              style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Status</label>
            <select
              value={localEditando?.ativo !== false ? 'true' : 'false'}
              onChange={e => atualizarCampoLocal('ativo', e.target.value === 'true')}
              style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
            >
              <option value="true">Ativo</option>
              <option value="false">Inativo</option>
            </select>
          </div>
        </div>
      </ModalEdicao>

      {/* Modal de Edição de Missão Diária */}
      <ModalEdicao
        titulo={`Editar Missão: ${missionEditando?.title || ''}`}
        aberto={editandoMission}
        salvando={salvandoMission}
        erro={erroMission}
        onSalvar={handleSalvarMission}
        onCancelar={cancelarEdicaoMission}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Título da Missão</label>
            <input
              value={missionEditando?.title || ''}
              onChange={e => atualizarCampoMission('title', e.target.value)}
              style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Descrição</label>
            <textarea
              value={missionEditando?.description || ''}
              onChange={e => atualizarCampoMission('description', e.target.value)}
              rows={3}
              style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0', resize: 'none' }}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Data da Missão</label>
              <input
                type="date"
                value={missionEditando?.mission_date || ''}
                onChange={e => atualizarCampoMission('mission_date', e.target.value)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Prioridade</label>
              <select
                value={missionEditando?.priority || 'media'}
                onChange={e => atualizarCampoMission('priority', e.target.value as any)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              >
                <option value="baixa">Baixa</option>
                <option value="media">Média</option>
                <option value="alta">Alta</option>
                <option value="urgente">Urgente</option>
              </select>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Horário de Início</label>
              <input
                type="time"
                value={missionEditando?.start_time || ''}
                onChange={e => atualizarCampoMission('start_time', e.target.value)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Horário de Fim</label>
              <input
                type="time"
                value={missionEditando?.end_time || ''}
                onChange={e => atualizarCampoMission('end_time', e.target.value)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Status</label>
              <select
                value={missionEditando?.status || 'agendada'}
                onChange={e => atualizarCampoMission('status', e.target.value as any)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              >
                <option value="agendada">Agendada</option>
                <option value="em_andamento">Em Andamento</option>
                <option value="concluida">Concluída</option>
                <option value="cancelada">Cancelada</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Nome do Responsável</label>
              <input
                value={missionEditando?.responsible_name || ''}
                onChange={e => atualizarCampoMission('responsible_name', e.target.value)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              />
            </div>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Observações</label>
            <input
              value={missionEditando?.notes || ''}
              onChange={e => atualizarCampoMission('notes', e.target.value)}
              style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
            />
          </div>
        </div>
      </ModalEdicao>

      {/* Modal de Edição de Solicitação de Compra */}
      <ModalEdicao
        titulo={`Editar Solicitação: ${purchaseEditando?.item || ''}`}
        aberto={editandoPurchase}
        salvando={salvandoPurchase}
        erro={erroPurchase}
        onSalvar={handleSalvarPurchase}
        onCancelar={cancelarEdicaoPurchase}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Item / Material</label>
            <input
              value={purchaseEditando?.item || ''}
              onChange={e => atualizarCampoPurchase('item', e.target.value)}
              style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Quantidade</label>
              <input
                type="number"
                value={purchaseEditando?.quantity || 1}
                onChange={e => atualizarCampoPurchase('quantity', Number(e.target.value))}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Preço Unitário (R$)</label>
              <input
                type="number"
                step="0.01"
                value={purchaseEditando?.unit_price || 0}
                onChange={e => atualizarCampoPurchase('unit_price', Number(e.target.value))}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Status</label>
              <select
                value={purchaseEditando?.status || 'Pendente'}
                onChange={e => atualizarCampoPurchase('status', e.target.value)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              >
                <option value="Pendente">Pendente</option>
                <option value="Em Cotação">Em Cotação</option>
                <option value="Aprovado">Aprovado</option>
                <option value="Comprado">Comprado</option>
                <option value="Cancelado">Cancelado</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Fornecedor</label>
              <input
                value={purchaseEditando?.supplier || ''}
                onChange={e => atualizarCampoPurchase('supplier', e.target.value)}
                style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
              />
            </div>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px' }}>Solicitante</label>
            <input
              value={purchaseEditando?.requester || ''}
              onChange={e => atualizarCampoPurchase('requester', e.target.value)}
              style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}
            />
          </div>
        </div>
      </ModalEdicao>

      {/* Modal Gerenciar Compartimentos */}
      {gerenciarCompViatura && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(30,15,10,0.55)', backdropFilter: 'blur(4px)' }}
          onClick={() => setGerenciarCompViatura(null)}
        >
          <div
            className="w-full max-w-2xl overflow-y-auto max-h-[90vh]"
            onClick={e => e.stopPropagation()}
          >
            <GerenciarCompartimentos
              viatura={gerenciarCompViatura}
              onClose={() => setGerenciarCompViatura(null)}
              onUpdated={() => loadData()}
            />
          </div>
        </div>
      )}

      {/* Modal / Painel Visualização de Viatura e Compartimentos */}
      {visualizarViaturaObj && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(30,15,10,0.55)', backdropFilter: 'blur(4px)' }}
          onClick={() => setVisualizarViaturaObj(null)}
        >
          <div
            className="w-full max-w-4xl bg-stone-100 p-6 rounded-3xl overflow-y-auto max-h-[90vh] shadow-2xl border border-rustic-border"
            onClick={e => e.stopPropagation()}
          >
            <VisualizacaoViatura
              viatura={visualizarViaturaObj}
              onBack={() => setVisualizarViaturaObj(null)}
              onAddItem={(viaturaId, compId) => {
                setVisualizarViaturaObj(null);
                setActiveTab('cadastro');
                setNewItemType('Equipamento');
                setTipoLocal('viatura');
                onSelecionarViatura(viaturaId);
                if (compId) setNewItemCompartimentoId(compId);
              }}
            />
          </div>
        </div>
      )}

      {/* Modais Unificados de Missão */}
      <DailyMissionModal
        isOpen={isNewMissionModalOpen}
        initialData={missionToEdit}
        titleText={missionToEdit ? 'Editar Missão Diária' : 'Nova Missão Diária'}
        onClose={() => {
          setIsNewMissionModalOpen(false);
          setMissionToEdit(null);
        }}
        onSave={async (missionData) => {
          const list = Array.isArray(missionData) ? missionData : [missionData];
          if (missionToEdit?.id) {
            await SupabaseService.updateDailyMission(missionToEdit.id, {
              ...list[0],
              editado_por_nome: profile?.nome_completo || profile?.nome_guerra || profile?.email || 'Administrador B4',
              editado_por_id: profile?.id || undefined,
              editado_em: new Date().toISOString(),
            });
            toast.success('Missão atualizada com sucesso!');
          } else {
            for (const item of list) {
              await SupabaseService.addDailyMission({
                ...item,
                created_by: profile?.email || 'Administrador B4'
              });
            }
            toast.success(list.length > 1 ? `${list.length} missões criadas com sucesso!` : 'Missão criada com sucesso!');
          }
          setIsNewMissionModalOpen(false);
          setMissionToEdit(null);
          loadData();
        }}
      />

      <ConcluirMissaoModal
        isOpen={!!selectedMissionForConclusion}
        onClose={() => setSelectedMissionForConclusion(null)}
        mission={selectedMissionForConclusion}
        onSuccess={() => loadData()}
      />
    </div>
  );
};

export default PatrimonioB4;