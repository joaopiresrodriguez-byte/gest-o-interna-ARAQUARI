// @vitest-environment jsdom
/**
 * components.test.tsx — Onda 5: componentes críticos em teste de tela.
 * Input (a11y: label/htmlFor, aria-invalid/describedby, role=alert) e
 * RouteErrorBoundary (fallback sem stack/mensagem do erro na tela).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Input } from '../components/ui/Input';
import { Button } from '../components/ui/Button';
import { FormWindow } from '../components/ui/FormWindow';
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

describe('Button', () => {
    it('usa text-on-primary na variante primary e respeita min-h-[44px]', () => {
        render(<Button variant="primary">Salvar</Button>);
        const btn = screen.getByRole('button', { name: 'Salvar' });
        expect(btn.className).toContain('text-on-primary');
        expect(btn.className).toContain('min-h-[44px]');
    });

    it('desabilita durante loading', () => {
        render(<Button loading>Enviando</Button>);
        const btn = screen.getByRole('button', { name: 'Enviando' }) as HTMLButtonElement;
        expect(btn.disabled).toBe(true);
    });
});

describe('FormWindow', () => {
    it('vincula aria-labelledby ao título e fecha com Escape', () => {
        const onClose = vi.fn();
        render(
            <FormWindow isOpen onClose={onClose} title="Nova Missão">
                <p>Conteúdo</p>
            </FormWindow>,
        );
        const dialog = screen.getByRole('dialog');
        const heading = screen.getByText('Nova Missão');
        expect(dialog.getAttribute('aria-labelledby')).toBe(heading.id);
        expect(screen.getByLabelText('Fechar janela').className).toContain('w-11 h-11');

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
