// Prepara um ambiente de STAGING (banco Supabase separado) para testes logados
// sem risco em produção: aplica o schema-base + todas as migrations na ordem,
// registra as que passaram e cria o usuário de teste do smoke e2e.
//
// Uso (depois de criar o projeto grátis no painel do Supabase):
//   STAGING_PROJECT_REF=<ref-do-projeto-staging> \
//   STAGING_TARGET_CONFIRMED=<mesma-ref> \
//   SUPABASE_ACCESS_TOKEN=<token> \
//   STAGING_SERVICE_ROLE_KEY=<service_role do projeto STAGING> \
//   node scripts/staging-provision.mjs
//
// Opcional: STAGING_SUPABASE_URL, STAGING_ANON_KEY, STAGING_APP_URL,
//           E2E_TEST_EMAIL, E2E_TEST_PASSWORD.
// Nunca use credencial de produção aqui: o script recusa a ref de produção.
import { readdirSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const PROD_REF = 'lsxsbvtacopsvhwbdkhx';
const ref = (process.env.STAGING_PROJECT_REF || '').trim();
const token = (process.env.SUPABASE_ACCESS_TOKEN || '').trim();

if (process.argv.includes('--help')) {
  console.log('Uso: ver cabeçalho de scripts/staging-provision.mjs');
  process.exit(0);
}
if (!ref || ref === PROD_REF) {
  console.error('ERRO: STAGING_PROJECT_REF ausente ou igual à produção — recusando.');
  process.exit(1);
}
if ((process.env.STAGING_TARGET_CONFIRMED || '').trim() !== ref) {
  console.error('ERRO: defina STAGING_TARGET_CONFIRMED exatamente igual a STAGING_PROJECT_REF.');
  process.exit(1);
}
if (!token) {
  console.error('ERRO: defina SUPABASE_ACCESS_TOKEN (token de acesso do Supabase).');
  process.exit(1);
}

const supabaseUrl = (process.env.STAGING_SUPABASE_URL || `https://${ref}.supabase.co`).replace(/\/$/, '');

async function dbQuery(sql) {
  const resp = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const text = await resp.text();
  if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : [];
}

console.log(`Staging alvo: ${ref} (${supabaseUrl})`);

console.log('[1/3] schema-base...');
await dbQuery(readFileSync('scripts/staging-base-schema.sql', 'utf8'));

console.log('[2/3] migrations em ordem...');
const files = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort();
const ok = [];
const falhas = [];
for (const file of files) {
  const sql = readFileSync(`supabase/migrations/${file}`, 'utf8');
  try {
    await dbQuery(sql);
    ok.push(file);
    const version = file.split('_')[0];
    try {
      await dbQuery(
        `INSERT INTO supabase_migrations.schema_migrations (version, name, statements, created_by) ` +
        `VALUES ('${version}', '${file.replace(/\.sql$/, '').replace(/^\d+_/, '')}', ARRAY[$mig$${sql.replace(/\$mig\$/g, '')}$mig$]::text[], 'staging-provision') ` +
        `ON CONFLICT (version) DO NOTHING;`
      );
    } catch {
      // schema_migrations pode ainda não existir neste ambiente — segue sem registro.
    }
  } catch (err) {
    falhas.push({ file, erro: String(err.message).split('\n')[0] });
  }
}
console.log(`  aplicadas: ${ok.length}/${files.length}`);
for (const f of falhas) console.log(`  FALHA ${f.file}: ${f.erro}`);

console.log('[3/3] usuário de teste e2e...');
const email = (process.env.E2E_TEST_EMAIL || 'e2e-staging@example.invalid').trim();
const password = (process.env.E2E_TEST_PASSWORD || '').trim() || `Stg-${randomBytes(12).toString('base64url')}!`;
const serviceKey = (process.env.STAGING_SERVICE_ROLE_KEY || '').trim();
let userMsg = 'não criado (defina STAGING_SERVICE_ROLE_KEY do staging e rode de novo)';
if (serviceKey) {
  const resp = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { e2e_staging: true } }),
  });
  userMsg = resp.ok ? 'criado' : `resposta HTTP ${resp.status} (pode já existir — confira no painel)`;
}
console.log(`  usuário: ${userMsg}`);

console.log('\nVariáveis para o smoke logado (copie para o ambiente, nunca para produção):');
console.log(`E2E_BASE_URL=${(process.env.STAGING_APP_URL || 'http://127.0.0.1:4173').trim()}`);
console.log(`E2E_TEST_EMAIL=${email}`);
console.log(`E2E_TEST_PASSWORD=${password}`);
if (process.env.STAGING_ANON_KEY) console.log(`VITE_SUPABASE_URL=${supabaseUrl}`);
if (process.env.STAGING_ANON_KEY) console.log(`VITE_SUPABASE_ANON_KEY=${(process.env.STAGING_ANON_KEY || '').trim()}`);
console.log('\nBuild do frontend apontando p/ staging: defina VITE_SUPABASE_URL/ANON_KEY do staging e rode `npm run build && npm run preview`, depois `npm run test:e2e`.');
