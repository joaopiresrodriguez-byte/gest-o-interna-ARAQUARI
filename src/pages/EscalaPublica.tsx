import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../services/supabase';
import { Escala, Personnel, Vacation, BcSelecionado } from '../services/types';
import ScaleCalendar from '../components/b1/ScaleCalendar';
import { ScaleReportingService } from '../services/scaleReportingService';
import { aggregateEscalasByDate } from '../utils/escalaProjection';
import { toast } from 'sonner';

export const EscalaPublica: React.FC = () => {
  const [searchParams] = useSearchParams();
  const mesParam = searchParams.get('mes') || '';
  const orgParam = searchParams.get('org') || '';

  const [month, setMonth] = useState<string>(() => {
    if (mesParam) return mesParam;
    const agora = new Date();
    const a = agora.getFullYear();
    const m = agora.getMonth() + 1;
    return `${a}-${String(m).padStart(2, '0')}`;
  });

  const [loading, setLoading] = useState<boolean>(true);
  const [escalas, setEscalas] = useState<Escala[]>([]);
  const [personnelList, setPersonnelList] = useState<Personnel[]>([]);
  const [vacations, setVacations] = useState<Vacation[]>([]);
  const [bcSelecionados, setBcSelecionados] = useState<BcSelecionado[]>([]);
  const [orgBranding, setOrgBranding] = useState<{ unit_name?: string; station_name?: string; primary_color?: string }>({});
  const [erroEscala, setErroEscala] = useState<string | null>(null);

  const carregarDados = async () => {
    try {
      setLoading(true);
      setErroEscala(null);

      const { data: rpcData, error: rpcErr } = await supabase.rpc('get_public_escala_data', {
        p_org_slug: orgParam || null,
        p_mes: month,
      });

      if (!rpcErr && rpcData) {
        setEscalas(aggregateEscalasByDate((rpcData.escalas as Escala[]) || []));
        setPersonnelList((rpcData.personnel as Personnel[]) || []);
        setVacations((rpcData.vacations as Vacation[]) || []);
        setBcSelecionados((rpcData.bc_selecionados as BcSelecionado[]) || []);
        setOrgBranding(rpcData.tenant_settings || {});
        setLoading(false);
        return;
      }

      setErroEscala('Não foi possível carregar a escala pública no momento.');
    } catch (err) {
      console.error('Erro ao carregar escala pública:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    carregarDados();
  }, [month, orgParam]);

  // Formatação do mês
  const [ano, mes] = month.split('-');
  const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const mesExtenso = `${meses[parseInt(mes, 10) - 1] || mes} de ${ano}`;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans p-2 sm:p-6 md:p-8 selection:bg-red-500 selection:text-white">
      <div className="max-w-7xl mx-auto space-y-4 sm:space-y-6">

        {/* CABEÇALHO */}
        <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-slate-950 border border-slate-800 rounded-2xl p-4 sm:p-6 shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-red-600/10 rounded-full blur-3xl pointer-events-none"></div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-red-950/80 border border-red-800/60 rounded-full text-red-400 text-[11px] sm:text-xs font-bold uppercase tracking-wider mb-2">
                <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></span>
                {orgBranding?.unit_name ? `${orgBranding.unit_name}${orgBranding.station_name ? ` — ${orgBranding.station_name}` : ''}` : 'CBMSC Araquari — 3º/1ª/7ºBBM'}
              </div>
              <h1 className="text-xl sm:text-3xl font-black text-white">Escala Operacional Publicada</h1>
              <p className="text-slate-400 text-xs sm:text-sm mt-1">
                Visualização oficial de serviço — Mês de <strong className="text-red-400">{mesExtenso}</strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                            onClick={() => { void ScaleReportingService.generateMonthlyScalePDF(month, escalas, personnelList, vacations).catch(() => toast.error('Falha ao gerar o PDF. Tente novamente.')); }}
                className="w-full sm:w-auto px-4 py-2.5 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-lg shadow-red-950/50"
              >
                <span>📄</span> Baixar PDF Oficial
              </button>
            </div>
          </div>
        </div>

        {/* ACESSO RÁPIDO: Meu Plantão / Banco de Chamadas */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
          <a
            href="/meu-plantao"
            className="bg-slate-900 border border-slate-800 hover:border-[#C59B38]/60 rounded-2xl p-4 sm:p-5 shadow-xl transition group block"
          >
            <div className="text-2xl mb-1">📅</div>
            <h2 className="font-black text-white text-base sm:text-lg group-hover:text-[#C59B38] transition">Meu Plantão</h2>
            <p className="text-slate-400 text-xs sm:text-sm mt-1">
              Veja só os seus plantões e documentos. Abra com o <strong className="text-slate-200">link pessoal</strong> que o B1 enviou para você — se abrir sem link, lá dá para colar.
            </p>
          </a>
          <a
            href={`/bc-intencao?mes=${month}`}
            className="bg-slate-900 border border-slate-800 hover:border-[#C59B38]/60 rounded-2xl p-4 sm:p-5 shadow-xl transition group block"
          >
            <div className="text-2xl mb-1">🛡️</div>
            <h2 className="font-black text-white text-base sm:text-lg group-hover:text-[#C59B38] transition">Sou BC — Banco de Chamadas</h2>
            <p className="text-slate-400 text-xs sm:text-sm mt-1">
              Informe suas disponibilidades de {mesExtenso}: escolha seu nome e confirme com o CPF (completo ou os 4 últimos dígitos). Não precisa de link.
            </p>
          </a>
        </div>

        {/* CALENDÁRIO OFICIAL B1 */}
        {loading ? (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center shadow-xl">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-[#C59B38] mx-auto mb-3"></div>
            <p className="text-xs font-semibold text-slate-400">Carregando calendário da escala...</p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden shadow-2xl text-slate-900">
            {escalas.length === 0 && !erroEscala && (
              <div className="p-4 bg-amber-50 border-b border-amber-200 text-amber-900 text-xs font-semibold text-center">
                A escala de {mesExtenso} ainda não foi publicada. Consulte o B1 ou selecione outro mês.
              </div>
            )}
            <ScaleCalendar
              month={month}
              escalas={escalas}
              personnelList={personnelList}
              vacations={vacations}
              bcSelecionados={bcSelecionados}
              onMonthChange={setMonth}
            />
          </div>
        )}

        {erroEscala && (
          <div className="bg-red-950/60 border border-red-800 rounded-2xl p-4 text-center text-sm text-red-200">
            {erroEscala}
          </div>
        )}

        {/* RODAPÉ */}
        <div className="text-center text-xs text-slate-500 pt-3 pb-8">
          Corpo de Bombeiros Militar de Santa Catarina — Araquari • Atualizado em tempo real pelo sistema interno.
        </div>

      </div>
    </div>
  );
};
