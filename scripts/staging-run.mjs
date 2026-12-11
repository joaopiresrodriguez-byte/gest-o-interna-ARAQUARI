// Executa arquivos .sql (argv) num Postgres via variaveis de ambiente.
// Conexao: PGHOST PGPORT PGDATABASE PGUSER PGPASSWORD. Nao grava credenciais.
import { Client } from 'pg';
import { readFileSync } from 'node:fs';

const files = process.argv.slice(2);
if (!files.length) {
  console.error('Uso: node scripts/staging-run.mjs <arquivo.sql> [arquivo2.sql ...]');
  process.exit(1);
}
const { PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD } = process.env;
if (!PGHOST || !PGUSER || !PGPASSWORD) {
  console.error('Faltam PGHOST/PGUSER/PGPASSWORD no ambiente.');
  process.exit(1);
}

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
console.log(`Conectado em ${PGHOST} db=${PGDATABASE || 'postgres'}`);

let failed = 0;
for (const file of files) {
  const sql = readFileSync(file, 'utf8');
  try {
    await client.query(sql);
    console.log(`[OK] ${file}`);
  } catch (err) {
    failed++;
    console.log(`[ERRO] ${file}: ${String(err.message).split('\n')[0]}`);
  }
}

await client.end();
process.exit(failed ? 2 : 0);
