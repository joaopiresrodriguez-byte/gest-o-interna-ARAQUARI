export function isSchemaError(error: unknown): boolean {
    if (!error || typeof error !== 'object') return false;
    const e = error as { code?: string; message?: string };
    if (e.code) {
        return ['42703', '42P01', 'PGRST204', 'PGRST202', 'PGRST205'].includes(e.code);
    }
    return /column|does not exist|schema cache|could not find/i.test(e.message || '');
}
