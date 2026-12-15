// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));

vi.mock('sonner', () => ({ toast: { error: toastError } }));

import { imprimirDocumentoCautela } from '../utils/cautelaPdfGenerator';

describe('termo de cautela (popup bloqueado)', () => {
    beforeEach(() => {
        toastError.mockReset();
        Object.defineProperty(window, 'open', { value: () => null, configurable: true });
    });

    it('avisa via toast em vez de alert() quando o popup é bloqueado', () => {
        imprimirDocumentoCautela({} as never);
        expect(toastError).toHaveBeenCalledWith(
            expect.stringMatching(/permita pop-ups/),
        );
    });
});
