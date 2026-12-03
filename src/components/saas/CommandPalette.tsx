import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

interface CommandItem {
  id: string;
  label: string;
  category: string;
  icon: string;
  path: string;
  keywords?: string;
}

export const CommandPalette: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const { profile, user } = useAuth();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(prev => !prev);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const items: CommandItem[] = useMemo(() => {
    const base: CommandItem[] = [
      { id: 'avisos', label: 'Mural de Avisos e Dashboard', category: 'Navegação', icon: 'notifications', path: '/avisos', keywords: 'inicio home dashboard' },
      { id: 'operacional', label: 'Operacional e Missões do Dia', category: 'Navegação', icon: 'assignment', path: '/operacional', keywords: 'conferencia viatura missao' },
      { id: 'b1', label: 'B1 — Pessoal, Efetivo e Escalas', category: 'Módulos', icon: 'groups', path: '/pessoal', keywords: 'escala guarnicao ferias efetivo' },
      { id: 'b3', label: 'B3 — Instrução e Treinamento', category: 'Módulos', icon: 'menu_book', path: '/instrucao', keywords: 'cursos aulas' },
      { id: 'b4', label: 'B4 — Logística e Patrimônio', category: 'Módulos', icon: 'local_shipping', path: '/patrimonio', keywords: 'frota estoque compras' },
      { id: 'b5', label: 'B5 — Relações Públicas', category: 'Módulos', icon: 'campaign', path: '/social', keywords: 'release imprensa' },
      { id: 'ssci', label: 'SSCI — Parecer e Normas com IA', category: 'Módulos', icon: 'gavel', path: '/ssci', keywords: 'ia pdf chat' },
      { id: 'usuarios', label: 'Gestão de Acessos e Marca', category: 'Configurações', icon: 'admin_panel_settings', path: '/usuarios', keywords: 'logo cores convite whatsapp' },
      { id: 'assinatura', label: 'Assinatura, Plano e Faturamento', category: 'Configurações', icon: 'workspace_premium', path: '/assinatura', keywords: 'upgrade stripe plano' },
    ];
    if (profile?.is_super_admin) {
      base.push({ id: 'super-admin', label: 'Super Admin (SaaS Console)', category: 'Administração', icon: 'monitoring', path: '/super-admin', keywords: 'mrr tenants' });
    }
    return base;
  }, [profile?.is_super_admin]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      item =>
        item.label.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.keywords || '').toLowerCase().includes(q)
    );
  }, [items, query]);

  if (!user || !open) return null;

  return (
    <div
      className="fixed inset-0 z-[250] bg-black/50 backdrop-blur-xs flex items-start justify-center pt-[12vh] p-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-stone-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-stone-100">
          <span className="material-symbols-outlined text-stone-400">search</span>
          <input
            autoFocus
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Buscar módulo, escala, patrimônio, assinatura... (ESC para fechar)"
            className="flex-1 text-sm text-stone-800 placeholder:text-stone-400 outline-none bg-transparent"
          />
          <kbd className="px-2 py-0.5 text-[10px] font-bold text-stone-400 bg-stone-100 rounded border border-stone-200">ESC</kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-stone-400">Nenhum resultado encontrado.</div>
          ) : (
            filtered.map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  navigate(item.path);
                  setOpen(false);
                  setQuery('');
                }}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-stone-100 transition-colors text-left group"
              >
                <div className="flex items-center gap-3">
                  <span className="material-symbols-outlined text-stone-500 group-hover:text-primary text-[20px]">{item.icon}</span>
                  <div>
                    <p className="text-sm font-bold text-stone-800">{item.label}</p>
                    <p className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold">{item.category}</p>
                  </div>
                </div>
                <span className="material-symbols-outlined text-stone-300 group-hover:text-primary text-[16px]">arrow_forward</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
