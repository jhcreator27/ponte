// Prova le rotte principali dell'API su un Postgres locale in memoria, con un login finto.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { NetlifyDB } from '@netlify/database-dev';

const db = new NetlifyDB();
process.env.NETLIFY_DB_URL = await db.start();
await db.applyMigrations('./netlify/database/migrations');

let current = null; // utente "loggato"
mock.module('@netlify/identity', { namedExports: { getUser: async () => current } });
const { default: handler } = await import('../netlify/functions/api.mjs');

const call = async (method, path, body) => {
  const r = await handler(new Request('http://x/api' + path, { method, body: body ? JSON.stringify(body) : undefined }));
  return { status: r.status, data: await r.json() };
};
const as = (id) => { current = id ? { id, email: id + '@test.it' } : null; };


test('flusso completo azienda → creator', async () => {
  as(null);
  assert.equal((await call('POST', '/proposals', {})).status, 401);

  as('brand1');
  assert.equal((await call('POST', '/proposals', { title: 'x' })).data.needProfile, true);
  assert.equal((await call('PUT', '/me', { role: 'brand', name: 'Anna', company: 'Solea' })).status, 200);
  const prop = { title: 'Reel crema solare', description: 'Due reel', category: 'Beauty', platform: 'Instagram', budget: 1000, deadline: '2099-01-01', city: 'Palermo' };
  const p1 = await call('POST', '/proposals', prop);
  assert.equal(p1.status, 200);
  const p2 = await call('POST', '/proposals', prop);
  assert.equal(p2.status, 402, 'Starter: una sola proposta attiva');
  assert.equal((await call('POST', '/proposals', { ...prop, budget: 10 })).status, 402); // il limite scatta prima

  as('creator1');
  await call('PUT', '/me', { role: 'creator', name: 'Marco', category: 'Food', platform: 'TikTok', followers: 5000, engagement: 6.5, price_from: 300 });
  assert.equal((await call('POST', '/proposals', prop)).status, 403);
  const ap = await call('POST', `/proposals/${p1.data.id}/apply`, { fee: 300, message: 'Ciao!' });
  assert.equal(ap.status, 200);
  assert.equal((await call('POST', `/proposals/${p1.data.id}/apply`, { fee: 300, message: 'Ancora' })).status, 409);
  assert.equal((await call('POST', '/messages', { to: 'brand1', body: 'Ciao' })).status, 200, 'il creator può scrivere a chi si è candidato');

  as(null);
  const list = await call('GET', '/proposals?sort=budget&cat=Beauty&q=crema');
  assert.equal(list.data.proposals.length, 1);
  assert.equal(list.data.proposals[0].applicants, 1);
  assert.deepEqual(await call('GET', '/stats').then(r => r.data), { proposals: 1, creators: 1, budget: 1000 });
  assert.equal((await call('GET', '/creators?plat=TikTok')).data.length, 1);

  as('brand1');
  const apps = await call('GET', `/proposals/${p1.data.id}/applications`);
  assert.equal(apps.data.total, 1);
  assert.equal((await call('POST', `/applications/${apps.data.applications[0].id}/status`, { status: 'accepted' })).status, 200);
  assert.equal((await call('POST', '/messages', { to: 'creator1', body: 'Risposta' })).status, 200, 'si può rispondere');
  as('brand2'); await call('PUT', '/me', { role: 'brand', name: 'B', company: 'Altra' });
  assert.equal((await call('POST', '/messages', { to: 'creator1', body: 'Ciao' })).status, 402, 'Starter non scrive per primo');
  assert.equal((await call('GET', `/proposals/${p1.data.id}/applications`)).status, 404, 'non vede proposte altrui');

  as('creator1');
  const act = await call('GET', '/me/activity');
  assert.equal(act.data.applications[0].status, 'accepted');
  const me = await call('GET', '/me');
  assert.deepEqual(me.data.usage, { used: 1, limit: 5 });
  assert.equal((await call('POST', '/checkout', { plan: 'premium' })).status, 503, 'senza Stripe: pagamenti in arrivo');
  assert.equal((await call('GET', '/admin')).status, 403);
});

test('limite 5 candidature al mese per creator Free', async () => {
  as('brand3'); await call('PUT', '/me', { role: 'brand', name: 'C', company: 'Tre' });
  const ids = [];
  // un'azienda Agency attiva per pubblicare più proposte
  const { getDatabase } = await import('@netlify/database');
  await getDatabase().sql`UPDATE profiles SET plan='agency', plan_status='active' WHERE user_id='brand3'`;
  for (let i = 0; i < 6; i++) ids.push((await call('POST', '/proposals', { title: 'P' + i, description: 'd', category: 'Tech', platform: 'YouTube', budget: 100, deadline: '2099-01-01' })).data.id);
  as('creator2'); await call('PUT', '/me', { role: 'creator', name: 'Sara', category: 'Tech', platform: 'YouTube' });
  for (let i = 0; i < 5; i++) assert.equal((await call('POST', `/proposals/${ids[i]}/apply`, { fee: 50, message: 'm' })).status, 200);
  const sixth = await call('POST', `/proposals/${ids[5]}/apply`, { fee: 50, message: 'm' });
  assert.equal(sixth.status, 402);
  assert.equal(sixth.data.upgrade, true);
});
