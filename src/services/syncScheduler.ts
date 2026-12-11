/**
 * syncScheduler.ts — Gerenciador de Sincronização em Segundo Plano
 *
 * Processa registros com sync_status = 'pending' ou 'failed' em todas as
 * tabelas sincronizadas, disparando re-tentativas assíncronas através da
 * Edge Function `sync-sheets` (Supabase).
 *
 * FLUXO:
 *   1. Dado salvo no Supabase com sync_status = 'pending'
 *   2. SyncScheduler chama a Edge Function sync-sheets
 *   3. Sucesso → sync_status = 'synced'
 *   4. Falha   → sync_status = 'failed', sync_error = mensagem
 *   5. Na próxima tentativa, registros 'failed' também são reprocessados
 *
 * SEGURANÇA: credenciais Google ficam nos Supabase Secrets — nunca no frontend.
 */

import { supabase } from './supabase';

// ─── Configuração ──────────────────────────────────────────────────────────────

const SUPABASE_URL  = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_ANON = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

// URL da Edge Function de sincronização com Sheets
const SYNC_SHEETS_URL  = `${SUPABASE_URL}/functions/v1/sync-sheets`;
// URL da Edge Function de sincronização com Google Calendar
const SYNC_CALENDAR_URL = `${SUPABASE_URL}/functions/v1/sync-calendar`;

const SYNC_INTERVAL_MS = 5 * 60 * 1000; // 5 minutos

let schedulerTimer: ReturnType<typeof setInterval> | null = null;

// ─── Tipos internos ────────────────────────────────────────────────────────────

export interface CalendarEventPayload {
    action: 'upsert' | 'delete' | 'clear_month';
    mes?: number;
    ano?: number;
    escalas?: unknown[];
    personnel?: unknown[];
}

// ─── Utilitários ──────────────────────────────────────────────────────────────

