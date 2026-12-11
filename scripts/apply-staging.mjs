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
