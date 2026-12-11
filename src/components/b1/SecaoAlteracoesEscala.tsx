import React, { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { Personnel, Escala, Vacation } from '../../services/types';
import { ScaleAdjustmentService } from '../../services/scaleAdjustmentService';
import { supabase } from '../../services/supabase';
import { PersonnelSelect } from '../shared/PersonnelSelect';

interface SecaoAlteracoesEscalaProps {
  personnelList: Personnel[];
  escalas: Escala[];
  vacations: Vacation[];
  onReload: () => void;
}

export const SecaoAlteracoesEscala: React.FC<SecaoAlteracoesEscalaProps> = ({
  personnelList,
  escalas,
  vacations,
  onReload,
}) => {
  const [modalidade, setModalidade] = useState<'mútua' | 'individual' | 'transferencia' | 'desligamento'>('mútua');
  const [loading, setLoading] = useState(false);
  const [historico, setHistorico] = useState<any[]>([]);
  const [guarnicoesList, setGuarnicoesList] = useState<any[]>([]);

  // Filtro de mês para o Histórico de Alterações (Padrão: mês atual YYYY-MM)
  const mesAtualStr = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  })();
  const [filtroMesHistorico, setFiltroMesHistorico] = useState<string>(mesAtualStr);

  // Form State — Modalidade 1 (Mútua)
  const [militarAId, setMilitarAId] = useState<number | ''>('');
  const [diaA, setDiaA] = useState('');
  const [militarBId, setMilitarBId] = useState<number | ''>('');
  const [diaB, setDiaB] = useState('');

  // Form State — Modalidade 2 (Individual)
  const [indMilitarId, setIndMilitarId] = useState<number | ''>('');
  const [indDiaSaida, setIndDiaSaida] = useState('');
  const [indDiaEntrada, setIndDiaEntrada] = useState('');
  const [indSubstituidoId, setIndSubstituidoId] = useState<number | ''>('');

  // Form State — Modalidade 3 (Transferência de Guarnição)
  const [transfMilitarId, setTransfMilitarId] = useState<number | ''>('');
  const [transfGuarnicaoDestino, setTransfGuarnicaoDestino] = useState('');
  const [transfDataVigencia, setTransfDataVigencia] = useState('');
  const [motivo, setMotivo] = useState('');

  // Form State — Modalidade 4 (Exclusão Definitiva / Desligamento / Transferência de Unidade)
  const [desligMilitarId, setDesligMilitarId] = useState<number | ''>('');
  const [desligDataCorte, setDesligDataCorte] = useState('');
  const [desligStatus, setDesligStatus] = useState<'Cedido' | 'Afastado' | 'Licença' | 'Ativo'>('Cedido');
  const [desligMotivo, setDesligMotivo] = useState('');

  const loadData = async () => {
    try {
      const logs = await ScaleAdjustmentService.getHistoricoAlteracoes();
      setHistorico(logs || []);

      const { data: gData } = await supabase.from('guarnicoes').select('*');
      if (gData) setGuarnicoesList(gData);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Filtragem do histórico de alterações pelo mês selecionado
  const historicoFiltrado = historico.filter(h => {
    if (filtroMesHistorico === 'todos') return true;

    // dataRef pode ser 'YYYY-MM-DD' ou 'YYYY-MM-DDTHH:mm:ss...'
    const dataRef = h.dia_original_a || h.dia_original_b || h.data_vigencia || h.criado_em || h.created_at;
    if (!dataRef) return true;

    const mesRegistro = String(dataRef).substring(0, 7);
    return mesRegistro === filtroMesHistorico;
  });

  // Mapeamento ordinal retroativo e inteligente para todas as trocas
  const mapOrdinalTrocas = React.useMemo(() => {
    const ordenado = [...historico].sort((a, b) => {
      const tA = new Date(a.criado_em || a.created_at || 0).getTime();
      const tB = new Date(b.criado_em || b.created_at || 0).getTime();
      return tA - tB;
    });

    const contador: Record<string, number> = {};
    const mapa: Record<string | number, { ordA: number | null; ordB: number | null; mesA: string; mesB: string }> = {};

    for (const h of ordenado) {
      if (['troca_militares', 'troca_individual'].includes(h.tipo_alteracao)) {
        const idKey = h.id;
        const mesRefA = (h.dia_original_a || h.dia_novo_entrada || h.criado_em || '').substring(0, 7) || mesAtualStr;
        const mesRefB = (h.dia_original_b || h.dia_original_a || h.criado_em || '').substring(0, 7) || mesAtualStr;

        const milA = Number(h.militar_a_id);
        const milB = Number(h.militar_b_id);

        let ordA: number | null = null;
        let ordB: number | null = null;

        if (milA) {
          const kA = `${milA}_${mesRefA}`;
          contador[kA] = (contador[kA] || 0) + 1;
          ordA = contador[kA];
        }

        if (milB) {
          const kB = `${milB}_${mesRefB}`;
          contador[kB] = (contador[kB] || 0) + 1;
          ordB = contador[kB];
        }

        mapa[idKey] = { ordA, ordB, mesA: mesRefA, mesB: mesRefB };
      }
    }
    return mapa;
  }, [historico, mesAtualStr]);

  // Função auxiliar para contar trocas de qualquer militar em um mês com base no histórico local
  const contarTrocasMilitarNoMes = (militarId: number | '', mesRef: string) => {
    if (!militarId || !mesRef) return 0;
    const mid = Number(militarId);
    return historico.filter(h => {
      if (!['troca_militares', 'troca_individual'].includes(h.tipo_alteracao)) return false;
      const dataA = (h.dia_original_a || h.criado_em || '').substring(0, 7);
      const dataB = (h.dia_original_b || h.dia_original_a || h.criado_em || '').substring(0, 7);
      const partA = Number(h.militar_a_id) === mid && dataA === mesRef;
      const partB = Number(h.militar_b_id) === mid && dataB === mesRef;
      return partA || partB;
    }).length;
  };

  // Verificar férias/afastamento de um militar em uma data
  const checarAfastamento = (militarId: number, data: string) => {
    if (!militarId || !data) return false;
    return vacations.some(
      v => v.personnel_id === militarId && data >= v.start_date && data <= v.end_date
    );
  };

  // 1. Executar Troca Mútua
  const handleTrocaMutua = async () => {
    if (!militarAId || !diaA || !militarBId || !diaB) {
      toast.error('Preencha os dois militares e seus respectivos dias de serviço.');
      return;
    }

    if (militarAId === militarBId) {
      toast.error('Selecione dois militares diferentes para a troca mútua.');
      return;
    }

    const mesA = diaA.substring(0, 7);
    const mesB = diaB.substring(0, 7);

    // Validação preventiva de limite de trocas (2 por mês)
    const [trocasA, trocasB] = await Promise.all([
      ScaleAdjustmentService.getTrocasMilitaresNoMes(Number(militarAId), mesA),
      ScaleAdjustmentService.getTrocasMilitaresNoMes(Number(militarBId), mesB)
    ]);

    const milA = personnelList.find(p => p.id === militarAId);
    const milB = personnelList.find(p => p.id === militarBId);

    if (trocasA.total >= 2) {
      toast.error(`❌ Limite atingido: ${milA?.war_name || milA?.name} já possui 2 trocas no mês de ${mesA}.`);
      return;
    }
    if (trocasB.total >= 2) {
      toast.error(`❌ Limite atingido: ${milB?.war_name || milB?.name} já possui 2 trocas no mês de ${mesB}.`);
      return;
    }

    // Validar conflito de férias/licença
    if (checarAfastamento(militarAId, diaB)) {
      toast.warning(`⚠️ Alerta: ${milA?.war_name || milA?.name} possui férias/afastamento cadastrado para o dia ${diaB}.`);
    }
    if (checarAfastamento(militarBId, diaA)) {
      toast.warning(`⚠️ Alerta: ${milB?.war_name || milB?.name} possui férias/afastamento cadastrado para o dia ${diaA}.`);
    }

    const numA = trocasA.total + 1;
    const numB = trocasB.total + 1;

    const confirma = confirm(
      `CONFIRMAÇÃO DA TROCA MÚTUA:\n\n` +
      `• ${milA?.graduation || ''} ${milA?.war_name || milA?.name} (Dia ${diaA}) passará para o dia ${diaB} [Troca nº ${numA}/2 do mês].\n` +
      `• ${milB?.graduation || ''} ${milB?.war_name || milB?.name} (Dia ${diaB}) passará para o dia ${diaA} [Troca nº ${numB}/2 do mês].\n\n` +
      `Deseja aplicar a alteração na escala publicada?`
    );

    if (!confirma) return;

    setLoading(true);
    try {
      await ScaleAdjustmentService.registrarTrocaMutua({
        militarAId: Number(militarAId),
        diaA,
        militarBId: Number(militarBId),
        diaB,
        usuario: 'Administrador B1',
        detalhes: motivo || `Troca mútua: ${milA?.war_name} (${diaA}) por ${milB?.war_name} (${diaB})`
      });

      toast.success(`✅ Troca mútua realizada com sucesso! (Militar 1: ${numA}ª troca | Militar 2: ${numB}ª troca)`);
      setMilitarAId(''); setDiaA(''); setMilitarBId(''); setDiaB(''); setMotivo('');
      loadData();
      onReload();
    } catch (err: any) {
      toast.error('Erro ao realizar troca: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  // 2. Executar Troca Individual
  const handleTrocaIndividual = async () => {
    if (!indMilitarId || !indDiaSaida || !indDiaEntrada) {
      toast.error('Informe o militar, o dia de saída e o novo dia de entrada.');
      return;
    }

    const mesRef = (indDiaSaida || indDiaEntrada).substring(0, 7);
    const mil = personnelList.find(p => p.id === indMilitarId);
    const sub = indSubstituidoId ? personnelList.find(p => p.id === indSubstituidoId) : null;

    // Validação preventiva de limite de trocas (2 por mês)
    const trocasMil = await ScaleAdjustmentService.getTrocasMilitaresNoMes(Number(indMilitarId), mesRef);
    if (trocasMil.total >= 2) {
      toast.error(`❌ Limite atingido: ${mil?.war_name || mil?.name} já possui 2 trocas no mês de ${mesRef}.`);
      return;
    }

    if (indSubstituidoId) {
      const trocasSub = await ScaleAdjustmentService.getTrocasMilitaresNoMes(Number(indSubstituidoId), mesRef);
      if (trocasSub.total >= 2) {
        toast.error(`❌ Limite atingido: ${sub?.war_name || sub?.name} já atingiu o limite de 2 trocas no mês de ${mesRef}.`);
        return;
      }
    }

    if (checarAfastamento(indMilitarId, indDiaEntrada)) {
      toast.warning(`⚠️ Alerta: ${mil?.war_name || mil?.name} possui férias/afastamento cadastrado no dia ${indDiaEntrada}.`);
    }

    const numTroca = trocasMil.total + 1;

    const mensagem = sub
      ? `• ${mil?.war_name || mil?.name} sairá do dia ${indDiaSaida} e entrará no dia ${indDiaEntrada} substituindo ${sub.war_name || sub.name} [Troca nº ${numTroca}/2 do mês].`
      : `• ${mil?.war_name || mil?.name} sairá do serviço do dia ${indDiaSaida} e entrará no serviço do dia ${indDiaEntrada} [Troca nº ${numTroca}/2 do mês].`;

    if (!confirm(`CONFIRMAÇÃO DA TROCA INDIVIDUAL:\n\n${mensagem}\n\nConfirmar alteração na escala?`)) return;

    setLoading(true);
    try {
      await ScaleAdjustmentService.registrarTrocaIndividual({
        militarId: Number(indMilitarId),
        diaSaida: indDiaSaida,
        diaEntrada: indDiaEntrada,
        militarSubstitudoId: indSubstituidoId ? Number(indSubstituidoId) : undefined,
        usuario: 'Administrador B1',
        detalhes: motivo || `Troca individual: ${mil?.war_name} saiu do dia ${indDiaSaida} e entrou no dia ${indDiaEntrada}`
      });

      toast.success(`✅ Troca individual registrada com sucesso! (${numTroca}ª troca no mês)`);
      setIndMilitarId(''); setIndDiaSaida(''); setIndDiaEntrada(''); setIndSubstituidoId(''); setMotivo('');
      loadData();
      onReload();
    } catch (err: any) {
      toast.error('Erro ao registrar troca individual: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  // 3. Executar Transferência de Guarnição
  const handleTransferenciaGuarnicao = async () => {
    if (!transfMilitarId || !transfGuarnicaoDestino || !transfDataVigencia) {
      toast.error('Selecione o militar, a guarnição de destino e a data de vigência.');
      return;
    }

    const mil = personnelList.find(p => p.id === transfMilitarId);
    const gDest = guarnicoesList.find(g => g.id === transfGuarnicaoDestino || g.cor === transfGuarnicaoDestino);

    const confirma = confirm(
      `CONFIRMAÇÃO DE TRANSFERÊNCIA DE GUARNIÇÃO:\n\n` +
      `• Militar: ${mil?.graduation || ''} ${mil?.war_name || mil?.name}\n` +
      `• Guarnição de Destino: ${gDest?.nome || transfGuarnicaoDestino.toUpperCase()}\n` +
      `• Data de Vigência: ${transfDataVigencia}\n\n` +
      `A partir do dia ${transfDataVigencia}, este militar passará a integrar a nova guarnição. Serviços anteriores permanecerão inalterados. Confirmar?`
    );

    if (!confirma) return;

    setLoading(true);
    try {
      await ScaleAdjustmentService.registrarTransferenciaGuarnicao({
        militarId: Number(transfMilitarId),
        guarnicaoDestinoId: transfGuarnicaoDestino,
        dataVigencia: transfDataVigencia,
        usuario: 'Administrador B1',
        detalhes: motivo || `Transferência para Guarnição ${gDest?.nome || transfGuarnicaoDestino} a partir de ${transfDataVigencia}`
      });

      toast.success('✅ Transferência de guarnição realizada com sucesso!');
      setTransfMilitarId(''); setTransfGuarnicaoDestino(''); setTransfDataVigencia(''); setMotivo('');
      loadData();
      onReload();
    } catch (err: any) {
      toast.error('Erro ao transferir guarnição: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  // 4. Executar Exclusão Definitiva / Desligamento / Transferência de Unidade
  const handleDesligamentoEscala = async () => {
    if (!desligMilitarId || !desligDataCorte || !desligMotivo.trim()) {
      toast.error('Selecione o militar, a data de corte e informe o motivo da transferência/desligamento.');
      return;
    }

    const mil = personnelList.find(p => p.id === Number(desligMilitarId));

    // Contar quantas escalas futuras o militar possui a partir da dataCorte
    const escalasAfetadas = escalas.filter(
      e => e.data >= desligDataCorte && Array.isArray(e.militares) && e.militares.includes(Number(desligMilitarId))
    );

    const confirma = confirm(
      `⚠️ CONFIRMAÇÃO DE EXCLUSÃO DEFINITIVA DA ESCALA:\n\n` +
      `• Militar: ${mil?.graduation || ''} ${mil?.war_name || mil?.name}\n` +
      `• Data de Corte: a partir de ${desligDataCorte}\n` +
      `• Novo Status no Efetivo: ${desligStatus}\n` +
      `• Motivo: ${desligMotivo}\n\n` +
      `IMPACTO:\n` +
      `1. O militar será removido da escala em ${escalasAfetadas.length} dia(s) a partir de ${desligDataCorte}.\n` +
      `2. Será desvinculado da sua guarnição para não constar mais em escalas futuras.\n` +
      `3. Afastamentos e férias agendados após ${desligDataCorte} serão cancelados no sistema (mantidos no histórico).\n` +
      `4. TODOS os serviços e históricos anteriores a ${desligDataCorte} permanecerão INTACTOS.\n\n` +
      `Deseja confirmar a exclusão definitiva a partir de ${desligDataCorte}?`
    );

    if (!confirma) return;

    setLoading(true);
    try {
      const res = await ScaleAdjustmentService.registrarDesligamentoEscala({
        militarId: Number(desligMilitarId),
        dataCorte: desligDataCorte,
        motivo: desligMotivo.trim(),
        novoStatus: desligStatus,
        usuario: 'Administrador B1',
      });

      toast.success(
        `✅ Militar excluído da escala a partir de ${desligDataCorte}! (${res.totalEscalasRemovidas} dia(s) limpo(s))`
      );
      setDesligMilitarId('');
      setDesligDataCorte('');
      setDesligMotivo('');
      setDesligStatus('Cedido');
      loadData();
      onReload();
    } catch (err: any) {
      toast.error('Erro ao registrar exclusão: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white p-6 rounded-2xl border border-rustic-border shadow-sm space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-stone-100 pb-4">
        <div>
          <h3 className="font-black text-lg flex items-center gap-2 text-[#3e2723]">
            <span className="material-symbols-outlined text-amber-500">published_with_changes</span>
            Alterações na Escala Publicada
          </h3>
          <p className="text-xs text-rustic-brown/60">
            Gerencie trocas mútuas, substituições individuais, transferências e exclusão definitiva com histórico auditável.
          </p>
        </div>

        {/* Modalidade Selector */}
        <div className="flex bg-stone-100 p-1 rounded-xl gap-1 flex-wrap">
          <button
            onClick={() => setModalidade('mútua')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              modalidade === 'mútua' ? 'bg-white text-primary shadow-sm font-black' : 'text-stone-600 hover:text-rustic-brown'
            }`}
          >
            1. Troca Mútua
          </button>
          <button
            onClick={() => setModalidade('individual')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              modalidade === 'individual' ? 'bg-white text-primary shadow-sm font-black' : 'text-stone-600 hover:text-rustic-brown'
            }`}
          >
            2. Troca Individual
          </button>
          <button
            onClick={() => setModalidade('transferencia')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              modalidade === 'transferencia' ? 'bg-white text-primary shadow-sm font-black' : 'text-stone-600 hover:text-rustic-brown'
            }`}
          >
            3. Transf. Guarnição
          </button>
          <button
            onClick={() => setModalidade('desligamento')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              modalidade === 'desligamento' ? 'bg-red-600 text-white shadow-sm font-black' : 'text-red-700 hover:bg-red-50'
            }`}
          >
            4. Exclusão Definitiva (Transferência/Baixa)
          </button>
        </div>
      </div>

      {/* FORM: MODALIDADE 1 — TROCA MÚTUA */}
      {modalidade === 'mútua' && (
        <div className="space-y-4 bg-amber-50/50 p-5 rounded-xl border border-amber-200/60">
          <h4 className="text-xs font-black uppercase tracking-wider text-amber-900 flex items-center gap-1">
            <span className="material-symbols-outlined text-[16px]">swap_horizontal_circle</span>
            Modalidade 1 — Troca de Serviço entre Dois Militares
          </h4>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-black uppercase text-stone-500">Militar A</label>
                {militarAId && (
                  (() => {
                    const mesA = diaA ? diaA.substring(0, 7) : mesAtualStr;
                    const saldoA = contarTrocasMilitarNoMes(militarAId, mesA);
                    return (
                      <span className={`text-[9px] font-black px-1.5 py-0.5 rounded ${saldoA >= 2 ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'}`}>
                        {saldoA}/2 no mês
                      </span>
                    );
                  })()
                )}
              </div>
              <PersonnelSelect
                personnelList={personnelList}
                value={militarAId}
                onChange={val => setMilitarAId(val ? Number(val) : '')}
                placeholder="Selecione Militar A..."
                filterFn={p => p.status === 'Ativo'}
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase text-stone-500">Dia de Serviço do Militar A</label>
              <input
                type="date"
                value={diaA}
                onChange={e => setDiaA(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-rustic-border bg-white text-xs font-bold text-rustic-brown"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-black uppercase text-stone-500">Militar B</label>
                {militarBId && (
                  (() => {
                    const mesB = diaB ? diaB.substring(0, 7) : mesAtualStr;
                    const saldoB = contarTrocasMilitarNoMes(militarBId, mesB);
                    return (
                      <span className={`text-[9px] font-black px-1.5 py-0.5 rounded ${saldoB >= 2 ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'}`}>
                        {saldoB}/2 no mês
                      </span>
                    );
                  })()
                )}
              </div>
              <PersonnelSelect
                personnelList={personnelList}
                value={militarBId}
                onChange={val => setMilitarBId(val ? Number(val) : '')}
                placeholder="Selecione Militar B..."
                filterFn={p => p.status === 'Ativo' && p.id !== militarAId}
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase text-stone-500">Dia de Serviço do Militar B</label>
              <input
                type="date"
                value={diaB}
                onChange={e => setDiaB(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-rustic-border bg-white text-xs font-bold text-rustic-brown"
              />
            </div>
          </div>

          <div className="flex flex-col md:flex-row gap-4 items-end pt-2">
            <div className="flex-1 space-y-1">
              <label className="text-[10px] font-black uppercase text-stone-500">Motivo / Justificativa</label>
              <input
                type="text"
                value={motivo}
                onChange={e => setMotivo(e.target.value)}
                placeholder="Ex: Troca de plantão por motivo particular..."
                className="w-full h-11 px-3 rounded-lg border border-rustic-border bg-white text-xs font-medium"
              />
            </div>

            <button
              onClick={handleTrocaMutua}
              disabled={loading}
              className="h-11 px-6 bg-amber-600 hover:bg-amber-700 text-white font-black rounded-xl text-xs uppercase tracking-wider shadow transition-all flex items-center justify-center gap-2"
            >
              <span className="material-symbols-outlined text-[18px]">sync_alt</span>
              CONFIRMAR TROCA MÚTUA
            </button>
          </div>
        </div>
      )}

      {/* FORM: MODALIDADE 2 — TROCA INDIVIDUAL */}
      {modalidade === 'individual' && (
        <div className="space-y-4 bg-blue-50/50 p-5 rounded-xl border border-blue-200/60">
          <h4 className="text-xs font-black uppercase tracking-wider text-blue-900 flex items-center gap-1">
            <span className="material-symbols-outlined text-[16px]">person_pin</span>
            Modalidade 2 — Troca Individual de Dia de Serviço
          </h4>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-black uppercase text-stone-500">Militar</label>
                {indMilitarId && (
                  (() => {
                    const mes = (indDiaSaida || indDiaEntrada) ? (indDiaSaida || indDiaEntrada).substring(0, 7) : mesAtualStr;
                    const saldo = contarTrocasMilitarNoMes(indMilitarId, mes);
                    return (
                      <span className={`text-[9px] font-black px-1.5 py-0.5 rounded ${saldo >= 2 ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'}`}>
                        {saldo}/2 no mês
                      </span>
                    );
                  })()
                )}
              </div>
              <PersonnelSelect
                personnelList={personnelList}
                value={indMilitarId}
                onChange={val => setIndMilitarId(val ? Number(val) : '')}
                placeholder="Selecione o Militar..."
                filterFn={p => p.status === 'Ativo'}
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase text-stone-500">Dia de Saída (Origem)</label>
              <input
                type="date"
                value={indDiaSaida}
                onChange={e => setIndDiaSaida(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-rustic-border bg-white text-xs font-bold text-rustic-brown"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase text-stone-500">Novo Dia de Entrada (Destino)</label>
              <input
                type="date"
                value={indDiaEntrada}
                onChange={e => setIndDiaEntrada(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-rustic-border bg-white text-xs font-bold text-rustic-brown"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-black uppercase text-stone-500">Militar Substituído (Opcional)</label>
                {indSubstituidoId && (
                  (() => {
                    const mes = (indDiaEntrada || indDiaSaida) ? (indDiaEntrada || indDiaSaida).substring(0, 7) : mesAtualStr;
                    const saldo = contarTrocasMilitarNoMes(indSubstituidoId, mes);
                    return (
                      <span className={`text-[9px] font-black px-1.5 py-0.5 rounded ${saldo >= 2 ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'}`}>
                        {saldo}/2 no mês
                      </span>
                    );
                  })()
                )}
              </div>
              <PersonnelSelect
                personnelList={personnelList}
                value={indSubstituidoId}
                onChange={val => setIndSubstituidoId(val ? Number(val) : '')}
                placeholder="Ninguém (Apenas entra no dia)"
                emptyLabel="Ninguém (Apenas entra no dia)"
                filterFn={p => p.status === 'Ativo' && p.id !== indMilitarId}
              />
            </div>
          </div>

          <div className="flex flex-col md:flex-row gap-4 items-end pt-2">
            <div className="flex-1 space-y-1">
              <label className="text-[10px] font-black uppercase text-stone-500">Motivo / Justificativa</label>
              <input
                type="text"
                value={motivo}
                onChange={e => setMotivo(e.target.value)}
                placeholder="Ex: Ajuste de escala individual..."
                className="w-full h-11 px-3 rounded-lg border border-rustic-border bg-white text-xs font-medium"
              />
            </div>

            <button
              onClick={handleTrocaIndividual}
              disabled={loading}
              className="h-11 px-6 bg-blue-700 hover:bg-blue-800 text-white font-black rounded-xl text-xs uppercase tracking-wider shadow transition-all flex items-center justify-center gap-2"
            >
              <span className="material-symbols-outlined text-[18px]">rule</span>
              CONFIRMAR TROCA INDIVIDUAL
            </button>
          </div>
        </div>
      )}

      {/* FORM: MODALIDADE 3 — TRANSFERÊNCIA DE GUARNIÇÃO */}
      {modalidade === 'transferencia' && (
        <div className="space-y-4 bg-green-50/50 p-5 rounded-xl border border-green-200/60">
          <h4 className="text-xs font-black uppercase tracking-wider text-green-900 flex items-center gap-1">
            <span className="material-symbols-outlined text-[16px]">groups_3</span>
            Modalidade 3 — Transferência de Guarnição do Militar
          </h4>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase text-stone-500">Militar</label>
              <PersonnelSelect
                personnelList={personnelList}
                value={transfMilitarId}
                onChange={val => setTransfMilitarId(val ? Number(val) : '')}
                placeholder="Selecione o Militar..."
                filterFn={p => p.status === 'Ativo'}
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase text-stone-500">Guarnição de Destino (Cor)</label>
              <select
                value={transfGuarnicaoDestino}
                onChange={e => setTransfGuarnicaoDestino(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-rustic-border bg-white text-xs font-bold text-rustic-brown"
              >
                <option value="">Selecione a Guarnição por Cor...</option>
                <option value="330e8bf5-9712-4483-8ae5-b5ca110d97ff">🟢 Guarnição A — VERDE</option>
                <option value="be1d50e1-7ab0-4572-9fe0-a1872fc27e6c">🔵 Guarnição B — AZUL</option>
                <option value="9c58324e-0da3-4f8c-bc4b-dcca02b90784">🟡 Guarnição C — AMARELO</option>
                <option value="3b7c783b-c76b-4825-9d82-5d60a30c8b88">🔴 Guarnição D — VERMELHO</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase text-stone-500">Data de Vigência</label>
              <input
                type="date"
                value={transfDataVigencia}
                onChange={e => setTransfDataVigencia(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-rustic-border bg-white text-xs font-bold text-rustic-brown"
              />
            </div>
          </div>

          <div className="flex flex-col md:flex-row gap-4 items-end pt-2">
            <div className="flex-1 space-y-1">
              <label className="text-[10px] font-black uppercase text-stone-500">Motivo / Portaria de Transferência</label>
              <input
                type="text"
                value={motivo}
                onChange={e => setMotivo(e.target.value)}
                placeholder="Ex: Remanejamento interno de efetivo..."
                className="w-full h-11 px-3 rounded-lg border border-rustic-border bg-white text-xs font-medium"
              />
            </div>

            <button
              onClick={handleTransferenciaGuarnicao}
              disabled={loading}
              className="h-11 px-6 bg-green-700 hover:bg-green-800 text-white font-black rounded-xl text-xs uppercase tracking-wider shadow transition-all flex items-center justify-center gap-2"
            >
              <span className="material-symbols-outlined text-[18px]">swap_calls</span>
              CONFIRMAR TRANSFERÊNCIA
            </button>
          </div>
        </div>
      )}

      {/* FORM: MODALIDADE 4 — EXCLUSÃO DEFINITIVA / TRANSFERÊNCIA DE UNIDADE */}
      {modalidade === 'desligamento' && (
        <div className="space-y-4 bg-red-50/50 p-5 rounded-xl border border-red-200/80">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 border-b border-red-200 pb-3">
            <div>
              <h4 className="text-xs font-black uppercase tracking-wider text-red-900 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[18px] text-red-700">person_remove</span>
                Modalidade 4 — Exclusão Definitiva da Escala por Transferência / Baixa
              </h4>
              <p className="text-[11px] text-red-800/80 mt-0.5">
                Remove o militar de todas as escalas a partir da data de corte e desvincula-o da guarnição. Serviços anteriores permanecerão intactos.
              </p>
            </div>
            <div className="px-2.5 py-1 bg-red-100 text-red-800 rounded-lg text-[10px] font-black uppercase tracking-wider border border-red-200 self-start md:self-auto">
              Ação Irreversível com Auditoria
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase text-stone-500">Militar a ser Excluído</label>
              <PersonnelSelect
                personnelList={personnelList}
                value={desligMilitarId}
                onChange={val => setDesligMilitarId(val ? Number(val) : '')}
                placeholder="Selecione o Militar..."
                showStatusBadge={true}
                filterFn={p => p.status === 'Ativo' || p.status === 'Cedido'}
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase text-stone-500">Data de Corte (A partir de)</label>
              <input
                type="date"
                value={desligDataCorte}
                onChange={e => setDesligDataCorte(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-red-300 bg-white text-xs font-bold text-rustic-brown focus:ring-2 focus:ring-red-400 focus:outline-none"
              />
              <span className="text-[9px] text-stone-400 block">Todas as escalas desta data em diante serão limpas.</span>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase text-stone-500">Novo Status no Efetivo</label>
              <select
                value={desligStatus}
                onChange={e => setDesligStatus(e.target.value as 'Cedido' | 'Afastado' | 'Licença' | 'Ativo')}
                className="w-full h-11 px-3 rounded-lg border border-red-300 bg-white text-xs font-bold text-rustic-brown focus:ring-2 focus:ring-red-400 focus:outline-none"
              >
                <option value="Cedido">Cedido (Transferido para outro BBM/Unidade)</option>
                <option value="Afastado">Afastado</option>
                <option value="Licença">Licença</option>
                <option value="Inativo">Inativo / Reserva</option>
                <option value="Ativo">Manter Ativo (Apenas retirar da escala)</option>
              </select>
              <span className="text-[9px] text-stone-400 block">Você escolhe o status do militar ao confirmar.</span>
            </div>
          </div>

          <div className="flex flex-col md:flex-row gap-4 items-end pt-2">
            <div className="flex-1 space-y-1">
              <label className="text-[10px] font-black uppercase text-stone-500">Motivo / Portaria de Transferência (Obrigatório)</label>
              <input
                type="text"
                value={desligMotivo}
                onChange={e => setDesligMotivo(e.target.value)}
                placeholder="Ex: Transferência para 1º BBM Florianópolis - Portaria nº 123/CBMSC/2026..."
                className="w-full h-11 px-3 rounded-lg border border-red-300 bg-white text-xs font-medium focus:ring-2 focus:ring-red-400 focus:outline-none"
              />
            </div>

            <button
              onClick={handleDesligamentoEscala}
              disabled={loading || !desligMilitarId || !desligDataCorte || !desligMotivo.trim()}
              className="h-11 px-6 bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-black rounded-xl text-xs uppercase tracking-wider shadow transition-all flex items-center justify-center gap-2 shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]">delete_forever</span>
              CONFIRMAR EXCLUSÃO DEFINITIVA
            </button>
          </div>
        </div>
      )}

      {/* BLOCO 4: TABELA DE HISTÓRICO DE ALTERAÇÕES */}
      <div className="pt-4 border-t border-stone-100 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="text-xs font-black uppercase tracking-wider text-rustic-brown/70 flex items-center gap-2">
              <span className="material-symbols-outlined text-[16px] text-stone-400">history</span>
              Histórico Auditável de Alterações de Escala (`escala_alteracoes`)
            </h4>
            <p className="text-[11px] text-stone-500">
              {filtroMesHistorico === 'todos'
                ? `Exibindo todas as alterações registradas (${historicoFiltrado.length})`
                : `Exibindo alterações do mês de referência (${historicoFiltrado.length} de ${historico.length})`}
            </p>
          </div>

          {/* Filtro de Meses */}
          <div className="flex items-center gap-2 bg-stone-50 border border-rustic-border rounded-xl px-3 py-1.5 shrink-0">
            <span className="material-symbols-outlined text-stone-400 text-[18px]">calendar_month</span>
            <label className="text-[11px] font-bold text-rustic-brown">Mês:</label>
            <input
              type="month"
              value={filtroMesHistorico === 'todos' ? '' : filtroMesHistorico}
              onChange={e => setFiltroMesHistorico(e.target.value || 'todos')}
              className="bg-transparent text-xs font-bold text-rustic-brown outline-none cursor-pointer"
            />
            {filtroMesHistorico !== mesAtualStr && (
              <button
                type="button"
                onClick={() => setFiltroMesHistorico(mesAtualStr)}
                className="text-[10px] font-bold text-primary hover:underline ml-1"
                title="Voltar para o mês atual"
              >
                Mês Atual
              </button>
            )}
            {filtroMesHistorico !== 'todos' ? (
              <button
                type="button"
                onClick={() => setFiltroMesHistorico('todos')}
                className="text-[10px] font-bold text-stone-500 hover:text-stone-800 ml-1 px-1.5 py-0.5 rounded bg-stone-200"
                title="Ver todos os meses anteriores"
              >
                Ver Todos
              </button>
            ) : null}
          </div>
        </div>

        <div className="overflow-x-auto border border-rustic-border rounded-xl">
          <table className="w-full text-left text-xs">
            <thead className="bg-stone-50 text-[10px] font-black uppercase text-rustic-brown/60 border-b border-rustic-border">
              <tr>
                <th className="py-2.5 px-3">Data / Hora</th>
                <th className="py-2.5 px-3">Tipo de Alteração</th>
                <th className="py-2.5 px-3">Militar(es) Envolvido(s)</th>
                <th className="py-2.5 px-3">Descrição / Detalhes</th>
                <th className="py-2.5 px-3">Responsável</th>
                <th className="py-2.5 px-3 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rustic-border/30">
              {historicoFiltrado.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-stone-400 italic">
                    Nenhuma alteração registrada {filtroMesHistorico !== 'todos' ? `para o mês ${filtroMesHistorico}` : 'até o momento'}.
                  </td>
                </tr>
              ) : (
                historicoFiltrado.map((h, idx) => {
                  // Resolver identificadores de militares envolvidos
                  const milA = h.militar_a || personnelList.find(p => p.id === Number(h.militar_a_id));
                  const milB = h.militar_b || personnelList.find(p => p.id === Number(h.militar_b_id));

                  const nomeA = milA ? `${milA.graduation || ''} ${milA.war_name || milA.name}`.trim() : (h.militar_a_id ? `Militar #${h.militar_a_id}` : null);
                  const nomeB = milB ? `${milB.graduation || ''} ${milB.war_name || milB.name}`.trim() : (h.militar_b_id ? `Militar #${h.militar_b_id}` : null);

                  let rotuloTipo = h.tipo_alteracao;
                  let badgeClass = 'bg-stone-100 text-stone-800';

                  if (h.tipo_alteracao === 'troca_militares' || rotuloTipo === 'Troca Mútua') {
                    rotuloTipo = 'Troca Mútua';
                    badgeClass = 'bg-amber-100 text-amber-800';
                  } else if (h.tipo_alteracao === 'troca_individual' || rotuloTipo === 'Troca Individual') {
                    rotuloTipo = 'Troca Individual';
                    badgeClass = 'bg-blue-100 text-blue-800';
                  } else if (h.tipo_alteracao === 'transferencia_guarnicao' || rotuloTipo === 'Transf. Guarnição') {
                    rotuloTipo = 'Transf. Guarnição';
                    badgeClass = 'bg-green-100 text-green-800';
                  } else if (h.tipo_alteracao === 'desligamento_transferencia' || rotuloTipo?.includes('desligamento')) {
                    rotuloTipo = 'Exclusão / Transf.';
                    badgeClass = 'bg-red-100 text-red-800';
                  }

                  // Extrair indicação do número da troca se constar nos detalhes ou calcular retroativamente
                  const tagTrocaMatch = (h.detalhes || '').match(/\[Troca\s+([^\]]+)\]/i);
                  let tagTroca = tagTrocaMatch ? tagTrocaMatch[1] : null;

                  // Se não estiver gravado no texto da observação (trocas anteriores), calcula via histórico
                  if (!tagTroca && ['troca_militares', 'troca_individual'].includes(h.tipo_alteracao)) {
                    const infoOrdinal = mapOrdinalTrocas[h.id];
                    if (infoOrdinal) {
                      if (infoOrdinal.ordA && infoOrdinal.ordB) {
                        tagTroca = `1º: ${infoOrdinal.ordA}ª / 2º: ${infoOrdinal.ordB}ª de 2`;
                      } else if (infoOrdinal.ordA) {
                        tagTroca = `${infoOrdinal.ordA}ª de 2 no mês`;
                      }
                    }
                  }

                  return (
                    <tr key={h.id || idx} className="hover:bg-stone-50/50">
                      <td className="py-2.5 px-3 font-medium text-stone-500 whitespace-nowrap">
                        {new Date(h.criado_em || h.created_at || Date.now()).toLocaleString('pt-BR')}
                      </td>
                      <td className="py-2.5 px-3 font-bold whitespace-nowrap">
                        <div className="flex flex-col gap-1 items-start">
                          <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${badgeClass}`}>
                            {rotuloTipo}
                          </span>
                          {tagTroca && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-900 border border-amber-300 font-black text-[8px] uppercase tracking-wider">
                              🏷️ {tagTroca}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-bold text-stone-800 whitespace-nowrap">
                        {nomeA && nomeB ? (
                          <div className="flex flex-col gap-0.5">
                            <span className="text-amber-900 font-bold">1º: {nomeA}</span>
                            <span className="text-blue-900 font-bold">2º: {nomeB}</span>
                          </div>
                        ) : nomeA ? (
                          <span className="text-stone-800 font-bold">{nomeA}</span>
                        ) : (
                          <span className="text-stone-400 italic">N/D</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-rustic-brown">{h.detalhes || h.reason || '—'}</td>
                      <td className="py-2.5 px-3 font-bold text-stone-600 whitespace-nowrap">{h.criado_por || h.performed_by || 'Administrador B1'}</td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        {['troca_militares', 'troca_individual'].includes(h.tipo_alteracao) ? (
                          <button
                            type="button"
                            onClick={async () => {
                              const motivo = prompt('Informe o motivo do cancelamento/estorno desta troca:');
                              if (!motivo || !motivo.trim()) return;

                              if (!confirm('Deseja realmente estornar/cancelar esta troca de serviço? As escalas dos dias envolvidos serão restauradas aos militares originais.')) return;

                              setLoading(true);
                              try {
                                await ScaleAdjustmentService.reverterAlteracaoEscala(h.id, motivo.trim(), 'Gestor B1');
                                toast.success('Troca revertida com sucesso! Escalas restauradas.');
                                loadData();
                                onReload();
                              } catch (err: any) {
                                toast.error('Erro ao reverter troca: ' + err.message);
                              } finally {
                                setLoading(false);
                              }
                            }}
                            className="px-2 py-1 rounded bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 text-[10px] font-bold transition-all active:scale-95 flex items-center gap-1 mx-auto"
                            title="Reverter / Desfazer inclusão errônea e restaurar escalas"
                          >
                            <span className="material-symbols-outlined text-[13px]">undo</span>
                            Desfazer
                          </button>
                        ) : (
                          <span className="text-stone-300 text-[11px]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