async function callEdgeFunction(
    url: string,
    payload: Record<string, unknown>,
): Promise<{ ok: boolean; error?: string }> {
    try {
        // P0: usa o JWT do usuário logado (Edge exige usuário ativo); anon só como legado dual-mode.
        let accessToken: string = SUPABASE_ANON;
        try {
            const { data } = await supabase.auth.getSession();
            if (data?.session?.access_token) accessToken = data.session.access_token;
        } catch { /* mantém anon legado */ }
        const res = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${accessToken}`,
            },
            body: JSON.stringify(payload),
        });
        if (!res.ok) {
            const text = await res.text().catch(() => '');
            return { ok: false, error: `HTTP ${res.status}: ${text}` };
        }
        const json = await res.json().catch(() => null) as { ok?: boolean; error?: string } | null;
        if (!json || json.ok !== true) {
            return { ok: false, error: json?.error || 'Resposta vazia ou ok:false da Edge Function.' };
        }
        return { ok: true };
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
}

const SYNC_MAX_ATTEMPTS = 10;
const SYNC_CLAIM_STALE_MS = 10 * 60 * 1000;

function backoffMs(attempts: number): number {
    const minutes = Math.min(60, Math.pow(2, Math.max(0, attempts - 1)));
    return minutes * 60 * 1000;
}

function isSchemaMissingError(error: unknown): boolean {
    const e = error as { code?: string; message?: string } | null;
    if (!e) return false;
    return e.code === 'PGRST204' || /sync_attempts|sync_next_retry_at|sync_claimed_at|does not exist|column/i.test(e.message || '');
}

async function updateSyncRecord(
    table: string,
    id: string | number,
    payload: Record<string, unknown>,
): Promise<string | null> {
    const { error } = await supabase
        .from(table)
        .update(payload as Record<string, unknown>)
        .eq('id', id);
    if (!error) return null;
    if (isSchemaMissingError(error)) {
        const legacy: Record<string, unknown> = {};
        if ('sync_status' in payload) legacy.sync_status = payload.sync_status;
        if ('sync_error' in payload) legacy.sync_error = payload.sync_error;
        if (Object.keys(legacy).length === 0) return null;
        const { error: legacyError } = await supabase.from(table).update(legacy).eq('id', id);
        return legacyError ? String((legacyError as { message?: string }).message || legacyError) : null;
    }
    return String((error as { message?: string }).message || error);
}

// ─── Processamento por Tabela ──────────────────────────────────────────────────

const SYNC_TABLES = [
    'personnel',
    'personnel_vacations',
    'disciplinary_records',
    'b1_courses',
    'fleet',
    'training_schedule',
] as const;

async function processPendingForTable(table: string): Promise<number> {
    const { data, error } = await supabase
        .from(table)
        .select('*')
        .in('sync_status', ['pending', 'failed'])
        .limit(50);

    if (error || !data || data.length === 0) return 0;

    const now = Date.now();
    let processed = 0;
    for (const record of data) {
        const attempts = Number(record.sync_attempts) || 0;
        if (attempts >= SYNC_MAX_ATTEMPTS) continue;
        if (record.sync_next_retry_at && new Date(record.sync_next_retry_at as string).getTime() > now) continue;
        if (record.sync_claimed_at && now - new Date(record.sync_claimed_at as string).getTime() < SYNC_CLAIM_STALE_MS) continue;

        const recordId = record.id as string | number;
        const claimError = await updateSyncRecord(table, recordId, {
            sync_attempts: attempts + 1,
            sync_claimed_at: new Date().toISOString(),
        });
        if (claimError) continue;

        const result = await callEdgeFunction(SYNC_SHEETS_URL, { table, record });
        if (result.ok) {
            const updError = await updateSyncRecord(table, recordId, {
                sync_status: 'synced',
                sync_error: null,
                sync_next_retry_at: null,
                sync_claimed_at: null,
            });
            if (updError) {
                console.warn(`[SyncScheduler] Falha ao marcar "${recordId}" (${table}) como synced:`, updError);
                continue;
            }
        } else {
            const nextRetry = new Date(Date.now() + backoffMs(attempts + 1)).toISOString();
            const updError = await updateSyncRecord(table, recordId, {
                sync_status: 'failed',
                sync_error: result.error || 'Erro desconhecido',
                sync_next_retry_at: nextRetry,
                sync_claimed_at: null,
            });
            if (updError) {
                console.warn(`[SyncScheduler] Falha ao marcar "${recordId}" (${table}) como failed:`, updError);
            }
        }
        processed++;
    }
    return processed;
}

// ─── API Pública — Sheets ──────────────────────────────────────────────────────

/**
 * Processa todos os registros pendentes/falhados.
 */
export async function syncPendingRecords(): Promise<{ total: number }> {
    let total = 0;
    for (const table of SYNC_TABLES) {
        try {
            const count = await processPendingForTable(table);
            if (count > 0) {
                console.log(`✅ [SyncScheduler] ${count} registro(s) em "${table}"`);
            }
            total += count;
        } catch (err) {
            console.warn(`⚠️ [SyncScheduler] Erro ao processar "${table}":`, err);
        }
    }
    return { total };
}

/**
 * Marca um registro como pending e dispara sync imediato (fire-and-forget).
 */
export async function triggerSync(table: string, id: string | number): Promise<void> {
    await updateSyncRecord(table, id, {
        sync_status: 'pending',
        sync_error: null,
        sync_attempts: 0,
        sync_next_retry_at: null,
        sync_claimed_at: null,
    });

    syncPendingRecords().catch(() => { /* reprocessado no próximo ciclo */ });
}

/**
 * Sinaliza à Edge Function para deletar uma linha da planilha.
 */
export async function deleteFromSheets(
    table: string,
    keyValue: string,
): Promise<void> {
    const result = await callEdgeFunction(SYNC_SHEETS_URL, {
        action: 'delete',
        table,
        keyValue,
    });
    if (!result.ok) {
        console.warn(`[SyncScheduler] Falha ao deletar "${keyValue}" (${table}):`, result.error);
    }
}

// ─── API Pública — Calendar ────────────────────────────────────────────────────

/**
 * Envia eventos de escala para o Google Calendar via Edge Function.
 * Não requer OAuth do usuário — usa Service Account na Edge Function.
 */
export async function syncCalendar(payload: CalendarEventPayload): Promise<{ ok: boolean; error?: string }> {
    return callEdgeFunction(SYNC_CALENDAR_URL, payload as unknown as Record<string, unknown>);
}

// ─── Scheduler Automático ─────────────────────────────────────────────────────

export function startSyncScheduler(): void {
    if (schedulerTimer) return;
    schedulerTimer = setInterval(() => {
        syncPendingRecords().catch(err =>
            console.warn('[SyncScheduler] Ciclo de sync falhou:', err)
        );
    }, SYNC_INTERVAL_MS);
    console.log('[SyncScheduler] Iniciado — intervalo de 5 minutos.');
}

export function stopSyncScheduler(): void {
    if (schedulerTimer) {
        clearInterval(schedulerTimer);
        schedulerTimer = null;
    }
}
