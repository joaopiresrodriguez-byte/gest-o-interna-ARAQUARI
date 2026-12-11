import React, { createContext, useState, useEffect, useContext } from 'react';
import * as Sentry from '@sentry/react';
// accessibility: placeholder / aria-label - This file context does not render HTML forms directly.
import { supabase } from '../services/supabase';
import { Session, User } from '@supabase/supabase-js';
import { TenantSettings, Organization, SaasPlan } from '../services/types';
import { DEFAULT_TENANT_SETTINGS, DEFAULT_TENANT_ID, resolveTenantId } from '../config/tenant';
import { applyBrandThemeToRoot } from '../utils/colorExtractor';

export interface UserProfile {
    id: string;
    organization_id?: string;
    email: string;
    is_manager: boolean;
    is_super_admin?: boolean;
    p_avisos: 'reader' | 'editor' | null;
    p_operacional: 'reader' | 'editor' | null;
    p_ssci: 'reader' | 'editor' | null;
    p_pessoal: 'reader' | 'editor' | null;
    p_instrucao: 'reader' | 'editor' | null;
    p_logistica: 'reader' | 'editor' | null;
    p_social: 'reader' | 'editor' | null;
    // Google OAuth fields
    avatar_url?: string | null;
    full_name?: string | null;
    status?: string;
    provider?: string;
    updated_at?: string | null;
}

export type SaasFeatureKey = keyof SaasPlan['features'];

interface AuthContextType {
    session: Session | null;
    user: User | null;
    profile: UserProfile | null;
    organization: Organization | null;
    plan: SaasPlan | null;
    aiUsageCount: number;
    tenantSettings: TenantSettings;
    profileError: any; // Added for debugging
    loading: boolean;
    signOut: () => Promise<void>;
    refreshProfile: () => Promise<void>;
    refreshTenantSettings: () => Promise<void>;
    refreshOrganization: () => Promise<void>;
    canUseFeature: (feature: SaasFeatureKey) => boolean;
    isSubscriptionBlocked: boolean;
    daysLeftInTrial: number | null;
    isPasswordRecovery: boolean;
    setIsPasswordRecovery: (val: boolean) => void;
}

const AuthContext = createContext<AuthContextType>({
    session: null,
    user: null,
    profile: null,
    organization: null,
    plan: null,
    aiUsageCount: 0,
    tenantSettings: DEFAULT_TENANT_SETTINGS,
    profileError: null,
    loading: true,
    signOut: async () => { },
    refreshProfile: async () => { },
    refreshTenantSettings: async () => { },
    refreshOrganization: async () => { },
    canUseFeature: () => true,
    isSubscriptionBlocked: false,
    daysLeftInTrial: null,
    isPasswordRecovery: false,
    setIsPasswordRecovery: () => { },
});

