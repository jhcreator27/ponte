import { PLANS, CATEGORIES, PLATFORMS } from './lib/plans.mjs';

// I dati arrivano da data.json, generato dalle issue del repository GitHub a ogni modifica.
// Pubblicare, candidarsi e creare il profilo aprono i moduli di GitHub.
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = n => '€ ' + Number(n).toLocaleString('it-IT', { maximumFractionDigits: 2 });
const COL = ['#0a5fe0', '#e08a00', '#0b1d48', '#2f7d5b', '#6b3dbd', '#d6342a', '#0d7680', '#6b4b16'];
const color = c => COL[Math.max(0, CATEGORIES.indexOf(c))];
const ini = s => String(s || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
const fmtF = n => n >= 1000 ? (n / 1000).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + 'k' : String(n);
const daysLeft = d => Math.ceil((new Date(d + 'T23:59') - new Date()) / 864e5);
const safeUrl = u => /^https:\/\/\S+$/.test(u || '') ? u : '';

const FEATURES = {
  brand: { free: ['1 proposta aperta', 'Candidature illimitate', 'Notifiche per ogni candidatura'], business: ['10 proposte aperte', '1 proposta in evidenza al mese', 'Supporto via email'], agency: ['Proposte illimitate', 'Più brand con un solo account', 'Supporto dedicato'] },
  creator: { free: ['5 candidature al mese', 'Profilo pubblico'], premium: ['Candidature illimitate', 'Badge Premium', 'Primo nei risultati di ricerca'], prostudio: ['Tutto di Premium', 'Profilo in evidenza nella home'] },
};
const HOT = { business: 1, premium: 1 };

let D = { proposals: [], creators: [], ads: [], payLinks: {}, repo: import.meta.env.VITE_REPO || 'jhcreator27/ponte' };
const S = { cat1: '', cat2: '', q: '', yr: false, pp: 'brand' };
const newIssue = (template, params = {}) => `https://github.com/${D.repo}/issues/new?` + new URLSearchParams({ template, ...params });

function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t._x); t._x = setTimeout(() => t.classList.remove('on'), 3200); }

function chips(el, key, cb) {
  $(el).innerHTML = ['', ...CATEGORIES].map(c => `<button class="chip" data-c="${c}" aria-pressed="${S[key] === c}">${c || 'Tutte'}</button>`).join('');
  $(el).onclick = e => { const b = e.target.closest('[data-c]'); if (b) { S[key] = b.dataset.c; chips(el, key, cb); cb(); } };
}
const match = (o, keys) => !S.q || keys.some(k => String(o[k] ?? '').toLowerCase().includes(S.q.toLowerCase()));

function renderStats() {
  $('s-prop').textContent = D.proposals.length;
  $('s-cre').textContent = D.creators.length;
  $('s-bud').textContent = eur(D.proposals.reduce((s, p) => s + p.budget, 0));
}

