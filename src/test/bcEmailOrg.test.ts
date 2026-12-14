/**
 * bcEmailOrg.test.ts — identidade por organização do e-mail de publicação BC
 * (Opção A multi-org): nome/unidade/assinatura, link &org= e senderName.
 * Testa só o helper puro; envio real é exercitado via proxy em prod.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../services/supabase', () => ({
    supabase: { from: vi.fn(), functions: { invoke: vi.fn() }, auth: { getUser: vi.fn() } },
}));

import { resolverIdentidadeEmailOrg } from '../services/bcEscalaService';

describe('resolverIdentidadeEmailOrg', () => {
    it('matriz: sem &org=, nome da unidade e senderName da unidade', () => {
        const r = resolverIdentidadeEmailOrg({
            nomeUnidade: 'CBMSC Araquari',
            nomeEstacao: '3º/1ª/7º BBM - Araquari/SC',
            slug: 'cbmsc-araquari',
        });
        expect(r.nomeOrg).toBe('CBMSC Araquari');
        expect(r.orgQuery).toBe('');
        expect(r.senderName).toBe('CBMSC Araquari - Gestão de Escalas');
        expect(r.assinatura).toBe('Comando 3º/1ª/7º BBM - Araquari/SC');
    });

    it('outra organização: link leva &org=<slug> e textos são da unidade dela', () => {
        const r = resolverIdentidadeEmailOrg({
            nomeUnidade: 'CBMSC Blumenau',
            nomeEstacao: '2º BBM',
            nomeOrganizacao: 'CBMSC',
            slug: 'cbmsc-blumenau',
        });
        expect(r.nomeOrg).toBe('CBMSC Blumenau');
        expect(r.orgQuery).toBe('&org=cbmsc-blumenau');
        expect(r.senderName).toBe('CBMSC Blumenau - Gestão de Escalas');
        expect(r.assinatura).toBe('Comando 2º BBM');
    });

    it('fallback sem orgInfo: comportamento atual da matriz', () => {
        const r = resolverIdentidadeEmailOrg();
        expect(r.nomeOrg).toBe('CBMSC Araquari');
        expect(r.orgQuery).toBe('');
        expect(r.assinatura).toBe('Comando CBMSC Araquari');
    });

    it('prioriza nomeOrganizacao quando unidade vazia e normaliza espaços; slug é URL-encoded', () => {
        const r = resolverIdentidadeEmailOrg({
            nomeUnidade: '   ',
            nomeOrganizacao: '  Corpo   de  Bombeiros ',
            nomeEstacao: ' ',
            slug: 'org x/y',
        });
        expect(r.nomeOrg).toBe('Corpo de Bombeiros');
        expect(r.assinatura).toBe('Comando Corpo de Bombeiros');
        expect(r.orgQuery).toBe('&org=org%20x%2Fy');
    });
});
