import test from 'node:test';
import assert from 'node:assert/strict';
import { limits, priceEnv } from '../netlify/lib/plans.mjs';

test('piano pagato attivo dà i limiti del piano', () => {
  assert.equal(limits({ role: 'brand', plan: 'business', plan_status: 'active' }).proposals, 10);
  assert.equal(limits({ role: 'creator', plan: 'premium', plan_status: 'active' }).appsPerMonth, Infinity);
});

test('abbonamento non pagato torna ai limiti gratuiti', () => {
  assert.equal(limits({ role: 'brand', plan: 'agency', plan_status: 'past_due' }).proposals, 1);
  assert.equal(limits({ role: 'creator', plan: 'premium', plan_status: 'canceled' }).appsPerMonth, 5);
});

test('piano sconosciuto non sblocca nulla', () => {
  assert.equal(limits({ role: 'brand', plan: 'premium', plan_status: 'active' }).proposals, 1);
});

test('nome variabile prezzo', () => {
  assert.equal(priceEnv('prostudio', 'year'), 'STRIPE_PRICE_PROSTUDIO_Y');
  assert.equal(priceEnv('business', 'month'), 'STRIPE_PRICE_BUSINESS_M');
});
