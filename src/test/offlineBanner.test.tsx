// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { OfflineBanner } from '../components/OfflineBanner';

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

function definirOnline(valor: boolean) {
    Object.defineProperty(navigator, 'onLine', { value: valor, configurable: true });
}

describe('OfflineBanner', () => {
    it('não aparece quando há conexão', () => {
        definirOnline(true);
        render(<OfflineBanner />);
        expect(screen.queryByRole('status')).toBeNull();
    });

    it('aparece sem conexão e some quando a conexão volta', () => {
        definirOnline(false);
        render(<OfflineBanner />);
        expect(screen.getByRole('status').textContent).toMatch(/Sem conexão com a internet/);

        definirOnline(true);
        act(() => {
            window.dispatchEvent(new Event('online'));
        });
        expect(screen.queryByRole('status')).toBeNull();
    });
});
