// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ModalEdicao } from '../components/shared/ModalEdicao';

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

function renderModal(onCancelar = vi.fn()) {
    render(
        <ModalEdicao titulo="Editar item" aberto salvando={false} erro={null} onSalvar={vi.fn()} onCancelar={onCancelar}>
            <input aria-label="Nome" />
        </ModalEdicao>
    );
    return onCancelar;
}

describe('ModalEdicao (teclado)', () => {
    it('foco inicial vai para dentro do modal e Tab circula entre os botoes', () => {
        renderModal();
        const salvar = screen.getByText(/Salvar Alterações/);
        expect(document.activeElement).not.toBe(document.body);
        expect(screen.getByRole('dialog').contains(salvar)).toBe(true);

        salvar.focus();
        fireEvent.keyDown(document, { key: 'Tab' });
        expect(document.activeElement).not.toBe(salvar);
    });

    it('Escape cancela', () => {
        const onCancelar = renderModal();
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onCancelar).toHaveBeenCalledTimes(1);
    });

    it('devolve o foco ao elemento anterior ao fechar', () => {
        const trigger = document.createElement('button');
        trigger.textContent = 'abrir';
        document.body.appendChild(trigger);
        trigger.focus();

        const { unmount } = render(
            <ModalEdicao titulo="Editar item" aberto salvando={false} erro={null} onSalvar={vi.fn()} onCancelar={vi.fn()}>
                <input aria-label="Nome" />
            </ModalEdicao>
        );
        expect(document.activeElement).not.toBe(trigger);
        unmount();
        expect(document.activeElement).toBe(trigger);
        trigger.remove();
    });
});
