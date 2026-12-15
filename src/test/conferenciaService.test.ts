// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { rpcMock, getUserMock, captureMock } = vi.hoisted(() => ({
    rpcMock: vi.fn(),
    getUserMock: vi.fn(),
    captureMock: vi.fn(),
}));

vi.mock('@sentry/react', () => ({ captureException: captureMock }));

vi.mock('../services/supabase', () => ({
    supabase: {
        auth: { getUser: getUserMock },
        rpc: rpcMock,
        from: () => ({
            select: () => ({
                eq: () => ({ maybeSingle: async () => ({ data: { organization_id: 'org-teste' } }) }),
            }),
        }),
    },
}));

import { salvarConferencia } from '../services/conferenciaService';

// F6-06: salvarConferencia delega tudo à RPC atômica registrar_conferencia_atomica
// e mantém o rascunho local quando o servidor falha (retorna false p/ o chamador avisar).
describe('salvarConferencia (RPC atômica)', () => {
    beforeEach(() => {
        rpcMock.mockReset();
        captureMock.mockReset();
        getUserMock.mockResolvedValue({
            data: { user: { id: 'u1', email: 'militar@cbmsc.sc.gov.br' } },
        });
        localStorage.clear();
    });

    it('chama a RPC com o payload completo e retorna true no sucesso', async () => {
        rpcMock.mockResolvedValue({ data: { ok: true }, error: null });

        const ok = await salvarConferencia({
            fleet_item_id: 'item-1',
            status: 'avariado',
            item_nome: 'Mangueira',
            reposto_reserva: true,
            quantidade_falta: 2,
            viatura_nome: 'ABTR 01',
        });

        expect(ok).toBe(true);
        expect(rpcMock).toHaveBeenCalledTimes(1);
        const [fn, args] = rpcMock.mock.calls[0];
        expect(fn).toBe('registrar_conferencia_atomica');
        expect(args.p_dados).toMatchObject({
            item_id: 'item-1',
            status: 'avariado',
            item_nome: 'Mangueira',
            reposto_reserva: true,
            quantidade_falta: 2,
            viatura_nome: 'ABTR 01',
        });
    });

    it('retorna false quando a RPC falha (rascunho local preservado p/ o chamador avisar)', async () => {
        rpcMock.mockResolvedValue({ data: null, error: { message: 'boom', code: '42501' } });

        const ok = await salvarConferencia({ fleet_item_id: 'item-2', status: 'ok' });

        expect(ok).toBe(false);
        expect(captureMock).toHaveBeenCalledTimes(1);
        const [, opts] = captureMock.mock.calls[0];
        expect(opts.tags).toMatchObject({ acao: 'conferencia_diaria' });
        expect(opts.extra).toMatchObject({ codigo: '42501' });
    });

    it('sem id de item retorna false sem chamar a RPC', async () => {
        const ok = await salvarConferencia({ status: 'ok' } as never);
        expect(ok).toBe(false);
        expect(rpcMock).not.toHaveBeenCalled();
    });
});
