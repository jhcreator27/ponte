import test from 'node:test';
import assert from 'node:assert/strict';
import { parseForm, readProposal, readCreator, moderate } from '../scripts/lib.mjs';

const L = (...n) => n.map(name => ({ name }));
const body = o => Object.entries(o).map(([k, v]) => `### ${k}\n\n${v}`).join('\n\n');
const proposta = (n, user, extra = {}) => ({
  number: n, user: { login: user }, labels: L('proposta'), title: 'Proposta: Reel crema', html_url: 'u', created_at: '2026-12-19',
  body: body({ 'Nome azienda': 'Solea', Categoria: 'Beauty', Piattaforma: 'Instagram', 'Budget in euro': '1.500', 'Scadenza candidature': '2099-01-31', Città: '_No response_', 'Cosa chiedi ai creator': 'Due reel', Termini: '- [X] Accetto', ...extra }),
});
const candidatura = (n, user, prop) => ({ number: n, user: { login: user }, labels: L('candidatura'), body: body({ 'Numero della proposta': '#' + prop, 'Il tuo compenso in euro': '400', "Messaggio all'azienda": 'Ciao' }) });
const settings = { abbonati: { bigbrand: 'agency', marco: 'premium', furbo: 'inventato' } };

test('legge il modulo di GitHub', () => {
  assert.deepEqual(parseForm('### A\n\nuno\n\n### B\n\n_No response_\n\n### C\n\nriga 1\nriga 2'), { A: 'uno', B: '', C: 'riga 1\nriga 2' });
  const p = readProposal(proposta(3, 'anna')).data;
  assert.equal(p.budget, 1500); assert.equal(p.city, 'Remoto'); assert.equal(p.title, 'Reel crema'); assert.equal(p.featured, false);
  assert.match(readProposal(proposta(3, 'anna', { 'Budget in euro': 'tanti' })).error, /budget/);
  assert.match(readProposal(proposta(3, 'anna', { Categoria: 'Armi' })).error, /categoria/);
});

test('limite proposte per piano', () => {
  const open = [proposta(1, 'anna')];
  assert.equal(moderate(proposta(2, 'anna'), { settings, openIssues: open }).label, 'oltre-il-limite');
  assert.equal(moderate(proposta(1, 'anna'), { settings, openIssues: open }).ok, true, 'modificare la propria proposta va bene');
  assert.equal(moderate(proposta(9, 'bigbrand'), { settings, openIssues: [proposta(1, 'bigbrand'), proposta(2, 'bigbrand')] }).ok, true);
  assert.equal(moderate(proposta(2, 'furbo'), { settings, openIssues: [proposta(1, 'furbo')] }).ok, false, 'piano inesistente = gratuito');
  const bad = moderate(proposta(5, 'anna', { 'Scadenza candidature': '2020-01-01' }), { settings, openIssues: [] });
  assert.equal(bad.label, 'da-correggere'); assert.equal(bad.close, false);
});

test('candidature', () => {
  const open = [proposta(1, 'anna')];
  const ok = moderate(candidatura(5, 'sara', 1), { settings, openIssues: open, applicationsThisMonth: 1 });
  assert.equal(ok.ok, true); assert.equal(ok.notify.proposal, 1);
  assert.equal(moderate(candidatura(6, 'sara', 99), { settings, openIssues: open, applicationsThisMonth: 1 }).label, 'non-disponibile');
  assert.equal(moderate(candidatura(6, 'anna', 1), { settings, openIssues: open, applicationsThisMonth: 1 }).label, 'non-disponibile');
  assert.equal(moderate(candidatura(7, 'sara', 1), { settings, openIssues: [...open, candidatura(5, 'sara', 1)], applicationsThisMonth: 2 }).label, 'doppione');
  assert.equal(moderate(candidatura(8, 'sara', 1), { settings, openIssues: open, applicationsThisMonth: 6 }).label, 'oltre-il-limite');
  assert.equal(moderate(candidatura(8, 'marco', 1), { settings, openIssues: open, applicationsThisMonth: 40 }).ok, true, 'Premium illimitato');
});

test('profilo creator', () => {
  const c = { number: 4, user: { login: 'marco' }, labels: L('creator'), body: body({ Nome: 'Marco', 'Handle principale': '@marco', Categoria: 'Food', Piattaforma: 'TikTok', Follower: '412.000', 'Engagement in percentuale': '7,1', Bio: 'Ricette' }) };
  const d = readCreator(c, settings).data;
  assert.equal(d.followers, 412000); assert.equal(d.engagement, 7.1); assert.equal(d.premium, true);
  assert.equal(readCreator({ ...c, body: c.body.replace('7,1', '4.5') }, settings).data.engagement, 4.5);
  assert.equal(moderate({ ...c, number: 9 }, { settings, openIssues: [c] }).label, 'doppione');
});
