import test from 'node:test';
import assert from 'node:assert/strict';
import { parseForm, toProfile, toAd } from '../scripts/lib.mjs';

const body = o => Object.entries(o).map(([k, v]) => `### ${k}\n\n${v}`).join('\n\n');

test('legge il modulo di GitHub', () => {
  assert.deepEqual(parseForm('### A\n\nuno\n\n### B\n\n_No response_\n\n### C\n\nriga 1\nriga 2'), { A: 'uno', B: '', C: 'riga 1\nriga 2' });
});

test('profilo', () => {
  const issue = { number: 3, html_url: 'u', user: { login: 'marco' }, body: body({ Nome: 'Marco', Ruolo: 'Creator', Settore: 'Food', 'Profilo social principale': 'https://tiktok.com/@marco', 'Follower (facoltativo)': '412.000', 'Città': 'Palermo', 'Chi sei e cosa offri': 'Ricette', 'Contatto (facoltativo)': '_No response_' }) };
  const p = toProfile(issue);
  assert.equal(p.followers, 412000); assert.equal(p.social, 'https://tiktok.com/@marco'); assert.equal(p.contact, '');
  assert.equal(toProfile({ ...issue, body: issue.body.replace('https://tiktok.com/@marco', 'javascript:alert(1)') }).social, '', 'solo link https');
  assert.equal(toProfile({ ...issue, body: issue.body.replace('Creator', 'Hacker') }), null, 'ruolo non previsto');
  assert.equal(toProfile({ ...issue, body: issue.body.replace('Ricette', '_No response_') }), null, 'bio obbligatoria');
});

test('annuncio', () => {
  const issue = { number: 7, html_url: 'u', user: { login: 'anna' }, title: 'Annuncio: Reel crema solare', comments: 2, created_at: 't', body: body({ 'Nome azienda': 'Solea', Cerco: 'Creator', Settore: 'Beauty', 'Budget in euro (facoltativo)': '€ 1.500', 'Città': '_No response_', 'Descrizione della collaborazione': 'Due reel' }) };
  const a = toAd(issue);
  assert.equal(a.title, 'Reel crema solare'); assert.equal(a.budget, 1500); assert.equal(a.city, 'Remoto'); assert.equal(a.comments, 2);
  assert.equal(toAd({ ...issue, body: issue.body.replace('Solea', '') }), null);
});
