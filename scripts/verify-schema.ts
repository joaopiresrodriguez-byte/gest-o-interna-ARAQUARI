import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// Parse manual de .env.local (sem dependência 'dotenv' não declarada — F7-04)
const envContent = readFileSync(resolve(process.cwd(), '.env.local'), 'utf-8');
const envVars: Record<string, string> = {};
envContent.split('\n').forEach(line => {
    const match = line.match(/^([^=]+)=(.*)$/);
    if (match) envVars[match[1].trim()] = match[2].trim();
});

const supabaseUrl = envVars['VITE_SUPABASE_URL'];
const supabaseKey = envVars['VITE_SUPABASE_ANON_KEY'];

if (!supabaseUrl || !supabaseKey) {
    console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env.local');
    process.exit(1);
}

// Guarda anti-produção (F7-04): diagnóstico só roda em produção com confirmação explícita
const PROD_REF = 'lsxsbvtacopsvhwbdkhx';
if (supabaseUrl.includes(PROD_REF) && process.env.DIAGNOSTICO_PROD !== 'SIM') {
    console.error(`RECUSADO: ${supabaseUrl} é o projeto de PRODUÇÃO. Para diagnosticar em produção intencionalmente: DIAGNOSTICO_PROD=SIM npx tsx scripts/verify-schema.ts`);
    process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function checkTable(tableName: string) {
    console.log(`\n--- Checking ${tableName} ---`);
    const { data, error } = await supabase.from(tableName).select('*').limit(1);
    if (error) {
        console.error(`${tableName} Error:`, error.message);
    } else {
        console.log(`${tableName} Columns:`, data?.[0] ? Object.keys(data[0]) : 'No records found to infer columns');
    }
}

async function checkSchema() {
    const tables = [
        'personnel',
        'fleet',
        'social_posts',
        'materias_instrucao',
        'materias_apresentacoes',
        'materias_videos',
        'ssci_uso_documentos'
    ];

    for (const table of tables) {
        await checkTable(table);
    }
}

checkSchema();
