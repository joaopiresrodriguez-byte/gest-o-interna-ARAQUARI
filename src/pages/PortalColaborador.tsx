import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../services/supabase';
import { capturePublicToken } from '../utils/publicToken';

interface PortalData {
  person: {
    id: number;
    name: string;
    war_name?: string;
    graduation?: string;
    role?: string;
    type?: string;
    cnh_expiry_date?: string;
    cve_expiry_date?: string;
  };
  tenant_settings: {
    unit_name?: string;
    station_name?: string;
    logo_url?: string;
    primary_color?: string;
  };
  escalas: Array<{ id: string; data: string; equipe?: string; shift_type?: string }>;
  missoes: Array<{ id: string; title: string; description?: string; mission_date: string; priority?: string }>;
}

const PortalColaborador: React.FC = () => {
  const [searchParams] = useSearchParams();
  const [token, setToken] = useState(() => capturePublicToken(searchParams.get('token'), 'sigora_portal_token'));
  const [linkColado, setLinkColado] = useState('');

  // O militar pode colar aqui o link completo ou só o código que recebeu do B1.
  const extrairToken = (texto: string): string => {
    const t = texto.trim();
    if (!t) return '';
    try {
      const u = new URL(t);
      return u.searchParams.get('token') || '';
    } catch {
      const m = t.match(/[?&]token=([^&\s]+)/);
      if (m) {
        try { return decodeURIComponent(m[1]); } catch { return m[1]; }
      }
      return t.split(/\s+/)[0];
    }
  };

  const aplicarLinkColado = () => {
    const novoToken = extrairToken(linkColado);
    if (!novoToken) return;
    try { sessionStorage.setItem('sigora_portal_token', novoToken); } catch { /* sessão indisponível */ }
    setError(null);
    setData(null);
    setLoading(true);
    setToken(novoToken);
  };
  const [data, setData] = useState<PortalData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      if (!token) {
        setError('Link inválido: token não fornecido.');
        setLoading(false);
        return;
      }
      try {
        const { data: res, error: rpcErr } = await supabase.rpc('get_colaborador_portal_by_token', {
          p_token: token,
        });
        if (rpcErr) throw rpcErr;
        if (res?.error) {
          setError(res.error);
        } else {
          setData(res as PortalData);
        }
      } catch (err: any) {
        setError(err.message || 'Erro ao carregar portal.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-white">
        <span className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-8 max-w-md w-full text-center space-y-3">
          <span className="material-symbols-outlined text-4xl text-red-600">link_off</span>
          <h1 className="text-lg font-black text-stone-900">Link de Acesso Indisponível</h1>
          <p className="text-sm text-stone-600">{error || 'Solicite um novo link ao gestor.'}</p>
          {!token && (
            <div className="pt-2 space-y-2">
              <p className="text-xs text-stone-500">
                Já recebeu seu link pessoal do B1 (por WhatsApp ou outro canal)? Cole o link completo ou só o código abaixo. Ele vale por 90 dias e fica salvo neste navegador.
              </p>
              <input
                type="text"
                value={linkColado}
                onChange={(e) => setLinkColado(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') aplicarLinkColado(); }}
                placeholder="Cole seu link do Meu Plantão aqui"
                className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-sm text-stone-900 outline-none focus:border-[#C59B38]"
              />
              <button
                type="button"
                onClick={aplicarLinkColado}
                disabled={!linkColado.trim()}
                className="w-full px-4 py-2.5 rounded-xl bg-[#131B4D] text-white text-sm font-bold disabled:opacity-40"
              >
                Abrir meu plantão
              </button>
              <a href="/escala-publica" className="block text-xs font-bold text-stone-500 underline">
                Ver a escala pública completa
              </a>
            </div>
          )}
        </div>
      </div>
    );
  }

  const brandColor = data.tenant_settings?.primary_color || '#131B4D';
  const formatDate = (iso?: string) => (iso ? iso.split('T')[0].split('-').reverse().join('/') : '—');

  return (
    <div className="min-h-screen bg-slate-50 font-display pb-12">
      {/* Header do Portal com Cor da Organização */}
      <header className="text-white px-4 py-6 shadow-md" style={{ backgroundColor: brandColor }}>
        <div className="max-w-3xl mx-auto flex items-center gap-4">
          {data.tenant_settings?.logo_url && (
            <img
              src={data.tenant_settings.logo_url}
              alt="Logo"
              className="w-14 h-14 rounded-2xl object-cover bg-white/95 p-1 shadow-sm shrink-0"
            />
          )}
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest opacity-85">
              {data.tenant_settings?.unit_name} • {data.tenant_settings?.station_name}
            </p>
            <h1 className="text-xl sm:text-2xl font-black">
              {data.person.graduation} {data.person.war_name || data.person.name}
            </h1>
            <p className="text-xs opacity-90">{data.person.role || 'Portal Individual de Prontidão'}</p>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 mt-6 space-y-6">
        {/* Documentos */}
        <section className="bg-white rounded-2xl border border-black/[0.06] p-5 shadow-xs">
          <h2 className="text-xs font-black uppercase text-stone-500 mb-3">Situação Documental</h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
              <span className="text-[10px] font-bold text-stone-400 uppercase block">Validade CNH</span>
              <span className="text-sm font-black text-stone-900">{formatDate(data.person.cnh_expiry_date)}</span>
            </div>
            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
              <span className="text-[10px] font-bold text-stone-400 uppercase block">Validade CVE</span>
              <span className="text-sm font-black text-stone-900">{formatDate(data.person.cve_expiry_date)}</span>
            </div>
          </div>
        </section>

        {/* Próximos Plantões */}
        <section className="bg-white rounded-2xl border border-black/[0.06] p-5 shadow-xs space-y-3">
          <h2 className="text-sm font-black text-stone-900 flex items-center gap-2">
            <span className="material-symbols-outlined text-lg" style={{ color: brandColor }}>calendar_month</span>
            Meus Plantões / Escala ({data.escalas.length})
          </h2>
          {data.escalas.length === 0 ? (
            <p className="text-xs text-stone-500 italic">Nenhum plantão encontrado nos próximos dias.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {data.escalas.map((esc) => (
                <div key={esc.id} className="p-3 rounded-xl border border-stone-200 bg-stone-50 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-black text-stone-900">{formatDate(esc.data)}</p>
                    <p className="text-[11px] font-bold text-stone-500">{esc.equipe || 'Serviço'} • {esc.shift_type || '24h'}</p>
                  </div>
                  <span className="px-2 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[10px] font-black">Escalado</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Missões em Aberto */}
        <section className="bg-white rounded-2xl border border-black/[0.06] p-5 shadow-xs space-y-3">
          <h2 className="text-sm font-black text-stone-900 flex items-center gap-2">
            <span className="material-symbols-outlined text-lg" style={{ color: brandColor }}>assignment</span>
            Missões Programadas da Unidade ({data.missoes.length})
          </h2>
          {data.missoes.length === 0 ? (
            <p className="text-xs text-stone-500 italic">Sem missões abertas a partir de hoje.</p>
          ) : (
            <div className="space-y-2">
              {data.missoes.map((m) => (
                <div key={m.id} className="p-3 rounded-xl border border-stone-200 bg-white">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-stone-900">{m.title}</span>
                    <span className="text-[10px] font-bold text-stone-500">{formatDate(m.mission_date)}</span>
                  </div>
                  {m.description && <p className="text-xs text-stone-600 mt-1">{m.description}</p>}
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

export default PortalColaborador;
