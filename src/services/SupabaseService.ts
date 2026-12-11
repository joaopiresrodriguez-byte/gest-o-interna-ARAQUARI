import { supabase } from './supabase';
import { FleetService } from './fleetService';
import { OperationalService } from './operationalService';
import { LogisticsService } from './logisticsService';
import { PersonnelService } from './personnelService';
import { SSCIService } from './ssciService';
import { SocialService } from './socialService';
import { InstructionService } from './instructionService';
import * as Types from './types';

// Re-export types for convenience
export * from './types';

export const SupabaseService = {
    // Core/Storage (Keeping here for now or moving to a CoreService)
    uploadFile: async (bucket: string, path: string, file: File) => {
        const { data, error } = await supabase.storage.from(bucket).upload(path, file, {
            upsert: true
        });
        if (error) throw error;
        return data;
    },

    getPublicUrl: (bucket: string, path: string) => {
        const { data } = supabase.storage.from(bucket).getPublicUrl(path);
        return data.publicUrl;
    },

    getStorageRef: (bucket: string, path: string) => `storage://${bucket}/${path}`,

    parseStorageRef: (stored?: string | null): { bucket: string; path: string } | null => {
        if (!stored) return null;
        if (stored.startsWith('storage://')) {
            const rest = stored.slice('storage://'.length);
            const slash = rest.indexOf('/');
            if (slash <= 0) return null;
            return { bucket: rest.slice(0, slash), path: decodeURIComponent(rest.slice(slash + 1)) };
        }
        const match = stored.match(/\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/(.+?)(?:\?.*)?$/);
        if (match) {
            return { bucket: match[1], path: decodeURIComponent(match[2]) };
        }
        return null;
    },

    isStorageRef: (stored?: string | null): boolean => {
        return SupabaseService.parseStorageRef(stored) !== null;
    },

    resolveStorageUrl: async (stored?: string | null, expiresInSeconds = 3600): Promise<string> => {
        if (!stored) return '';
        const parsed = SupabaseService.parseStorageRef(stored);
        if (!parsed) return stored;
        const { data, error } = await supabase.storage.from(parsed.bucket).createSignedUrl(parsed.path, expiresInSeconds);
        if (error || !data?.signedUrl) return stored.startsWith('http') ? stored : '';
        return data.signedUrl;
    },

    getTodayDate: () => new Date().toISOString().split('T')[0],

    // Fleet & Conference
    ...FleetService,

    // Operational & Missions
    ...OperationalService,

    // Logistics & B4
    ...LogisticsService,

    // Personnel & B1
    ...PersonnelService,

    // Instruction & B3
    ...InstructionService,

    // Social & B5
    ...SocialService,

    // SSCI
    ...SSCIService,

    // Add specific missing methods or overrides if needed
    getMissionsForToday: async (): Promise<Types.DailyMission[]> => {
        const hoje = new Date().toISOString().split('T')[0];
        return OperationalService.getDailyMissions({
            data: hoje,
            status: ['agendada', 'em_andamento']
        });
    },

    // Instruction overrides/proxies
    getDailyChecklists: async () => FleetService.getDailyChecklists(),
    getCourses: async () => InstructionService.getMateriasInstrucao(),
    addCourse: async (materia: any) => InstructionService.addMateriaInstrucao({
        name: materia.name,
        credit_hours: materia.hours,
        category: materia.category
    }),
};
