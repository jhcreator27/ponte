// Genera public/data.json dalle issue aperte: è il "database" che legge il sito.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { issues } from './github.mjs';
import { readProposal, readCreator, readApplication } from './lib.mjs';

const settings = JSON.parse(readFileSync('data/impostazioni.json', 'utf8'));
const open = await issues('state=open');
const skip = i => (i.labels || []).some(l => ['da-correggere', 'oltre-il-limite', 'doppione', 'non-disponibile', 'nascosto'].includes(l.name));
const has = (i, n) => (i.labels || []).some(l => l.name === n);
const today = new Date().toISOString().slice(0, 10);

const applicants = {};
for (const i of open.filter(i => has(i, 'candidatura') && !skip(i))) {
  const a = readApplication(i).data;
  if (a) applicants[a.proposal] = (applicants[a.proposal] || 0) + 1;
}
const proposals = open.filter(i => has(i, 'proposta') && !skip(i)).map(i => readProposal(i).data)
  .filter(p => p && p.deadline >= today).map(p => ({ ...p, applicants: applicants[p.number] || 0 }));
const creators = open.filter(i => has(i, 'creator') && !skip(i)).map(i => readCreator(i, settings).data).filter(Boolean);

mkdirSync('public', { recursive: true });
writeFileSync('public/data.json', JSON.stringify({
  generated: new Date().toISOString(), repo: process.env.GITHUB_REPOSITORY,
  proposals, creators, ads: settings.annunci || [], payLinks: settings.link_pagamento || {},
}));
console.log(`data.json: ${proposals.length} proposte, ${creators.length} creator`);
