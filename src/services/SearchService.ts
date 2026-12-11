import { supabase } from './supabase';

export interface SearchResult {
    title: string;
    snippet: string;
    url: string;
}

export const SearchService = {
    searchCBMSCWebsite: async (searchTerm: string): Promise<SearchResult[] | null> => {
        try {
            const { data, error } = await supabase.functions.invoke('ai-gateway', {
                body: { action: 'web_search', query: searchTerm },
            });
            if (error || !data || !Array.isArray(data.results)) {
                console.warn('[SearchService] Busca web indisponível via ai-gateway:', error?.message || 'sem resultados');
                return null;
            }
            return data.results as SearchResult[];
        } catch (error) {
            console.error('[SearchService] Error searching CBMSC website:', error);
            return null;
        }
    }
};
