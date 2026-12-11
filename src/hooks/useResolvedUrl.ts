import { useEffect, useState } from 'react';
import { SupabaseService } from '../services/SupabaseService';

function syncUrlFor(stored?: string | null): string {
    if (!stored) return '';
    return SupabaseService.parseStorageRef(stored) ? '' : stored;
}

export function useResolvedUrl(stored?: string | null): string {
    const [resolved, setResolved] = useState<string>(() => syncUrlFor(stored));
    const [prevStored, setPrevStored] = useState(stored);

    // Ajuste durante o render quando a prop muda (padrão recomendado pelo React)
    if (stored !== prevStored) {
        setPrevStored(stored);
        setResolved(syncUrlFor(stored));
    }

    useEffect(() => {
        if (!stored || !SupabaseService.parseStorageRef(stored)) return;
        let cancelled = false;
        SupabaseService.resolveStorageUrl(stored).then(url => {
            if (!cancelled) setResolved(url);
        });
        return () => { cancelled = true; };
    }, [stored]);

    return resolved;
}
