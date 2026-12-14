/**
 * backupMensal.test.ts — substitui o antigo sheetsSync.test.ts (Onda P0-Sync).
 * Valida apenas o construtor puro de CSV do backup mensal; as consultas ao
 * Supabase são isoladas por mock (a RLS real é exercitada no smoke de prod).
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../services/supabase', () => ({
    supabase: { from: vi.fn() },
}));

import { montarCSV } from '../services/backupMensalService';

describe('montarCSV (backup mensal)', () => {
    it('monta cabeçalho e linhas com separador ;', () => {
        const csv = montarCSV(['id', 'name'], [
            { id: 1, name: 'Alpha' },
            { id: 2, name: 'Bravo' },
        ]);
        expect(csv).toBe('"id";"name"\n"1";"Alpha"\n"2";"Bravo"');
    });

    it('escapa aspas internas duplicando-as', () => {
        const csv = montarCSV(['name'], [{ name: 'Guarnição "A"' }]);
        expect(csv).toContain('"Guarnição ""A"""');
    });

    it('trata null/undefined como célula vazia e undefined em coluna ausente', () => {
        const csv = montarCSV(['id', 'email'], [{ id: 1, email: null }, { id: 2 }]);
        expect(csv).toBe('"id";"email"\n"1";""\n"2";""');
    });

    it('serializa arrays (ex.: militares da escala) juntando com vírgula', () => {
        const csv = montarCSV(['data', 'militares'], [{ data: '2026-12-01', militares: [10, 20] }]);
        expect(csv).toContain('"10, 20"');
    });

    it('nunca inclui colunas fora da allowlist (ex.: portal_token fica de fora)', () => {
        const csv = montarCSV(['id', 'name'], [{ id: 1, name: 'Sem Token', portal_token: 'segredo' }]);
        expect(csv).not.toContain('segredo');
        expect(csv).not.toContain('portal_token');
    });
});
