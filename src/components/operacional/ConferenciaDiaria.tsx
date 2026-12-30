import React, { useState, useEffect } from 'react';
import { supabase } from '../../services/supabase';
import { aggregateEscalasByDate } from '../../utils/escalaProjection';
import {
  buscarConferenciaDia,
  salvarConferencia,
  formatarMensagemWhatsAppConferencia,
  enviarConferenciaWhatsApp,
  type StatusConferencia
} from '../../services/conferenciaService';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { useResolvedUrl } from '../../hooks/useResolvedUrl';

interface Viatura {
  id: string;
  name: string;
  plate?: string;
  status?: string;
}

interface LocalEquipamento {
  id: string;
  nome: string;
  tipo?: string;
}

interface Compartimento {
  id: string;
  nome: string;
  posicao?: string;
  viatura_id?: string;
}

interface ItemFleet {
  id: string;
  name: string;
  type?: string;
  status?: string;
  details?: string;
  local_id?: string;
  compartimento_id?: string;
  numero_serie?: string;
  quantidade?: number;
  unidade?: string;
  is_cautelado?: boolean;
  cautela_info?: string;
}

interface DadosConferencia {
  viaturas: Viatura[];
  locais: LocalEquipamento[];
  compartimentos: Compartimento[];
  itens: ItemFleet[];
}

async function buscarDados(): Promise<DadosConferencia> {
  const [r1, r2, r3, r7, rCautelas] = await Promise.all([
    supabase.from('fleet').select('id, name, plate, status').eq('type', 'Viatura').order('name'),
    supabase.from('locais_equipamento').select('id, nome, tipo').eq('ativo', true).order('nome'),
    supabase.from('compartimentos_viatura').select('id, nome, posicao, viatura_id, ordem').eq('ativo', true).order('ordem', { ascending: true }),
    supabase.from('checklist_items').select('id, item_name, category, is_active, description, quantidade, viatura_id, compartimento_id').eq('is_active', true).limit(2000),
    supabase.from('cautelas').select('item_id, item_nome, solicitante, retirado_por, numero_cautela').eq('status', 'ativo'),
  ]);

  const cautelaMap: Record<string, { solicitante: string; retirado_por: string; numero_cautela: string }> = {};
  (rCautelas.data || []).forEach((c: any) => {
    if (c.item_id) cautelaMap[c.item_id] = c;
    if (c.item_nome) cautelaMap[c.item_nome.toLowerCase().trim()] = c;
  });

  const reservaLocalObj = (r2.data || []).find((l: any) => (l.nome || '').toLowerCase().includes('reserva')) || (r2.data || []).find((l: any) => (l.nome || '').toLowerCase().includes('central')) || (r2.data || [])[0];
  const defaultLocalId = reservaLocalObj?.id;

  const todosItens: ItemFleet[] = [];

  // Tabela principal do checklist operacional: checklist_items
  if (r7.data) {
    // Deduplicação defensiva no carregamento para garantir que nunca apareçam itens clones na mesma gaveta
    const chavesVistas = new Set<string>();

    r7.data.forEach((ci: any) => {
      const chaveItem = `${ci.viatura_id || ''}_${ci.compartimento_id || ''}_${(ci.item_name || '').toLowerCase().trim()}`;
      if (chavesVistas.has(chaveItem)) return;
      chavesVistas.add(chaveItem);

      const infoCautela = cautelaMap[ci.id] || cautelaMap[(ci.item_name || '').toLowerCase().trim()];
      todosItens.push({
        id: ci.id,
        name: ci.item_name || 'Item de Checklist',
        type: ci.category || 'Equipamento',
        status: ci.is_active === false ? 'down' : 'active',
        details: ci.description || '',
        local_id: ci.viatura_id || defaultLocalId || undefined,
        compartimento_id: ci.compartimento_id || undefined,
        quantidade: Number(ci.quantidade) || 1,
        is_cautelado: Boolean(infoCautela),
        cautela_info: infoCautela ? `${infoCautela.retirado_por || infoCautela.solicitante} (${infoCautela.numero_cautela})` : undefined,
      });
    });
  }

  return {
    viaturas: r1.data || [],
    locais: r2.data || [],
    compartimentos: r3.data || [],
    itens: todosItens,
  };
}
interface N1Props {
  id: string;
  titulo: string;
  icone: string;
  totalItens: number;
  totalOcorrencias?: number;
  abertos: Record<string, boolean>;
  toggle: (id: string) => void;
  conferenciaMap: Record<string, any>;
  onAtualizar: () => void;
  isViatura?: boolean;
  viaturaCtx?: { id: string; nome: string; placa?: string };
  children: React.ReactNode;
}

