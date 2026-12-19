// Prova schema, regole di accesso e limiti dei piani su un Postgres in memoria (PGlite)
// che imita l'ambiente Supabase: ruoli anon/authenticated/service_role e auth.uid().
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on all functions in schema auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`);
await db.exec(readFileSync('supabase/migrations/20261219120000_init.sql', 'utf8'));

const ids = {};
const uid = name => (ids[name] ??= `00000000-0000-0000-0000-${String(Object.keys(ids).length + 1).padStart(12, '0')}`);
async function as(name, sql, params = []) {
  await db.exec('reset role');
  if (name) {
    const id = uid(name);
    await db.query(`insert into auth.users values ($1, $2) on conflict do nothing`, [id, name + '@test.it']);
    await db.query(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)`, [id, JSON.stringify({ sub: id, email: name + '@test.it' })]);
    await db.exec('set role authenticated');
  } else {
    await db.query(`select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false)`);
    await db.exec('set role anon');
  }
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); }
}
const fails = async (p, re) => { await assert.rejects(p, re); };
const prop = `insert into proposals (title, description, category, platform, budget, deadline, city) values ('Reel crema', 'Due reel', 'Beauty', 'Instagram', 1000, '2099-01-01', 'Palermo') returning id`;

test('flusso completo e regole di accesso', async () => {
  await fails(as(null, prop), /permission denied|row-level security/);

  await as('brand1', `insert into profiles (id, role, name, company) values (auth.uid(), 'brand', 'Anna', 'Solea')`);
  await fails(as('brand1', `update profiles set plan = 'agency' where id = auth.uid()`), /permission denied/);
  await fails(as('brand1', `insert into profiles (id, role, name, company) values ('${uid('altro')}', 'brand', 'X', 'Y')`), /row-level security|foreign key/);
  const [{ id: p1 }] = await as('brand1', prop);
  await fails(as('brand1', prop), /UPGRADE:Il tuo piano consente 1 proposta attiva/);
  await fails(as('brand1', `update proposals set featured_until = now() + interval '9 days'`), /permission denied/);

  await as('creator1', `insert into profiles (id, role, name, category, platform, followers) values (auth.uid(), 'creator', 'Marco', 'Food', 'TikTok', 5000)`);
  await fails(as('creator1', prop), /Solo le aziende/);
  await as('creator1', `insert into applications (proposal_id, fee, message) values ($1, 300, 'Ciao!')`, [p1]);
  await fails(as('creator1', `insert into applications (proposal_id, fee, message) values ($1, 300, 'Ancora')`, [p1]), /duplicate key/);
  await as('creator1', `insert into messages (to_id, body) values ($1, 'Ciao')`, [uid('brand1')]);

  const list = await as(null, `select * from list_proposals('Beauty', null, 'crema', 'budget')`);
  assert.equal(list.length, 1);
  assert.equal(list[0].applicants, 1);
  assert.equal(list[0].brand, 'Solea');
  assert.deepEqual((await as(null, `select stats() as s`))[0].s, { proposals: 1, creators: 1, budget: 1000 });
  assert.equal((await as(null, `select * from list_creators(null, 'TikTok', null)`)).length, 1);
  assert.equal((await as(null, `select * from applications`)).length, 0, 'anon non vede candidature');
  await fails(as(null, `select * from billing`), /permission denied/);

  const apps = (await as('brand1', `select proposal_applications($1) as r`, [p1]))[0].r;
  assert.equal(apps.total, 1);
  await as('brand1', `select set_application_status($1, 'accepted')`, [apps.applications[0].id]);
  await as('brand1', `insert into messages (to_id, body) values ($1, 'Risposta')`, [uid('creator1')]);

  await as('brand2', `insert into profiles (id, role, name, company) values (auth.uid(), 'brand', 'B', 'Altra')`);
  await fails(as('brand2', `insert into messages (to_id, body) values ($1, 'Ciao')`, [uid('creator1')]), /UPGRADE:I messaggi diretti/);
  await fails(as('brand2', `select proposal_applications($1)`, [p1]), /Proposta non trovata/);
  await fails(as('brand2', `select set_application_status($1, 'rejected')`, [apps.applications[0].id]), /Candidatura non trovata/);
  assert.equal((await as('brand2', `update proposals set status = 'closed' where id = $1 returning id`, [p1])).length, 0, 'non chiude proposte altrui');
  assert.equal((await as('brand2', `select * from messages`)).length, 0);

  const act = (await as('creator1', `select my_activity() as a`))[0].a;
  assert.equal(act[0].status, 'accepted');
  const usage = (await as('creator1', `select my_usage() as u`))[0].u;
  assert.equal(usage.used, 1); assert.equal(usage.limit, 5); assert.equal(usage.admin, false);
  assert.equal((await as('creator1', `select my_messages() as m`))[0].m.length, 2);
  await fails(as('creator1', `select admin_overview()`), /Accesso riservato/);

  await as('brand1', `update proposals set status = 'closed' where id = $1`, [p1]);
  await fails(as('brand1', `update proposals set status = 'open' where id = $1`, [p1]), /non si può riaprire/);
  await as('brand1', prop); // chiusa la prima, se ne può pubblicare un'altra
});

test('piani pagati e limite candidature', async () => {
  await as('brand3', `insert into profiles (id, role, name, company) values (auth.uid(), 'brand', 'C', 'Tre')`);
  await db.query(`update profiles set plan = 'agency', plan_status = 'active' where id = $1`, [uid('brand3')]); // come fa il webhook Stripe
  const pids = [];
  for (let i = 0; i < 6; i++) pids.push((await as('brand3', prop))[0].id);
  await as('creator2', `insert into profiles (id, role, name, category, platform) values (auth.uid(), 'creator', 'Sara', 'Tech', 'YouTube')`);
  for (let i = 0; i < 5; i++) await as('creator2', `insert into applications (proposal_id, fee, message) values ($1, 50, 'm')`, [pids[i]]);
  await fails(as('creator2', `insert into applications (proposal_id, fee, message) values ($1, 50, 'm')`, [pids[5]]), /UPGRADE:Hai usato le 5 candidature/);
  await db.query(`update profiles set plan = 'premium' where id = $1`, [uid('creator2')]);
  await as('creator2', `insert into applications (proposal_id, fee, message) values ($1, 50, 'm')`, [pids[5]]);
  assert.equal((await as(null, `select premium from list_creators(null, null, 'Sara')`))[0].premium, true);
  await db.query(`update profiles set plan_status = 'past_due' where id = $1`, [uid('brand3')]);
  await fails(as('brand3', prop), /UPGRADE/, 'pagamento non riuscito: torna ai limiti gratuiti');
});

test('admin', async () => {
  await db.query(`insert into admins values ('boss@test.it')`);
  await as('boss', `select admin_add_ad('Corso UGC', 'Impara a creare contenuti', 'https://esempio.it', 'Scopri')`);
  await fails(as('boss', `select admin_add_ad('x', 'y', 'javascript:alert(1)', '')`), /check constraint/);
  assert.equal((await as(null, `select * from ads`)).length, 1);
  const o = (await as('boss', `select admin_overview() as o`))[0].o;
  assert.ok(o.brands >= 3);
  await as('boss', `select admin_hide('profile', $1)`, [uid('creator1')]);
  assert.equal((await as(null, `select * from list_creators(null, null, 'Marco')`)).length, 0);
});
