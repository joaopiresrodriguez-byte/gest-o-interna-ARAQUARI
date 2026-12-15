import React, { useMemo, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { NAVIGATION_MODULES, MainModuleItem, SubModuleItem } from '../../config/navigation';
import { useAuth } from '../../context/AuthContext';
import { DEFAULT_TENANT_CONTEXT } from '../../config/tenant';
import NotificationBell from '../NotificationBell';
import { SigoraLogo } from '../SigoraLogo';

interface HybridSidebarProps {
  sidebarAberta: boolean;
  fecharSidebar: () => void;
  onOpenChangePassword: () => void;
  userName: string;
}

export const HybridSidebar: React.FC<HybridSidebarProps> = ({
  sidebarAberta,
  fecharSidebar,
  onOpenChangePassword,
  userName,
}) => {
  const { profile, organization, tenantSettings, daysLeftInTrial, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedModuleId, setSelectedModuleId] = useState<string>('operacao');
  const [mobileOpenModuleId, setMobileOpenModuleId] = useState<string | null>('operacao');

  const visibleModules = useMemo(() => {
    return NAVIGATION_MODULES.filter((mod) => {
      if (!mod.permissionKey) return true;
      return Boolean(profile?.[mod.permissionKey]);
    });
  }, [profile]);

  // Determinar módulo ativo pela URL atual
  const activeModuleFromRoute = useMemo(() => {
    const currentFull = `${location.pathname}${location.search}`;
    const found = visibleModules.find((mod) =>
      mod.submodules.some((sub) => currentFull.startsWith(sub.route.split('?')[0]))
    );
    return found?.id || visibleModules[0]?.id || 'operacao';
  }, [location.pathname, location.search, visibleModules]);

  const activeModule: MainModuleItem | undefined =
    visibleModules.find((m) => m.id === selectedModuleId) ||
    visibleModules.find((m) => m.id === activeModuleFromRoute) ||
    visibleModules[0];

  // Busca rápida em todos os submódulos visíveis
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ moduleTitle: string; sub: SubModuleItem }> = [];
    visibleModules.forEach((mod) => {
      mod.submodules.forEach((sub) => {
        if (sub.title.toLowerCase().includes(q) || mod.title.toLowerCase().includes(q)) {
          results.push({ moduleTitle: mod.shortTitle, sub });
        }
      });
    });
    return results;
  }, [searchQuery, visibleModules]);

  const isSubActive = (route: string) => {
    const [path, query] = route.split('?');
    if (location.pathname !== path) return false;
    if (!query) return true;
    return location.search.includes(query);
  };

  const logoUrl =
    tenantSettings?.logo_url ||
    'https://lh3.googleusercontent.com/aida-public/AB6AXuBhhkhZqDlWCkshTqvj49ObzKfPKSTNrk8jLEZpSAaoyFHhzejl3L6l_g1NZkZ1gen8Ccn-QS-xmIystBvz0nu1WNiaYjR6bzF-KWFnnv8i2Urv0at8T9f6Hg63iDrqbXlk8h3V7o8n_Vmv3XOVphoOEnBGSIDkK--xG2SN7JQLLCSPmxhXDvnN0uylpKXjNigsF67qeaR9VnBDdq5rdbRO6xnEAV-CFm-cpQjJrc9-a2p3GCLfDptK5_wDNtMtVoHgBNvUPuycbYU';

  return (
    <>
      {/* ── DESKTOP: Navigation Rail (64px) + Painel Secundário Recolhível ── */}
      <aside className="hidden md:flex h-full flex-shrink-0 z-40 shadow-2xl" aria-label="Navegação principal">
        {/* Coluna 1: Navigation Rail fixa (degradê mais claro da paleta) */}
        <div
          className="w-16 border-r border-white/15 flex flex-col items-center py-4 justify-between"
          style={{
            background: 'linear-gradient(180deg, color-mix(in srgb, var(--brand-primary) 26%, #23202b) 0%, color-mix(in srgb, var(--brand-primary) 14%, #17151c) 100%)',
          }}
        >
          <div className="flex flex-col items-center gap-3 w-full">
            <button
              type="button"
              onClick={() => navigate('/avisos')}
              title={tenantSettings?.station_name || tenantSettings?.unit_name || 'Início'}
              className="size-10 rounded-2xl bg-cover bg-center border border-white/20 shadow-sm hover:scale-105 transition-transform"
              style={{ backgroundImage: `url("${logoUrl}")` }}
            />

            <div className="w-8 h-px bg-white/10 my-1" />

            {visibleModules.map((mod) => {
              const isSelected = activeModule?.id === mod.id && !panelCollapsed;
              const isRouteActive = activeModuleFromRoute === mod.id;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => {
                    if (selectedModuleId === mod.id && !panelCollapsed) {
                      setPanelCollapsed(true);
                    } else {
                      setSelectedModuleId(mod.id);
                      setPanelCollapsed(false);
                    }
                  }}
                  title={mod.title}
                  className={`relative group size-11 rounded-xl flex items-center justify-center transition-all ${
                    isSelected || isRouteActive
                      ? 'bg-primary text-on-primary shadow-lg'
                      : 'text-stone-400 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <span className="material-symbols-outlined text-[22px]">{mod.icon}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col items-center gap-2">
            <NotificationBell />
            <button
              type="button"
              onClick={() => setPanelCollapsed((prev) => !prev)}
              title={panelCollapsed ? 'Expandir painel lateral' : 'Recolher painel lateral'}
              className="size-10 rounded-xl text-stone-400 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]">
                {panelCollapsed ? 'chevron_right' : 'chevron_left'}
              </span>
            </button>
          </div>
        </div>

        {/* Coluna 2: Painel Secundário Recolhível (degradê mais escuro) */}
        {!panelCollapsed && (
          <div
            className="w-60 text-stone-100 border-r border-white/10 flex flex-col h-full"
            style={{
              background: 'linear-gradient(180deg, #15141a 0%, #0b0a0e 100%)',
            }}
          >
            {/* Cabeçalho da Organização */}
            <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <SigoraLogo size={20} className="shrink-0" />
                  <span className="text-white text-xs font-black uppercase tracking-wider truncate">SIGORA</span>
                  <span className="text-micro font-black uppercase px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                    {organization?.plan_tier || DEFAULT_TENANT_CONTEXT.planTier}
                  </span>
                </div>
                <p className="text-[#E5B84B] text-micro font-bold uppercase truncate mt-0.5">
                  {tenantSettings?.station_name || tenantSettings?.unit_name || 'Unidade'}
                </p>
              </div>
            </div>

            {/* Busca Rápida Integrada */}
            <div className="p-3 border-b border-white/10">
              <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10 focus-within:border-primary/60">
                <span className="material-symbols-outlined text-stone-400 text-[16px]">search</span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar submódulo..."
                  className="w-full bg-transparent text-xs text-white placeholder:text-stone-500 outline-none"
                />
                {searchQuery && (
                  <button type="button" onClick={() => setSearchQuery('')} className="text-stone-400 hover:text-white text-xs">
                    ×
                  </button>
                )}
              </div>
            </div>

            {/* Lista de Submódulos ou Resultados da Busca */}
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {searchQuery.trim() ? (
                <>
                  <p className="text-[10px] font-black uppercase tracking-wider text-stone-500 px-2 pb-1">
                    Resultados ({searchResults.length})
                  </p>
                  {searchResults.length === 0 ? (
                    <p className="text-xs text-stone-500 px-2 py-4">Nenhum submódulo encontrado.</p>
                  ) : (
                    searchResults.map(({ moduleTitle, sub }) => (
                      <NavLink
                        key={sub.id}
                        to={sub.route}
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                          isSubActive(sub.route)
                            ? 'bg-primary text-on-primary shadow-md'
                            : 'text-stone-300 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[17px]">{sub.icon}</span>
                        <div className="min-w-0">
                          <p className="truncate">{sub.title}</p>
                          <p className="text-micro opacity-75 truncate">{moduleTitle}</p>
                        </div>
                      </NavLink>
                    ))
                  )}
                </>
              ) : (
                <>
                  <p className="text-[10px] font-black uppercase tracking-wider text-stone-400 px-2 pb-1.5">
                    {activeModule?.title}
                  </p>
                  {activeModule?.submodules.map((sub) => (
                    <NavLink
                      key={sub.id}
                      to={sub.route}
                      className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold transition-all ${
                        isSubActive(sub.route)
                          ? 'bg-primary text-on-primary shadow-md'
                          : 'text-stone-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[18px]">{sub.icon}</span>
                      <span className="truncate">{sub.title}</span>
                    </NavLink>
                  ))}

                  {/* Links Administrativos */}
                  {(profile?.is_manager || profile?.is_super_admin) && (
                    <div className="pt-4 mt-4 border-t border-white/10 space-y-1">
                      <p className="text-[10px] font-black uppercase tracking-wider text-stone-500 px-2 pb-1">
                        Administração
                      </p>
                      {profile?.is_super_admin && (
                        <NavLink
                          to="/super-admin"
                          className={({ isActive }) =>
                            `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                              isActive ? 'bg-primary text-on-primary' : 'text-stone-300 hover:bg-white/10'
                            }`
                          }
                        >
                          <span className="material-symbols-outlined text-[18px]">monitoring</span>
                          <span>Super Admin</span>
                        </NavLink>
                      )}
                      {profile?.is_manager && (
                        <NavLink
                          to="/gestao"
                          className={({ isActive }) =>
                            `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                              isActive ? 'bg-primary text-on-primary' : 'text-stone-300 hover:bg-white/10'
                            }`
                          }
                        >
                          <span className="material-symbols-outlined text-[18px]">admin_panel_settings</span>
                          <span>Gestão de Acessos</span>
                        </NavLink>
                      )}
                      {profile?.is_manager && organization?.subscription_status !== 'lifetime' && (
                        <NavLink
                          to="/assinatura"
                          className={({ isActive }) =>
                            `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                              isActive ? 'bg-primary text-on-primary' : 'text-stone-300 hover:bg-white/10'
                            }`
                          }
                        >
                          <span className="material-symbols-outlined text-[18px]">workspace_premium</span>
                          <span>Assinatura & Plano</span>
                        </NavLink>
                      )}
                    </div>
                  )}
                </>
              )}
            </nav>

            {daysLeftInTrial !== null && (
              <NavLink
                to="/assinatura"
                className="mx-3 mb-2 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-200 hover:bg-amber-500/25 transition-all flex items-center justify-between text-[11px] font-bold"
              >
                <span>Trial Pro • {daysLeftInTrial}d</span>
                <span className="underline text-[10px]">Assinar</span>
              </NavLink>
            )}

            <div className="p-2.5 border-t border-white/10 flex flex-col gap-1">
              <button
                type="button"
                onClick={onOpenChangePassword}
                className="w-full flex items-center gap-2.5 text-stone-400 hover:text-white px-3 py-1.5 rounded-xl hover:bg-white/5 text-xs font-bold"
              >
                <span className="material-symbols-outlined text-[16px]">lock</span>
                <span>Alterar Senha</span>
              </button>
              <button
                type="button"
                onClick={signOut}
                className="w-full flex items-center gap-2.5 text-stone-400 hover:text-red-400 px-3 py-1.5 rounded-xl hover:bg-red-500/10 text-xs font-bold"
              >
                <span className="material-symbols-outlined text-[16px]">logout</span>
                <span className="truncate">Sair ({userName})</span>
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* ── MOBILE (< 768px): Drawer Deslizante com Acordeão Exclusivo ── */}
      <aside
        className={`md:hidden fixed inset-y-0 left-0 z-50 w-72 bg-[#141418] text-stone-100 border-r border-white/10 flex flex-col h-full shadow-2xl transition-transform duration-300 ease-out ${
          sidebarAberta ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Menu mobile"
      >
        <div className="p-4 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-10 rounded-2xl bg-cover bg-center border border-white/20" style={{ backgroundImage: `url("${logoUrl}")` }} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <SigoraLogo size={16} className="shrink-0" />
                <p className="text-white text-xs font-black uppercase tracking-wider truncate">SIGORA</p>
              </div>
              <p className="text-[#E5B84B] text-micro font-bold uppercase truncate">
                {tenantSettings?.station_name || tenantSettings?.unit_name || 'Unidade'}
              </p>
            </div>
          </div>
          <button type="button" onClick={fecharSidebar} className="p-1.5 text-stone-400 hover:text-white rounded-lg hover:bg-white/10">
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Busca Rápida Mobile */}
        <div className="p-3 border-b border-white/10">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 border border-white/10">
            <span className="material-symbols-outlined text-stone-400 text-[16px]">search</span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar submódulo..."
              className="w-full bg-transparent text-xs text-white placeholder:text-stone-500 outline-none"
            />
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {searchQuery.trim() ? (
            searchResults.map(({ moduleTitle, sub }) => (
              <NavLink
                key={sub.id}
                to={sub.route}
                onClick={fecharSidebar}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-stone-200 hover:bg-white/10"
              >
                <span className="material-symbols-outlined text-[18px]">{sub.icon}</span>
                <div className="min-w-0">
                  <p className="truncate">{sub.title}</p>
                  <p className="text-micro text-stone-400 truncate">{moduleTitle}</p>
                </div>
              </NavLink>
            ))
          ) : (
            visibleModules.map((mod) => {
              const isOpen = mobileOpenModuleId === mod.id;
              return (
                <div key={mod.id} className="rounded-xl bg-white/[0.03] border border-white/5 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setMobileOpenModuleId(isOpen ? null : mod.id)}
                    className="w-full flex items-center justify-between px-3 py-2.5 text-xs font-black text-white"
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="material-symbols-outlined text-[18px] text-[#E5B84B]">{mod.icon}</span>
                      {mod.title}
                    </span>
                    <span className="material-symbols-outlined text-[18px] text-stone-400">
                      {isOpen ? 'expand_less' : 'expand_more'}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="px-2 pb-2 space-y-1">
                      {mod.submodules.map((sub) => (
                        <NavLink
                          key={sub.id}
                          to={sub.route}
                          onClick={fecharSidebar}
                          className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold ${
                            isSubActive(sub.route) ? 'bg-primary text-on-primary' : 'text-stone-300 hover:bg-white/10'
                          }`}
                        >
                          <span className="material-symbols-outlined text-[16px]">{sub.icon}</span>
                          <span className="truncate">{sub.title}</span>
                        </NavLink>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </nav>

        <div className="p-3 border-t border-white/10 flex flex-col gap-1">
          <button type="button" onClick={onOpenChangePassword} className="w-full flex items-center gap-2.5 text-stone-300 px-3 py-2 rounded-xl hover:bg-white/5 text-xs font-bold">
            <span className="material-symbols-outlined text-[18px]">lock</span>
            <span>Alterar Senha</span>
          </button>
          <button type="button" onClick={signOut} className="w-full flex items-center gap-2.5 text-red-400 px-3 py-2 rounded-xl hover:bg-red-500/10 text-xs font-bold">
            <span className="material-symbols-outlined text-[18px]">logout</span>
            <span>Sair ({userName})</span>
          </button>
        </div>
      </aside>
    </>
  );
};
