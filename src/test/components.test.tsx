// @vitest-environment jsdom
/**
 * components.test.tsx — Onda 5: componentes críticos em teste de tela.
 * Input (a11y: label/htmlFor, aria-invalid/describedby, role=alert) e
 * RouteErrorBoundary (fallback sem stack/mensagem do erro na tela).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Input } from '../components/ui/Input';
import { RouteErrorBoundary } from '../components/RouteErrorBoundary';

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

describe('Input', () => {
    it('associa label ao campo e propaga onChange com o valor', () => {
        const onChange = vi.fn();
        render(<Input label="Nome do militar" value="" onChange={onChange} />);
        const field = screen.getByLabelText('Nome do militar');
        fireEvent.change(field, { target: { value: 'Sd BM Silva' } });
        expect(onChange).toHaveBeenCalledWith('Sd BM Silva');
    });

    it('estado de erro: aria-invalid, aria-describedby e role=alert', () => {
        render(<Input label="E-mail" value="x" onChange={() => undefined} error="E-mail inválido" />);
        const field = screen.getByLabelText('E-mail');
        expect(field.getAttribute('aria-invalid')).toBe('true');
        const describedBy = field.getAttribute('aria-describedby');
        expect(describedBy).toBeTruthy();
        const alert = screen.getByRole('alert');
        expect(alert.id).toBe(describedBy);
        expect(alert.textContent).toContain('E-mail inválido');
    });
});

function Bomb({ chunk = false }: { chunk?: boolean }) {
    const err = new Error(chunk ? 'Loading chunk 42 failed' : 'boom-stack-secret');
    if (chunk) err.name = 'ChunkLoadError';
    throw err;
}

describe('RouteErrorBoundary', () => {
    it('renderiza filho saudável sem fallback', () => {
        render(
            <RouteErrorBoundary>
                <p>conteúdo ok</p>
            </RouteErrorBoundary>,
        );
        expect(screen.getByText('conteúdo ok')).toBeTruthy();
    });

    it('erro comum: fallback genérico SEM stack nem mensagem do erro', () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        render(
            <RouteErrorBoundary>
                <Bomb />
            </RouteErrorBoundary>,
        );
        expect(screen.getByText('Ops! Algo deu errado')).toBeTruthy();
        expect(screen.queryByText(/boom-stack-secret/)).toBeNull();
        expect(screen.getByText('Recarregar Página')).toBeTruthy();
    });

    it('erro de chunk: orienta recarregar para a nova versão', () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        render(
            <RouteErrorBoundary>
                <Bomb chunk />
            </RouteErrorBoundary>,
        );
        expect(screen.getByText('Nova versão disponível')).toBeTruthy();
        expect(screen.queryByText(/Loading chunk/)).toBeNull();
    });
});
