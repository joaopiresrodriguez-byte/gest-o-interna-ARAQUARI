// Aplica migrations do Supabase (supabase/migrations) em ordem num banco
// Postgres usando o pacote `pg`. Uso local/staging apenas.
// Conexao via variaveis de ambiente: PGHOST PGPORT PGDATABASE PGUSER PGPASSWORD
// Nao grava credenciais em arquivo nem no git.
import { Client } from 'pg';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, '..', 'supabase', 'migrations');

const { PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD } = process.env;
if (!PGHOST || !PGUSER || !PGPASSWORD) {
  console.error('Faltam variaveis de ambiente: PGHOST PGUSER PGPASSWORD (e opcionais PGPORT PGDATABASE)');
  process.exit(1);
}

const PROD_REF = 'lsxsbvtacopsvhwbdkhx';
if (PGHOST.includes(PROD_REF) && process.env.I_UNDERSTAND_PROD !== 'SIM') {
  console.error(`RECUSADO: PGHOST aponta para o projeto de PRODUCAO (${PROD_REF}).`);
  console.error('Para aplicar em producao intencionalmente: I_UNDERSTAND_PROD=SIM node scripts/apply-staging.mjs');
  process.exit(1);
}
if (process.env.STAGING_TARGET_CONFIRMED !== PGHOST) {
  console.error('RECUSADO: confirme o alvo exato com STAGING_TARGET_CONFIRMED=<valor de PGHOST>.');
  console.error(`Alvo atual: ${PGHOST}`);
  process.exit(1);
}

const files = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort();

console.log(`Total de migrations: ${files.length}`);

const client = new Client({
  host: PGHOST,
  port: Number(PGPORT || 5432),
  database: PGDATABASE || 'postgres',
  user: PGUSER,
  password: PGPASSWORD,
  family: 4,
  ssl: { rejectUnauthorized: false },
});

await client.connect();
console.log(`Conectado em ${PGHOST} db=${PGDATABASE || 'postgres'} user=${PGUSER}`);

const applied = [];
const failed = [];

for (const file of files) {
  const sql = readFileSync(join(migrationsDir, file), 'utf8');
  try {
    await client.query(sql);
    applied.push(file);
    console.log(`[OK] ${file}`);
  } catch (err) {
    failed.push({ file, message: err.message });
    console.log(`[ERRO] ${file}: ${String(err.message).split('\n')[0]}`);
  }
}

console.log('\n=== RESUMO ===');
console.log(`Aplicadas: ${applied.length}/${files.length}`);
console.log(`Falhas: ${failed.length}`);
if (failed.length) {
  console.log('\nFalhas:');
  for (const f of failed) console.log(`  - ${f.file}: ${f.message.split('\n')[0]}`);
}

await client.end();
process.exit(failed.length ? 2 : 0);