// Limite de tempo de sessão: 24 horas (em milissegundos)
const SESSION_MAX_DURATION_MS = 24 * 60 * 60 * 1000;
const SESSION_START_KEY = 'cbmsc_session_start_time';

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
    const [session, setSession] = useState<Session | null>(null);
    const [user, setUser] = useState<User | null>(null);
    const [profile, setProfile] = useState<UserProfile | null>(null);
    const [organization, setOrganization] = useState<Organization | null>(null);
    const [plan, setPlan] = useState<SaasPlan | null>(null);
    const [aiUsageCount, setAiUsageCount] = useState<number>(0);
    const [tenantSettings, setTenantSettings] = useState<TenantSettings>(DEFAULT_TENANT_SETTINGS);
    const [profileError, setProfileError] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);

    const checkSessionExpiration = (): boolean => {
        const startTimeStr = localStorage.getItem(SESSION_START_KEY);
        if (!startTimeStr) return false;
        const startTime = parseInt(startTimeStr, 10);
        if (isNaN(startTime)) return false;
        const now = Date.now();
        if (now - startTime >= SESSION_MAX_DURATION_MS) {
            console.warn('[Segurança] Sessão atingiu o limite de 24 horas. Desconectando usuário...');
            localStorage.removeItem(SESSION_START_KEY);
            supabase.auth.signOut().catch(() => {});
            setSession(null);
            setUser(null);
            setProfile(null);
            setOrganization(null);
            setPlan(null);
            return true;
        }
        return false;
    };

    const updateRootBrandTheme = (primary?: string, secondary?: string) => {
        applyBrandThemeToRoot(primary, secondary);
    };

    const fetchTenantSettings = async (orgId?: string | null) => {
        try {
            const targetOrgId = resolveTenantId(orgId);
            if (!targetOrgId) {
                setTenantSettings(DEFAULT_TENANT_SETTINGS);
                updateRootBrandTheme(DEFAULT_TENANT_SETTINGS.primary_color, DEFAULT_TENANT_SETTINGS.secondary_color);
                return;
            }
            const { data, error } = await supabase
                .from('tenant_settings')
                .select('*')
                .eq('organization_id', targetOrgId)
                .maybeSingle();

            if (!error && data) {
                const settings: TenantSettings = {
                    ...DEFAULT_TENANT_SETTINGS,
                    ...data,
                    logo_url: data.logo_url || DEFAULT_TENANT_SETTINGS.logo_url,
                    terminology: data.terminology || DEFAULT_TENANT_SETTINGS.terminology,
                };
                setTenantSettings(settings);
                updateRootBrandTheme(settings.primary_color, settings.secondary_color);
            } else {
                setTenantSettings(DEFAULT_TENANT_SETTINGS);
                updateRootBrandTheme(DEFAULT_TENANT_SETTINGS.primary_color, DEFAULT_TENANT_SETTINGS.secondary_color);
            }
        } catch (err) {
            console.warn('Erro ao carregar tenant settings, usando padrão:', err);
            setTenantSettings(DEFAULT_TENANT_SETTINGS);
            updateRootBrandTheme(DEFAULT_TENANT_SETTINGS.primary_color, DEFAULT_TENANT_SETTINGS.secondary_color);
        }
    };

    const fetchOrganizationAndPlan = async (orgId?: string | null) => {
        try {
            const targetOrgId = resolveTenantId(orgId);
            if (!targetOrgId) return;
            const startOfMonth = new Date();
            startOfMonth.setDate(1);
            startOfMonth.setHours(0, 0, 0, 0);

            const [orgRes, aiRes] = await Promise.all([
                supabase.from('organizations').select('*').eq('id', targetOrgId).maybeSingle(),
                supabase
                    .from('ai_usage_logs')
                    .select('id', { count: 'exact', head: true })
                    .eq('organization_id', targetOrgId)
                    .gte('created_at', startOfMonth.toISOString()),
            ]);

            if (orgRes.data) {
                setOrganization(orgRes.data as Organization);
                Sentry.setTag('organization_id', (orgRes.data as Organization).id);
                const { data: planData } = await supabase
                    .from('saas_plans')
                    .select('*')
                    .eq('id', orgRes.data.plan_tier || 'starter')
                    .maybeSingle();
                if (planData) setPlan(planData as SaasPlan);
            }
            setAiUsageCount(aiRes.count || 0);
        } catch (err) {
            console.warn('Erro ao carregar organização/plano:', err);
        }
    };

    const fetchProfile = async (userId: string): Promise<UserProfile | null> => {
        try {
            const { data, error } = await supabase
                .from('profiles')
                .select('*')
                .eq('id', userId)
                .maybeSingle();

            if (error) {
                console.error('Error fetching profile:', error);
                setProfileError(error);
                setProfile(null);
                await fetchTenantSettings(null);
                return null;
            } else {
                setProfile(data);
                setProfileError(null);
                await Promise.all([
                    fetchTenantSettings(data?.organization_id),
                    fetchOrganizationAndPlan(data?.organization_id),
                ]);
                return data as UserProfile | null;
            }
        } catch (err) {
            console.error("Unexpected error in fetchProfile:", err);
            setProfileError(err);
            await fetchTenantSettings(null);
            return null;
        }
    };

    useEffect(() => {
        let mounted = true;

        const handleAuthChange = async (session: Session | null) => {
            if (!mounted) return;

            const currentUser = session?.user ?? null;

            // Se há usuário autenticado, verificar ou iniciar controle de 24 horas de sessão
            if (currentUser) {
                const isExpired = checkSessionExpiration();
                if (isExpired) return;

                if (!localStorage.getItem(SESSION_START_KEY)) {
                    localStorage.setItem(SESSION_START_KEY, Date.now().toString());
                }
            } else {
                localStorage.removeItem(SESSION_START_KEY);
            }

            setSession(session);
            setUser(currentUser);

            if (currentUser) {
                const loadedProfile = await fetchProfile(currentUser.id);
                // Registrar log de acesso utilizando organization_id já carregado no perfil
                if (loadedProfile?.organization_id) {
                    try {
                        await supabase.from('user_access_logs').insert({
                            user_id: currentUser.id,
                            user_email: currentUser.email || 'desconhecido@cbm.sc.gov.br',
                            accessed_at: new Date().toISOString(),
                            organization_id: loadedProfile.organization_id,
                        });
                    } catch (e) {
                        console.warn('Erro ao registrar log de acesso:', e);
                    }
                }
            } else {
                setProfile(null);
                setOrganization(null);
                setPlan(null);
                setAiUsageCount(0);
                setProfileError(null);
            }

            if (mounted) setLoading(false);
        };

        // Detect password recovery mode or error hash directly from URL hash
        const hash = window.location.hash;
        if (hash.includes('type=recovery')) {
            setIsPasswordRecovery(true);
        }

        // Get initial session explicitly to ensure loading state resolves
        supabase.auth.getSession().then(({ data: { session }, error }) => {
            if (error) {
                console.warn('Error fetching initial session:', error);
            }
            if (mounted) {
                handleAuthChange(session);
            }
        }).catch(err => {
            console.error('Failed to get session:', err);
            if (mounted) setLoading(false);
        });

        // Start auth state listener
        const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
            console.log("Auth Event:", _event, session?.user?.email);
            if (_event === 'SIGNED_IN') {
                localStorage.setItem(SESSION_START_KEY, Date.now().toString());
            } else if (_event === 'SIGNED_OUT') {
                localStorage.removeItem(SESSION_START_KEY);
            }

            if (_event === 'PASSWORD_RECOVERY') {
                setIsPasswordRecovery(true);
            }
            handleAuthChange(session);
        });

        // Intervalo periódico para expirar a sessão após 24h caso a aba fique aberta
        const sessionInterval = setInterval(() => {
            checkSessionExpiration();
        }, 60 * 1000); // Checa a cada 1 minuto

        return () => {
            mounted = false;
            clearInterval(sessionInterval);
            subscription.unsubscribe();
        };
    }, []);

    const refreshProfile = async () => {
        if (user) await fetchProfile(user.id);
    };

    const refreshTenantSettings = async () => {
        await fetchTenantSettings(profile?.organization_id);
    };

    const refreshOrganization = async () => {
        await fetchOrganizationAndPlan(profile?.organization_id);
    };

    const signOut = async () => {
        localStorage.removeItem(SESSION_START_KEY);
        await supabase.auth.signOut();
    };

    const isLifetimeOrg =
        organization?.subscription_status === 'lifetime' ||
        organization?.id === DEFAULT_TENANT_ID ||
        profile?.organization_id === DEFAULT_TENANT_ID;

    const daysLeftInTrial = React.useMemo(() => {
        if (isLifetimeOrg || organization?.subscription_status !== 'trialing' || !organization?.trial_ends_at) {
            return null;
        }
        const diffMs = new Date(organization.trial_ends_at).getTime() - Date.now();
        return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
    }, [organization, isLifetimeOrg]);

    const isSubscriptionBlocked = React.useMemo(() => {
        if (!organization || isLifetimeOrg) return false;
        if (!organization.is_active) return true;
        if (organization.subscription_status === 'canceled') return true;
        if (organization.subscription_status === 'trialing' && organization.trial_ends_at) {
            return new Date(organization.trial_ends_at).getTime() < Date.now();
        }
        return false;
    }, [organization, isLifetimeOrg]);

    const canUseFeature = (feature: SaasFeatureKey): boolean => {
        if (isLifetimeOrg) return true;
        if (!plan?.features) return true; // fallback não bloqueante enquanto carrega
        return Boolean(plan.features[feature]);
    };

    return (
        <AuthContext.Provider
            value={{
                session,
                user,
                profile,
                organization,
                plan,
                aiUsageCount,
                tenantSettings,
                profileError,
                loading,
                signOut,
                refreshProfile,
                refreshTenantSettings,
                refreshOrganization,
                canUseFeature,
                isSubscriptionBlocked,
                daysLeftInTrial,
                isPasswordRecovery,
                setIsPasswordRecovery,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};