function renderProposals() {
  const plat = $('plat1').value, sort = $('sort').value;
  const list = D.proposals.filter(p => (!S.cat1 || p.category === S.cat1) && (!plat || p.platform === plat) && match(p, ['title', 'description', 'brand', 'city']))
    .sort((a, b) => (b.featured - a.featured) || (sort === 'budget' ? b.budget - a.budget : sort === 'deadline' ? a.deadline.localeCompare(b.deadline) : b.created.localeCompare(a.created)));
  const cards = list.map(p => {
    const dl = daysLeft(p.deadline);
    return `<article class="card${p.featured ? ' feat' : ''}">
      <div class="row" style="justify-content:space-between"><div class="brand"><span class="av" style="background:${color(p.category)}">${esc(ini(p.brand))}</span>${esc(p.brand)}</div>${p.featured ? '<span class="tag pro">In evidenza</span>' : `<span class="note">#${p.number}</span>`}</div>
      <h3>${esc(p.title)}</h3><p>${esc(p.description)}</p>
      <div class="row"><span class="tag">${esc(p.category)}</span><span class="tag">${esc(p.platform)}</span><span class="tag">${esc(p.city)}</span></div>
      <div class="row" style="justify-content:space-between"><span class="money">${eur(p.budget)}</span><span class="note">${dl <= 0 ? 'Scade oggi' : 'Scade tra ' + dl + ' g'} · ${p.applicants} candidati</span></div>
      <div class="act"><a class="btn" target="_blank" rel="noopener" href="${esc(newIssue('2-candidatura.yml', { proposta: String(p.number), title: 'Candidatura alla proposta #' + p.number }))}">Candidati</a>
        <a class="ghost" target="_blank" rel="noopener" href="${esc(safeUrl(p.url))}">Dettagli</a></div>
    </article>`;
  });
  D.ads.forEach((a, i) => {
    const link = safeUrl(a.link); if (!link) return;
    cards.splice(Math.min(cards.length, 3 + i * 5), 0, `<article class="card ad"><span class="tag pro" style="align-self:start">Annuncio</span><h3>${esc(a.title)}</h3><p>${esc(a.body)}</p><div class="act"><a class="btn" href="${esc(link)}" target="_blank" rel="noopener sponsored">${esc(a.label || 'Scopri')}</a></div></article>`);
  });
  $('plist').innerHTML = list.length ? cards.join('') : `<div class="empty">${S.q || S.cat1 || plat ? 'Nessuna proposta con questi filtri.' : 'Ancora nessuna proposta aperta.'} <a href="${esc(newIssue('1-proposta.yml'))}" target="_blank" rel="noopener">Pubblica la prima</a>.</div>`;
}

function renderCreators() {
  const plat = $('plat2').value;
  const list = D.creators.filter(c => (!S.cat2 || c.category === S.cat2) && (!plat || c.platform === plat) && match(c, ['name', 'handle', 'city', 'bio']))
    .sort((a, b) => (b.premium - a.premium) || (b.followers - a.followers));
  $('clist').innerHTML = list.length ? list.map(c => `<article class="card${c.premium ? ' feat' : ''}">
    <div class="row" style="justify-content:space-between"><div class="brand"><span class="av" style="background:${color(c.category)};border-radius:50%">${esc(ini(c.name))}</span><div>${esc(c.name)}<div class="note">${esc([c.handle, c.city].filter(Boolean).join(' · '))}</div></div></div>${c.premium ? '<span class="tag pro">Premium</span>' : ''}</div>
    <p>${esc(c.bio)}</p>
    <div class="row"><span class="tag">${esc(c.category)}</span><span class="tag">${esc(c.platform)}</span></div>
    <div class="row" style="gap:18px"><div><b style="font-size:20px">${fmtF(c.followers)}</b><div class="note">follower</div></div>${c.engagement ? `<div><b style="font-size:20px">${String(c.engagement).replace('.', ',')}%</b><div class="note">engagement</div></div>` : ''}${c.price_from ? `<div><b style="font-size:20px">da ${eur(c.price_from)}</b><div class="note">a contenuto</div></div>` : ''}</div>
    ${c.contact ? `<p class="note">Contatto: ${safeUrl(c.contact) ? `<a href="${esc(c.contact)}" target="_blank" rel="noopener">${esc(c.contact)}</a>` : esc(c.contact)}</p>` : ''}
    <div class="act"><a class="btn" target="_blank" rel="noopener" href="${esc(safeUrl(c.url))}">Scrivi a ${esc(c.name.split(' ')[0])}</a></div></article>`).join('')
    : `<div class="empty">${S.q || S.cat2 || plat ? 'Nessun creator con questi filtri.' : 'Ancora nessun creator iscritto.'} <a href="${esc(newIssue('3-creator.yml'))}" target="_blank" rel="noopener">Crea il tuo profilo</a>.</div>`;
}

function renderPlans() {
  $('b-m').setAttribute('aria-pressed', !S.yr); $('b-y').setAttribute('aria-pressed', S.yr);
  $('pp-brand').setAttribute('aria-pressed', S.pp === 'brand'); $('pp-creator').setAttribute('aria-pressed', S.pp === 'creator');
  $('plans').innerHTML = Object.entries(PLANS[S.pp]).map(([k, p]) => {
    const price = S.yr ? p.m * 0.8 : p.m, link = safeUrl(D.payLinks[`${k}_${S.yr ? 'y' : 'm'}`]);
    const cta = !p.m
      ? `<a class="${HOT[k] ? 'btn' : 'ghost'}" target="_blank" rel="noopener" href="${esc(newIssue(S.pp === 'brand' ? '1-proposta.yml' : '3-creator.yml'))}">Inizia gratis</a>`
      : link ? `<a class="${HOT[k] ? 'btn' : 'ghost'}" target="_blank" rel="noopener" href="${esc(link)}">Attiva ${p.name}</a>`
      : `<button class="${HOT[k] ? 'btn' : 'ghost'}" disabled>Pagamenti in arrivo</button>`;
    return `<div class="plan${HOT[k] ? ' hot' : ''}"><div class="row" style="justify-content:space-between"><h3 style="font-size:22px">${p.name}</h3>${HOT[k] ? '<span class="tag pro">Più scelto</span>' : ''}</div>
      <div class="p">${p.m ? eur(price.toFixed(2)) + ' <small>/mese</small>' : 'Gratis'}</div>
      ${p.m && S.yr ? `<span class="note" style="color:inherit;opacity:.8">${eur((price * 12).toFixed(2))} all’anno</span>` : ''}
      <ul>${FEATURES[S.pp][k].map(f => `<li>${f}</li>`).join('')}</ul>${cta}</div>`;
  }).join('');
  const feat = safeUrl(D.payLinks.in_evidenza);
  $('feat-note').innerHTML = `Proposta in evidenza: € 19 per 7 giorni in cima alla bacheca.${feat ? ` <a href="${esc(feat)}" target="_blank" rel="noopener">Mettila in evidenza</a>.` : ''} Al pagamento indica il tuo nome utente GitHub: il piano si attiva entro 24 ore.`;
}

const VIEWS = ['proposte', 'creator', 'come-funziona', 'piani', 'termini', 'privacy', 'cookie'];
function route() {
  const h = (location.hash || '#proposte').slice(1), v = VIEWS.includes(h) ? h : 'proposte';
  document.querySelectorAll('.view').forEach(x => x.classList.toggle('on', x.id === 'v-' + v));
  document.querySelectorAll('nav a').forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + v));
  $('hero').hidden = !['proposte', 'creator'].includes(v);
}
const renderAll = () => { renderStats(); renderProposals(); renderCreators(); renderPlans(); };

['plat1', 'plat2'].forEach(id => $(id).innerHTML = '<option value="">Tutte le piattaforme</option>' + PLATFORMS.map(c => `<option>${c}</option>`).join(''));
$('qform').onsubmit = e => { e.preventDefault(); S.q = $('q').value.trim(); renderProposals(); renderCreators(); if (!['#proposte', '#creator'].includes(location.hash)) location.hash = 'proposte'; };
$('q').oninput = () => { S.q = $('q').value.trim(); renderProposals(); renderCreators(); };
$('sort').onchange = renderProposals; $('plat1').onchange = renderProposals; $('plat2').onchange = renderCreators;
$('b-m').onclick = () => { S.yr = false; renderPlans(); }; $('b-y').onclick = () => { S.yr = true; renderPlans(); };
$('pp-brand').onclick = () => { S.pp = 'brand'; renderPlans(); }; $('pp-creator').onclick = () => { S.pp = 'creator'; renderPlans(); };
chips('fcat1', 'cat1', renderProposals); chips('fcat2', 'cat2', renderCreators);
addEventListener('hashchange', route);
route(); renderPlans();

(async () => {
  try {
    const r = await fetch(import.meta.env.BASE_URL + 'data.json', { cache: 'no-store' });
    if (!r.ok) throw new Error();
    D = { ...D, ...(await r.json()) };
    if (D.generated) $('updated').textContent = 'Aggiornato ' + new Date(D.generated).toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short' }) + '. Le novità compaiono entro pochi minuti.';
  } catch {
    toast('Dati non disponibili al momento');
  }
  $('go-prop').href = newIssue('1-proposta.yml');
  $('go-creator').href = newIssue('3-creator.yml');
  renderAll();
})();
