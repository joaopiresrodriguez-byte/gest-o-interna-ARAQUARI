import React, { useState } from 'react';
import { supabase } from '../services/supabase';
import { applyBrandThemeToRoot, extractColorsFromImage } from '../utils/colorExtractor';
import { SigoraLogo } from '../components/SigoraLogo';

const translateError = (msg: string): string => {
    const map: Record<string, string> = {
        'Invalid login credentials': 'Email ou senha incorretos.',
        'Email not confirmed': 'Email não confirmado. Verifique sua caixa de entrada.',
        'User already registered': 'Este email já possui uma conta cadastrada.',
        'Password should be at least 6 characters': 'A senha deve ter no mínimo 6 caracteres.',
        'Signup requires a valid password': 'Informe uma senha válida.',
        'Email rate limit exceeded': 'Muitas tentativas. Aguarde alguns minutos.',
        'For security purposes, you can only request this after': 'Muitas tentativas. Aguarde alguns minutos.',
    };
    for (const [key, value] of Object.entries(map)) {
        if (msg.includes(key)) return value;
    }
    if (msg.toLowerCase().includes('network') || msg.toLowerCase().includes('fetch')) {
        return 'Erro de conexão com o servidor. Verifique sua internet e tente novamente.';
    }
    return msg;
};

type ViewMode = 'login' | 'signup' | 'forgot';

interface InvitedOrg {
    id: string;
    slug: string;
    name: string;
    unit_name?: string;
    station_name?: string;
    logo_url?: string;
    primary_color?: string;
    secondary_color?: string;
}

const INVITED_ORG_STORAGE_KEY = 'sig_invited_org_id';

