/**
 * Trava anti-produção do E2E: recusa rodar contra o site publicado ou o
 * Supabase real — smoke automatizado só em staging/local (Onda 5).
 */
const PROD_HOSTS = [
    'gest-o-interna-araquari.vercel.app',
    'lsxsbvtacopsvhwbdkhx.supabase.co',
];

export default async function globalSetup() {
    const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:4173';
    let host = '';
    try {
        host = new URL(baseURL).host;
    } catch {
        throw new Error(`E2E_BASE_URL inválida: ${baseURL}`);
    }
    if (PROD_HOSTS.some((h) => host.includes(h))) {
        throw new Error(
            `E2E recusado em produção (${host}). Rode contra staging ou preview local.`,
        );
    }
}