function NivelUm({ id, titulo, icone, totalItens, totalOcorrencias = 0, abertos, toggle, conferenciaMap, onAtualizar, isViatura, viaturaCtx, children }: N1Props) {
  const aberto = abertos[id];
  const confViatura = conferenciaMap[id];
  const isOk = confViatura?.status === 'ok';
  const isOcorrencia = confViatura?.status && confViatura.status !== 'ok';

  const [formAberta, setFormAberta] = useState<boolean>(false);
  const [tipoOcorrenciaVtr, setTipoOcorrenciaVtr] = useState<'avariado' | 'indisponivel'>(
    confViatura?.tipo_ocorrencia === 'indisponivel' ? 'indisponivel' : 'avariado'
  );
  const [subTipoAvariaVtr, setSubTipoAvariaVtr] = useState<'devera_consertar' | 'sem_conserto_baixar'>(
    confViatura?.sub_tipo_avaria === 'sem_conserto_baixar' ? 'sem_conserto_baixar' : 'devera_consertar'
  );
  const [obsVtr, setObsVtr] = useState<string>(confViatura?.observacao || confViatura?.observacao_ocorrencia || '');

  useEffect(() => {
    if (confViatura) {
      if (confViatura.tipo_ocorrencia === 'indisponivel') setTipoOcorrenciaVtr('indisponivel');
      if (confViatura.sub_tipo_avaria === 'sem_conserto_baixar') setSubTipoAvariaVtr('sem_conserto_baixar');
      if (confViatura.observacao || confViatura.observacao_ocorrencia) {
        setObsVtr(confViatura.observacao || confViatura.observacao_ocorrencia || '');
      }
    }
  }, [confViatura]);

  async function marcarOkViatura() {
    setFormAberta(false);
    setObsVtr('');
    const salvoRemoto = await salvarConferencia({
      viatura_id: id,
      fleet_item_id: id,
      status: 'ok',
      item_nome: viaturaCtx ? `${viaturaCtx.nome}${viaturaCtx.placa ? ` — ${viaturaCtx.placa}` : ''}` : titulo,
      viatura_nome: viaturaCtx?.nome || titulo,
    });
    if (!salvoRemoto) toast.error('Salvo apenas localmente: falha ao gravar no servidor.');
    onAtualizar();
  }

  async function salvarOcorrenciaViatura() {
    if (tipoOcorrenciaVtr === 'avariado' && subTipoAvariaVtr === 'sem_conserto_baixar' && !obsVtr.trim()) {
      toast.error('Informe a descrição detalhada para solicitação de baixa da viatura.');
      return;
    }

    const confStatus: StatusConferencia = tipoOcorrenciaVtr === 'indisponivel' ? 'nao_encontrado' : 'avariado';

    const salvoRemoto = await salvarConferencia({
      viatura_id: id,
      fleet_item_id: id,
      status: confStatus,
      observacao: obsVtr.trim() || undefined,
      tipo_ocorrencia: tipoOcorrenciaVtr,
      sub_tipo_avaria: tipoOcorrenciaVtr === 'avariado' ? subTipoAvariaVtr : undefined,
      observacao_ocorrencia: obsVtr.trim() || undefined,
      item_nome: viaturaCtx ? `${viaturaCtx.nome}${viaturaCtx.placa ? ` — ${viaturaCtx.placa}` : ''}` : titulo,
      viatura_nome: viaturaCtx?.nome || titulo,
    });

    if (!salvoRemoto) { toast.error('Salvo apenas localmente: falha ao gravar no servidor.'); return; }
    toast.success('Ocorrência da viatura salva com sucesso!');
    setFormAberta(false);
    onAtualizar();
  }

  return (
    <div style={{ border: '1px solid #e2e8f0', borderRadius: '10px', marginBottom: '8px', overflow: 'hidden' }}>
      <div
        onClick={() => toggle(id)}
        style={{
          width: '100%',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '14px 16px',
          background: aberto ? '#f1f5f9' : 'white',
          cursor: 'pointer',
          borderLeft: isOcorrencia || totalOcorrencias > 0 ? '4px solid #dc2626' : '4px solid #1d4ed8',
        }}
      >
        <div>
          <span style={{ fontWeight: 'bold', fontSize: '15px', color: '#1e293b' }}>
            {icone} {titulo}
          </span>
          {isOcorrencia && (
            <div style={{ marginTop: '4px' }}>
              <span style={{ fontSize: '10px', fontWeight: 'bold', background: '#fee2e2', color: '#991b1b', border: '1px solid #fca5a5', padding: '2px 8px', borderRadius: '9999px' }}>
                ⚠️ {confViatura?.tipo_ocorrencia === 'indisponivel' ? 'Viatura Indisponível' : confViatura?.sub_tipo_avaria === 'sem_conserto_baixar' ? 'Avariada (Deverá Baixar)' : 'Avariada (Conserto)'}
                {confViatura?.observacao ? ` — ${confViatura.observacao}` : ''}
              </span>
            </div>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {isViatura && (
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }} onClick={e => e.stopPropagation()}>
              <button
                onClick={async e => {
                  e.stopPropagation();
                  await marcarOkViatura();
                }}
                style={{
                  padding: '4px 10px',
                  borderRadius: '6px',
                  border: isOk ? '2px solid #166534' : '1px solid #cbd5e1',
                  background: isOk ? '#dcfce7' : '#f8fafc',
                  color: isOk ? '#166534' : '#64748b',
                  cursor: 'pointer',
                  fontSize: '11px',
                  fontWeight: 'bold',
                }}
              >
                ✅ OK
              </button>
              <button
                onClick={e => {
                  e.stopPropagation();
                  setFormAberta(prev => !prev);
                }}
                style={{
                  padding: '4px 10px',
                  borderRadius: '6px',
                  border: isOcorrencia ? '2px solid #991b1b' : '1px solid #cbd5e1',
                  background: isOcorrencia ? '#fee2e2' : '#f8fafc',
                  color: isOcorrencia ? '#991b1b' : '#64748b',
                  cursor: 'pointer',
                  fontSize: '11px',
                  fontWeight: 'bold',
                }}
              >
                ⚠️ Ocorrência
              </button>
            </div>
          )}

          {totalOcorrencias > 0 && (
            <span style={{ fontSize: '11px', fontWeight: 'bold', color: '#991b1b', background: '#fee2e2', border: '1px solid #fca5a5', padding: '2px 8px', borderRadius: '999px', display: 'flex', alignItems: 'center', gap: '4px' }}>
              ⚠️ {totalOcorrencias} alteraçõ{totalOcorrencias > 1 ? 'es' : 'ão'}
            </span>
          )}

          <span style={{ fontSize: '12px', color: '#64748b', background: '#f1f5f9', padding: '2px 10px', borderRadius: '999px' }}>
            {totalItens} itens
          </span>
          <span style={{ fontSize: '12px', color: '#94a3b8' }}>{aberto ? '▲' : '▼'}</span>
        </div>
      </div>

      {/* FORMULÁRIO DE OCORRÊNCIA DA VIATURA */}
      {isViatura && formAberta && (
        <div style={{ padding: '12px 16px', background: '#fffbe3', borderTop: '1px solid #fde047', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <label style={{ fontSize: '12px', fontWeight: 'bold', color: '#854d0e' }}>
            Selecione o tipo de ocorrência da Viatura:
          </label>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={() => setTipoOcorrenciaVtr('avariado')}
              style={{
                flex: 1,
                padding: '8px',
                borderRadius: '6px',
                border: tipoOcorrenciaVtr === 'avariado' ? '2px solid #d97706' : '1px solid #cbd5e1',
                background: tipoOcorrenciaVtr === 'avariado' ? '#fef3c7' : '#fff',
                color: tipoOcorrenciaVtr === 'avariado' ? '#92400e' : '#475569',
                fontWeight: 'bold',
                fontSize: '11px',
                cursor: 'pointer',
              }}
            >
              🛠️ 1 — AVARIADA
            </button>
            <button
              type="button"
              onClick={() => setTipoOcorrenciaVtr('indisponivel')}
              style={{
                flex: 1,
                padding: '8px',
                borderRadius: '6px',
                border: tipoOcorrenciaVtr === 'indisponivel' ? '2px solid #dc2626' : '1px solid #cbd5e1',
                background: tipoOcorrenciaVtr === 'indisponivel' ? '#fee2e2' : '#fff',
                color: tipoOcorrenciaVtr === 'indisponivel' ? '#991b1b' : '#475569',
                fontWeight: 'bold',
                fontSize: '11px',
                cursor: 'pointer',
              }}
            >
              🚫 2 — INDISPONÍVEL / OFICINA
            </button>
          </div>

          {tipoOcorrenciaVtr === 'avariado' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#854d0e' }}>Situação da Avaria:</label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setSubTipoAvariaVtr('devera_consertar')}
                  style={{
                    flex: 1,
                    padding: '6px 10px',
                    borderRadius: '6px',
                    border: subTipoAvariaVtr === 'devera_consertar' ? '2px solid #ca8a04' : '1px solid #fde047',
                    background: subTipoAvariaVtr === 'devera_consertar' ? '#fef08a' : '#fff',
                    color: '#713f12',
                    fontSize: '11px',
                    fontWeight: subTipoAvariaVtr === 'devera_consertar' ? 'bold' : 'normal',
                    cursor: 'pointer',
                  }}
                >
                  1a — Deverá Consertar
                </button>
                <button
                  type="button"
                  onClick={() => setSubTipoAvariaVtr('sem_conserto_baixar')}
                  style={{
                    flex: 1,
                    padding: '6px 10px',
                    borderRadius: '6px',
                    border: subTipoAvariaVtr === 'sem_conserto_baixar' ? '2px solid #b45309' : '1px solid #fde047',
                    background: subTipoAvariaVtr === 'sem_conserto_baixar' ? '#fef3c7' : '#fff',
                    color: '#78350f',
                    fontSize: '11px',
                    fontWeight: subTipoAvariaVtr === 'sem_conserto_baixar' ? 'bold' : 'normal',
                    cursor: 'pointer',
                  }}
                >
                  1b — Sem Conserto, Baixar
                </button>
              </div>
            </div>
          )}

          <div>
            <label style={{ fontSize: '11px', color: '#854d0e', fontWeight: 'bold' }}>
              Observação / Motivo da Ocorrência: {subTipoAvariaVtr === 'sem_conserto_baixar' ? '*' : ''}
            </label>
            <input
              value={obsVtr}
              onChange={e => setObsVtr(e.target.value)}
              placeholder="Descreva detalhes da avaria ou indisponibilidade da viatura..."
              style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', marginTop: '4px', background: '#fff' }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button
              type="button"
              onClick={() => setFormAberta(false)}
              style={{ padding: '6px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#475569', fontSize: '11px', cursor: 'pointer' }}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={salvarOcorrenciaViatura}
              style={{ padding: '6px 14px', borderRadius: '6px', border: 'none', background: '#b45309', color: '#fff', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
            >
              Salvar Ocorrência
            </button>
          </div>
        </div>
      )}

      {aberto && <div style={{ padding: '8px 12px 12px', borderTop: '1px solid #e2e8f0' }}>{children}</div>}
    </div>
  );
}

// Nível 2 — Compartimento
interface N2Props {
  id: string;
  titulo: string;
  posicao?: string;
  totalItens: number;
  abertos: Record<string, boolean>;
  toggle: (id: string) => void;
  children: React.ReactNode;
}

function NivelDois({ id, titulo, posicao, totalItens, abertos, toggle, children }: N2Props) {
  const key = `comp-${id}`;
  const aberto = abertos[key];
  return (
    <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', marginBottom: '6px', marginLeft: '8px' }}>
      <button
        onClick={() => toggle(key)}
        style={{
          width: '100%',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '10px 14px',
          background: aberto ? '#f8fafc' : 'white',
          border: 'none',
          cursor: 'pointer',
          textAlign: 'left',
          borderLeft: '3px solid #0ea5e9',
          borderRadius: '7px',
        }}
      >
        <div>
          <span style={{ fontWeight: '600', fontSize: '13px', color: '#334155' }}>📦 {titulo}</span>
          {posicao && <span style={{ fontSize: '11px', color: '#94a3b8', marginLeft: '8px' }}>{posicao}</span>}
        </div>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <span style={{ fontSize: '11px', color: '#64748b' }}>{totalItens} itens</span>
          <span style={{ fontSize: '11px', color: '#94a3b8' }}>{aberto ? '▲' : '▼'}</span>
        </div>
      </button>
      {aberto && <div style={{ padding: '8px 12px', borderTop: '1px solid #f1f5f9' }}>{children}</div>}
    </div>
  );
}

// Nível 3 — Item Individual com 2 escolhas nítidas (OK vs OCORRÊNCIA)
interface N3Props {
  item: ItemFleet;
  tipo?: string;
  conferenciaMap: Record<string, any>;
  onAtualizar: () => void;
  viaturaCtx?: { id: string; nome: string; placa?: string };
  compartimentoCtx?: { id: string; nome: string; posicao?: string };
  localCtx?: { id: string; nome: string };
}

function NivelTres({ item, tipo, conferenciaMap, onAtualizar, viaturaCtx, compartimentoCtx, localCtx }: N3Props) {
  const conf = conferenciaMap[item.id];
  const isOk = conf?.status === 'ok';
  const isOcorrencia = conf?.status && conf.status !== 'ok';

  // Estado local para o formulário de ocorrência
  const [tipoOcorrencia, setTipoOcorrencia] = useState<'avariado' | 'falta' | null>(conf?.tipo_ocorrencia || null);
  const [subTipoAvaria, setSubTipoAvaria] = useState<'devera_consertar' | 'sem_conserto_baixar' | null>(conf?.sub_tipo_avaria || null);
  const [qtdFalta, setQtdFalta] = useState<number>(conf?.quantidade_falta || 1);
  const [repostoReserva, setRepostoReserva] = useState<boolean>(conf?.reposto_reserva || false);
  const [observacao, setObservacao] = useState<string>(conf?.observacao_ocorrencia || conf?.observacao || '');
  const [evidenciaUrl, setEvidenciaUrl] = useState<string>(conf?.evidencia_foto_url || '');
  const resolvedEvidenciaUrl = useResolvedUrl(evidenciaUrl);
  const [uploadingEvidencia, setUploadingEvidencia] = useState<boolean>(false);
  const [expandidoObs, setExpandidoObs] = useState<boolean>(Boolean(isOcorrencia));

  const maxEstoque = Math.max(1, item.quantidade || 1);

  useEffect(() => {
    if (conf) {
      if (conf.tipo_ocorrencia) setTipoOcorrencia(conf.tipo_ocorrencia);
      if (conf.sub_tipo_avaria) setSubTipoAvaria(conf.sub_tipo_avaria);
      if (conf.quantidade_falta) setQtdFalta(Math.min(conf.quantidade_falta, maxEstoque));
      if (conf.reposto_reserva !== undefined) setRepostoReserva(Boolean(conf.reposto_reserva));
      if (conf.observacao_ocorrencia || conf.observacao) {
        setObservacao(conf.observacao_ocorrencia || conf.observacao || '');
      }
    }
    if (isOcorrencia) {
      setExpandidoObs(true);
    }
  }, [conf?.status, conf?.tipo_ocorrencia, conf?.sub_tipo_avaria, conf?.quantidade_falta, conf?.reposto_reserva, conf?.observacao_ocorrencia, conf?.observacao]);

  async function marcarOk() {
    setTipoOcorrencia(null);
    setSubTipoAvaria(null);
    setQtdFalta(1);
    setRepostoReserva(false);
    setObservacao('');
    setExpandidoObs(false);
    const salvoRemoto = await salvarConferencia({
      fleet_item_id: item.id,
      equipamento_id: item.id,
      status: 'ok',
      observacao: '',
      tipo_ocorrencia: undefined,
      sub_tipo_avaria: undefined,
      quantidade_falta: undefined,
      reposto_reserva: false,
      observacao_ocorrencia: undefined,
      item_nome: item.name,
      viatura_nome: viaturaCtx?.nome || undefined,
      compartimento_nome: compartimentoCtx?.nome || undefined,
      local_nome: localCtx?.nome || undefined,
      evidencia_foto_url: evidenciaUrl || undefined,
    });
    if (!salvoRemoto) toast.error('Salvo apenas localmente: falha ao gravar no servidor.');
    onAtualizar();
  }

  function abrirPainelOcorrencia() {
    setExpandidoObs(true);
    if (!tipoOcorrencia) {
      setTipoOcorrencia('avariado');
    }
  }

  async function salvarDetalhesOcorrencia() {
    if (!tipoOcorrencia) {
      toast.error('Selecione se é Avariado ou Falta.');
      return;
    }

    if (tipoOcorrencia === 'avariado') {
      if (!subTipoAvaria) {
        toast.error('Selecione "Deverá Consertar" ou "Sem Conserto, Deverá Baixar".');
        return;
      }
      if (subTipoAvaria === 'sem_conserto_baixar' && !observacao.trim()) {
        toast.error('A descrição do estado do item é obrigatória para Baixa.');
        return;
      }
    }

    const confStatus: StatusConferencia = tipoOcorrencia === 'falta' ? 'nao_encontrado' : 'avariado';

    const salvoRemoto = await salvarConferencia({
      fleet_item_id: item.id,
      equipamento_id: item.id,
      status: confStatus,
      observacao: observacao.trim() || undefined,
      tipo_ocorrencia: tipoOcorrencia,
      sub_tipo_avaria: tipoOcorrencia === 'avariado' ? (subTipoAvaria ?? undefined) : undefined,
      quantidade_falta: tipoOcorrencia === 'falta' ? qtdFalta : undefined,
      reposto_reserva: tipoOcorrencia === 'falta' ? repostoReserva : false,
      observacao_ocorrencia: observacao.trim() || undefined,
      item_nome: item.name,
      viatura_nome: viaturaCtx?.nome || undefined,
      compartimento_nome: compartimentoCtx?.nome || undefined,
      local_nome: localCtx?.nome || undefined,
      evidencia_foto_url: evidenciaUrl || undefined,
    });

    if (!salvoRemoto) { toast.error('Salvo apenas localmente: falha ao gravar no servidor.'); return; }
    toast.success('Ocorrência salva com sucesso!');
    onAtualizar();
  }

  const containerBg = isOk
    ? '#f0fdf4'
    : isOcorrencia
    ? conf?.reposto_reserva ? '#f0f9ff' : '#fef2f2'
    : 'white';

  const containerBorder = isOk
    ? '1px solid #bbf7d0'
    : isOcorrencia
    ? conf?.reposto_reserva ? '1px solid #7dd3fc' : '1px solid #fca5a5'
    : '1px solid #f1f5f9';

  return (
    <div style={{ padding: '10px 12px', marginBottom: '6px', background: containerBg, borderRadius: '8px', border: containerBorder, marginLeft: '12px', transition: 'all 0.2s' }}>
      {/* LINHA PRINCIPAL */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        {/* NOME E TIPO */}
        <div style={{ flex: 1, minWidth: '160px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '13px', color: '#1e293b', fontWeight: '600' }}>
              {tipo === 'consumo' ? '📋' : '🔧'} {item.name}
            </span>
            {item.is_cautelado && (
              <span style={{ fontSize: '10px', fontWeight: 'bold', background: '#2563eb', color: '#ffffff', border: '1px solid #1d4ed8', padding: '2px 8px', borderRadius: '4px', textTransform: 'uppercase' }}>
                🔒 ACAUTELADO {item.cautela_info ? `— ${item.cautela_info}` : ''}
              </span>
            )}
            {/* Indicador visual distinto para Falta Reposta ou Ocorrências */}
            {isOcorrencia && (
              conf?.reposto_reserva ? (
                <span style={{ fontSize: '10px', fontWeight: 'bold', background: '#e0f2fe', color: '#0369a1', border: '1px solid #bae6fd', padding: '2px 8px', borderRadius: '9999px' }}>
                  🔄 Falta — Reposto Reserva
                </span>
              ) : conf?.sub_tipo_avaria === 'devera_consertar' ? (
                <span style={{ fontSize: '10px', fontWeight: 'bold', background: '#fef3c7', color: '#92400e', border: '1px solid #fcd34d', padding: '2px 8px', borderRadius: '9999px' }}>
                  🔧 Baixado para conserto
                </span>
              ) : conf?.tipo_ocorrencia === 'falta' || conf?.status === 'nao_encontrado' ? (
                <span style={{ fontSize: '10px', fontWeight: 'bold', background: '#fee2e2', color: '#991b1b', border: '1px solid #fca5a5', padding: '2px 8px', borderRadius: '9999px' }}>
                  🛒 Deverá comprar ou repor ({conf?.quantidade_falta || 1})
                </span>
              ) : (
                <span style={{ fontSize: '10px', fontWeight: 'bold', background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', padding: '2px 8px', borderRadius: '9999px' }}>
                  ⚠️ EM processo de baixa
                </span>
              )
            )}
          </div>

          {item.numero_serie && (
            <span style={{ fontSize: '11px', color: '#94a3b8', marginLeft: '6px' }}>Nº {item.numero_serie}</span>
          )}
          {item.quantidade && (
            <span style={{ fontSize: '11px', color: '#64748b', marginLeft: '6px', fontWeight: 'bold' }}>
              Estoque: {item.quantidade} {item.unidade || 'un'}
            </span>
          )}
        </div>

        {/* OPÇÕES OK vs OCORRÊNCIA */}
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          {/* BOTÃO OK */}
          <button
            onClick={marcarOk}
            style={{
              minHeight: '44px',
              padding: '8px 14px',
              borderRadius: '6px',
              border: isOk ? '2px solid #166534' : '1px solid #cbd5e1',
              background: isOk ? '#dcfce7' : 'white',
              color: isOk ? '#166534' : '#64748b',
              cursor: 'pointer',
              fontSize: '12px',
              fontWeight: isOk ? 'bold' : '500',
              transition: 'all 0.15s',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <span>✅</span> OK
          </button>

          {/* BOTÃO OCORRÊNCIA */}
          <button
            onClick={abrirPainelOcorrencia}
            style={{
              minHeight: '44px',
              padding: '8px 14px',
              borderRadius: '6px',
              border: isOcorrencia ? '2px solid #991b1b' : '1px solid #cbd5e1',
              background: isOcorrencia ? (conf?.reposto_reserva ? '#e0f2fe' : '#fee2e2') : 'white',
              color: isOcorrencia ? (conf?.reposto_reserva ? '#0369a1' : '#991b1b') : '#64748b',
              cursor: 'pointer',
              fontSize: '12px',
              fontWeight: isOcorrencia ? 'bold' : '500',
              transition: 'all 0.15s',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <span>⚠️</span> Ocorrência
          </button>
        </div>
      </div>

      {/* PAINEL DETALHADO DE OCORRÊNCIA */}
      {(expandidoObs || isOcorrencia) && (
        <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px dashed #cbd5e1', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {/* SELEÇÃO DO TIPO DE OCORRÊNCIA: AVARIADO OU FALTA */}
          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 'bold', color: '#334155', marginBottom: '6px' }}>
              Selecione o Tipo de Ocorrência:
            </label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setTipoOcorrencia('avariado')}
                style={{
                  flex: 1,
                  padding: '8px',
                  borderRadius: '6px',
                  border: tipoOcorrencia === 'avariado' ? '2px solid #d97706' : '1px solid #cbd5e1',
                  background: tipoOcorrencia === 'avariado' ? '#fef3c7' : '#fff',
                  color: tipoOcorrencia === 'avariado' ? '#92400e' : '#475569',
                  fontWeight: 'bold',
                  fontSize: '12px',
                  cursor: 'pointer',
                }}
              >
                🛠️ 1 — AVARIADO
              </button>
              <button
                type="button"
                onClick={() => setTipoOcorrencia('falta')}
                style={{
                  flex: 1,
                  padding: '8px',
                  borderRadius: '6px',
                  border: tipoOcorrencia === 'falta' ? '2px solid #dc2626' : '1px solid #cbd5e1',
                  background: tipoOcorrencia === 'falta' ? '#fee2e2' : '#fff',
                  color: tipoOcorrencia === 'falta' ? '#991b1b' : '#475569',
                  fontWeight: 'bold',
                  fontSize: '12px',
                  cursor: 'pointer',
                }}
              >
                📦 2 — FALTA
              </button>
            </div>
          </div>

          {/* OPÇÃO 1 — AVARIADO */}
          {tipoOcorrencia === 'avariado' && (
            <div style={{ background: '#fffbe3', padding: '10px', borderRadius: '6px', border: '1px solid #fef08a', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#854d0e' }}>
                Situação da Avaria:
              </label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setSubTipoAvaria('devera_consertar')}
                  style={{
                    flex: 1,
                    padding: '6px 10px',
                    borderRadius: '6px',
                    border: subTipoAvaria === 'devera_consertar' ? '2px solid #ca8a04' : '1px solid #fde047',
                    background: subTipoAvaria === 'devera_consertar' ? '#fef08a' : '#fff',
                    color: '#713f12',
                    fontSize: '11px',
                    fontWeight: subTipoAvaria === 'devera_consertar' ? 'bold' : 'normal',
                    cursor: 'pointer',
                  }}
                >
                  1a — Deverá Consertar
                </button>
                <button
                  type="button"
                  onClick={() => setSubTipoAvaria('sem_conserto_baixar')}
                  style={{
                    flex: 1,
                    padding: '6px 10px',
                    borderRadius: '6px',
                    border: subTipoAvaria === 'sem_conserto_baixar' ? '2px solid #b45309' : '1px solid #fde047',
                    background: subTipoAvaria === 'sem_conserto_baixar' ? '#fef3c7' : '#fff',
                    color: '#78350f',
                    fontSize: '11px',
                    fontWeight: subTipoAvaria === 'sem_conserto_baixar' ? 'bold' : 'normal',
                    cursor: 'pointer',
                  }}
                >
                  1b — Sem Conserto, Deverá Baixar
                </button>
              </div>

              {subTipoAvaria === 'devera_consertar' && (
                <div>
                  <label style={{ fontSize: '11px', color: '#854d0e', fontWeight: '500' }}>
                    Descrição da avaria (opcional):
                  </label>
                  <input
                    value={observacao}
                    onChange={e => setObservacao(e.target.value)}
                    placeholder="Descreva o tipo de avaria..."
                    style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #fde047', fontSize: '12px', marginTop: '4px', background: '#fff' }}
                  />
                </div>
              )}

              {subTipoAvaria === 'sem_conserto_baixar' && (
                <div>
                  <label style={{ fontSize: '11px', color: '#991b1b', fontWeight: 'bold' }}>
                    Descrição obrigatória do estado do item para Baixa: *
                  </label>
                  <input
                    value={observacao}
                    onChange={e => setObservacao(e.target.value)}
                    placeholder="Descreva detalhadamente o estado do item para solicitação de baixa..."
                    style={{
                      width: '100%',
                      padding: '6px 10px',
                      borderRadius: '6px',
                      border: !observacao.trim() ? '2px solid #ef4444' : '1px solid #fca5a5',
                      fontSize: '12px',
                      marginTop: '4px',
                      background: '#fff'
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {/* OPÇÃO 2 — FALTA */}
          {tipoOcorrencia === 'falta' && (
            <div style={{ background: '#fef2f2', padding: '10px', borderRadius: '6px', border: '1px solid #fecaca', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#991b1b' }}>
                  Quantidade Faltante:
                </label>
                <select
                  value={qtdFalta}
                  onChange={e => setQtdFalta(Number(e.target.value))}
                  style={{ padding: '4px 10px', borderRadius: '6px', border: '1px solid #fca5a5', fontSize: '12px', fontWeight: 'bold', background: '#fff', color: '#991b1b' }}
                >
                  {Array.from({ length: maxEstoque }, (_, i) => i + 1).map(val => (
                    <option key={val} value={val}>
                      {val} {val === 1 ? 'unidade' : 'unidades'} (Máx: {maxEstoque})
                    </option>
                  ))}
                </select>
              </div>

              {/* BLOCO 5 — REPOSIÇÃO POR RESERVA */}
              <div style={{ marginTop: '4px', paddingTop: '6px', borderTop: '1px border-red-200' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', fontWeight: 'bold', color: '#0369a1', cursor: 'pointer', background: '#f0f9ff', padding: '8px', borderRadius: '6px', border: '1px solid #bae6fd' }}>
                  <input
                    type="checkbox"
                    checked={repostoReserva}
                    onChange={e => {
                      const checked = e.target.checked;
                      setRepostoReserva(checked);
                      if (checked) {
                        const textoPadrao = 'Item reposto por material da reserva (baixa automática efetuada no estoque)';
                        if (!observacao.includes(textoPadrao)) {
                          setObservacao(observacao ? `${textoPadrao}. ${observacao}` : textoPadrao);
                        }
                      }
                    }}
                    style={{ width: '16px', height: '16px', accentColor: '#0284c7' }}
                  />
                  <span>🔄 Reposto da Reserva / Sala de APH (dar baixa automática no estoque)</span>
                </label>
              </div>

              <div>
                <label style={{ fontSize: '11px', color: '#475569', fontWeight: '500' }}>
                  Observações adicionais (opcional):
                </label>
                <input
                  value={observacao}
                  onChange={e => setObservacao(e.target.value)}
                  placeholder="Informações adicionais sobre a falta ou reposição..."
                  style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', marginTop: '4px', background: '#fff' }}
                />
              </div>
            </div>
          )}

          {/* EVIDÊNCIA FOTOGRÁFICA OPCIONAL */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', background: '#f8fafc', padding: '8px 10px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
            <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#475569', display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
              <span>📷 {uploadingEvidencia ? 'Enviando foto...' : evidenciaUrl ? 'Foto anexada ✓ (Alterar)' : 'Anexar foto de evidência (opcional)'}</span>
              <input
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                disabled={uploadingEvidencia}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    setUploadingEvidencia(true);
                    const ext = file.name.split('.').pop() || 'jpg';
                    const path = `evidencias/${Date.now()}_${item.id}.${ext}`;
                    const { error: upErr } = await supabase.storage.from('conference-evidences').upload(path, file, { upsert: true });
                    if (upErr) throw upErr;
                    setEvidenciaUrl(`storage://conference-evidences/${path}`);
                    toast.success('Foto de evidência anexada!');
                  } catch (err: any) {
                    toast.error('Falha ao enviar foto: ' + (err?.message || 'erro desconhecido'));
                  } finally {
                    setUploadingEvidencia(false);
                  }
                }}
              />
            </label>
            {evidenciaUrl && (
              <a href={resolvedEvidenciaUrl || undefined} target="_blank" rel="noreferrer" style={{ fontSize: '11px', fontWeight: 'bold', color: '#2563eb' }}>
                Ver foto
              </a>
            )}
          </div>

          {/* BOTÃO REGISTRAR/SALVAR OCORRÊNCIA */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '4px' }}>
            <button
              type="button"
              onClick={salvarDetalhesOcorrencia}
              style={{
                padding: '8px 16px',
                borderRadius: '6px',
                border: 'none',
                background: '#dc2626',
                color: 'white',
                fontSize: '12px',
                fontWeight: 'bold',
                cursor: 'pointer',
              }}
            >
              Salvar Ocorrência
            </button>
          </div>
        </div>
      )}

      {/* RODAPÉ DE AUDITORIA */}
      {conf?.conferido_por_nome && (
        <div style={{ marginTop: '6px', fontSize: '10px', color: '#64748b' }}>
          🔏 Conferido por <strong>{conf.conferido_por_nome}</strong> às{' '}
          {new Date(conf.conferido_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
        </div>
      )}
    </div>
  );
}

// Componente principal
const ConferenciaDiaria: React.FC = () => {
  const { organization } = useAuth();
  const whatsappChefeOrg = organization?.integrations_config?.whatsapp_chefe_socorro || '';
  const [dados, setDados] = useState<DadosConferencia>({ viaturas: [], locais: [], compartimentos: [], itens: [] });
  const [conferenciaMap, setConferenciaMap] = useState<Record<string, any>>({});
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  // Estados do Modal de Resumo (Blocos 3, 4 & 5)
  const [modalResumoAberto, setModalResumoAberto] = useState(false);
  const [nomeConferente, setNomeConferente] = useState('');
  const [horaFinalizacao, setHoraFinalizacao] = useState('');
  const [salvandoEEnviando, setSalvandoEEnviando] = useState(false);
  const [falhaEnvio, setFalhaEnvio] = useState(false);
  const [mensagemFormatadaCache, setMensagemFormatadaCache] = useState('');
  const [, setObsGuarnicao] = useState('');

  const confGuarnicao = conferenciaMap['guarnicao_servico'];
  useEffect(() => {
    if (confGuarnicao?.observacao !== undefined) {
      setObsGuarnicao(confGuarnicao.observacao || '');
    }
  }, [confGuarnicao?.observacao]);

  // Estados de Efetivo Escalado (Militares vs BCs)
  const [efetivoMilitares, setEfetivoMilitares] = useState<any[]>([]);
  const [efetivoBCs, setEfetivoBCs] = useState<any[]>([]);
  const [statusEfetivoMap, setStatusEfetivoMap] = useState<Record<string, { status: 'presente' | 'ausente' | 'alteracao'; obs: string }>>({});
  const [modalNotifEfetivo, setModalNotifEfetivo] = useState<{ aberto: boolean; efetivo: any | null; obs: string }>({ aberto: false, efetivo: null, obs: '' });

  function toggle(id: string) {
    setAbertos(prev => ({ ...prev, [id]: !prev[id] }));
  }

  function expandirTudo() {
    const allIds: Record<string, boolean> = {};
    dados.viaturas.forEach(v => { allIds[v.id] = true; });
    dados.locais.forEach(l => { allIds[`local-${l.id}`] = true; });
    dados.compartimentos.forEach(c => { allIds[`comp-${c.id}`] = true; });
    setAbertos(allIds);
  }

  async function recarregarConferencia() {
    const mapa = await buscarConferenciaDia();
    setConferenciaMap(mapa);
  }

  useEffect(() => {
    const hojeStr = new Date().toISOString().split('T')[0];

    Promise.all([
      buscarDados(),
      buscarConferenciaDia(),
      supabase.from('escalas').select('*').eq('data', hojeStr),
      supabase.from('personnel').select('*'),
      supabase.from('bc_selecionados').select('*').eq('dia', hojeStr)
    ])
      .then(([d, mapa, escalaRes, personnelRes, bcSelRes]) => {
        setDados(d);
        setConferenciaMap(mapa);

        const allPersonnel = (personnelRes.data || []) as any[];

        // Helper para checar se é Bombeiro Comunitário
        const isBC = (p: any) =>
          p.type === 'BC' ||
          (p.graduation && p.graduation.toLowerCase().includes('bc')) ||
          (p.graduation && p.graduation.toLowerCase().includes('comunitário')) ||
          (p.rank && p.rank.toLowerCase().includes('bc')) ||
          (p.rank && p.rank.toLowerCase().includes('comunitário'));

        // 1. Militares da Escala do dia (somente Bombeiros Militares regulares, excluindo BCs)
        const escalaDoDia = aggregateEscalasByDate((escalaRes.data || []) as any[])[0];
        const idsMilitares: number[] = (escalaDoDia?.militares || []).map(Number);
        const mils = allPersonnel.filter(p => idsMilitares.includes(Number(p.id)) && !isBC(p));
        setEfetivoMilitares(mils);

        // 2. Bombeiros Comunitários selecionados para o dia (bc_selecionados)
        // Sem duplicidade com o Grupo 1
        const idsBCs = (bcSelRes.data || []).map((b: any) => Number(b.bombeiro_id));
        const bcs = allPersonnel.filter(p => idsBCs.includes(Number(p.id)) && isBC(p));
        // Fallback: se houver BCs na tabela escalas mas não em bc_selecionados
        if (bcs.length === 0) {
          const bcsDaEscala = allPersonnel.filter(p => idsMilitares.includes(Number(p.id)) && isBC(p));
          setEfetivoBCs(bcsDaEscala);
        } else {
          setEfetivoBCs(bcs);
        }

        setLoading(false);
      })
      .catch(e => {
        setErro(e.message || 'Erro ao carregar.');
        setLoading(false);
      });
  }, []);

  // Obter nome de guerra do responsável logado
  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (user?.email) {
        const userEmail = user.email.toLowerCase().trim();
        const { data: p } = await supabase
          .from('personnel')
          .select('war_name, name, graduation')
          .eq('email', userEmail)
          .maybeSingle();

        if (p) {
          const grad = p.graduation ? `${p.graduation} ` : '';
          const nomeGuerra = p.war_name || p.name;
          setNomeConferente(`${grad}${nomeGuerra}`.trim().toUpperCase());
        } else {
          setNomeConferente(user.email.split('@')[0].toUpperCase());
        }
      }
    });
  }, []);

  // Abrir Modal de Resumo com validação estrita
  const handleAbrirResumo = () => {
    // 1. Validar ocorrências sem observação
    const ocorrenciasSemObs: string[] = [];
    dados.itens.forEach(i => {
      const conf = conferenciaMap[i.id];
      if (conf?.status && conf.status !== 'ok' && !conf.observacao?.trim()) {
        ocorrenciasSemObs.push(i.name);
      }
    });

    if (ocorrenciasSemObs.length > 0) {
      toast.error(
        `Existem ${ocorrenciasSemObs.length} ocorrência(s) sem observação descrita. Preencha a observação do item "${ocorrenciasSemObs[0]}" antes de finalizar.`,
        { duration: 5000 }
      );
      return;
    }

    const hora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    setHoraFinalizacao(hora);
    setFalhaEnvio(false);
    setModalResumoAberto(true);
  };

  // Calcular itens para o resumo
  const totalConferidos = Object.keys(conferenciaMap).length;
  const itensOk = Object.values(conferenciaMap).filter((c: any) => c.status === 'ok');
  const ocorrenciasList = Object.values(conferenciaMap).filter((c: any) => c.status && c.status !== 'ok');

  // Confirmar e Enviar para WhatsApp (Chefe de Socorro)
  const handleConfirmarEEnviar = async () => {
    try {
      setSalvandoEEnviando(true);
      const hojeStr = new Date().toISOString().split('T')[0];

      // Formatar lista de ocorrências com contexto
      const ocorrenciasDetalhadas = ocorrenciasList.map((c: any) => {
        const itemObj = dados.itens.find(i => i.id === c.id);
        const compObj = dados.compartimentos.find(comp => comp.id === itemObj?.compartimento_id);
        const vtrObj = dados.viaturas.find(v => v.id === compObj?.viatura_id);
        return {
          item_nome: itemObj?.name || c.item_nome || `Item #${c.id}`,
          observacao: c.observacao || 'Sem detalhes',
          viatura_nome: vtrObj?.name,
          compartimento_nome: compObj?.nome,
        };
      });

      const mensagem = formatarMensagemWhatsAppConferencia({
        dataConferencia: hojeStr,
        conferidoPor: nomeConferente || 'Militar de Serviço',
        horario: horaFinalizacao || new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        totalConferidos,
        totalOk: itensOk.length,
        totalOcorrencias: ocorrenciasList.length,
        ocorrencias: ocorrenciasDetalhadas,
      });

      setMensagemFormatadaCache(mensagem);

      // Disparar WhatsApp para o número configurado na organização
      const disparado = enviarConferenciaWhatsApp(mensagem, whatsappChefeOrg || undefined);

      // Salvar registro de finalização da conferência diária da guarnição
      const salvoRemoto = await salvarConferencia({
        viatura_id: 'guarnicao_servico',
        fleet_item_id: 'guarnicao_servico',
        status: 'ok',
        tipo_ocorrencia: 'finalizado',
        observacao: `Conferência finalizada em ${horaFinalizacao || 'horário oficial'} por ${nomeConferente || 'Militar'}`,
        item_nome: 'Guarnição de Serviço — Conferência Diária',
      });

      if (!salvoRemoto) toast.error('Finalização salva apenas localmente: falha ao gravar no servidor.');
      await recarregarConferencia();

      if (disparado) {
        toast.success(`✅ Conferência finalizada e relatório enviado via WhatsApp!`);
        setModalResumoAberto(false);
      } else {
        setFalhaEnvio(true);
        toast.warning('⚠️ Conferência salva! Falha ao abrir o WhatsApp automaticamente.');
      }
    } catch (err: any) {
      console.error(err);
      toast.error('Erro ao finalizar conferência: ' + err.message);
    } finally {
      setSalvandoEEnviando(false);
    }
  };

  const handleReenviarWhatsApp = () => {
    if (!mensagemFormatadaCache) return;
    const disparado = enviarConferenciaWhatsApp(mensagemFormatadaCache, whatsappChefeOrg || undefined);
    if (disparado) {
      toast.success('Relatório enviado com sucesso!');
      setModalResumoAberto(false);
    } else {
      toast.error('Não foi possível abrir o aplicativo do WhatsApp. Tente novamente.');
    }
  };

  const confGuarnicaoStatus = conferenciaMap['guarnicao_servico'];
  const isFinalizada = Boolean(confGuarnicaoStatus?.status === 'ok' && confGuarnicaoStatus?.tipo_ocorrencia === 'finalizado');

  if (loading) return (
    <div style={{ textAlign: 'center', padding: '48px', color: '#94a3b8' }}>
      <p style={{ fontSize: '14px' }}>⏳ Carregando conferência...</p>
    </div>
  );

  if (erro) return (
    <div style={{ padding: '16px', background: '#fee2e2', borderRadius: '10px', color: '#991b1b', fontSize: '14px' }}>
      ❌ {erro}
    </div>
  );

  return (
    <div style={{ paddingBottom: '80px' }}>
      {/* TARJA DE CONFERÊNCIA FINALIZADA */}
      {isFinalizada && (
        <div style={{ background: '#ecfdf5', border: '2px solid #059669', borderRadius: '12px', padding: '16px', marginBottom: '20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', boxShadow: '0 4px 12px rgba(5, 150, 105, 0.15)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '42px', height: '42px', borderRadius: '50%', background: '#059669', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '22px', fontWeight: 'bold' }}>
              ✓
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '11px', fontWeight: '900', background: '#059669', color: 'white', padding: '2px 8px', borderRadius: '9999px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  CONFERÊNCIA FINALIZADA
                </span>
                <span style={{ fontSize: '11px', color: '#047857', fontWeight: '600' }}>
                  {confGuarnicaoStatus.conferido_em ? new Date(confGuarnicaoStatus.conferido_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''}
                </span>
              </div>
              <h4 style={{ margin: '4px 0 2px', fontSize: '15px', fontWeight: 'bold', color: '#064e3b' }}>
                Conferência Diária do Serviço Concluída e Validada
              </h4>
              <p style={{ margin: 0, fontSize: '12px', color: '#047857' }}>
                Realizada por: <strong>{confGuarnicaoStatus.conferido_por_nome || nomeConferente || 'Militar de Serviço'}</strong> · Total conferidos: <strong>{totalConferidos}</strong> ({itensOk.length} OK / {ocorrenciasList.length} Ocorrências)
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              if (mensagemFormatadaCache) {
                enviarConferenciaWhatsApp(mensagemFormatadaCache, whatsappChefeOrg || undefined);
              } else {
                handleAbrirResumo();
              }
            }}
            style={{ background: '#047857', color: 'white', border: 'none', borderRadius: '8px', padding: '8px 14px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            📲 Reenviar Relatório WhatsApp
          </button>
        </div>
      )}

      {/* Cabeçalho */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h3 style={{ fontWeight: 'bold', fontSize: '16px', color: '#1e293b', margin: 0 }}>
            🚒 Conferência Diária — Viaturas, Locais e Guarnição
          </h3>
          <p style={{ fontSize: '12px', color: '#64748b', margin: '2px 0 0' }}>
            Guarnição · {dados.viaturas.length} viaturas · {dados.locais.length} locais · {dados.itens.length} itens
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            onClick={expandirTudo}
            style={{ background: 'none', border: '1px solid #e2e8f0', borderRadius: '8px', cursor: 'pointer', color: '#64748b', fontSize: '12px', padding: '6px 14px' }}
          >
            Expandir tudo
          </button>
          <button
            onClick={handleAbrirResumo}
            style={{ background: '#166534', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', fontSize: '12px', padding: '8px 16px', boxShadow: '0 2px 4px rgba(0,0,0,0.1)' }}
          >
            📋 Finalizar Conferência
          </button>
        </div>
      </div>

      {/* BLOCO DEDICADO: CARDS DE CONFERÊNCIA INDIVIDUAL POR EFETIVO (MILITARES E BCs) */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 mb-6 shadow-md text-white">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-950/80 border border-red-800 flex items-center justify-center text-red-500">
              <span className="material-symbols-outlined text-2xl">shield_person</span>
            </div>
            <div>
              <h4 className="text-base font-black text-white">Conferência da Guarnição de Serviço</h4>
              <p className="text-xs text-slate-400">Marque a presença ou alteração individual de cada efetivo escalado no plantão.</p>
            </div>
          </div>
        </div>

        {/* GRUPO 1 — MILITARES */}
        <div className="space-y-3 mb-6">
          <div className="flex items-center gap-2 text-xs font-black text-red-400 uppercase tracking-wider">
            <span className="material-symbols-outlined text-sm">local_fire_department</span>
            <span>GRUPO 1 — MILITARES ({efetivoMilitares.length})</span>
          </div>

          {efetivoMilitares.length === 0 ? (
            <div className="text-xs text-slate-500 italic py-2 pl-1">
              ⚠️ Nenhuma escala de militares publicada para hoje no módulo B1.
            </div>
          ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {efetivoMilitares.map((efetivo) => {
              const chave = `efetivo-${efetivo.id}`;
              const state = statusEfetivoMap[chave] || { status: 'presente', obs: '' };

              return (
                <div
                  key={efetivo.id}
                  className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between ${
                    state.status === 'presente'
                      ? 'bg-emerald-950/30 border-emerald-800/60'
                      : state.status === 'ausente'
                      ? 'bg-red-950/30 border-red-800/60'
                      : 'bg-amber-950/30 border-amber-800/60'
                  }`}
                >
                  <div className="flex items-center gap-3 mb-3">
                    <div
                      className="w-10 h-10 rounded-full bg-cover bg-center border border-slate-700 shrink-0"
                      style={{ backgroundImage: `url(${efetivo.image || 'https://cdn-icons-png.flaticon.com/512/3135/3135715.png'})` }}
                    />
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] font-black text-red-400 uppercase block">{efetivo.rank || 'Militar'}</span>
                      <h5 className="text-xs font-bold text-white truncate">{efetivo.war_name || efetivo.name}</h5>
                      <p className="text-[10px] text-slate-400 font-mono truncate">Matrícula: {efetivo.matricula || '—'}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1">
                    <button
                      onClick={() => {
                        setStatusEfetivoMap(prev => ({ ...prev, [chave]: { status: 'presente', obs: '' } }));
                      }}
                      className={`py-1.5 px-1 rounded-lg text-[10px] font-bold border transition-all ${
                        state.status === 'presente'
                          ? 'bg-emerald-600 text-white border-emerald-500'
                          : 'bg-slate-950 text-slate-400 border-slate-800'
                      }`}
                    >
                      Presente
                    </button>
                    <button
                      onClick={() => {
                        setStatusEfetivoMap(prev => ({ ...prev, [chave]: { status: 'ausente', obs: '' } }));
                      }}
                      className={`py-1.5 px-1 rounded-lg text-[10px] font-bold border transition-all ${
                        state.status === 'ausente'
                          ? 'bg-red-600 text-white border-red-500'
                          : 'bg-slate-950 text-slate-400 border-slate-800'
                      }`}
                    >
                      Ausente
                    </button>
                    <button
                      onClick={() => {
                        const obs = prompt(`Descreva a alteração para ${efetivo.war_name || efetivo.name}:`) || '';
                        setStatusEfetivoMap(prev => ({ ...prev, [chave]: { status: 'alteracao', obs } }));
                        if (obs.trim()) {
                          setModalNotifEfetivo({ aberto: true, efetivo, obs });
                        }
                      }}
                      className={`py-1.5 px-1 rounded-lg text-[10px] font-bold border transition-all ${
                        state.status === 'alteracao'
                          ? 'bg-amber-600 text-white border-amber-500'
                          : 'bg-slate-950 text-slate-400 border-slate-800'
                      }`}
                    >
                      Alteração
                    </button>
                  </div>

                  {state.obs && (
                    <div className="mt-2 text-[10px] text-amber-300 bg-amber-950/60 p-1.5 rounded border border-amber-800/50">
                      💬 {state.obs}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          )}
        </div>

        {/* DIVISOR VISUAL */}
        <div className="border-t border-slate-800 my-4" />

        {/* GRUPO 2 — BOMBEIROS COMUNITÁRIOS */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-black text-cyan-400 uppercase tracking-wider">
            <span className="material-symbols-outlined text-sm">groups</span>
            <span>GRUPO 2 — BOMBEIROS COMUNITÁRIOS ({efetivoBCs.length})</span>
          </div>

          {efetivoBCs.length === 0 ? (
            <div className="text-xs text-slate-500 italic py-2 pl-1">
              ℹ️ Nenhum Bombeiro Comunitário escalado para hoje no Serviço Comunitário.
            </div>
          ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {efetivoBCs.map((efetivo) => {
              const chave = `efetivo-${efetivo.id}`;
              const state = statusEfetivoMap[chave] || { status: 'presente', obs: '' };

              return (
                <div
                  key={efetivo.id}
                  className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between ${
                    state.status === 'presente'
                      ? 'bg-emerald-950/30 border-emerald-800/60'
                      : state.status === 'ausente'
                      ? 'bg-red-950/30 border-red-800/60'
                      : 'bg-amber-950/30 border-amber-800/60'
                  }`}
                >
                  <div className="flex items-center gap-3 mb-3">
                    <div
                      className="w-10 h-10 rounded-full bg-cover bg-center border border-slate-700 shrink-0"
                      style={{ backgroundImage: `url(${efetivo.image || 'https://cdn-icons-png.flaticon.com/512/3135/3135715.png'})` }}
                    />
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] font-black text-cyan-400 uppercase block">{efetivo.rank || 'BC'}</span>
                      <h5 className="text-xs font-bold text-white truncate" title={efetivo.name}>{efetivo.war_name || efetivo.name}</h5>
                      <p className="text-[10px] text-slate-400 font-mono truncate">Matrícula: {efetivo.matricula || '—'}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1">
                    <button
                      onClick={() => {
                        setStatusEfetivoMap(prev => ({ ...prev, [chave]: { status: 'presente', obs: '' } }));
                      }}
                      className={`py-1.5 px-1 rounded-lg text-[10px] font-bold border transition-all ${
                        state.status === 'presente'
                          ? 'bg-emerald-600 text-white border-emerald-500'
                          : 'bg-slate-950 text-slate-400 border-slate-800'
                      }`}
                    >
                      Presente
                    </button>
                    <button
                      onClick={() => {
                        setStatusEfetivoMap(prev => ({ ...prev, [chave]: { status: 'ausente', obs: '' } }));
                      }}
                      className={`py-1.5 px-1 rounded-lg text-[10px] font-bold border transition-all ${
                        state.status === 'ausente'
                          ? 'bg-red-600 text-white border-red-500'
                          : 'bg-slate-950 text-slate-400 border-slate-800'
                      }`}
                    >
                      Ausente
                    </button>
                    <button
                      onClick={() => {
                        const obs = prompt(`Descreva a alteração para ${efetivo.name}:`) || '';
                        setStatusEfetivoMap(prev => ({ ...prev, [chave]: { status: 'alteracao', obs } }));
                        if (obs.trim()) {
                          setModalNotifEfetivo({ aberto: true, efetivo, obs });
                        }
                      }}
                      className={`py-1.5 px-1 rounded-lg text-[10px] font-bold border transition-all ${
                        state.status === 'alteracao'
                          ? 'bg-amber-600 text-white border-amber-500'
                          : 'bg-slate-950 text-slate-400 border-slate-800'
                      }`}
                    >
                      Alteração
                    </button>
                  </div>

                  {state.obs && (
                    <div className="mt-2 text-[10px] text-amber-300 bg-amber-950/60 p-1.5 rounded border border-amber-800/50">
                      💬 {state.obs}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          )}
        </div>
      </div>

      {/* Viaturas */}
      {dados.viaturas.map(v => {
        const comps = dados.compartimentos.filter(c => c.viatura_id === v.id);
        const itensVtr = dados.itens.filter(i =>
          (i.compartimento_id && comps.some(c => c.id === i.compartimento_id)) ||
          i.local_id === v.id
        );
        const totalVtr = itensVtr.length;
        const totalOcorrenciasVtr = itensVtr.filter(i => {
          const conf = conferenciaMap[i.id];
          return conf?.status && conf.status !== 'ok';
        }).length;

        return (
          <NivelUm
            key={v.id}
            id={v.id}
            titulo={`${v.name}${v.plate ? ` — ${v.plate}` : ''}`}
            icone="🚒"
            totalItens={totalVtr}
            totalOcorrencias={totalOcorrenciasVtr}
            abertos={abertos}
            toggle={toggle}
            conferenciaMap={conferenciaMap}
            onAtualizar={recarregarConferencia}
            isViatura={true}
            viaturaCtx={{ id: v.id, nome: v.name, placa: v.plate }}
          >
            {comps.length === 0 && (
              <p style={{ fontSize: '12px', color: '#94a3b8', padding: '8px 12px' }}>Nenhum compartimento cadastrado.</p>
            )}
            {comps.map(comp => {
              const itensComp = dados.itens.filter(i => i.compartimento_id === comp.id);
              return (
                <NivelDois key={comp.id} id={comp.id} titulo={comp.nome} posicao={comp.posicao} totalItens={itensComp.length} abertos={abertos} toggle={toggle}>
                  {itensComp.length === 0
                    ? <p style={{ fontSize: '12px', color: '#94a3b8', marginLeft: '12px' }}>Sem itens.</p>
                    : itensComp.map(item => (
                        <NivelTres
                          key={item.id}
                          item={item}
                          conferenciaMap={conferenciaMap}
                          onAtualizar={recarregarConferencia}
                          viaturaCtx={{ id: v.id, nome: v.name, placa: v.plate }}
                          compartimentoCtx={{ id: comp.id, nome: comp.nome, posicao: comp.posicao }}
                        />
                      ))
                  }
                </NivelDois>
              );
            })}
          </NivelUm>
        );
      })}

      {/* Locais */}
      {dados.locais.map(local => {
        const itensLocal = dados.itens.filter(i => i.local_id === local.id);
        if (itensLocal.length === 0) return null;
        const totalOcorrenciasLocal = itensLocal.filter(i => {
          const conf = conferenciaMap[i.id];
          return conf?.status && conf.status !== 'ok';
        }).length;

        return (
          <NivelUm
            key={local.id}
            id={`local-${local.id}`}
            titulo={local.nome}
            icone="🏠"
            totalItens={itensLocal.length}
            totalOcorrencias={totalOcorrenciasLocal}
            abertos={abertos}
            toggle={toggle}
            conferenciaMap={conferenciaMap}
            onAtualizar={recarregarConferencia}
            isViatura={false}
          >
            <NivelDois id={`local-itens-${local.id}`} titulo="Itens do local" posicao="" totalItens={itensLocal.length} abertos={abertos} toggle={toggle}>
              {itensLocal.map(item => (
                <NivelTres
                  key={item.id}
                  item={item}
                  conferenciaMap={conferenciaMap}
                  onAtualizar={recarregarConferencia}
                  localCtx={{ id: local.id, nome: local.nome }}
                />
              ))}
            </NivelDois>
          </NivelUm>
        );
      })}

      {/* BARRA FIXA INFERIOR DE FINALIZAÇÃO */}
      <div
        className="fixed bottom-20 md:bottom-4 left-1/2 -translate-x-1/2 z-30 bg-slate-800 text-white px-5 py-2.5 rounded-full shadow-2xl flex items-center gap-4 max-w-[calc(100vw-2rem)]"
      >
        <div style={{ fontSize: '12px' }}>
          <span>Conferidos: <strong>{totalConferidos}</strong></span> ·{' '}
          <span style={{ color: '#4ade80' }}>OK: <strong>{itensOk.length}</strong></span> ·{' '}
          <span style={{ color: '#f87171' }}>Ocorrências: <strong>{ocorrenciasList.length}</strong></span>
        </div>
        <button
          onClick={handleAbrirResumo}
          style={{ minHeight: '44px', background: '#166534', color: 'white', border: 'none', padding: '8px 16px', borderRadius: '999px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', whiteSpace: 'nowrap' }}
        >
          📋 Finalizar & Enviar WhatsApp
        </button>
      </div>

      {/* MODAL DE RESUMO (BLOCOS 3, 4 E 5) */}
      {modalResumoAberto && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.75)', backdropFilter: 'blur(4px)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ background: '#0f172a', border: '1px solid #334155', borderRadius: '16px', width: '100%', maxWidth: '640px', maxHeight: '90vh', display: 'flex', flexDirection: 'column', color: 'white', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)' }}>
            
            {/* CABEÇALHO DO RESUMO */}
            <div style={{ padding: '20px', borderBottom: '1px solid #1e293b', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 'bold', color: 'white' }}>
                  📋 Resumo da Conferência Diária
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#94a3b8' }}>
                  Data: <strong style={{ color: '#e2e8f0' }}>{new Date().toLocaleDateString('pt-BR')}</strong> · 
                  Realizada por: <strong style={{ color: '#e2e8f0' }}>{nomeConferente || 'Militar'}</strong> · 
                  Horário: <strong style={{ color: '#e2e8f0' }}>{horaFinalizacao}</strong>
                </p>
              </div>
              <button
                onClick={() => setModalResumoAberto(false)}
                aria-label="Fechar resumo"
                className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* CORPO DO RESUMO */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              
              {/* TOTAIS */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
                <div style={{ background: '#1e293b', padding: '12px', borderRadius: '10px', textAlign: 'center', border: '1px solid #334155' }}>
                  <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 'bold' }}>CONFERIDOS</span>
                  <p style={{ margin: '4px 0 0', fontSize: '20px', fontWeight: '900', color: 'white' }}>{totalConferidos}</p>
                </div>
                <div style={{ background: '#064e3b', padding: '12px', borderRadius: '10px', textAlign: 'center', border: '1px solid #047857' }}>
                  <span style={{ fontSize: '11px', color: '#a7f3d0', fontWeight: 'bold' }}>ITENS OK</span>
                  <p style={{ margin: '4px 0 0', fontSize: '20px', fontWeight: '900', color: '#34d399' }}>{itensOk.length}</p>
                </div>
                <div style={{ background: '#7f1d1d', padding: '12px', borderRadius: '10px', textAlign: 'center', border: '1px solid #b91c1c' }}>
                  <span style={{ fontSize: '11px', color: '#fca5a5', fontWeight: 'bold' }}>OCORRÊNCIAS</span>
                  <p style={{ margin: '4px 0 0', fontSize: '20px', fontWeight: '900', color: '#f87171' }}>{ocorrenciasList.length}</p>
                </div>
              </div>

              {/* SEÇÃO OCORRÊNCIAS */}
              <div style={{ background: '#450a0a', border: '1px solid #991b1b', borderRadius: '12px', padding: '14px' }}>
                <h4 style={{ margin: '0 0 10px', fontSize: '13px', fontWeight: 'bold', color: '#fca5a5', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>⚠️</span> SEÇÃO DE OCORRÊNCIAS ENCONTRADAS ({ocorrenciasList.length})
                </h4>

                {ocorrenciasList.length === 0 ? (
                  <p style={{ margin: 0, fontSize: '12px', color: '#f87171', fontStyle: 'italic' }}>
                    Nenhuma ocorrência registrada. Todos os itens em conformidade!
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {ocorrenciasList.map((item: any, idx: number) => {
                      const fleetObj = dados.itens.find(i => i.id === item.id);
                      const compObj = dados.compartimentos.find(c => c.id === fleetObj?.compartimento_id);
                      const vtrObj = dados.viaturas.find(v => v.id === compObj?.viatura_id);

                      return (
                        <div key={idx} style={{ background: '#7f1d1d', padding: '10px 12px', borderRadius: '8px', border: '1px solid #b91c1c' }}>
                          <strong style={{ fontSize: '13px', color: 'white', display: 'block' }}>
                            • {fleetObj?.name || item.item_nome || `Item #${item.id}`}
                          </strong>
                          {vtrObj && (
                            <span style={{ fontSize: '10px', color: '#fca5a5', display: 'block', marginTop: '2px' }}>
                              Viatura: {vtrObj.name} {compObj ? `(${compObj.nome})` : ''}
                            </span>
                          )}
                          <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#fecaca', background: 'rgba(0,0,0,0.2)', padding: '6px 8px', borderRadius: '4px' }}>
                            💬 {item.observacao || 'Sem observação'}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* SEÇÃO ITENS OK */}
              <div style={{ background: '#022c22', border: '1px solid #065f46', borderRadius: '12px', padding: '14px' }}>
                <h4 style={{ margin: '0 0 10px', fontSize: '13px', fontWeight: 'bold', color: '#6ee7b7', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>✅</span> SEÇÃO ITENS OK ({itensOk.length})
                </h4>
                <p style={{ margin: 0, fontSize: '11px', color: '#a7f3d0' }}>
                  {itensOk.length} itens foram validados em estado operacional e sem pendências.
                </p>
              </div>

              {/* AVISO DE TRATAMENTO DE FALHA */}
              {falhaEnvio && (
                <div style={{ background: '#78350f', border: '1px solid #d97706', padding: '12px', borderRadius: '10px', color: '#fef3c7', fontSize: '12px' }}>
                  ⚠️ <strong>Conferência salva com sucesso no banco de dados!</strong> O envio automático pelo WhatsApp não abriu. Clique no botão abaixo para tentar o envio direto.
                </div>
              )}
            </div>

            {/* BOTÕES DE AÇÃO DO RESUMO */}
            <div style={{ padding: '16px 20px', borderTop: '1px solid #1e293b', display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
              <button
                onClick={() => setModalResumoAberto(false)}
                disabled={salvandoEEnviando}
                style={{ flex: 1, padding: '12px', background: '#334155', color: 'white', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' }}
              >
                Voltar e Corrigir
              </button>

              {falhaEnvio ? (
                <button
                  onClick={handleReenviarWhatsApp}
                  style={{ flex: 1.5, padding: '12px', background: '#d97706', color: 'white', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                >
                  📲 Tentar Enviar Novamente
                </button>
              ) : (
                <button
                  onClick={handleConfirmarEEnviar}
                  disabled={salvandoEEnviando}
                  style={{ flex: 1.5, padding: '12px', background: '#166534', color: 'white', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                >
                  {salvandoEEnviando ? '⏳ Finalizando...' : '📲 Confirmar e Enviar'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE NOTIFICAÇÃO VIA WHATSAPP PARA ALTERAÇÃO NO EFETIVO */}
      {modalNotifEfetivo.aberto && modalNotifEfetivo.efetivo && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-amber-800/80 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4 text-white">
            <div className="text-center">
              <span className="material-symbols-outlined text-4xl text-amber-500 mb-1">warning</span>
              <h3 className="text-lg font-black text-white">Notificar Alteração na Guarnição</h3>
              <p className="text-xs text-slate-400 mt-1">
                Efetivo: <strong className="text-amber-400">{modalNotifEfetivo.efetivo.rank || 'Efetivo'} {modalNotifEfetivo.efetivo.war_name || modalNotifEfetivo.efetivo.name}</strong>
              </p>
              <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 mt-2 text-xs text-slate-300 text-left">
                💬 <strong>Alteração:</strong> {modalNotifEfetivo.obs}
              </div>
            </div>

            <div className="space-y-2 pt-2">
              {/* Botão 1 — Comandante */}
              <button
                onClick={() => {
                  const dataFmt = new Date().toLocaleDateString('pt-BR');
                  const msg = encodeURIComponent(
                    `⚠️ ALTERAÇÃO NA CONFERÊNCIA DA GUARNIÇÃO — ${dataFmt}\n\n` +
                    `Efetivo: ${modalNotifEfetivo.efetivo.name} (${modalNotifEfetivo.efetivo.rank || 'Efetivo'})\n` +
                    `Alteração registrada: ${modalNotifEfetivo.obs}\n` +
                    `Registrado por: ${nomeConferente || 'Usuário do Sistema'}`
                  );
                  window.open(`https://wa.me/5547988899591?text=${msg}`, '_blank');
                }}
                className="w-full flex items-center gap-3 p-3 bg-red-950/60 hover:bg-red-900/80 border border-red-800/80 rounded-xl transition-all text-left"
              >
                <span className="w-9 h-9 rounded-full bg-red-600 text-white flex items-center justify-center font-bold text-sm shrink-0">
                  👨‍✈️
                </span>
                <div>
                  <p className="text-xs font-bold text-white">Botão 1 — Enviar para Comandante</p>
                  <p className="text-[10px] text-red-300">Número: (47) 98889-9591</p>
                </div>
              </button>

              {/* Botão 2 — Coordenador BC */}
              <button
                onClick={() => {
                  const dataFmt = new Date().toLocaleDateString('pt-BR');
                  const msg = encodeURIComponent(
                    `⚠️ ALTERAÇÃO NA CONFERÊNCIA DA GUARNIÇÃO — ${dataFmt}\n\n` +
                    `Efetivo: ${modalNotifEfetivo.efetivo.name} (${modalNotifEfetivo.efetivo.rank || 'Efetivo'})\n` +
                    `Alteração registrada: ${modalNotifEfetivo.obs}\n` +
                    `Registrado por: ${nomeConferente || 'Usuário do Sistema'}`
                  );
                  window.open(`https://wa.me/5547996121663?text=${msg}`, '_blank');
                }}
                className="w-full flex items-center gap-3 p-3 bg-cyan-950/60 hover:bg-cyan-900/80 border border-cyan-800/80 rounded-xl transition-all text-left"
              >
                <span className="w-9 h-9 rounded-full bg-cyan-600 text-white flex items-center justify-center font-bold text-sm shrink-0">
                  🤝
                </span>
                <div>
                  <p className="text-xs font-bold text-white">Botão 2 — Enviar para Coordenador BC</p>
                  <p className="text-[10px] text-cyan-300">Número: (47) 99612-1663</p>
                </div>
              </button>

              {/* Enviar para Ambos */}
              <button
                onClick={() => {
                  const dataFmt = new Date().toLocaleDateString('pt-BR');
                  const msg = encodeURIComponent(
                    `⚠️ ALTERAÇÃO NA CONFERÊNCIA DA GUARNIÇÃO — ${dataFmt}\n\n` +
                    `Efetivo: ${modalNotifEfetivo.efetivo.name} (${modalNotifEfetivo.efetivo.rank || 'Efetivo'})\n` +
                    `Alteração registrada: ${modalNotifEfetivo.obs}\n` +
                    `Registrado por: ${nomeConferente || 'Usuário do Sistema'}`
                  );
                  window.open(`https://wa.me/5547988899591?text=${msg}`, '_blank');
                  setTimeout(() => {
                    window.open(`https://wa.me/5547996121663?text=${msg}`, '_blank');
                  }, 800);
                }}
                className="w-full flex items-center justify-center gap-2 p-2.5 bg-emerald-600 hover:bg-emerald-500 rounded-xl transition-all text-xs font-bold text-white shadow-sm"
              >
                📲 Enviar para Ambos (Comandante + Coordenador)
              </button>
            </div>

            <button
              onClick={() => setModalNotifEfetivo({ aberto: false, efetivo: null, obs: '' })}
              className="w-full py-2 text-xs font-bold text-slate-400 hover:text-white transition-colors"
            >
              Fechar sem enviar WhatsApp
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ConferenciaDiaria;
