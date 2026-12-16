import { useEffect, useState } from 'react';

/**
 * Banner "sem conexão" (Onda 6): aparece quando o aparelho fica offline
 * para avisar que ver o que já foi aberto funciona, mas salvar/alterar
 * precisa de internet — evita perda de preenchimento por engano.
 */
export function OfflineBanner() {
    const [online, setOnline] = useState<boolean>(
        typeof navigator === 'undefined' ? true : navigator.onLine,
    );

    useEffect(() => {
        const aoMudar = () => setOnline(navigator.onLine);
        window.addEventListener('online', aoMudar);
        window.addEventListener('offline', aoMudar);
        return () => {
            window.removeEventListener('online', aoMudar);
            window.removeEventListener('offline', aoMudar);
        };
    }, []);

    if (online) return null;

    return (
        <div
            role="status"
            aria-live="polite"
            className="fixed bottom-20 md:bottom-4 left-1/2 z-[99999] w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 rounded-xl bg-rose-700 px-4 py-3 text-white shadow-2xl"
        >
            <p className="flex items-start gap-2 text-sm font-semibold">
                <span className="material-symbols-outlined text-lg" aria-hidden="true">
                    wifi_off
                </span>
                <span>
                    Sem conexão com a internet. Você consegue ver o que já foi aberto,
                    mas salvar ou alterar informações precisa de internet — não feche
                    esta tela se estiver preenchendo algo importante.
                </span>
            </p>
        </div>
    );
}

export default OfflineBanner;
