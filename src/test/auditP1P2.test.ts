/**
 * auditP1P2.test.ts — Testes das correções P1/P2 da auditoria:
 *  - isSchemaError: fallbacks legados só em erro de schema real
 *  - isActiveProfileStatus: gate fail-closed (só 'ativo' libera)
 *  - Refs de storage storage:// + parse de URLs públicas legadas (SupabaseService)
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../services/supabase', () => ({
    supabase: {
        storage: { from: vi.fn(() => ({ createSignedUrl: vi.fn(async () => ({ data: { signedUrl: 'https://signed.example/x' }, error: null })) })) },
        from: vi.fn(),
        auth: { getSession: vi.fn(async () => ({ data: { session: null } })) },
    },
}));

import { isSchemaError } from '../utils/schemaError';
import { isActiveProfileStatus } from '../config/tenant';
import { SupabaseService } from '../services/SupabaseService';

describe('isSchemaError', () => {
    it('reconhece códigos de schema ausente', () => {
        expect(isSchemaError({ code: '42703', message: 'column x does not exist' })).toBe(true);
        expect(isSchemaError({ code: '42P01', message: 'relation y does not exist' })).toBe(true);
        expect(isSchemaError({ code: 'PGRST204', message: 'column not found in schema cache' })).toBe(true);
    });
    it('não confunde erro operacional com schema', () => {
        expect(isSchemaError({ code: '23505', message: 'duplicate key value' })).toBe(false);
        expect(isSchemaError({ code: '42501', message: 'permission denied' })).toBe(false);
        expect(isSchemaError(null)).toBe(false);
        expect(isSchemaError(undefined)).toBe(false);
        expect(isSchemaError(new Error('network fetch failed'))).toBe(false);
    });
});

describe('isActiveProfileStatus (fail-closed)', () => {
    it('só libera status exatamente ativo', () => {
        expect(isActiveProfileStatus('ativo')).toBe(true);
        expect(isActiveProfileStatus('ATIVO')).toBe(false);
        expect(isActiveProfileStatus('inativo')).toBe(false);
        expect(isActiveProfileStatus('pendente')).toBe(false);
        expect(isActiveProfileStatus('')).toBe(false);
        expect(isActiveProfileStatus(null)).toBe(false);
        expect(isActiveProfileStatus(undefined)).toBe(false);
    });
});

describe('storage refs', () => {
    it('monta e reconhece refs storage://', () => {
        const ref = SupabaseService.getStorageRef('produto-fotos', 'produtos/abc.png');
        expect(ref).toBe('storage://produto-fotos/produtos/abc.png');
        expect(SupabaseService.isStorageRef(ref)).toBe(true);
        expect(SupabaseService.isStorageRef('https://x/y.png')).toBe(false);
        expect(SupabaseService.isStorageRef('')).toBe(false);
        expect(SupabaseService.isStorageRef(null)).toBe(false);
    });
    it('faz parse de ref nova e de URL pública legada', () => {
        expect(SupabaseService.parseStorageRef('storage://documentos-b1/b1/1/a.pdf'))
            .toEqual({ bucket: 'documentos-b1', path: 'b1/1/a.pdf' });
        const legacy = 'https://lsxsbvtacopsvhwbdkhx.supabase.co/storage/v1/object/public/produto-fotos/produtos/abc.png';
        expect(SupabaseService.parseStorageRef(legacy))
            .toEqual({ bucket: 'produto-fotos', path: 'produtos/abc.png' });
        const signed = 'https://lsxsbvtacopsvhwbdkhx.supabase.co/storage/v1/object/sign/documentos-b1/b1/1/a.pdf?token=t';
        expect(SupabaseService.parseStorageRef(signed))
            .toEqual({ bucket: 'documentos-b1', path: 'b1/1/a.pdf' });
        expect(SupabaseService.parseStorageRef('https://externo.example/foto.png')).toBeNull();
        expect(SupabaseService.parseStorageRef(null)).toBeNull();
    });
});
