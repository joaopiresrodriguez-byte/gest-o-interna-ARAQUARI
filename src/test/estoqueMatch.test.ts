/**
 * estoqueMatch.test.ts — F6-05: débito da reserva casa por ID ou nome
 * normalizado EXATO e único; nunca por "parecido" (evita baixar o item errado).
 */
import { describe, it, expect } from 'vitest';
import { normalizarNomeItem, resolverItemEstoqueReserva } from '../services/estoqueAphService';

describe('normalizarNomeItem', () => {
    it('remove acentos, baixa caixa e colapsa espaços', () => {
        expect(normalizarNomeItem('  Bandagem   ELÁSTICA ')).toBe('bandagem elastica');
        expect(normalizarNomeItem('Seringa 10ml')).toBe('seringa 10ml');
        expect(normalizarNomeItem('')).toBe('');
    });
});

describe('resolverItemEstoqueReserva', () => {
    const itens = [
        { id: 'res-1', name: 'Bandagem Elástica' },
        { id: 'res-2', name: 'Seringa 10ml' },
        { id: 'via-1', name: 'Bandagem Elástica' },
    ];

    it('prioriza o ID quando informado', () => {
        const r = resolverItemEstoqueReserva(itens, 'nome qualquer', 'res-2');
        expect('item' in r && r.item.id).toBe('res-2');
    });

    it('casa por nome normalizado exato e único (com/sem acento)', () => {
        const r = resolverItemEstoqueReserva(itens.slice(0, 2), 'bandagem elastica');
        expect('item' in r && r.item.id).toBe('res-1');
    });

    it('nome duplicado no cadastro = erro explícito (não escolhe um)', () => {
        const r = resolverItemEstoqueReserva(itens, 'Bandagem Elástica');
        expect('erro' in r && r.erro).toContain('cadastros iguais');
    });

    it('nome parecido NÃO casa (sem fuzzy por contenção)', () => {
        const r = resolverItemEstoqueReserva(itens, 'Bandagem');
        expect('erro' in r && r.erro).toContain('não foi localizado');
    });
});
