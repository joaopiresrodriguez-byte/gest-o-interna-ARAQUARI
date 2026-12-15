// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { rpcMock, getUserMock } = vi.hoisted(() => ({
    rpcMock: vi.fn(),
    getUserMock: vi.fn(),
}));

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
        rpcMock.mockResolvedValue({ data: null, error: { message: 'boom' } });

        const ok = await salvarConferencia({ fleet_item_id: 'item-2', status: 'ok' });

        expect(ok).toBe(false);
    });

    it('sem id de item retorna false sem chamar a RPC', async () => {
        const ok = await salvarConferencia({ status: 'ok' } as never);
        expect(ok).toBe(false);
        expect(rpcMock).not.toHaveBeenCalled();
    });
});
