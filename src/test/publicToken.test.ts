/**
 * publicToken.test.ts — token de página pública: captura ?token= p/ a sessão
 * e limpa a barra de endereços (segredo fora de histórico/logs/referrer),
 * preservando os demais parâmetros da URL.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { capturePublicToken } from '../utils/publicToken';

function stubBrowser(href: string, stored: Record<string, string> = {}, throwsOnSet = false) {
    const store = new Map(Object.entries(stored));
    vi.stubGlobal('sessionStorage', {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
            if (throwsOnSet) throw new Error('storage indisponível');
            store.set(k, v);
        },
        removeItem: (k: string) => store.delete(k),
    });
    const replaceState = vi.fn();
    vi.stubGlobal('window', {
        location: { href },
        history: { replaceState },
    });
    return { store, replaceState };
}

describe('capturePublicToken', () => {
    beforeEach(() => vi.unstubAllGlobals());
    afterEach(() => vi.unstubAllGlobals());

    it('guarda o token da URL na sessão e limpa só o parâmetro token', () => {
        const { store, replaceState } = stubBrowser('https://app.exemplo/portal?token=segredo1&mes=2026-12');
        expect(capturePublicToken('segredo1', 'sigora_portal_token')).toBe('segredo1');
        expect(store.get('sigora_portal_token')).toBe('segredo1');
        expect(replaceState).toHaveBeenCalledWith({}, '', '/portal?mes=2026-12');
    });

    it('sem token na URL, devolve o guardado na sessão', () => {
        stubBrowser('https://app.exemplo/portal', { sigora_portal_token: 'guardado' });
        expect(capturePublicToken(null, 'sigora_portal_token')).toBe('guardado');
    });

    it('sem token na URL e nada na sessão, devolve vazio', () => {
        stubBrowser('https://app.exemplo/portal');
        expect(capturePublicToken(null, 'sigora_portal_token')).toBe('');
    });

    it('se a sessão falhar, ainda devolve o token da URL (sem quebrar a tela)', () => {
        stubBrowser('https://app.exemplo/portal?token=abc', {}, true);
        expect(capturePublicToken('abc', 'sigora_portal_token')).toBe('abc');
    });
});
