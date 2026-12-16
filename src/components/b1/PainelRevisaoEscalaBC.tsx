import React, { useEffect, useState } from 'react';
import { bcEscalaService } from '../../services/bcEscalaService';
import { BcCiclo, BcIntencao, BcSelecionado, Personnel } from '../../services/types';
import { useAuth } from '../../context/AuthContext';
import { toast } from 'sonner';

export const PainelRevisaoEscalaBC: React.FC = () => {
  const { organization, tenantSettings } = useAuth();
  const [mesRef, setMesRef] = useState<string>(() => {
    const agora = new Date();
    let m = agora.getMonth() + 2; // próximo mês (ciclo abre automaticamente dia 15)
    let a = agora.getFullYear();
    if (m > 12) {
      m = 1;
      a += 1;
    }
    return `${a}-${String(m).padStart(2, '0')}`;
  });

  const [loading, setLoading] = useState<boolean>(true);
  const [ciclo, setCiclo] = useState<BcCiclo | null>(null);
  const [bcsAtivos, setBcsAtivos] = useState<Personnel[]>([]);
  const [intencoes, setIntencoes] = useState<BcIntencao[]>([]);
  const [selecionados, setSelecionados] = useState<(BcSelecionado & { personnel?: Personnel })[]>([]);

  // Modais de Gestão e Visão de Intenções
  const [abaAtiva, setAbaAtiva] = useState<'escala' | 'intencoes'>('escala');
  const [modalIntencoesDia, setModalIntencoesDia] = useState<{ aberto: boolean; dia: string }>({ aberto: false, dia: '' });
  const [modalSubstituir, setModalSubstituir] = useState<{ aberto: boolean; selecionadoId: string | null; militarAtualNome: string }>({
    aberto: false,
    selecionadoId: null,
    militarAtualNome: '',
  });
  const [novoMilitarId, setNovoMilitarId] = useState<string>('');
  const [motivoSubstituicao, setMotivoSubstituicao] = useState<string>('');

  const [modalAdicionar, setModalAdicionar] = useState<boolean>(false);
  const [addDia, setAddDia] = useState<string>('');
  const [addMilitarId, setAddMilitarId] = useState<string>('');
  const [addInicio, setAddInicio] = useState<string>('08:00');
  const [addFim, setAddFim] = useState<string>('20:00');

  const [processando, setProcessando] = useState<boolean>(false);
  const [mensagemStatus, setMensagemStatus] = useState<{ tipo: 'sucesso' | 'erro' | 'aviso'; texto: string } | null>(null);
  const [modalLinksTeste, setModalLinksTeste] = useState<{
    aberto: boolean;
    links: Array<{ bombeiro: Personnel; token: string; link: string }>;
    mesRef: string;
  }>({ aberto: false, links: [], mesRef: '' });

  // Gestão de Vagas / Capacidade Diária
  const [modalVagas, setModalVagas] = useState<boolean>(false);
  const [horasPadraoInput, setHorasPadraoInput] = useState<number>(36);
  const [excecoesVagas, setExcecoesVagas] = useState<Record<string, number>>({});
  const [diaExcecaoInput, setDiaExcecaoInput] = useState<string>('');
  const [horasExcecaoInput, setHorasExcecaoInput] = useState<number>(24);

  const carregarDados = async () => {
    try {
      setLoading(true);
      const res = await bcEscalaService.buscarDadosPainelGestor(mesRef);
      setCiclo(res.ciclo);
      setBcsAtivos(res.bcsAtivos);
      setIntencoes(res.intencoes);
      setSelecionados(res.selecionados);

      // Carregar vagas
      const cfgVagas = await bcEscalaService.obterConfigVagas(mesRef);
      setHorasPadraoInput(cfgVagas.horasPadraoDia);
      setExcecoesVagas(cfgVagas.excecoes);
    } catch (err: any) {
      console.error('Erro ao carregar painel BC:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    carregarDados();
  }, [mesRef]);

  const [modalLinks, setModalLinks] = useState<{
    aberto: boolean;
    links: Array<{ bombeiro: Personnel; token: string; link: string; whatsappEnviado?: boolean }>;
    mensagensEnviadas?: number;
  }>({ aberto: false, links: [] });

  const [modalLinkColetivo, setModalLinkColetivo] = useState<{
    aberto: boolean;
    link: string;
    mesRef: string;
    prazoDias: number;
  }>({ aberto: false, link: '', mesRef: '', prazoDias: 5 });

  // Abertura do Ciclo com Link Coletivo (1 ou 5 dias)
  const handleAbrirCicloComLinkColetivo = async (prazoDias: 1 | 5) => {
    try {
      setProcessando(true);
      setMensagemStatus(null);
      const res = await bcEscalaService.abrirCiclo(mesRef, prazoDias);
      setModalLinkColetivo({
        aberto: true,
        link: res.linkColetivo,
        mesRef,
        prazoDias,
      });
      setMensagemStatus({
        tipo: 'sucesso',
        texto: `✅ Ciclo de intenções ${mesRef} aberto com sucesso! Prazo: ${prazoDias === 1 ? '1 DIA (24h)' : '5 DIAS'}. Copie o link abaixo e envie no grupo do WhatsApp.`
      });
      await carregarDados();
    } catch (err: any) {
      setMensagemStatus({ tipo: 'erro', texto: err.message || 'Erro ao abrir ciclo de intenções.' });
    } finally {
      setProcessando(false);
    }
  };

  // Copiar Link Coletivo do Mês atual
  const handleCopiarLinkColetivo = () => {
    const origin = window.location.origin;
    const orgParam = organization?.slug && organization.slug !== 'cbmsc-araquari'
      ? `&org=${encodeURIComponent(organization.slug)}`
      : '';
    const link = `${origin}/bc-intencao?mes=${mesRef}${orgParam}`;
    const [ano, mes] = mesRef.split('-');
    const unitTitle = tenantSettings?.unit_name || organization?.name || 'CBMSC Araquari';
    const msg =
      `🔥 *${unitTitle} — Escala de Voluntários / BC*\n\n` +
      `Estão abertas as intenções de serviço para o mês de *${mes}/${ano}*.\n\n` +
      `👉 *Acesse o link abaixo, selecione seu nome e confirme seu CPF para informar suas disponibilidades:*\n` +
      `${link}\n\n` +
      `⏰ Turnos de 12h ou 24h. Você pode editar suas escolhas durante o período de abertura.`;

    navigator.clipboard.writeText(msg);
    setMensagemStatus({
      tipo: 'sucesso',
      texto: '📋 Mensagem completa com link único copiada! Basta colar no grupo de WhatsApp dos BCs.'
    });
  };

  // Executar Motor de Seleção (Dia 26)
  const handleRodarMotor = async () => {
    try {
      setProcessando(true);
      setMensagemStatus(null);
      const res = await bcEscalaService.rodarMotorSelecao(mesRef);
      setMensagemStatus({
        tipo: 'sucesso',
        texto: `Motor de seleção rodou com sucesso! ${res.processados} bombeiros rankeados em ${res.diasComEscala} dias.`
      });
      await carregarDados();
    } catch (err: any) {
      setMensagemStatus({ tipo: 'erro', texto: err.message || 'Erro ao rodar motor de seleção.' });
    } finally {
      setProcessando(false);
    }
  };

  // Gerar Link de Teste — cria ciclo de teste para qualquer mês sem esperar dia 15
  const handleGerarLinkTeste = async () => {
    if (!confirm(`Isso irá RECRIAR o ciclo de ${mesRef} como TESTE, apagando quaisquer dados anteriores. Confirmar?`)) return;
    try {
      setProcessando(true);
      setMensagemStatus(null);
      const res = await bcEscalaService.gerarCicloTeste(mesRef);
      setModalLinksTeste({ aberto: true, links: res.links, mesRef });
      setMensagemStatus({
        tipo: 'sucesso',
        texto: `Ciclo de TESTE criado para ${mesRef}! ${res.tokensGerados} link(s) gerado(s). Válido por 5 dias.`
      });
      await carregarDados();
    } catch (err: any) {
      setMensagemStatus({ tipo: 'erro', texto: err.message || 'Erro ao gerar ciclo de teste.' });
    } finally {
      setProcessando(false);
    }
  };

  // Confirmar Substituição
  const handleConfirmarSubstituicao = async () => {
    if (!modalSubstituir.selecionadoId || !novoMilitarId || !motivoSubstituicao.trim()) {
      toast.error('Preencha o substituto e o motivo.');
      return;
    }

    try {
      setProcessando(true);
      await bcEscalaService.substituirBombeiro(
        modalSubstituir.selecionadoId,
        Number(novoMilitarId),
        motivoSubstituicao
      );
      setModalSubstituir({ aberto: false, selecionadoId: null, militarAtualNome: '' });
      setNovoMilitarId('');
      setMotivoSubstituicao('');
      setMensagemStatus({ tipo: 'sucesso', texto: 'Bombeiro substituído com sucesso.' });
      await carregarDados();
    } catch (err: any) {
      setMensagemStatus({ tipo: 'erro', texto: err.message });
    } finally {
      setProcessando(false);
    }
  };

  // Confirmar Adição Excepcional
  const handleConfirmarAdicao = async () => {
    if (!addDia || !addMilitarId) {
      toast.error('Selecione o dia e o bombeiro.');
      return;
    }

    try {
      setProcessando(true);
      await bcEscalaService.adicionarExcecaoBombeiro(
        addDia,
        Number(addMilitarId),
        addInicio,
        addFim
      );
      setModalAdicionar(false);
      setMensagemStatus({ tipo: 'sucesso', texto: 'Bombeiro adicionado à escala.' });
      await carregarDados();
    } catch (err: any) {
      setMensagemStatus({ tipo: 'erro', texto: err.message });
    } finally {
      setProcessando(false);
    }
  };

  // Remover Selecionado
  const handleRemover = async (id: string) => {
    if (!confirm('Deseja realmente remover este bombeiro deste dia de serviço?')) return;
    try {
      setProcessando(true);
      await bcEscalaService.removerSelecionado(id);
      setMensagemStatus({ tipo: 'sucesso', texto: 'Registro removido da escala.' });
      await carregarDados();
    } catch (err: any) {
      setMensagemStatus({ tipo: 'erro', texto: err.message });
    } finally {
      setProcessando(false);
    }
  };

  // Publicar Escala Definitiva
  const handlePublicarEscala = async () => {
    if (!confirm('Deseja publicar esta escala? Os registros serão inseridos no módulo de escala oficial e os bombeiros comunitários escalados receberão aviso por e-mail com seus plantões e o link do calendário completo.')) return;
    try {
      setProcessando(true);
      const res = await bcEscalaService.publicarEscalaDefinitiva(mesRef, {
        nomeUnidade: tenantSettings?.unit_name,
        nomeEstacao: tenantSettings?.station_name,
        nomeOrganizacao: organization?.name,
        slug: organization?.slug,
      });
      if ((res as any)?.jaPublicado) {
        setMensagemStatus({ tipo: 'sucesso', texto: 'Este ciclo já estava publicado. Nenhum e-mail foi reenviado.' });
      } else {
        const msgEmails = (res as any)?.emailsEnviados !== undefined ? ` (${(res as any).emailsEnviados} e-mails disparados)` : '';
        setMensagemStatus({ tipo: 'sucesso', texto: `Escala publicada com sucesso no módulo oficial B1!${msgEmails}` });
      }
      await carregarDados();
    } catch (err: any) {
      setMensagemStatus({ tipo: 'erro', texto: err.message });
    } finally {
      setProcessando(false);
    }
  };

  // Despublicar/cancelar escala (permite refazer teste)
  const handleDespublicarEscala = async () => {
    if (!confirm('Deseja despublicar/limpar esta escala BC do mês? O ciclo voltará para "processado", os BCs serão removidos das escalas deste mês e os e-mails poderão ser reenviados ao publicar novamente.')) return;
    try {
      setProcessando(true);
      setMensagemStatus(null);
      await bcEscalaService.despublicarEscala(mesRef);
      setMensagemStatus({ tipo: 'sucesso', texto: 'Escala despublicada. O ciclo voltou para "processado" e você pode publicar novamente.' });
      await carregarDados();
    } catch (err: any) {
      setMensagemStatus({ tipo: 'erro', texto: err.message });
    } finally {
      setProcessando(false);
    }
  };

  // Agrupar selecionados por dia de forma defensiva
  const selecionadosPorDia: Record<string, typeof selecionados> = {};
  (selecionados || []).forEach(s => {
    if (s && s.dia) {
      if (!selecionadosPorDia[s.dia]) selecionadosPorDia[s.dia] = [];
      selecionadosPorDia[s.dia].push(s);
    }
  });

  const diasOrdenados = Object.keys(selecionadosPorDia).sort();

  // Agrupar intenções salvas por bombeiro
  const intencoesPorBombeiro = (intencoes || []).reduce((acc, intencao) => {
    const bId = intencao.bombeiro_id;
    if (!acc[bId]) {
      const bc = bcsAtivos.find(b => b.id === bId) || (intencao as any).personnel;
      acc[bId] = {
        bombeiro: bc || { name: `ID #${bId}` },
        lista: [],
      };
    }
    acc[bId].lista.push(intencao);
    return acc;
  }, {} as Record<number, { bombeiro: Personnel | { name: string; war_name?: string }; lista: BcIntencao[] }>);

  // Agrupar intenções salvas por dia
  const intencoesPorDia = (intencoes || []).reduce((acc, intencao) => {
    if (!acc[intencao.dia]) acc[intencao.dia] = [];
    const bc = bcsAtivos.find(b => b.id === intencao.bombeiro_id) || (intencao as any).personnel;
    acc[intencao.dia].push({ ...intencao, bombeiro: bc });
    return acc;
  }, {} as Record<string, Array<BcIntencao & { bombeiro?: Personnel | { name: string; war_name?: string } }>>);

  return (
    <div className="space-y-6">
      {/* PAINEL DE CONTROLE SUPERIOR */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-red-950/80 border border-red-800/60 rounded-full text-red-400 text-xs font-bold uppercase tracking-wider mb-2">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></span>
              Escala de Bombeiros Comunitários — B1
            </div>
            <h2 className="text-2xl font-black text-white">Gestão e Seleção BC</h2>
            <p className="text-slate-400 text-xs mt-1">Abertura de escolha (Auto/Manual), motor de critérios e revisão final.</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">Mês de Referência</label>
              <input
                type="month"
                value={mesRef}
                onChange={e => setMesRef(e.target.value)}
                className="bg-slate-950 border border-slate-700 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-red-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 mt-5">
              <button
                onClick={() => handleAbrirCicloComLinkColetivo(5)}
                disabled={processando}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-md shadow-emerald-950/40"
                title="Abrir período de intenções para o mês com prazo padrão de 5 DIAS"
              >
                <span>📲</span> Abrir Escolha (5 Dias)
              </button>

              <button
                onClick={() => handleAbrirCicloComLinkColetivo(1)}
                disabled={processando}
                className="px-3 py-2 bg-amber-950/80 hover:bg-amber-900 text-amber-300 border border-amber-800 rounded-lg text-xs font-bold transition flex items-center gap-1.5"
                title="Abrir período emergencial com prazo de 1 DIA (24 horas)"
              >
                <span>⚡</span> Abertura Rápida (1 Dia)
              </button>

              <button
                onClick={handleCopiarLinkColetivo}
                disabled={processando}
                className="px-3 py-2 bg-green-950/90 hover:bg-green-900 text-green-300 border border-green-700/80 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
                title="Copiar mensagem pronta com link único para colar no grupo de WhatsApp"
              >
                <span>💬</span> Copiar Link p/ Grupo WA
              </button>

              <button
                onClick={handleRodarMotor}
                disabled={processando}
                className="px-3 py-2 bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/40 rounded-lg text-xs font-bold transition flex items-center gap-1.5"
                title="Executar motor de seleção com 6 critérios"
              >
                <span>⚙️</span> Dia 26: Rodar Motor
              </button>

              <button
                onClick={handleGerarLinkTeste}
                disabled={processando}
                className="px-3 py-2 bg-violet-950/60 hover:bg-violet-900/70 text-violet-300 border border-violet-700/50 rounded-lg text-xs font-bold transition flex items-center gap-1.5"
                title="[ADMIN] Gerar ciclo de teste para o mês selecionado"
              >
                <span>🧪</span> Link de Teste
              </button>

              <button
                onClick={() => setModalVagas(true)}
                disabled={processando}
                className="px-3 py-2 bg-cyan-950/60 hover:bg-cyan-900/70 text-cyan-300 border border-cyan-700/50 rounded-lg text-xs font-bold transition flex items-center gap-1.5"
                title="Configurar limite de horas/vagas diárias para a escala"
              >
                <span>⚙️</span> Vagas ({horasPadraoInput}h/dia)
              </button>

              <button
                onClick={handlePublicarEscala}
                disabled={processando || selecionados.length === 0}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-extrabold transition shadow-lg shadow-emerald-900/30 flex items-center gap-1.5"
              >
                <span>🚀</span> Publicar Escala
              </button>

              {(ciclo && (ciclo.status === 'publicado' || ciclo.status === 'publicando' || ciclo.status === 'processado' || selecionados.length > 0)) && (
                <button
                  onClick={handleDespublicarEscala}
                  disabled={processando}
                  className="px-3 py-2 bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 border border-rose-700/50 rounded-lg text-xs font-bold transition flex items-center gap-1.5"
                  title="Cancelar publicação/limpar BCs do mês para refazer teste"
                >
                  <span>↩️</span> Despublicar / Limpar BCs
                </button>
              )}
            </div>
          </div>
        </div>

        {/* STATUS DO CICLO */}
        <div className="mt-6 pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-4 flex-wrap">
            <span className="text-slate-400">Status do Ciclo:</span>
            <span className={`px-2.5 py-1 rounded-full font-bold uppercase ${
              ciclo?.status === 'publicado' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' :
              ciclo?.status === 'processado' ? 'bg-amber-950 text-amber-400 border border-amber-800' :
              ciclo?.status === 'encerrado' ? 'bg-slate-800 text-slate-300' : 'bg-blue-950 text-blue-400 border border-blue-800'
            }`}>
              {ciclo?.status || 'Não Iniciado'}
            </span>

            {ciclo?.data_encerramento && (
              <span className="text-slate-400 font-medium">
                Prazo até: <strong className="text-amber-300">{new Date(ciclo.data_encerramento).toLocaleString('pt-BR')}</strong>
              </span>
            )}
            <span className="text-slate-500 font-medium">
              Abertura automática: dia 15 (prazo dia 25 · motor dia 26)
            </span>
          </div>

          <div className="flex items-center gap-6 text-slate-400">
            <span>Intenções Registradas: <strong className="text-white">{intencoes.length}</strong></span>
            <span>Bombeiros Selecionados: <strong className="text-emerald-400">{selecionados.length}</strong></span>
          </div>
        </div>
      </div>

      {/* MENSAGEM STATUS */}
      {mensagemStatus && (
        <div className={`p-4 rounded-xl border flex items-center justify-between text-sm ${
          mensagemStatus.tipo === 'sucesso'
            ? 'bg-emerald-950/80 border-emerald-800 text-emerald-200'
            : mensagemStatus.tipo === 'aviso'
            ? 'bg-amber-950/80 border-amber-700 text-amber-200'
            : 'bg-red-950/80 border-red-800 text-red-200'
        }`}>
          <span>{mensagemStatus.texto}</span>
          <button onClick={() => setMensagemStatus(null)} className="text-xs opacity-70 hover:opacity-100">✕ Fechar</button>
        </div>
      )}

      {/* BARRA DE NAVEGAÇÃO ENTRE ABAS DO PAINEL */}
      <div className="flex border-b border-slate-800 gap-2">
        <button
          onClick={() => setAbaAtiva('escala')}
          className={`px-5 py-3 text-sm font-bold border-b-2 transition-all flex items-center gap-2 ${
            abaAtiva === 'escala'
              ? 'border-red-500 text-white bg-slate-900/60 rounded-t-xl'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>🎯</span> Escala Selecionada ({selecionados.length})
        </button>

        <button
          onClick={() => setAbaAtiva('intencoes')}
          className={`px-5 py-3 text-sm font-bold border-b-2 transition-all flex items-center gap-2 ${
            abaAtiva === 'intencoes'
              ? 'border-blue-500 text-white bg-slate-900/60 rounded-t-xl'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>📋</span> Intenções Salvas BC ({Object.keys(intencoesPorBombeiro).length} BCs · {intencoes.length} opções)
        </button>
      </div>

      {abaAtiva === 'escala' ? (
        <>
          {/* BOTÃO ADICIONAR EXCEÇÃO MANUAL */}
          <div className="flex justify-between items-center">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <span>📅</span> Escala Diária Selecionada pelo Motor
            </h3>
            <button
              onClick={() => { setAddDia(`${mesRef}-01`); setModalAdicionar(true); }}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1"
            >
              <span>➕</span> Adicionar Exceção (Fora da Intenção)
            </button>
          </div>

          {/* LISTA POR DIA */}
          {loading ? (
            <div className="p-8 text-center text-slate-400 font-medium">Carregando painel de escala...</div>
          ) : diasOrdenados.length === 0 ? (
            <div className="bg-brand-dark border border-white/10 rounded-2xl p-12 text-center text-slate-300">
              <p className="text-base font-semibold mb-1">Nenhum bombeiro selecionado para este mês.</p>
              <p className="text-xs text-slate-500">Clique em &ldquo;Dia 26: Rodar Motor&rdquo; para processar as intenções recebidas.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {diasOrdenados.map(dia => {
                const listaDia = selecionadosPorDia[dia];
                const [ano, mes, diaNum] = dia.split('-');
                const totalIntencoesNoDia = (intencoesPorDia[dia] || []).length;

                return (
                  <div key={dia} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-800 pb-3 mb-4 gap-2">
                      <div className="flex items-center gap-3">
                        <span className="w-10 h-10 bg-red-950/80 border border-red-800/80 rounded-xl text-red-400 font-black flex items-center justify-center text-lg">
                          {diaNum}
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-bold text-white text-base">Dia {diaNum}/{mes}/{ano}</h4>
                            {totalIntencoesNoDia > 0 && (
                              <button
                                onClick={() => setModalIntencoesDia({ aberto: true, dia })}
                                className="px-2 py-0.5 bg-blue-950/80 hover:bg-blue-900 border border-blue-800/80 text-blue-300 rounded text-[11px] font-semibold transition"
                                title="Ver todos os BCs que demonstraram interesse neste dia"
                              >
                                📋 {totalIntencoesNoDia} intenção(ões)
                              </button>
                            )}
                          </div>
                          <span className="text-xs text-slate-400">{listaDia.length} bombeiro(s) escalado(s)</span>
                        </div>
                      </div>

                      {/* INDICADOR DE CAPACIDADE DE HORAS */}
                      {(() => {
                        const totalHorasAlocadas = listaDia.reduce((acc, s) => acc + (s.total_horas || 12), 0);
                        const limiteHoras = excecoesVagas[dia] ?? horasPadraoInput;
                        const pct = Math.min(100, Math.round((totalHorasAlocadas / limiteHoras) * 100));

                        return (
                          <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 px-4 min-w-[200px]">
                            <div className="flex items-center justify-between text-xs mb-1">
                              <span className="text-slate-400 font-medium">Vagas / Horas:</span>
                              <strong className={`font-bold ${pct >= 100 ? 'text-emerald-400' : 'text-amber-400'}`}>
                                {totalHorasAlocadas}h / {limiteHoras}h ({pct}%)
                              </strong>
                            </div>
                            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                              <div
                                className={`h-full transition-all ${pct >= 100 ? 'bg-emerald-500' : 'bg-amber-500'}`}
                                style={{ width: `${pct}%` }}
                              ></div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {listaDia.map((s, idx) => (
                        <div
                          key={s.id || idx}
                          className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                            s.substituido_por_gestor ? 'bg-amber-950/20 border-amber-800/60' : 'bg-slate-950/80 border-slate-800'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2 mb-1">
                                <span className="px-2 py-0.5 bg-slate-800 text-slate-300 text-[10px] font-bold rounded-md uppercase">
                                  #{s.posicao_ranking}º Lugar
                                </span>
                                <strong className="text-white text-sm">{s.personnel?.name || `ID #${s.bombeiro_id}`}</strong>
                              </div>
                              <p className="text-xs text-slate-400">
                                Horário: <span className="text-emerald-400 font-semibold">{s.horario_inicio} às {s.horario_fim}</span> ({s.total_horas}h)
                              </p>
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => {
                                  setModalSubstituir({
                                    aberto: true,
                                    selecionadoId: s.id!,
                                    militarAtualNome: s.personnel?.name || '',
                                  });
                                }}
                                className="p-1.5 hover:bg-slate-800 rounded-lg text-xs text-slate-400 hover:text-amber-400 transition"
                                title="Substituir bombeiro"
                              >
                                🔄
                              </button>
                              <button
                                onClick={() => handleRemover(s.id!)}
                                className="p-1.5 hover:bg-slate-800 rounded-lg text-xs text-slate-400 hover:text-red-400 transition"
                                title="Remover da escala"
                              >
                                🗑️
                              </button>
                            </div>
                          </div>

                          {/* DETALHE DO CRITÉRIO APLICADO */}
                          {(() => {
                            const c = s.criterio_aplicado || '';
                            const criterioNum = c.match(/Critério (\d)/)?.[1];
                            const badgeColor =
                              criterioNum === '1' ? 'bg-emerald-950/60 border-emerald-800/60 text-emerald-400' :
                              criterioNum === '2' ? 'bg-blue-950/60 border-blue-800/60 text-blue-400' :
                              criterioNum === '3' ? 'bg-cyan-950/60 border-cyan-800/60 text-cyan-400' :
                              criterioNum === '4' ? 'bg-yellow-950/60 border-yellow-700/60 text-yellow-400' :
                              criterioNum === '5' ? 'bg-orange-950/60 border-orange-800/60 text-orange-400' :
                              criterioNum === '6' ? 'bg-rose-950/60 border-rose-800/60 text-rose-400' :
                              s.substituido_por_gestor ? 'bg-amber-950/60 border-amber-800/60 text-amber-400' :
                              'bg-slate-900/90 border-slate-800/80 text-slate-400';
                            return (
                              <div className={`${badgeColor} border rounded-lg p-2 text-[11px] flex items-center justify-between gap-2`}>
                                <span className="truncate">🎯 {c || 'N/I'}</span>
                                {s.substituido_por_gestor && (
                                  <span className="text-amber-400 font-semibold shrink-0">⚠️ Gestor</span>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* ABA INTENÇÕES SALVAS PELOS BOMBEIROS COMUNITÁRIOS */
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
            <h3 className="text-lg font-bold text-white mb-1 flex items-center gap-2">
              <span>📋</span> Intenções Salvas e Opções de Interesse dos BCs
            </h3>
            <p className="text-xs text-slate-400">
              Abaixo estão os Bombeiros Comunitários que já submeteram suas escolhas para o mês de referência <strong className="text-white">{mesRef}</strong>.
            </p>
          </div>

          {Object.keys(intencoesPorBombeiro).length === 0 ? (
            <div className="bg-brand-dark border border-white/10 rounded-2xl p-12 text-center text-slate-300">
              <p className="text-base font-semibold mb-1">Nenhuma intenção salva encontrada para este mês.</p>
              <p className="text-xs text-slate-500">
                Certifique-se de que o ciclo esteja aberto e os links tenham sido enviados aos Bombeiros Comunitários.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Object.entries(intencoesPorBombeiro).map(([bIdStr, item]) => {
                const totalHorasBc = item.lista.reduce((acc, curr) => acc + (curr.total_horas || 0), 0);
                const diasComIntencao = Array.from(new Set(item.lista.map(i => i.dia))).sort();

                return (
                  <div key={bIdStr} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between border-b border-slate-800 pb-3 mb-4">
                        <div>
                          <span className="px-2 py-0.5 bg-emerald-950 text-emerald-400 border border-emerald-800/80 text-[10px] font-bold rounded-md uppercase mb-1 inline-block">
                            ✅ Intenção Registrada
                          </span>
                          <h4 className="font-bold text-white text-base">{item.bombeiro.name}</h4>
                          {item.bombeiro.war_name && (
                            <span className="text-xs text-slate-400">Nome de guerra: {item.bombeiro.war_name}</span>
                          )}
                        </div>

                        <div className="text-right">
                          <span className="text-xs text-slate-400 block">Total Pretendido</span>
                          <strong className="text-emerald-400 text-sm">{totalHorasBc}h ({item.lista.length} opção/ões)</strong>
                        </div>
                      </div>

                      {/* LISTA DE OPÇÕES DE INTERESSE */}
                      <div className="space-y-2">
                        <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-2">
                          Opções de Interesse Selecionadas ({diasComIntencao.length} dia(s)):
                        </span>

                        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                          {item.lista.map((opt, idx) => {
                            const [, mesOpt, diaOpt] = opt.dia.split('-');
                            return (
                              <div key={opt.id || idx} className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 px-3 flex items-center justify-between text-xs">
                                <div className="flex items-center gap-2">
                                  <span className="px-2 py-0.5 bg-red-950/80 border border-red-800/80 text-red-400 font-black rounded">
                                    Dia {diaOpt}/{mesOpt}
                                  </span>
                                  <span className="text-slate-200 font-semibold">
                                    {opt.horario_inicio} às {opt.horario_fim}
                                  </span>
                                </div>
                                <span className="text-slate-400 font-bold bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                                  {opt.total_horas}h
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL INTENÇÕES DETALHADAS DO DIA */}
      {modalIntencoesDia.aberto && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 max-w-lg w-full shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
              <div>
                <h3 className="text-lg font-bold text-white">Intenções Recebidas no Dia</h3>
                <p className="text-xs text-slate-400">Data: <strong className="text-white">{modalIntencoesDia.dia}</strong></p>
              </div>
              <button
                onClick={() => setModalIntencoesDia({ aberto: false, dia: '' })}
                className="text-slate-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
              {!(intencoesPorDia[modalIntencoesDia.dia] && intencoesPorDia[modalIntencoesDia.dia].length > 0) ? (
                <p className="text-xs text-slate-400 text-center py-4">Nenhum bombeiro registrou intenção para este dia.</p>
              ) : (
                intencoesPorDia[modalIntencoesDia.dia].map((intencao, i) => (
                  <div key={intencao.id || i} className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex items-center justify-between">
                    <div>
                      <strong className="text-white text-sm block">{intencao.bombeiro?.name || `ID #${intencao.bombeiro_id}`}</strong>
                      <span className="text-xs text-slate-400">
                        Horário Pretendido: <span className="text-emerald-400 font-semibold">{intencao.horario_inicio} às {intencao.horario_fim}</span>
                      </span>
                    </div>
                    <span className="px-2.5 py-1 bg-slate-900 border border-slate-700 text-slate-300 font-bold rounded-lg text-xs">
                      {intencao.total_horas}h
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="pt-4 border-t border-slate-800 text-right">
              <button
                onClick={() => setModalIntencoesDia({ aberto: false, dia: '' })}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL SUBSTITUIR BOMBEIRO */}
      {modalSubstituir.aberto && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 max-w-md w-full shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-2">Substituir Bombeiro</h3>
            <p className="text-xs text-slate-400 mb-4">Substituindo <strong className="text-white">{modalSubstituir.militarAtualNome}</strong></p>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Novo Bombeiro</label>
                <select
                  value={novoMilitarId}
                  onChange={e => setNovoMilitarId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-white rounded-lg px-3 py-2 text-sm"
                >
                  <option value="">Selecione um substituto...</option>
                  {bcsAtivos.map(bc => (
                    <option key={bc.id} value={bc.id}>{bc.name} ({bc.war_name || 'BC'})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Motivo da Substituição (Obrigatório)</label>
                <textarea
                  value={motivoSubstituicao}
                  onChange={e => setMotivoSubstituicao(e.target.value)}
                  placeholder="Ex: Troca acordada entre as partes / indisponibilidade de última hora..."
                  className="w-full bg-slate-950 border border-slate-700 text-white rounded-lg px-3 py-2 text-xs h-20"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalSubstituir({ aberto: false, selecionadoId: null, militarAtualNome: '' })}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-lg text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmarSubstituicao}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold"
                >
                  Confirmar Substituição
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL ADICIONAR EXCEÇÃO */}
      {modalAdicionar && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 max-w-md w-full shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-4">Adicionar Bombeiro à Escala</h3>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Dia</label>
                <input
                  type="date"
                  value={addDia}
                  onChange={e => setAddDia(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-white rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Bombeiro Comunitário</label>
                <select
                  value={addMilitarId}
                  onChange={e => setAddMilitarId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 text-white rounded-lg px-3 py-2 text-sm"
                >
                  <option value="">Selecione...</option>
                  {bcsAtivos.map(bc => (
                    <option key={bc.id} value={bc.id}>{bc.name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Início</label>
                  <input
                    type="time"
                    value={addInicio}
                    onChange={e => setAddInicio(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 text-white rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Fim</label>
                  <input
                    type="time"
                    value={addFim}
                    onChange={e => setAddFim(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 text-white rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalAdicionar(false)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-lg text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmarAdicao}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold"
                >
                  Adicionar Bombeiro
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CONFIGURAR VAGAS / CAPACIDADE */}
      {modalVagas && (
        <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-cyan-800/50 rounded-2xl p-6 max-w-lg w-full shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <span>⚙️</span> Configurar Vagas Diárias — {mesRef}
                </h3>
                <p className="text-xs text-cyan-400 mt-0.5">Defina o limite de horas disponíveis para alocação do motor.</p>
              </div>
              <button
                onClick={() => setModalVagas(false)}
                className="text-slate-400 hover:text-white p-1 text-base font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-5">
              {/* PADRÃO MENSAL */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4">
                <label className="block text-xs font-bold text-slate-200 mb-1">
                  Horas Padrão por Dia no Mês
                </label>
                <p className="text-[11px] text-slate-400 mb-2">Ex: 36h permite até 3 BCs de 12h, ou 1 de 24h + 1 de 12h.</p>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    step="12"
                    min="12"
                    max="120"
                    value={horasPadraoInput}
                    onChange={e => setHorasPadraoInput(Number(e.target.value))}
                    className="w-32 bg-slate-900 border border-slate-700 text-white rounded-lg px-3 py-2 text-sm font-bold text-center"
                  />
                  <span className="text-xs text-slate-400 font-semibold">horas por dia</span>
                </div>
              </div>

              {/* EXCEÇÕES DIÁRIAS */}
              <div>
                <h4 className="text-xs font-bold text-slate-300 mb-2">Exceções por Dia Específico (Finais de Semana / Feriados)</h4>
                
                <div className="flex items-center gap-2 mb-3">
                  <input
                    type="date"
                    value={diaExcecaoInput}
                    onChange={e => setDiaExcecaoInput(e.target.value)}
                    className="bg-slate-950 border border-slate-700 text-white rounded-lg px-3 py-1.5 text-xs flex-1"
                  />
                  <input
                    type="number"
                    step="12"
                    min="12"
                    max="120"
                    value={horasExcecaoInput}
                    onChange={e => setHorasExcecaoInput(Number(e.target.value))}
                    className="w-20 bg-slate-950 border border-slate-700 text-white rounded-lg px-2 py-1.5 text-xs text-center font-bold"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!diaExcecaoInput) return;
                      setExcecoesVagas(prev => ({ ...prev, [diaExcecaoInput]: horasExcecaoInput }));
                      setDiaExcecaoInput('');
                    }}
                    className="px-3 py-1.5 bg-cyan-700 hover:bg-cyan-600 text-white rounded-lg text-xs font-bold shrink-0"
                  >
                    ➕ Adicionar
                  </button>
                </div>

                <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                  {Object.keys(excecoesVagas).length === 0 ? (
                    <p className="text-xs text-slate-500 italic text-center py-2">Nenhuma exceção cadastrada (todos usam {horasPadraoInput}h).</p>
                  ) : (
                    Object.entries(excecoesVagas).map(([d, h]) => (
                      <div key={d} className="bg-slate-950 border border-slate-800 rounded-lg p-2 flex items-center justify-between text-xs">
                        <span className="text-slate-300 font-mono">📅 Dia {d.split('-').reverse().join('/')}: <strong className="text-cyan-400">{h}h</strong></span>
                        <button
                          onClick={() => {
                            const copy = { ...excecoesVagas };
                            delete copy[d];
                            setExcecoesVagas(copy);
                          }}
                          className="text-slate-500 hover:text-red-400 text-xs px-2"
                        >
                          ✕
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* AÇÕES DA MODAL */}
              <div className="border-t border-slate-800 pt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalVagas(false)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-lg text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      setProcessando(true);
                      await bcEscalaService.salvarConfigVagas(mesRef, horasPadraoInput, excecoesVagas);
                      setModalVagas(false);
                      setMensagemStatus({ tipo: 'sucesso', texto: 'Configuração de vagas diárias salva com sucesso!' });
                      await carregarDados();
                    } catch (err: any) {
                      setMensagemStatus({ tipo: 'erro', texto: err.message || 'Erro ao salvar vagas.' });
                    } finally {
                      setProcessando(false);
                    }
                  }}
                  className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg text-xs font-bold"
                >
                  Salvar Vagas
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL LINKS DE TESTE */}
      {modalLinksTeste.aberto && (
        <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-violet-800/50 rounded-2xl p-6 max-w-2xl w-full shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <span>🧪</span> Links de Teste — {modalLinksTeste.mesRef}
                </h3>
                <p className="text-xs text-violet-400 mt-0.5">Ciclo criado manualmente para teste. Válido por 5 dias a partir de hoje.</p>
              </div>
              <button
                onClick={() => setModalLinksTeste({ aberto: false, links: [], mesRef: '' })}
                className="text-slate-400 hover:text-white p-1 text-base font-bold"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {modalLinksTeste.links.length === 0 ? (
                <p className="text-xs text-slate-400 italic text-center py-6">Nenhum bombeiro comunitário ativo encontrado.</p>
              ) : (
                modalLinksTeste.links.map((item, idx) => (
                  <div key={idx} className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div>
                      <strong className="text-white text-sm block">{item.bombeiro.name}</strong>
                      <span className="text-slate-400 font-mono text-[11px] select-all block truncate max-w-md">{item.link}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {(() => {
                        const phone = item.bombeiro.phone || item.bombeiro.emergency_phone;
                        if (phone) {
                          const numLimpo = phone.replace(/\D/g, '');
                          const numFinal = numLimpo.startsWith('55') ? numLimpo : `55${numLimpo}`;
                          const msg = encodeURIComponent(
                            `Olá, ${item.bombeiro.name}! 🚒\n\nSegue o seu link individual para preenchimento da Intenção de Serviço (Escala BC) referente ao mês ${modalLinksTeste.mesRef}:\n\n🔗 ${item.link}\n\nPor favor, preencha suas disponibilidades.`
                          );
                          const waUrl = `https://api.whatsapp.com/send?phone=${numFinal}&text=${msg}`;
                          return (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1 shadow-sm transition-all"
                              title={`Enviar via WhatsApp para ${phone}`}
                            >
                              💬 WhatsApp
                            </a>
                          );
                        }
                        return null;
                      })()}
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(item.link);
                          setMensagemStatus({ tipo: 'sucesso', texto: `Link copiado para ${item.bombeiro.name}!` });
                        }}
                        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold"
                      >
                        📋 Copiar
                      </button>
                      <a
                        href={item.link}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 bg-violet-700 hover:bg-violet-600 text-white rounded-lg text-xs font-bold"
                      >
                        🔗 Abrir
                      </a>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="border-t border-slate-800 pt-4 mt-4 flex justify-end">
              <button
                onClick={() => setModalLinksTeste({ aberto: false, links: [], mesRef: '' })}
                className="px-5 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL LINK COLETIVO WHATSAPP */}
      {modalLinkColetivo.aberto && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 max-w-xl w-full shadow-2xl relative">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-5">
              <div>
                <span className="px-2.5 py-0.5 bg-emerald-950 border border-emerald-800 text-emerald-400 rounded-full text-xs font-bold uppercase tracking-wider inline-block mb-1">
                  ✓ Ciclo Aberto com Sucesso
                </span>
                <h3 className="text-xl font-bold text-white flex items-center gap-2">
                  <span>💬</span> Link Coletivo para WhatsApp
                </h3>
                <p className="text-xs text-slate-400">
                  Mês de Referência: <strong className="text-red-400">{modalLinkColetivo.mesRef}</strong> | Prazo: <strong className="text-amber-400">{modalLinkColetivo.prazoDias === 1 ? '1 Dia (24h)' : '5 Dias'}</strong>
                </p>
              </div>
              <button
                onClick={() => setModalLinkColetivo({ aberto: false, link: '', mesRef: '', prazoDias: 5 })}
                className="text-slate-400 hover:text-white p-1 text-base font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-4 text-xs">
                <span className="text-slate-400 block mb-1 font-semibold">Link Direto para os BCs:</span>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={modalLinkColetivo.link}
                    className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono text-xs select-all focus:outline-none"
                  />
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(modalLinkColetivo.link);
                      setMensagemStatus({ tipo: 'sucesso', texto: 'Link copiado para a área de transferência!' });
                    }}
                    className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-bold border border-slate-700 transition"
                  >
                    📋 Copiar
                  </button>
                </div>
              </div>

              <div className="bg-emerald-950/30 border border-emerald-800/60 rounded-xl p-4 text-xs text-slate-300 space-y-2">
                <strong className="text-emerald-400 block text-sm flex items-center gap-1.5">
                  <span>📲</span> Como funciona para os Bombeiros:
                </strong>
                <p>1. Você cola este link único no grupo de WhatsApp dos BCs.</p>
                <p>2. Ao abrir o link, o BC seleciona o seu nome na lista e digita o seu CPF para confirmar a identidade.</p>
                <p>3. Ele preenche seus dias/turnos (12h ou 24h) e salva. Pronto! Zero custos com robôs ou APIs pagas.</p>
              </div>

              <div className="pt-2 flex flex-col sm:flex-row gap-3 justify-end">
                <button
                  onClick={handleCopiarLinkColetivo}
                  className="w-full sm:w-auto px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-950/40"
                >
                  <span>📋</span> Copiar Mensagem Completa com Link
                </button>
                <button
                  onClick={() => setModalLinkColetivo({ aberto: false, link: '', mesRef: '', prazoDias: 5 })}
                  className="w-full sm:w-auto px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL LINKS DAS INTENÇÕES */}
      {modalLinks.aberto && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 max-w-2xl w-full shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <span>🔗</span> Links das Intenções de Serviço (BCs)
                </h3>
                <p className="text-xs text-slate-400">
                  Mês: <span className="text-red-400 font-semibold">{mesRef}</span>
                </p>
              </div>
              <button
                onClick={() => setModalLinks({ aberto: false, links: [] })}
                className="text-slate-400 hover:text-white p-1 text-base font-bold"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {modalLinks.links.length === 0 ? (
                <p className="text-xs text-slate-400 italic text-center py-6">Nenhum bombeiro comunitário ativo encontrado para este ciclo.</p>
              ) : (
                modalLinks.links.map((item, idx) => (
                  <div key={idx} className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <strong className="text-white text-sm">{item.bombeiro.name}</strong>
                        {item.whatsappEnviado === true && (
                          <span className="px-1.5 py-0.5 bg-emerald-950 border border-emerald-800/80 text-emerald-400 text-[10px] font-bold rounded">✅ WA Enviado</span>
                        )}
                        {item.whatsappEnviado !== true && !item.bombeiro.phone && !item.bombeiro.emergency_phone && (
                          <span className="px-1.5 py-0.5 bg-rose-950/80 border border-rose-800/80 text-rose-300 text-[10px] font-bold rounded">📵 Sem Fone</span>
                        )}
                        {item.whatsappEnviado !== true && (item.bombeiro.phone || item.bombeiro.emergency_phone) && (
                          <span className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-medium rounded">
                            📲 Pronto p/ enviar ({item.bombeiro.phone || item.bombeiro.emergency_phone})
                          </span>
                        )}
                      </div>
                      <span className="text-slate-400 font-mono text-[11px] select-all block truncate max-w-md">{item.link}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {(() => {
                        const phone = item.bombeiro.phone || item.bombeiro.emergency_phone;
                        if (phone) {
                          const numLimpo = phone.replace(/\D/g, '');
                          const numFinal = numLimpo.startsWith('55') ? numLimpo : `55${numLimpo}`;
                          const msg = encodeURIComponent(
                            `Olá, ${item.bombeiro.name}! 🚒\n\nSegue o seu link individual para preenchimento da Intenção de Serviço (Escala BC) para o mês ${mesRef}:\n\n🔗 ${item.link}\n\nPor favor, preencha suas disponibilidades.`
                          );
                          const waUrl = `https://api.whatsapp.com/send?phone=${numFinal}&text=${msg}`;
                          return (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1 shadow-sm transition-all"
                              title={`Enviar via WhatsApp para ${phone}`}
                            >
                              💬 WhatsApp
                            </a>
                          );
                        }
                        return null;
                      })()}
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(item.link);
                          setMensagemStatus({ tipo: 'sucesso', texto: `Link copiado para ${item.bombeiro.name}!` });
                        }}
                        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold"
                      >
                        📋 Copiar Link
                      </button>
                      <a
                        href={item.link}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white rounded-lg text-xs font-bold"
                      >
                        🔗 Simular
                      </a>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="border-t border-slate-800 pt-4 mt-4 flex justify-end">
              <button
                onClick={() => setModalLinks({ aberto: false, links: [] })}
                className="px-5 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
