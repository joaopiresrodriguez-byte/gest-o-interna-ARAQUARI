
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
const supabaseAnonKey = envVars['VITE_SUPABASE_ANON_KEY'];

if (!supabaseUrl || !supabaseAnonKey) {
    console.error('Missing Supabase credentials in .env.local');
    process.exit(1);
}

// Guarda anti-produção (F7-04): diagnóstico só roda em produção com confirmação explícita
const PROD_REF = 'lsxsbvtacopsvhwbdkhx';
if (supabaseUrl.includes(PROD_REF) && process.env.DIAGNOSTICO_PROD !== 'SIM') {
    console.error(`RECUSADO: ${supabaseUrl} é o projeto de PRODUÇÃO. Para diagnosticar em produção intencionalmente: DIAGNOSTICO_PROD=SIM npx tsx scripts/diagnose_supabase.ts`);
    process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function diagnose() {
    console.log('--- Diagnosing Tables ---');

    const tables = ['pending_notices', 'personnel', 'escalas', 'fleet'];

    for (const table of tables) {
        console.log(`\nTable: ${table}`);
        const { data, error } = await supabase.from(table).select('*').limit(1);

        if (error) {
            console.error(`Error fetching ${table}:`, error.message);
            if (error.message.includes('column')) {
                console.log('Hint: Possible missing column or rename issue.');
            }
        } else if (data && data.length > 0) {
            console.log('Columns found:', Object.keys(data[0]).join(', '));
        } else {
            console.log('Table exists but is empty.');
            // Try to get columns anyway if empty
            const { error: colError } = await supabase.from(table).select('*').limit(0);
            if (!colError) {
                // Note: select * limit 0 might not give keys in some drivers but let's see
            }
        }
    }

    console.log('\n--- Checking Personnel Status ---');
    const { data: personnel } = await supabase.from('personnel').select('name, status, war_name');
    if (personnel) {
        console.log('Total personnel:', personnel.length);
        const statuses = personnel.reduce((acc: any, p) => {
            acc[p.status] = (acc[p.status] || 0) + 1;
            return acc;
        }, {});
        console.log('Statuses count:', statuses);
    }
}

diagnose();
