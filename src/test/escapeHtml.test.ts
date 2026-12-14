/**
 * escapeHtml.test.ts — F5-04: payload com markup/script é escapado antes de
 * ir para as janelas de impressão (document.write), sem deixar passar HTML.
 */
import { describe, it, expect } from 'vitest';
import { escapeHtml } from '../utils/escapeHtml';

describe('escapeHtml (F5-04)', () => {
    it('neutraliza tag de script e atributos', () => {
        expect(escapeHtml('<script>alert(1)</script>'))
            .toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
        expect(escapeHtml('<img src=x onerror="alert(1)">'))
            .toBe('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    });

    it('escapa & primeiro (sem dupla codificação explorável)', () => {
        expect(escapeHtml('a & b')).toBe('a &amp; b');
        expect(escapeHtml('&lt;script&gt;')).toBe('&amp;lt;script&amp;gt;');
    });

    it('escapa aspas simples e duplas', () => {
        expect(escapeHtml(`"aspas" e 'simples'`))
            .toBe('&quot;aspas&quot; e &#39;simples&#39;');
    });

    it('trata null/undefined/número sem quebrar', () => {
        expect(escapeHtml(null)).toBe('');
        expect(escapeHtml(undefined)).toBe('');
        expect(escapeHtml(0)).toBe('0');
        expect(escapeHtml(42)).toBe('42');
    });

    it('mantém texto comum intacto', () => {
        expect(escapeHtml('Araquari — 3º BBM, guarnição A')).toBe('Araquari — 3º BBM, guarnição A');
    });
});