const Login: React.FC = () => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);
    const [showPassword, setShowPassword] = useState(false);
    const [viewMode, setViewMode] = useState<ViewMode>('login');
    const [signupType, setSignupType] = useState<'existing' | 'new_org'>('new_org');

    // Campos de Nova Organização (PLG Onboarding)
    const [newOrgName, setNewOrgName] = useState('');
    const [newOrgStation, setNewOrgStation] = useState('');
    const [segment, setSegment] = useState<'bombeiros' | 'brigada' | 'aph'>('bombeiros');
    const [seedDemo, setSeedDemo] = useState(true);
    const [previewLogo, setPreviewLogo] = useState<string>('');
    const [brandPrimary, setBrandPrimary] = useState<string>('#131B4D');
    const [brandSecondary, setBrandSecondary] = useState<string>('#C59B38');

    // Campos de Convite / Código de Unidade (Sem vazar lista de clientes)
    const [unitCode, setUnitCode] = useState('');
    const [invitedOrg, setInvitedOrg] = useState<InvitedOrg | null>(null);
    const [validatingCode, setValidatingCode] = useState(false);

    const [fullName, setFullName] = useState('');
    const [otpToken, setOtpToken] = useState('');
    const [showOtpInput, setShowOtpInput] = useState(false);

    const resolveInviteSlug = async (slug: string, openSignup = false) => {
        if (!slug.trim()) return;
        setValidatingCode(true);
        try {
            const { data } = await supabase.rpc('get_org_public_summary_by_slug', {
                p_slug: slug.trim(),
            });
            if (data && data.id) {
                setInvitedOrg(data as InvitedOrg);
                sessionStorage.setItem(INVITED_ORG_STORAGE_KEY, data.id);
                if (data.primary_color) {
                    applyBrandThemeToRoot(data.primary_color, data.secondary_color);
                }
                if (openSignup) {
                    setViewMode('signup');
                    setSignupType('existing');
                }
                setError(null);
            } else {
                setInvitedOrg(null);
                setError('Código de organização não encontrado. Verifique com o gestor da sua unidade.');
            }
        } catch {
            setError('Não foi possível validar o código da organização.');
        } finally {
            setValidatingCode(false);
        }
    };

    React.useEffect(() => {
        const hash = window.location.hash;
        const params = new URLSearchParams(window.location.search);
        const erroParam = params.get('erro');
        const conviteParam = params.get('convite') || params.get('org');

        if (conviteParam) {
            setUnitCode(conviteParam);
            resolveInviteSlug(conviteParam, true);
            // Convite fora da URL assim que lido (não vazar p/ histórico/referrer)
            const cleanParams = new URLSearchParams(window.location.search);
            cleanParams.delete('convite');
            cleanParams.delete('org');
            const qs = cleanParams.toString();
            window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : ''));
        }

        if (hash.includes('error_code=otp_expired') || hash.includes('otp_expired') || hash.includes('invalid+or+has+expired')) {
            setError('⚠️ O link por clique expirou ou foi pré-verificado. Digite seu e-mail para reenviar ou insira o código de 6 dígitos recebido.');
            setViewMode('forgot');
            setShowOtpInput(true);
            window.history.replaceState(null, '', window.location.pathname);
        }

        if (erroParam === 'acesso_pendente') {
            setError('⏳ Seu acesso ainda está aguardando aprovação do gestor.');
            window.history.replaceState(null, '', window.location.pathname);
        } else if (erroParam === 'acesso_negado') {
            setError('🚫 Seu acesso foi desativado. Entre em contato com o gestor.');
            window.history.replaceState(null, '', window.location.pathname);
        }
    }, []);

    const handleSignupLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const extracted = await extractColorsFromImage(file);
        setBrandPrimary(extracted.primary);
        setBrandSecondary(extracted.secondary);
        applyBrandThemeToRoot(extracted.primary, extracted.secondary);

        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                const maxDim = 200;
                const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
                const canvas = document.createElement('canvas');
                canvas.width = Math.round(img.width * scale);
                canvas.height = Math.round(img.height * scale);
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                    setPreviewLogo(canvas.toDataURL('image/png', 0.85));
                }
            };
            img.src = reader.result as string;
        };
        reader.readAsDataURL(file);
    };

    const handleLoginGoogle = async () => {
        setLoading(true);
        setError(null);
        if (invitedOrg?.id) {
            sessionStorage.setItem(INVITED_ORG_STORAGE_KEY, invitedOrg.id);
        }
        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: `${window.location.origin}/auth/callback`,
                queryParams: {
                    access_type: 'offline',
                    prompt: 'consent',
                },
            },
        });
        if (error) {
            setError(translateError(error.message || 'Erro ao iniciar login com Google.'));
            setLoading(false);
        }
    };

    const switchView = (mode: ViewMode) => {
        setError(null);
        setSuccess(null);
        setViewMode(mode);
        setShowOtpInput(false);
        setOtpToken('');
        if (mode === 'signup') {
            setSignupType(invitedOrg ? 'existing' : 'new_org');
        }
    };

    const handleAuth = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        setSuccess(null);

        try {
            if (viewMode === 'forgot') {
                const targetEmail = email.trim().toLowerCase();

                if (showOtpInput && otpToken.trim()) {
                    let cleanToken = otpToken.trim();
                    if (cleanToken.includes('token=')) {
                        const match = cleanToken.match(/token=([^&]+)/);
                        if (match) cleanToken = match[1];
                    }

                    const { error } = await supabase.auth.verifyOtp({
                        email: targetEmail,
                        token: cleanToken,
                        type: 'recovery',
                    });
                    if (error) throw error;
                    setSuccess('Código verificado com sucesso! Carregando formulário para nova senha...');
                    return;
                }

                const redirectUrl = `${window.location.origin}`;
                const { error } = await supabase.auth.resetPasswordForEmail(targetEmail, {
                    redirectTo: redirectUrl,
                });
                if (error) throw error;
                setShowOtpInput(true);
                setSuccess(`E-mail de recuperação enviado para ${targetEmail}! Verifique sua caixa de entrada (ou insira abaixo o código de 6 dígitos recebido).`);
            } else if (viewMode === 'signup') {
                if (signupType === 'new_org' && !newOrgName.trim()) {
                    throw new Error('Informe o nome da sua empresa ou corporação.');
                }

                let targetOrgId = invitedOrg?.id || '';
                if (signupType === 'existing' && !targetOrgId) {
                    if (unitCode.trim()) {
                        const { data } = await supabase.rpc('get_org_public_summary_by_slug', {
                            p_slug: unitCode.trim(),
                        });
                        if (data?.id) {
                            targetOrgId = data.id;
                            setInvitedOrg(data as InvitedOrg);
                        }
                    }
                    if (!targetOrgId) {
                        throw new Error('Informe e valide o Código da Unidade ou acesse pelo Link de Convite enviado pelo seu gestor.');
                    }
                }

                const { data: authData, error: authError } = await supabase.auth.signUp({
                    email: email.trim().toLowerCase(),
                    password,
                    options: {
                        data: {
                            full_name: fullName.trim() || undefined,
                            is_new_org: signupType === 'new_org',
                            org_name: signupType === 'new_org' ? newOrgName.trim() : undefined,
                            org_station: signupType === 'new_org' ? newOrgStation.trim() : undefined,
                            segment: signupType === 'new_org' ? segment : undefined,
                            primary_color: signupType === 'new_org' ? brandPrimary : undefined,
                            secondary_color: signupType === 'new_org' ? brandSecondary : undefined,
                            logo_url: signupType === 'new_org' && previewLogo ? previewLogo : undefined,
                            seed_demo: signupType === 'new_org' ? seedDemo : false,
                            target_org_id: signupType === 'existing' ? targetOrgId : undefined,
                        }
                    }
                });
                if (authError) throw authError;

                const newUserId = authData.user?.id;
                if (!newUserId) {
                    setSuccess('Cadastro realizado! Verifique seu email para confirmar a conta.');
                    return;
                }

                if (signupType === 'new_org') {
                    setSuccess('Sua Organização foi criada com 14 dias grátis no Plano Pro! Faça login para começar.');
                    setViewMode('login');
                    return;
                }

                setSuccess('Solicitação enviada! O gestor da sua unidade receberá seu pedido de acesso.');
                setViewMode('login');
            } else {
                const { error } = await supabase.auth.signInWithPassword({ email, password });
                if (error) throw error;
            }
        } catch (err: any) {
            setError(translateError(err.message || 'Erro inesperado. Tente novamente.'));
        } finally {
            setLoading(false);
        }
    };

    const getTitle = () => {
        switch (viewMode) {
            case 'signup':
                return signupType === 'new_org' ? 'Iniciar Teste Grátis (14 dias)' : 'Solicitar Acesso à Equipe';
            case 'forgot':
                return showOtpInput && otpToken ? 'Verificar Código' : 'Recuperar Senha';
            default:
                return 'Acessar Sistema';
        }
    };

    const displayLogo =
        viewMode === 'signup' && signupType === 'new_org' && previewLogo
            ? previewLogo
            : invitedOrg?.logo_url || '';

    const displaySubtitle =
        viewMode === 'signup' && signupType === 'new_org' && newOrgName.trim()
            ? newOrgName.trim()
            : invitedOrg?.name || 'Plataforma White-Label de Prontidão & Operações';

    return (
        <div className="min-h-screen w-full flex items-center justify-center relative bg-[#080B1A] overflow-y-auto py-8 px-4">
            {/* Background Executivo SIGORA (Obsidiana Noturna + Azul Comando + Ouro Soberano) */}
            <div className="fixed inset-0 z-0 pointer-events-none">
                <div
                    className="absolute inset-0 opacity-40"
                    style={{
                        background: `radial-gradient(circle at 20% 20%, rgba(19, 27, 77, 0.75), transparent 50%), radial-gradient(circle at 80% 80%, rgba(197, 155, 56, 0.16), transparent 45%)`,
                    }}
                />
                <div
                    className="absolute inset-0 opacity-[0.04]"
                    style={{
                        backgroundImage: 'radial-gradient(#ffffff 1px, transparent 1px)',
                        backgroundSize: '24px 24px',
                    }}
                />
            </div>

            {/* Login Card */}
            <div className="relative z-10 w-full max-w-md p-7 sm:p-8 bg-white rounded-2xl shadow-2xl border border-[#E2E8F0] animate-in fade-in zoom-in duration-300">
                <div className="flex flex-col items-center mb-6">
                    {displayLogo ? (
                        <img
                            src={displayLogo}
                            alt="Logo"
                            className="w-20 h-20 rounded-2xl object-contain bg-stone-50 p-1.5 mb-3 shadow-md border border-[#E2E8F0]"
                        />
                    ) : (
                        <div className="mb-2 flex items-center justify-center">
                            <SigoraLogo size={64} />
                        </div>
                    )}
                    <h1 className="text-3xl font-black text-[#131B4D] uppercase tracking-wider text-center">
                        SIGORA
                    </h1>
                    <p className="text-[11px] font-extrabold text-[#8A6414] uppercase tracking-[0.08em] text-center mt-1">
                        {displaySubtitle}
                    </p>
                </div>

                <form onSubmit={handleAuth} className="flex flex-col gap-3.5">
                    {error && (
                        <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-medium rounded-xl flex items-center gap-2">
                            <span className="material-symbols-outlined text-lg flex-shrink-0">error</span>
                            <span>{error}</span>
                        </div>
                    )}

                    {success && (
                        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium rounded-xl flex items-center gap-2">
                            <span className="material-symbols-outlined text-lg flex-shrink-0">check_circle</span>
                            <span>{success}</span>
                        </div>
                    )}

                    {viewMode === 'signup' && (
                        <div className="bg-stone-100 p-1 rounded-xl flex gap-1 border border-stone-200">
                            <button
                                type="button"
                                onClick={() => setSignupType('new_org')}
                                className={`flex-1 py-2 px-2 rounded-lg text-xs font-black transition-all ${
                                    signupType === 'new_org'
                                        ? 'bg-primary text-on-primary shadow-xs'
                                        : 'text-stone-500 hover:text-stone-900'
                                }`}
                            >
                                Nova Organização
                            </button>
                            <button
                                type="button"
                                onClick={() => setSignupType('existing')}
                                className={`flex-1 py-2 px-2 rounded-lg text-xs font-black transition-all ${
                                    signupType === 'existing'
                                        ? 'bg-white text-stone-900 shadow-xs'
                                        : 'text-stone-500 hover:text-stone-900'
                                }`}
                            >
                                Tenho Código / Convite
                            </button>
                        </div>
                    )}

                    {viewMode === 'signup' && signupType === 'existing' && (
                        <div className="bg-stone-50 p-3.5 rounded-xl border border-stone-200 space-y-2.5">
                            <label className="block text-[11px] font-black text-stone-600 uppercase">
                                Código da Organização / Unidade
                            </label>
                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    placeholder="Ex: cbmsc-araquari"
                                    value={unitCode}
                                    onChange={(e) => setUnitCode(e.target.value)}
                                    className="flex-1 px-3 py-2 bg-white border border-stone-300 rounded-lg text-xs font-bold text-stone-800 outline-none focus:ring-2 focus:ring-primary/20"
                                />
                                <button
                                    type="button"
                                    disabled={validatingCode || !unitCode.trim()}
                                    onClick={() => resolveInviteSlug(unitCode, false)}
                                    className="px-3 py-2 bg-stone-900 text-white text-xs font-bold rounded-lg hover:bg-stone-800 disabled:opacity-50"
                                >
                                    {validatingCode ? '...' : 'Validar'}
                                </button>
                            </div>
                            {invitedOrg ? (
                                <p className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                                    <span className="material-symbols-outlined text-sm">verified</span>
                                    Unidade selecionada: {invitedOrg.name}
                                </p>
                            ) : (
                                <p className="text-[10px] text-stone-500 leading-tight">
                                    Peça ao gestor da sua equipe o Link de Convite ou o código identificador da unidade.
                                </p>
                            )}
                        </div>
                    )}

                    {viewMode === 'signup' && signupType === 'new_org' && (
                        <div className="bg-stone-50 p-3.5 rounded-xl border border-stone-200 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] font-black uppercase text-primary bg-primary-tint px-2 py-0.5 rounded-full">
                                    14 dias grátis • Plano Pro
                                </span>
                                <label className="cursor-pointer px-2.5 py-1 bg-stone-900 hover:bg-stone-800 text-white text-[10px] font-bold rounded-lg flex items-center gap-1">
                                    <span className="material-symbols-outlined text-xs">palette</span>
                                    {previewLogo ? 'Trocar Logo' : 'Subir Logo (Auto-Cor)'}
                                    <input
                                        type="file"
                                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                                        onChange={handleSignupLogoUpload}
                                        className="hidden"
                                    />
                                </label>
                            </div>

                            <div>
                                <label className="block text-[10px] font-black text-stone-600 uppercase mb-1">
                                    Nome da Empresa / Corporação *
                                </label>
                                <input
                                    type="text"
                                    required
                                    placeholder="Ex: Brigada Alpha ou Bombeiros Voluntários"
                                    value={newOrgName}
                                    onChange={(e) => setNewOrgName(e.target.value)}
                                    className="w-full px-3 py-2 bg-white border border-stone-300 rounded-lg text-xs font-bold text-stone-800 outline-none focus:ring-2 focus:ring-primary/20"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <label className="block text-[10px] font-black text-stone-600 uppercase mb-1">
                                        Segmento
                                    </label>
                                    <select
                                        value={segment}
                                        onChange={(e) => setSegment(e.target.value as any)}
                                        className="w-full px-2.5 py-2 bg-white border border-stone-300 rounded-lg text-xs font-bold text-stone-800 outline-none"
                                    >
                                        <option value="bombeiros">Bombeiros / Def. Civil</option>
                                        <option value="brigada">Brigada Industrial</option>
                                        <option value="aph">Resgate / APH</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-stone-600 uppercase mb-1">
                                        Unidade / Sede
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="Ex: Matriz"
                                        value={newOrgStation}
                                        onChange={(e) => setNewOrgStation(e.target.value)}
                                        className="w-full px-2.5 py-2 bg-white border border-stone-300 rounded-lg text-xs font-bold text-stone-800 outline-none"
                                    />
                                </div>
                            </div>

                            <label className="flex items-center gap-2 text-[11px] text-stone-700 font-medium cursor-pointer pt-1">
                                <input
                                    type="checkbox"
                                    checked={seedDemo}
                                    onChange={(e) => setSeedDemo(e.target.checked)}
                                    className="rounded text-primary focus:ring-primary"
                                />
                                <span>Criar dados de exemplo para testar agora (viatura, itens e missão)</span>
                            </label>
                        </div>
                    )}

                    {viewMode === 'signup' && (
                        <div>
                            <label className="block text-xs font-bold text-gray-500 uppercase mb-1 ml-1">Seu Nome Completo</label>
                            <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 material-symbols-outlined">person</span>
                                <input
                                    type="text"
                                    required
                                    className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all font-medium text-gray-700 text-sm"
                                    placeholder="Seu nome"
                                    value={fullName}
                                    onChange={(e) => setFullName(e.target.value)}
                                />
                            </div>
                        </div>
                    )}

                    <div>
                        <label className="block text-xs font-bold text-[#475569] uppercase mb-1 ml-1">
                            {signupType === 'new_org' && viewMode === 'signup' ? 'Email Corporativo do Gestor' : 'Email'}
                        </label>
                        <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#94A3B8] material-symbols-outlined">mail</span>
                            <input
                                type="email"
                                required
                                className="w-full pl-10 pr-4 py-2.5 bg-white border border-[#E2E8F0] rounded-xl focus:ring-2 focus:ring-[#131B4D]/20 focus:border-[#131B4D] outline-none transition-all font-medium text-[#475569] placeholder:text-[#94A3B8] text-sm"
                                placeholder="seu@email.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                            />
                        </div>
                    </div>

                    {viewMode === 'forgot' && showOtpInput && (
                        <div className="bg-amber-50 p-3.5 rounded-xl border border-amber-200 space-y-2">
                            <label className="block text-xs font-bold text-amber-900 uppercase">
                                Código de Segurança (6 dígitos)
                            </label>
                            <input
                                type="text"
                                maxLength={10}
                                className="w-full px-3 py-2 bg-white border border-amber-300 rounded-lg font-mono font-bold text-gray-800 tracking-widest"
                                placeholder="Digite o código"
                                value={otpToken}
                                onChange={(e) => setOtpToken(e.target.value)}
                            />
                        </div>
                    )}

                    {viewMode !== 'forgot' && (
                        <div>
                            <label className="block text-xs font-bold text-[#475569] uppercase mb-1 ml-1">Senha</label>
                            <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#94A3B8] material-symbols-outlined">lock</span>
                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    required
                                    className="w-full pl-10 pr-12 py-2.5 bg-white border border-[#E2E8F0] rounded-xl focus:ring-2 focus:ring-[#131B4D]/20 focus:border-[#131B4D] outline-none transition-all font-medium text-[#475569] placeholder:text-[#94A3B8] text-sm"
                                    placeholder="••••••••"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#475569] transition-colors"
                                >
                                    <span className="material-symbols-outlined text-xl">
                                        {showPassword ? 'visibility_off' : 'visibility'}
                                    </span>
                                </button>
                            </div>
                        </div>
                    )}

                    {viewMode === 'login' && (
                        <div className="flex justify-end -mt-1">
                            <button
                                type="button"
                                onClick={() => switchView('forgot')}
                                className="text-xs text-[#131B4D] hover:underline font-semibold"
                            >
                                Esqueceu a senha?
                            </button>
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={loading}
                        className="mt-1 w-full py-3 bg-[#131B4D] hover:bg-[#0D133A] text-[#E5B84B] font-black text-sm rounded-xl shadow-md transition-all duration-200 active:scale-[0.98] disabled:opacity-70 flex items-center justify-center gap-2 cursor-pointer"
                    >
                        {loading ? (
                            <span className="w-5 h-5 border-2 border-[#E5B84B]/30 border-t-[#E5B84B] rounded-full animate-spin"></span>
                        ) : (
                            getTitle()
                        )}
                    </button>
                </form>

                {viewMode === 'login' && (
                    <div className="mt-4">
                        <div className="flex items-center gap-3 my-3.5">
                            <div className="flex-1 h-px bg-[#E2E8F0]" />
                            <span className="text-xs text-[#94A3B8] font-medium whitespace-nowrap">ou continue com</span>
                            <div className="flex-1 h-px bg-[#E2E8F0]" />
                        </div>

                        <button
                            id="btn-login-google"
                            type="button"
                            onClick={handleLoginGoogle}
                            disabled={loading}
                            className="w-full py-2.5 px-4 flex items-center justify-center gap-3 bg-white border border-[#E2E8F0] rounded-xl shadow-xs hover:shadow-sm hover:border-[#94A3B8]/50 transition-all active:scale-[0.98] disabled:opacity-70 cursor-pointer"
                        >
                            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                                <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615Z" />
                                <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18Z" />
                                <path fill="#FBBC05" d="M3.964 10.706A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.706V4.962H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.038l3.007-2.332Z" />
                                <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.962L3.964 7.294C4.672 5.163 6.656 3.58 9 3.58Z" />
                            </svg>
                            <span className="text-sm font-semibold text-[#475569]">Entrar com Google</span>
                        </button>
                    </div>
                )}

                <div className="mt-5 text-center text-xs text-[#475569] font-medium space-y-2">
                    {viewMode === 'login' && (
                        <p>
                            Não tem acesso?{' '}
                            <button onClick={() => switchView('signup')} className="text-[#131B4D] font-bold hover:underline">
                                Criar organização ou usar convite
                            </button>
                        </p>
                    )}
                    {viewMode === 'signup' && (
                        <p>
                            Já possui conta?{' '}
                            <button onClick={() => switchView('login')} className="text-[#131B4D] font-bold hover:underline">
                                Fazer login
                            </button>
                        </p>
                    )}
                    {viewMode === 'forgot' && (
                        <p>
                            Lembrou a senha?{' '}
                            <button onClick={() => switchView('login')} className="text-[#131B4D] font-bold hover:underline">
                                Voltar ao login
                            </button>
                        </p>
                    )}
                </div>

                <div className="mt-6 text-center border-t border-[#E2E8F0] pt-3.5">
                    <p className="text-[10px] text-[#94A3B8]">© 2026 SIGORA Sistema Integrado de Gestão Interna</p>
                </div>
            </div>
        </div>
    );
};

export default Login;
