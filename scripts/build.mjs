// Legge le issue aperte del repository e scrive site/data.json, il "database" letto dal sito.
import { writeFileSync } from 'node:fs';
import { toProfile, toAd } from './lib.mjs';

const repo = process.env.GITHUB_REPOSITORY, token = process.env.GITHUB_TOKEN;
async function gh(path, opts = {}) {
  const r = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    method: opts.method || 'GET', body: opts.body && JSON.stringify(opts.body),
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json' },
  });
  if (!r.ok) throw new Error(`GitHub ${r.status} su ${path}: ${await r.text()}`);
  return r.json();
}

// i moduli applicano solo etichette che esistono già: le creo se mancano
const have = new Set((await gh('/labels?per_page=100')).map(l => l.name));
for (const [name, color] of [['profilo', '0a5fe0'], ['annuncio', 'ffb800'], ['nascosto', '000000']])
  if (!have.has(name)) await gh('/labels', { method: 'POST', body: { name, color } });

async function open(label) {
  const all = [];
  for (let page = 1; ; page++) {
    const batch = await gh(`/issues?state=open&labels=${label}&per_page=100&page=${page}`);
    all.push(...batch.filter(i => !i.pull_request && !i.labels.some(l => l.name === 'nascosto')));
    if (batch.length < 100) return all;
  }
}

const profiles = (await open('profilo')).map(toProfile).filter(Boolean);
const ads = (await open('annuncio')).map(toAd).filter(Boolean);
writeFileSync('site/data.json', JSON.stringify({ generated: new Date().toISOString(), repo, profiles, ads }));
console.log(`${profiles.length} profili, ${ads.length} annunci`);
