import React, { lazy, Suspense, useCallback, useEffect } from 'react';
import { BrowserRouter, Routes, Route, NavLink, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Toaster } from 'sonner';
import { LoadingFallback } from './components/LoadingFallback';
import { RouteErrorBoundary } from './components/RouteErrorBoundary';
import NotificationBell from './components/NotificationBell';
import InstallBanner from './components/shared/InstallBanner';
import { DEFAULT_TENANT_CONTEXT } from './config/tenant';
import { CommandPalette } from './components/saas/CommandPalette';
import { HybridSidebar } from './components/layout/HybridSidebar';

// Lazy loading de páginas para code splitting
const DashboardAvisos = lazy(() => import('./pages/DashboardAvisos'));
const Operacional = lazy(() => import('./pages/Operacional'));
const PessoalB1 = lazy(() => import('./pages/PessoalB1'));
const InstrucaoB3 = lazy(() => import('./pages/InstrucaoB3'));
const PatrimonioB4 = lazy(() => import('./pages/PatrimonioB4'));
const SocialB5 = lazy(() => import('./pages/SocialB5'));
const SSCI = lazy(() => import('./pages/SSCI'));
const Login = lazy(() => import('./pages/Login'));
const GestaoUsuarios = lazy(() => import('./pages/GestaoUsuarios'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const ExtratoPublico = lazy(() => import('./pages/ExtratoPublico'));
const EscalaPublica = lazy(() => import('./pages/EscalaPublica').then(m => ({ default: m.EscalaPublica })));
const BcIntencaoPublica = lazy(() => import('./pages/BcIntencaoPublica').then(m => ({ default: m.BcIntencaoPublica })));
const SolicitarApoioPublico = lazy(() => import('./pages/SolicitarApoioPublico'));
const AuthCallback = lazy(() => import('./pages/AuthCallback'));
const AcessoPendente = lazy(() => import('./pages/AcessoPendente'));
const LandingPage = lazy(() => import('./pages/LandingPage'));
const AssinaturaPlanos = lazy(() => import('./pages/AssinaturaPlanos'));
const SuperAdmin = lazy(() => import('./pages/SuperAdmin'));
const PortalColaborador = lazy(() => import('./pages/PortalColaborador'));

import ChangePasswordModal from './components/ChangePasswordModal';
import { TrialExpiredScreen } from './components/saas/TrialExpiredScreen';



// Sidebar Link Component — Memoized to prevent unnecessary re-renders
const SidebarLink = React.memo<{
  to: string;
  icon: string;
  label: string;
  onNavigate?: () => void;
}>(({
  to,
  icon,
  label,
  onNavigate,
}) => {
  // Prefetch function to load the lazy component chunk on hover
  const prefetch = () => {
    const componentMap: Record<string, () => Promise<any>> = {
      '/avisos': () => import('./pages/DashboardAvisos'),
      '/operacional': () => import('./pages/Operacional'),
      '/ssci': () => import('./pages/SSCI'),
      '/pessoal': () => import('./pages/PessoalB1'),
      '/instrucao': () => import('./pages/InstrucaoB3'),
      '/logistica': () => import('./pages/PatrimonioB4'),
      '/social': () => import('./pages/SocialB5'),
      '/gestao': () => import('./pages/GestaoUsuarios'),
    };

    const importFn = componentMap[to];
    if (importFn) {
      importFn().catch(() => { }); // Silent catch, just prefetching
    }
  };

  return (
    <NavLink
      to={to}
      onMouseEnter={prefetch}
      onClick={onNavigate}
      className={({ isActive }) => `w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all duration-200 group active:scale-[0.98] ${isActive
        ? 'bg-white/10 text-white shadow-xs font-bold border-l-3 border-primary backdrop-blur-xs'
        : 'hover:bg-white/5 border-l-3 border-transparent text-stone-400 hover:text-stone-100 font-medium'
        }`}
    >
      {({ isActive }) => (
        <>
          <span className={`material-symbols-outlined text-[20px] transition-transform duration-200 group-hover:scale-110 ${isActive ? 'text-primary' : 'text-stone-400 group-hover:text-stone-200'}`}>{icon}</span>
          <span className="text-xs tracking-wide uppercase truncate">{label}</span>
        </>
      )}
    </NavLink>
  );
});

SidebarLink.displayName = 'SidebarLink';

// Bottom Navigation Item for mobile
const BottomNavItem = React.memo<{
  to: string;
  icon: string;
  label: string;
  onClick?: () => void;
}>(({ to, icon, label, onClick }) => {
  if (onClick) {
    // Special button (e.g. "Menu")
    return (
      <button
        onClick={onClick}
        className="flex flex-col items-center justify-center gap-0.5 flex-1 py-2 text-gray-400 transition-colors active:text-primary"
        aria-label={label}
      >
        <span className="material-symbols-outlined text-[22px]">{icon}</span>
        <span className="text-[9px] font-semibold uppercase tracking-wider">{label}</span>
      </button>
    );
  }

  return (
    <NavLink
      to={to}
      end={to === '/'}
      className={({ isActive }) =>
        `flex flex-col items-center justify-center gap-0.5 flex-1 py-2 transition-colors ${isActive ? 'text-primary' : 'text-gray-400'}`
      }
      aria-label={label}
    >
      {({ isActive }) => (
        <>
          <span className={`material-symbols-outlined text-[22px] ${isActive ? 'filled' : ''}`}>{icon}</span>
          <span className="text-[9px] font-semibold uppercase tracking-wider">{label}</span>
        </>
      )}
    </NavLink>
  );
});

BottomNavItem.displayName = 'BottomNavItem';

const AppLayout: React.FC = () => {
  const { signOut, user, profile, organization, daysLeftInTrial, isSubscriptionBlocked, tenantSettings, profileError } = useAuth();
  const [isChangePasswordOpen, setIsChangePasswordOpen] = React.useState(false);
  const [sidebarAberta, setSidebarAberta] = React.useState(false);
  const userName = user?.email?.split('@')[0] || 'Usuário';
  const location = useLocation();

  // Mapa de rotas para exibição no header mobile (Apple HIG: título da seção atual)
  const routeLabels: Record<string, string> = {
    '/avisos': 'Avisos',
    '/operacional': 'Operacional',
    '/ssci': 'SSCI',
    '/pessoal': 'B1 — Pessoal',
    '/instrucao': 'B3 — Instrução',
    '/logistica': 'B4 — Logística',
    '/social': 'B5 — Rel. Públicas',
    '/gestao': 'Gestão de Acessos',
    '/assinatura': 'Assinatura & Planos',
    '/super-admin': 'Super Admin',
  };
  const currentModuleLabel = routeLabels[location.pathname] ?? 'Gestão Interna';

  // Close sidebar whenever route changes (mobile navigation)
  React.useEffect(() => {
    setSidebarAberta(false);
  }, [location.pathname]);

  const abrirSidebar = useCallback(() => setSidebarAberta(true), []);
  const fecharSidebar = useCallback(() => setSidebarAberta(false), []);

  // Prevent body scroll when sidebar is open on mobile
  React.useEffect(() => {
    if (sidebarAberta) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [sidebarAberta]);

  // Prevent infinite redirect loop if profile fails to load
  if (!profile) {

    return (
      <div className="flex h-screen w-screen bg-gray-100 items-center justify-center p-4">
        <div className="bg-white p-8 rounded-2xl shadow-xl max-w-md w-full text-center space-y-4">
          <div className="mx-auto bg-yellow-100 text-yellow-700 p-3 rounded-full w-fit">
            <span className="material-symbols-outlined text-4xl">warning</span>
          </div>
          <h2 className="text-2xl font-bold text-gray-800">Perfil não Encontrado</h2>
          <p className="text-gray-600">
            Seu usuário foi autenticado, mas o perfil de acesso ainda não foi carregado.
            Isso pode acontecer se o cadastro for muito recente ou houver um erro de conexão.
          </p>

          {profileError && (
            <div className="bg-red-50 p-3 rounded text-left text-xs font-mono text-red-800 border border-red-200 overflow-auto max-h-32">
              <strong>Erro Técnico:</strong><br />
              Code: {profileError.code}<br />
              Message: {profileError.message}<br />
              Hint: {profileError.hint || 'Nenhum'}
            </div>
          )}

          <div className="flex gap-3 justify-center pt-4">
            <button onClick={() => window.location.reload()} className="px-4 py-2 bg-primary text-white font-bold rounded-lg hover:bg-primary/90 transition-colors" aria-label="Tentar novamente o carregamento do perfil">
              Tentar Novamente
            </button>
            <button onClick={signOut} className="px-4 py-2 border border-gray-300 font-bold rounded-lg hover:bg-gray-50 transition-colors">
              Sair
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full bg-gray-100 font-display overflow-hidden">

      {/* ── OVERLAY MOBILE ── Visible only when sidebar open on mobile */}
      {sidebarAberta && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          onClick={fecharSidebar}
          aria-hidden="true"
        />
      )}

      {/* ── SIDEBAR HÍBRIDA (Rail + Painel Expansível Desktop / Drawer Acordeão Mobile) ── */}
      <CommandPalette />
      <HybridSidebar
        sidebarAberta={sidebarAberta}
        fecharSidebar={fecharSidebar}
        onOpenChangePassword={() => setIsChangePasswordOpen(true)}
        userName={userName}
      />

      {/* ── MAIN CONTENT AREA ── */}
      <div className="flex flex-col flex-1 min-w-0 h-full overflow-hidden">

        {/* ── MOBILE HEADER ── Glassmorphism & High-contrast typography */}
        <header className="md:hidden flex items-center justify-between px-4 py-3 bg-stone-900/95 backdrop-blur-md border-b border-white/10 sticky top-0 z-30 flex-shrink-0">
          {/* Hambúrguer */}
          <button
            id="btn-abrir-menu-mobile"
            onClick={abrirSidebar}
            className="p-2 text-stone-300 hover:text-white rounded-xl hover:bg-white/10 transition-colors active:scale-95"
            aria-label="Abrir menu de navegação"
            aria-expanded={sidebarAberta}
          >
            <span className="material-symbols-outlined text-[24px]">menu</span>
          </button>

          {/* Logo / Title — mostra módulo ativo (Apple HIG: Navigation Bar contextual) */}
          <div className="flex flex-col items-center">
            <span className="text-white text-xs font-black leading-tight tracking-wider uppercase transition-all duration-200">
              {currentModuleLabel}
            </span>
            <span className="text-primary text-[10px] font-bold leading-tight tracking-wider uppercase opacity-90 truncate max-w-[200px]">
              {tenantSettings?.station_name || tenantSettings?.unit_name || 'CBMSC Araquari'}
            </span>
          </div>

          {/* Notifications on mobile header */}
          <NotificationBell />
        </header>

        {/* ── ROUTE CONTENT ── */}
        <main key={location.pathname} className="flex-1 overflow-y-auto overflow-x-hidden bg-gray-100 relative pb-16 md:pb-0 animate-page-in">
          {isSubscriptionBlocked && location.pathname !== '/assinatura' ? (
            <TrialExpiredScreen />
          ) : (
            <RouteErrorBoundary>
              <Suspense fallback={<LoadingFallback />}>
                <Routes>
                  <Route path="/" element={<Navigate to="/avisos" replace />} />

                  {profile?.is_super_admin && <Route path="/super-admin" element={<SuperAdmin />} />}
                  {profile?.is_manager && <Route path="/gestao" element={<GestaoUsuarios />} />}
                  {profile?.is_manager && <Route path="/assinatura" element={<AssinaturaPlanos />} />}

                  <Route path="/avisos" element={(profile?.p_avisos === 'reader' || profile?.p_avisos === 'editor') ? <DashboardAvisos /> : <Navigate to="/" replace />} />
                  <Route path="/operacional" element={(profile?.p_operacional === 'reader' || profile?.p_operacional === 'editor') ? <Operacional /> : <Navigate to="/" replace />} />
                  <Route path="/ssci" element={(profile?.p_ssci === 'reader' || profile?.p_ssci === 'editor') ? <SSCI /> : <Navigate to="/" replace />} />
                  <Route path="/pessoal" element={(profile?.p_pessoal === 'reader' || profile?.p_pessoal === 'editor') ? <PessoalB1 /> : <Navigate to="/" replace />} />
                  <Route path="/instrucao" element={(profile?.p_instrucao === 'reader' || profile?.p_instrucao === 'editor') ? <InstrucaoB3 /> : <Navigate to="/" replace />} />
                  <Route path="/logistica" element={(profile?.p_logistica === 'reader' || profile?.p_logistica === 'editor') ? <PatrimonioB4 /> : <Navigate to="/" replace />} />
                  <Route path="/social" element={(profile?.p_social === 'reader' || profile?.p_social === 'editor') ? <SocialB5 /> : <Navigate to="/" replace />} />

                  <Route path="*" element={<Navigate to="/avisos" replace />} />
                </Routes>
              </Suspense>
            </RouteErrorBoundary>
          )}
        </main>

        {/* ── BOTTOM NAVIGATION (mobile only) ── Glassmorphism */}
        <nav
          className="md:hidden fixed bottom-0 left-0 right-0 z-30 flex items-stretch bg-stone-900/95 backdrop-blur-lg border-t border-white/10 safe-area-bottom shadow-lg"
          aria-label="Navegação rápida"
        >
          {profile?.p_avisos && (
            <BottomNavItem to="/avisos" icon="notifications_active" label="Avisos" />
          )}
          {profile?.p_operacional && (
            <BottomNavItem to="/operacional" icon="assignment" label="Operacional" />
          )}
          {profile?.p_pessoal && (
            <BottomNavItem to="/pessoal" icon="groups" label="B1" />
          )}
          {profile?.p_logistica && (
            <BottomNavItem to="/logistica" icon="local_shipping" label="B4" />
          )}
          <BottomNavItem to="" icon="grid_view" label="Menu" onClick={abrirSidebar} />
        </nav>
      </div>

      <ChangePasswordModal isOpen={isChangePasswordOpen} onClose={() => setIsChangePasswordOpen(false)} />
    </div>
  );
};

// Component to handle Auth state logic
const ProtectedApp: React.FC = () => {
  const { session, profile, loading, signOut, isPasswordRecovery } = useAuth();

  if (loading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-gray-900">
        <div className="flex flex-col items-center gap-4">
          <span className="w-12 h-12 border-4 border-red-600 border-t-transparent rounded-full animate-spin"></span>
          <p className="text-white font-bold animate-pulse">Carregando Sistema...</p>
        </div>
      </div>
    );
  }

  if (isPasswordRecovery) {
    return (
      <Suspense fallback={<LoadingFallback message="Carregando recuperação..." />}>
        <ResetPassword />
      </Suspense>
    );
  }

  useEffect(() => {
    if (session && profile && profile.status && profile.status !== 'ativo') {
      signOut();
    }
  }, [session, profile, signOut]);

  if (!session) {
    return (
      <Suspense fallback={<LoadingFallback message="Carregando login..." />}>
        <Login />
      </Suspense>
    );
  }

  // Profile loaded and status is not 'ativo' — block access
  if (profile && profile.status && profile.status !== 'ativo') {
    return (
      <Suspense fallback={<LoadingFallback message="Carregando login..." />}>
        <Login />
      </Suspense>
    );
  }

  return <AppLayout />;
}

const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Toaster position="top-right" richColors />
        <RouteErrorBoundary>
          <Routes>
            <Route
              path="/bc-intencao"
              element={
                <Suspense fallback={<LoadingFallback message="Carregando formulário de intenção..." />}>
                  <BcIntencaoPublica />
                </Suspense>
              }
            />
            <Route
              path="/escala-publica"
              element={
                <Suspense fallback={<LoadingFallback message="Carregando escala oficial..." />}>
                  <EscalaPublica />
                </Suspense>
              }
            />
            <Route
              path="/extrato/:tipo/:id"
              element={
                <Suspense fallback={<LoadingFallback message="Carregando extrato público..." />}>
                  <ExtratoPublico />
                </Suspense>
              }
            />
            <Route
              path="/extrato/compartimento/:id"
              element={
                <Suspense fallback={<LoadingFallback message="Carregando extrato público do compartimento..." />}>
                  <ExtratoPublico />
                </Suspense>
              }
            />
            <Route
              path="/solicitar-apoio"
              element={
                <Suspense fallback={<LoadingFallback message="Carregando formulário de solicitação de apoio..." />}>
                  <SolicitarApoioPublico />
                </Suspense>
              }
            />
            <Route
              path="/meu-plantao"
              element={
                <Suspense fallback={<LoadingFallback message="Carregando portal individual..." />}>
                  <PortalColaborador />
                </Suspense>
              }
            />
            {/* Public OAuth callback — must be before /* to avoid ProtectedApp */}
            <Route
              path="/auth/callback"
              element={
                <Suspense fallback={<LoadingFallback message="Verificando acesso..." />}>
                  <AuthCallback />
                </Suspense>
              }
            />
            <Route
              path="/acesso-pendente"
              element={
                <Suspense fallback={<LoadingFallback message="Carregando..." />}>
                  <AcessoPendente />
                </Suspense>
              }
            />
            <Route
              path="/apresentacao"
              element={
                <Suspense fallback={<LoadingFallback message="Carregando..." />}>
                  <LandingPage />
                </Suspense>
              }
            />
            <Route path="/*" element={<ProtectedApp />} />
          </Routes>
        </RouteErrorBoundary>
      </AuthProvider>
      <InstallBanner />
    </BrowserRouter>
  );
};

export default App;