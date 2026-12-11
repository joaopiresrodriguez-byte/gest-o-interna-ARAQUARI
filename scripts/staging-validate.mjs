// Valida isolamento multi-tenant no STAGING simulando contextos de auth.
// Conexao via variaveis de ambiente (pooler session PGHOST/PGUSER/PGPASSWORD).
import pg from 'pg';

const PROD_REF = 'lsxsbvtacopsvhwbdkhx';
if ((process.env.PGHOST || '').includes(PROD_REF)) {
  console.error('RECUSADO: staging-validate nao roda no banco de PRODUCAO.');
  process.exit(1);
}
if (process.env.ALLOW_TEST_DATA !== '1') {
  console.error('RECUSADO: este script insere/apaga dados TEST-. Defina ALLOW_TEST_DATA=1 apenas contra staging.');
  process.exit(1);
}

const c = new pg.Client({
  host: process.env.PGHOST,
  port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE || 'postgres',
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
  family: 4,
  ssl: { rejectUnauthorized: false },
});

const ORG_A = '00000000-0000-0000-0000-000000000001';
const ORG_B = '22222222-2222-2222-2222-222222222222';
const USER_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? '[PASS]' : '[FAIL]'} ${name} ${extra}`);
  cond ? pass++ : fail++;
};

await c.connect();

// ---- seed (como postgres, bypass RLS) ----
await c.query(`INSERT INTO public.organizations (id, slug, name) VALUES ($1,'org-b','Org B') ON CONFLICT (id) DO NOTHING`, [ORG_B]);
await c.query(`INSERT INTO public.profiles (id, email, organization_id, is_manager, status) VALUES ($1,'a@staging.test',$2,true,'ativo') ON CONFLICT (id) DO NOTHING`, [USER_A, ORG_A]);
await c.query(`INSERT INTO public.profiles (id, email, organization_id, is_manager, status) VALUES ($1,'b@staging.test',$2,false,'ativo') ON CONFLICT (id) DO NOTHING`, [USER_B, ORG_B]);
await c.query(`DELETE FROM public.personnel WHERE name LIKE 'TEST-%'`);
await c.query(`INSERT INTO public.personnel (name, organization_id) VALUES ('TEST-A',$1),('TEST-B',$2)`, [ORG_A, ORG_B]);
await c.query(`DELETE FROM public.cautelas WHERE numero_cautela LIKE 'TEST-%'`);
await c.query(
  `INSERT INTO public.cautelas (numero_cautela, item_nome, solicitante, retirado_por, organization_id)
   VALUES ('TEST-CAUT-A','item teste','solicitante teste','retirante teste',$1),
          ('TEST-CAUT-B','item teste','solicitante teste','retirante teste',$2)`,
  [ORG_A, ORG_B],
);

async function asRole(role, sub, fn) {
  await c.query('BEGIN');
  try {
    const claims = sub ? JSON.stringify({ sub, role }) : JSON.stringify({ role });
    await c.query(`SELECT set_config('request.jwt.claims', $1, true)`, [claims]);
    await c.query(`SET LOCAL ROLE ${role}`);
    return await fn();
  } finally {
    await c.query('ROLLBACK');
  }
}

// 1. authenticated da org A ve so personnel da org A
{
  const rows = await asRole('authenticated', USER_A, async () =>
    (await c.query(`SELECT organization_id::text AS org FROM public.personnel WHERE name LIKE 'TEST-%'`)).rows);
  check('auth A SELECT personnel -> so org A', rows.length === 1 && rows[0].org === ORG_A, `(rows=[${rows.map(r => r.org).join(',')}])`);
}
// 2. authenticated da org B ve so personnel da org B
{
  const rows = await asRole('authenticated', USER_B, async () =>
    (await c.query(`SELECT organization_id::text AS org FROM public.personnel WHERE name LIKE 'TEST-%'`)).rows);
  check('auth B SELECT personnel -> so org B', rows.length === 1 && rows[0].org === ORG_B, `(rows=[${rows.map(r => r.org).join(',')}])`);
}
// 3. anon ve personnel SOMENTE da matriz (exposicao residual F5-7 confirmada)
{
  const rows = await asRole('anon', null, async () =>
    (await c.query(`SELECT organization_id::text AS org FROM public.personnel WHERE name LIKE 'TEST-%'`)).rows);
  check('anon SELECT personnel -> so matriz (esperado/residual)', rows.length === 1 && rows[0].org === ORG_A, `(rows=[${rows.map(r => r.org).join(',')}])`);
}
// 4. INSERT cross-tenant deve ser bloqueado (WITH CHECK)
{
  let blocked = false;
  try {
    await asRole('authenticated', USER_A, async () =>
      c.query(`INSERT INTO public.personnel (name, organization_id) VALUES ('TEST-X',$1)`, [ORG_B]));
  } catch (e) { blocked = /row-level security|policy/i.test(e.message || ''); }
  check('auth A INSERT personnel org B -> bloqueado', blocked);
}
// 5. SELECT profiles: manager A ve apenas profiles da org A
{
  const rows = await asRole('authenticated', USER_A, async () =>
    (await c.query(`SELECT organization_id::text AS org FROM public.profiles WHERE email LIKE '%@staging.test'`)).rows);
  check('auth A(manager) SELECT profiles -> so org A', rows.every(r => r.org === ORG_A) && rows.length >= 1, `(rows=[${rows.map(r => r.org).join(',')}])`);
}
// 6. anon SELECT cautelas -> so matriz
{
  const rows = await asRole('anon', null, async () =>
    (await c.query(`SELECT organization_id::text AS org FROM public.cautelas WHERE numero_cautela LIKE 'TEST-%'`)).rows);
  check('anon SELECT cautelas -> so matriz', rows.length === 1 && rows[0].org === ORG_A, `(rows=[${rows.map(r => r.org).join(',')}])`);
}

console.log(`\nResultado: ${pass} PASS, ${fail} FAIL`);
await c.end();
process.exit(fail ? 1 : 0);
