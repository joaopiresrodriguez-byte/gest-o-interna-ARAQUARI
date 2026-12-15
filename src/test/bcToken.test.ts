import { describe, expect, it } from 'vitest';
import { expiracaoTokenBc, sha256HexBc } from '../services/bcEscalaService';

// F5-05: tokens BC novos gravam só hash+validade. Estes helpers precisam bater
// com o formato aceito pela RPC (encode(digest(token,'sha256'),'hex')) e com
// a expiração usada pela Edge/banco (dia 1º dois meses após a referência).
describe('token BC hash-only', () => {
    it('sha256HexBc produz o SHA-256 hex conhecido', async () => {
        await expect(sha256HexBc('abc')).resolves.toBe(
            'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
        );
    });

    it('expiracaoTokenBc vai para o fim do mês seguinte (inclusive virada de ano)', () => {
        expect(expiracaoTokenBc('2026-09')).toBe('2026-11-01T00:00:00.000Z');
        expect(expiracaoTokenBc('2026-12')).toBe('2027-02-01T00:00:00.000Z');
    });
});
