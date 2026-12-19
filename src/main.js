import { signup, login, logout, handleAuthCallback, requestPasswordRecovery, updateUser, refreshSession, onAuthChange } from '@netlify/identity';
import { PLANS, CATEGORIES, PLATFORMS } from '../netlify/lib/plans.mjs';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = n => '€ ' + Number(n).toLocaleString('it-IT', { maximumFractionDigits: 2 });
const COL = ['#0a5fe0', '#e08a00', '#0b1d48', '#2f7d5b', '#6b3dbd', '#d6342a', '#0d7680', '#6b4b16'];
const ini = s => String(s || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
const color = c => COL[Math.max(0, CATEGORIES.indexOf(c))];
const fmtF = n => n >= 1000 ? (n / 1000).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + 'k' : String(n);
const today = (add = 0) => { const d = new Date(); d.setDate(d.getDate() + add); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const daysLeft = d => Math.ceil((new Date(String(d).slice(0, 10) + 'T23:59') - new Date()) / 864e5);

const FEATURES = {
  brand: { free: ['1 proposta attiva', 'Fino a 10 candidature visibili', 'Ricerca creator'], business: ['10 proposte attive', 'Candidature illimitate', 'Messaggi diretti ai creator', 'Statistiche delle campagne'], agency: ['Proposte illimitate', 'Candidature illimitate', 'Messaggi diretti', 'Supporto dedicato'] },
  creator: { free: ['5 candidature al mese', 'Profilo pubblico', 'Messaggi con le aziende a cui ti candidi'], premium: ['Candidature illimitate', 'Badge Premium', 'Primo nei risultati di ricerca'], prostudio: ['Tutto di Premium', 'Candidature illimitate', 'Badge Premium'] },
};
const HOT = { business: 1, premium: 1 };

let S = { me: null, cfg: { payments: false }, cat1: '', cat2: '', q: '', yr: false, pp: 'brand' };

// ---------- utilità UI ----------
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t._x); t._x = setTimeout(() => t.classList.remove('on'), 3200); }
function dlg(html) { $('dlgc').innerHTML = html; if (!$('dlg').open) $('dlg').showModal(); return $('dlgc'); }
const closeDlg = () => $('dlg').close();
$('dlg').addEventListener('click', e => { if (e.target === $('dlg') || e.target.closest('[data-close]')) closeDlg(); });

async function api(path, opts = {}) {
  try { await refreshSession(); } catch { /* nessuna sessione */ }
  const r = await fetch('/api' + path, { method: opts.method || 'GET', headers: { 'content-type': 'application/json' }, body: opts.body ? JSON.stringify(opts.body) : undefined, credentials: 'same-origin' });
  let data = {};
  try { data = await r.json(); } catch { /* risposta vuota */ }
  if (!r.ok) { const e = new Error(data.error || 'Qualcosa è andato storto'); Object.assign(e, data, { status: r.status }); throw e; }
  return data;
}
function handleErr(e) {
  if (e.status === 401) return openAuth('login');
  if (e.needProfile) return openProfile();
  if (e.upgrade) return dlg(`<h3>Passa a un piano superiore</h3><p>${esc(e.message)}.</p><div class="row"><a class="btn" href="#piani" data-close>Vedi i piani</a><button class="ghost" data-close>Più tardi</button></div>`);
  toast(e.message);
}

// ---------- account ----------
function openAuth(mode = 'login') {
  const signupMode = mode === 'signup';
  const c = dlg(`<h3>${signupMode ? 'Crea il tuo account' : mode === 'forgot' ? 'Recupera la password' : 'Accedi a PONTE'}</h3>
    <form id="aform" class="dlg" style="padding:0" novalidate>
      ${signupMode ? '<label>Nome e cognome<input id="a-name" autocomplete="name" required maxlength="60"></label>' : ''}
      <label>Email<input id="a-email" type="email" autocomplete="email" required></label>
      ${mode !== 'forgot' ? `<label>Password<input id="a-pass" type="password" autocomplete="${signupMode ? 'new-password' : 'current-password'}" required minlength="8"></label>` : ''}
      <span class="err" id="a-err" role="alert"></span>
      <button class="btn">${signupMode ? 'Registrati' : mode === 'forgot' ? 'Invia link di recupero' : 'Accedi'}</button>
    </form>
    <div class="row" style="justify-content:space-between">
      ${signupMode ? '<button class="link" data-mode="login">Hai già un account? Accedi</button>' : '<button class="link" data-mode="signup">Non hai un account? Registrati</button>'}
      ${mode === 'login' ? '<button class="link" data-mode="forgot">Password dimenticata?</button>' : ''}
    </div>`);
  c.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => openAuth(b.dataset.mode));
  $('aform').onsubmit = async ev => {
    ev.preventDefault();
    const email = $('a-email').value.trim(), pass = $('a-pass')?.value || '', err = $('a-err');
    if (!/^\S+@\S+\.\S+$/.test(email)) return err.textContent = 'Inserisci un’email valida';
    if (mode !== 'forgot' && pass.length < 8) return err.textContent = 'La password deve avere almeno 8 caratteri';
    const btn = ev.submitter || $('aform').querySelector('button'); btn.disabled = true; err.textContent = '';
    try {
      if (mode === 'forgot') { await requestPasswordRecovery(email); dlg('<h3>Controlla la tua email</h3><p>Se l’indirizzo è registrato, riceverai un link per scegliere una nuova password.</p><button class="btn" data-close>Ok</button>'); return; }
      if (signupMode) {
        const name = $('a-name').value.trim();
        if (!name) { err.textContent = 'Inserisci il tuo nome'; btn.disabled = false; return; }
        const u = await signup(email, pass, { full_name: name });
        if (!u?.confirmedAt) { dlg(`<h3>Conferma la tua email</h3><p>Ti abbiamo mandato un link a <b>${esc(email)}</b>. Aprilo per attivare l’account, poi accedi.</p><button class="btn" data-close>Ok</button>`); return; }
      } else await login(email, pass);
      closeDlg(); await loadMe(); if (!S.me?.profile) openProfile();
    } catch (e) {
      const m = String(e?.message || '');
      err.textContent = /429|rate/i.test(m) ? 'Troppe richieste: aspetta qualche minuto e controlla la posta.'
        : /invalid|credentials|password/i.test(m) ? 'Email o password non corrette.'
        : /already|registered|exists/i.test(m) ? 'Esiste già un account con questa email.'
        : /not confirmed|confirm/i.test(m) ? 'Conferma prima la tua email dal link ricevuto.'
        : /MissingIdentity|not configured/i.test(m) ? 'Il login non è ancora attivo su questo sito.'
        : 'Non è stato possibile completare l’operazione. Riprova.';
      btn.disabled = false;
    }
  };
}

function openProfile() {
  const p = S.me?.profile, first = !p;
  const opt = (list, v) => list.map(x => `<option${x === v ? ' selected' : ''}>${x}</option>`).join('');
  const c = dlg(`<h3>${first ? 'Completa il tuo profilo' : 'Modifica profilo'}</h3>
    <form id="prof" class="dlg" style="padding:0" novalidate>
      ${first ? `<div class="seg" role="radiogroup" aria-label="Sei un"><button type="button" id="ro-brand" aria-pressed="true">Sono un’azienda</button><button type="button" id="ro-creator" aria-pressed="false">Sono un creator</button></div>` : ''}
      <label>Il tuo nome<input id="p-name" maxlength="60" value="${esc(p?.name || '')}"></label>
      <label data-r="brand">Nome azienda<input id="p-company" maxlength="60" value="${esc(p?.company || '')}"></label>
      <label data-r="creator">Handle principale<input id="p-handle" maxlength="40" placeholder="@iltuonome" value="${esc(p?.handle || '')}"></label>
      <label>Città<input id="p-city" maxlength="40" value="${esc(p?.city || '')}"></label>
      <div data-r="creator" class="row" style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <label>Categoria<select id="p-cat">${opt(CATEGORIES, p?.category)}</select></label>
        <label>Piattaforma<select id="p-plat">${opt(PLATFORMS, p?.platform)}</select></label>
        <label>Follower<input id="p-fo" type="number" min="0" value="${p?.followers || ''}"></label>
        <label>Engagement %<input id="p-er" type="number" min="0" max="100" step="0.1" value="${p?.engagement || ''}"></label>
        <label>Prezzo da (€ a contenuto)<input id="p-pr" type="number" min="0" step="10" value="${p?.price_from || ''}"></label>
      </div>
      <label>Bio<textarea id="p-bio" rows="3" maxlength="300">${esc(p?.bio || '')}</textarea></label>
      <span class="err" id="p-err" role="alert"></span>
      <button class="btn">Salva profilo</button>
    </form>`);
  let role = p?.role || 'brand';
  const show = () => c.querySelectorAll('[data-r]').forEach(el => el.hidden = el.dataset.r !== role);
  if (first) ['brand', 'creator'].forEach(r => $('ro-' + r).onclick = () => { role = r; $('ro-brand').setAttribute('aria-pressed', r === 'brand'); $('ro-creator').setAttribute('aria-pressed', r === 'creator'); show(); });
  show();
  $('prof').onsubmit = async ev => {
    ev.preventDefault();
    try {
      await api('/me', { method: 'PUT', body: { role, name: $('p-name').value, company: $('p-company').value, handle: $('p-handle').value, city: $('p-city').value, category: $('p-cat').value, platform: $('p-plat').value, followers: Number($('p-fo').value) || 0, engagement: Number($('p-er').value) || 0, price_from: Number($('p-pr').value) || 0, bio: $('p-bio').value } });
      closeDlg(); toast('Profilo salvato'); await loadMe(); refresh();
    } catch (e) { $('p-err').textContent = e.message; }
  };
}

function renderAcct() {
  const me = S.me, p = me?.profile;
  $('acct').innerHTML = me?.user
    ? `<span class="note" style="color:#cfdbff">${esc(p ? (p.company || p.name) : me.user.email)}</span><button class="ghost" id="btn-logout">Esci</button>`
    : `<button class="ghost" id="btn-signup">Registrati</button><button class="btn" id="btn-login">Accedi</button>`;
  $('btn-logout') && ($('btn-logout').onclick = async () => { try { await logout(); } catch { } S.me = null; renderAcct(); refresh(); location.hash = 'proposte'; });
  $('btn-login') && ($('btn-login').onclick = () => openAuth('login'));
  $('btn-signup') && ($('btn-signup').onclick = () => openAuth('signup'));
  $('nav-pub').hidden = p?.role !== 'brand';
  $('nav-act').hidden = !p; $('nav-msg').hidden = !p; $('nav-admin').hidden = !me?.admin;
}

async function loadMe() {
  try { S.me = await api('/me'); } catch { S.me = null; }
  if (S.me?.profile) S.pp = S.me.profile.role;
  renderAcct();
}

// ---------- bacheca ----------
function chips(el, key, cb) {
  $(el).innerHTML = ['', ...CATEGORIES].map(c => `<button class="chip" data-c="${c}" aria-pressed="${S[key] === c}">${c || 'Tutte'}</button>`).join('');
  $(el).onclick = e => { const b = e.target.closest('[data-c]'); if (b) { S[key] = b.dataset.c; chips(el, key, cb); cb(); } };
}
const qs = o => new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString();

async function loadStats() {
  try { const s = await api('/stats'); $('s-prop').textContent = s.proposals; $('s-cre').textContent = s.creators; $('s-bud').textContent = eur(s.budget); } catch { }
}

async function loadProposals() {
  const el = $('plist');
  try {
    const { proposals, ads } = await api('/proposals?' + qs({ cat: S.cat1, plat: $('plat1').value, q: S.q, sort: $('sort').value }));
    const role = S.me?.profile?.role;
    const cards = proposals.map(p => {
      const dl = daysLeft(p.deadline), mine = p.brand_user_id && S.me?.profile?.user_id === p.brand_user_id;
      return `<article class="card${p.featured ? ' feat' : ''}">
        <div class="row" style="justify-content:space-between"><div class="brand"><span class="av" style="background:${color(p.category)}">${esc(ini(p.brand))}</span>${esc(p.brand)}</div>${p.featured ? '<span class="tag pro">In evidenza</span>' : ''}</div>
        <h3>${esc(p.title)}</h3><p>${esc(p.description)}</p>
        <div class="row"><span class="tag">${esc(p.category)}</span><span class="tag">${esc(p.platform)}</span><span class="tag">${esc(p.city)}</span></div>
        <div class="row" style="justify-content:space-between"><span class="money">${eur(p.budget)}</span><span class="note">${dl <= 0 ? 'Scade oggi' : 'Scade tra ' + dl + ' g'} · ${p.applicants} candidati</span></div>
        <div class="act">${mine ? `<button class="ghost" data-apps="${p.id}">Vedi candidati</button>` : role === 'brand' ? '' : `<button class="btn" data-apply="${p.id}" data-title="${esc(p.title)}" data-budget="${p.budget}">Candidati</button>`}
          <button class="link" data-report="proposal" data-target="${p.id}">Segnala</button></div>
      </article>`;
    });
    ads.forEach((a, i) => { const at = Math.min(cards.length, 3 + i * 5); cards.splice(at, 0, `<article class="card ad"><span class="tag pro" style="align-self:start">Annuncio</span><h3>${esc(a.title)}</h3><p>${esc(a.body)}</p><div class="act"><a class="btn" href="${esc(a.link)}" target="_blank" rel="noopener sponsored">${esc(a.label)}</a></div></article>`); });
    el.innerHTML = proposals.length ? cards.join('') : `<div class="empty">${S.q || S.cat1 || $('plat1').value ? 'Nessuna proposta con questi filtri.' : 'Ancora nessuna proposta aperta.'}${role !== 'creator' ? ' <a href="#pubblica">Pubblica la prima</a>.' : ''}</div>`;
  } catch (e) { el.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
}

async function loadCreators() {
  const el = $('clist');
  try {
    const list = await api('/creators?' + qs({ cat: S.cat2, plat: $('plat2').value, q: S.q }));
    el.innerHTML = list.length ? list.map(c => `<article class="card${c.premium ? ' feat' : ''}">
      <div class="row" style="justify-content:space-between"><div class="brand"><span class="av" style="background:${color(c.category)};border-radius:50%">${esc(ini(c.name))}</span><div>${esc(c.name)}<div class="note">${esc([c.handle, c.city].filter(Boolean).join(' · '))}</div></div></div>${c.premium ? '<span class="tag pro">Premium</span>' : ''}</div>
      <p>${esc(c.bio)}</p>
      <div class="row"><span class="tag">${esc(c.category)}</span><span class="tag">${esc(c.platform)}</span></div>
      <div class="row" style="gap:18px"><div><b style="font-size:20px">${fmtF(c.followers)}</b><div class="note">follower</div></div><div><b style="font-size:20px">${String(c.engagement).replace('.', ',')}%</b><div class="note">engagement</div></div>${c.price_from ? `<div><b style="font-size:20px">da ${eur(c.price_from)}</b><div class="note">a contenuto</div></div>` : ''}</div>
      <div class="act">${S.me?.profile?.role !== 'creator' ? `<button class="btn" data-msg="${esc(c.user_id)}" data-name="${esc(c.name)}">Proponi collaborazione</button>` : ''}<button class="link" data-report="profile" data-target="${esc(c.user_id)}">Segnala</button></div></article>`).join('')
      : `<div class="empty">${S.q || S.cat2 || $('plat2').value ? 'Nessun creator con questi filtri.' : 'Ancora nessun creator iscritto.'}</div>`;
  } catch (e) { el.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
}

function applyDialog(id, title, budget) {
  if (!S.me?.user) return openAuth('signup');
  if (!S.me.profile) return openProfile();
  dlg(`<h3>Candidati: ${esc(title)}</h3><p class="note">Budget ${eur(budget)}</p>
    <form id="apf" class="dlg" style="padding:0" novalidate><label>Il tuo compenso (€)<input id="ap-fee" type="number" min="0" step="10" value="${Math.max(50, Math.round(budget / 3 / 50) * 50)}"></label>
    <label>Messaggio all’azienda<textarea id="ap-msg" rows="5" maxlength="1000" placeholder="Perché sei adatto, idee di contenuto, link a lavori simili…"></textarea></label>
    <span class="err" id="ap-err" role="alert"></span>
    <div class="row"><button class="btn">Invia candidatura</button><button type="button" class="ghost" data-close>Annulla</button></div></form>`);
  $('apf').onsubmit = async ev => {
    ev.preventDefault();
    if (!$('ap-msg').value.trim()) return $('ap-err').textContent = 'Scrivi un messaggio all’azienda';
    try { await api(`/proposals/${id}/apply`, { method: 'POST', body: { fee: Number($('ap-fee').value) || 0, message: $('ap-msg').value } }); closeDlg(); toast('Candidatura inviata'); loadProposals(); loadMe(); }
    catch (e) { if (e.upgrade || e.status === 401 || e.needProfile) handleErr(e); else $('ap-err').textContent = e.message; }
  };
}

async function appsDialog(id) {
  try {
    const r = await api(`/proposals/${id}/applications`);
    const c = dlg(`<h3>Candidati (${r.total})</h3>
      ${r.applications.map(a => `<div class="li"><div style="flex:1"><b>${esc(a.creator.name)}</b> ${a.creator.premium ? '<span class="tag pro">Premium</span>' : ''}
        <div class="note">${esc([a.creator.handle, a.creator.platform, fmtF(a.creator.followers) + ' follower'].filter(Boolean).join(' · '))} · chiede ${eur(a.fee)}</div><p style="margin:6px 0 0;white-space:pre-line">${esc(a.message)}</p></div>
        <div class="row"><span class="st ${a.status}">${{ pending: 'Da valutare', accepted: 'Accettata', rejected: 'Rifiutata' }[a.status]}</span>
        <button class="btn" data-st="accepted" data-id="${a.id}">Accetta</button><button class="ghost" data-st="rejected" data-id="${a.id}">Rifiuta</button>
        <button class="ghost" data-msg="${esc(a.creator.user_id)}" data-name="${esc(a.creator.name)}">Scrivi</button></div></div>`).join('') || '<p>Ancora nessuna candidatura.</p>'}
      ${r.hiddenByPlan ? `<p class="note">Altre ${r.hiddenByPlan} candidature sono visibili con il piano Business. <a href="#piani" data-close>Vedi i piani</a></p>` : ''}
      <button class="ghost" data-close>Chiudi</button>`);
    c.querySelectorAll('[data-st]').forEach(b => b.onclick = async () => { try { await api(`/applications/${b.dataset.id}/status`, { method: 'POST', body: { status: b.dataset.st } }); toast('Stato aggiornato'); appsDialog(id); } catch (e) { handleErr(e); } });
  } catch (e) { handleErr(e); }
}

function msgDialog(to, name) {
  if (!S.me?.user) return openAuth('signup');
  if (!S.me.profile) return openProfile();
  dlg(`<h3>Messaggio a ${esc(name)}</h3><form id="mf" class="dlg" style="padding:0" novalidate><label>Testo<textarea id="m-body" rows="5" maxlength="1000"></textarea></label><span class="err" id="m-err" role="alert"></span><div class="row"><button class="btn">Invia</button><button type="button" class="ghost" data-close>Annulla</button></div></form>`);
  $('mf').onsubmit = async ev => {
    ev.preventDefault();
    if (!$('m-body').value.trim()) return $('m-err').textContent = 'Scrivi un messaggio';
    try { await api('/messages', { method: 'POST', body: { to, body: $('m-body').value } }); closeDlg(); toast('Messaggio inviato'); if (location.hash === '#messaggi') loadMessages(); }
    catch (e) { if (e.upgrade || e.status === 401) handleErr(e); else $('m-err').textContent = e.message; }
  };
}

function reportDialog(kind, target) {
  if (!S.me?.user) return openAuth('login');
  dlg(`<h3>Segnala</h3><form id="rf" class="dlg" style="padding:0"><label>Motivo<textarea id="r-why" rows="3" maxlength="300" required></textarea></label><div class="row"><button class="btn">Invia segnalazione</button><button type="button" class="ghost" data-close>Annulla</button></div></form>`);
  $('rf').onsubmit = async ev => { ev.preventDefault(); try { await api('/report', { method: 'POST', body: { kind, target, reason: $('r-why').value } }); closeDlg(); toast('Grazie, controlleremo'); } catch (e) { handleErr(e); } };
}

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.apply) applyDialog(d.apply, d.title, Number(d.budget));
  else if (d.apps) appsDialog(d.apps);
  else if (d.msg) msgDialog(d.msg, d.name);
  else if (d.report) reportDialog(d.report, d.target);
});

// ---------- pubblica ----------
$('f-cat').innerHTML = CATEGORIES.map(c => `<option>${c}</option>`).join('');
$('f-plat').innerHTML = PLATFORMS.map(c => `<option>${c}</option>`).join('');
['plat1', 'plat2'].forEach(id => $(id).innerHTML = '<option value="">Tutte le piattaforme</option>' + PLATFORMS.map(c => `<option>${c}</option>`).join(''));
$('f-dead').value = today(14); $('f-dead').min = today(0);
$('pform').onsubmit = async e => {
  e.preventDefault();
  const v = id => $(id).value.trim();
  if (!v('f-title') || !v('f-desc') || Number(v('f-bud')) < 50 || !v('f-dead')) return $('f-err').textContent = 'Compila titolo, descrizione, budget (minimo € 50) e scadenza.';
  $('f-err').textContent = '';
  try {
    await api('/proposals', { method: 'POST', body: { title: v('f-title'), description: v('f-desc'), category: $('f-cat').value, platform: $('f-plat').value, budget: Number(v('f-bud')), deadline: v('f-dead'), city: v('f-city') } });
    $('pform').reset(); $('f-dead').value = today(14); toast('Proposta pubblicata'); location.hash = 'proposte'; loadStats(); loadProposals(); loadMe();
  } catch (err) { if (err.upgrade || err.status === 401 || err.needProfile) handleErr(err); else $('f-err').textContent = err.message; }
};

// ---------- attività ----------
const ST = { pending: 'In valutazione', accepted: 'Accettata', rejected: 'Non selezionata' };
async function loadActivity() {
  const p = S.me?.profile; if (!p) return;
  try {
    const r = await api('/me/activity');
    if (p.role === 'brand') {
      $('act1-t').textContent = 'Le mie proposte';
      $('act1').innerHTML = r.proposals.length ? r.proposals.map(x => `<div class="li"><div><b>${esc(x.title)}</b><div class="note">${eur(x.budget)} · ${x.applicants} candidati${x.featured ? ' · in evidenza' : ''}</div></div>
        <div class="row">${x.status === 'open' ? `<button class="ghost" data-apps="${x.id}">Candidati</button>${S.cfg.payments ? `<button class="ghost" data-feat="${x.id}">In evidenza € 19</button>` : ''}<button class="ghost" data-closep="${x.id}">Chiudi</button>` : '<span class="st closed">Chiusa</span>'}</div></div>`).join('')
        : '<p class="note">Non hai ancora pubblicato proposte. <a href="#pubblica">Pubblica la prima</a>.</p>';
    } else {
      $('act1-t').textContent = 'Candidature inviate';
      $('act1').innerHTML = r.applications.length ? r.applications.map(a => `<div class="li"><div><b>${esc(a.title)}</b><div class="note">${esc(a.brand)} · compenso ${eur(a.fee)}</div></div><span class="st ${a.status}">${ST[a.status]}</span></div>`).join('')
        : '<p class="note">Non hai ancora inviato candidature. <a href="#proposte">Guarda le proposte</a>.</p>';
    }
    const u = S.me.usage, inf = u.limit === null || u.limit > 1e9;
    $('act2').innerHTML = `<div class="li"><div><b>${esc(p.planName)}</b>${p.plan_status !== 'active' && p.plan !== 'free' ? `<div class="err">Pagamento non riuscito: aggiorna il metodo di pagamento</div>` : ''}</div><a class="tag pro" href="#piani" style="text-decoration:none">Cambia piano</a></div>
      <div class="li"><div>${p.role === 'creator' ? 'Candidature questo mese' : 'Proposte attive'}</div><b>${u.used} / ${inf ? '∞' : u.limit}</b></div>
      <div class="bar"><div style="width:${inf ? 8 : Math.min(100, u.used / u.limit * 100)}%"></div></div>
      ${p.hasBilling ? '<div class="li"><span>Fatture, metodo di pagamento e disdetta</span><button class="ghost" id="btn-portal">Gestisci abbonamento</button></div>' : ''}`;
    $('btn-portal') && ($('btn-portal').onclick = async () => { try { location.href = (await api('/portal', { method: 'POST' })).url; } catch (e) { handleErr(e); } });
    $('act1').querySelectorAll('[data-closep]').forEach(b => b.onclick = async () => { try { await api(`/proposals/${b.dataset.closep}/close`, { method: 'POST' }); toast('Proposta chiusa'); await loadMe(); loadActivity(); loadProposals(); loadStats(); } catch (e) { handleErr(e); } });
    $('act1').querySelectorAll('[data-feat]').forEach(b => b.onclick = () => checkout({ featured: Number(b.dataset.feat) }));
  } catch (e) { handleErr(e); }
}

async function checkout(body) {
  if (!S.me?.user) return openAuth('signup');
  if (!S.me.profile) return openProfile();
  try { location.href = (await api('/checkout', { method: 'POST', body })).url; } catch (e) { handleErr(e); }
}

// ---------- messaggi ----------
async function loadMessages() {
  try {
    const { me, messages } = await api('/messages');
    const threads = new Map();
    for (const m of messages) { const other = m.from_user === me ? m.to_user : m.from_user; if (!threads.has(other)) threads.set(other, { name: m.from_user === me ? (m.to_company || m.to_name) : (m.from_company || m.from_name), list: [] }); threads.get(other).list.push(m); }
    $('mlist').innerHTML = threads.size ? [...threads].map(([id, t]) => `<div class="li" style="display:block"><div class="row" style="justify-content:space-between"><b>${esc(t.name)}</b><button class="ghost" data-msg="${esc(id)}" data-name="${esc(t.name)}">Rispondi</button></div>
      ${t.list.slice(0, 6).reverse().map(m => `<p style="margin:8px 0;${m.from_user === me ? 'text-align:right' : ''}"><span class="note">${m.from_user === me ? 'Tu' : esc(t.name)} · ${new Date(m.created_at).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}</span><br><span style="white-space:pre-line">${esc(m.body)}</span></p>`).join('')}</div>`).join('')
      : '<p class="note">Nessun messaggio. Le conversazioni con aziende e creator compaiono qui.</p>';
  } catch (e) { handleErr(e); }
}

// ---------- piani ----------
function renderPlans() {
  $('b-m').setAttribute('aria-pressed', !S.yr); $('b-y').setAttribute('aria-pressed', S.yr);
  $('pp-brand').setAttribute('aria-pressed', S.pp === 'brand'); $('pp-creator').setAttribute('aria-pressed', S.pp === 'creator');
  const mine = S.me?.profile, curr = mine?.role === S.pp ? (mine.plan_status === 'active' ? mine.plan : 'free') : null;
  $('plans').innerHTML = Object.entries(PLANS[S.pp]).map(([k, p]) => {
    const price = S.yr ? p.m * 0.8 : p.m, cur = curr === k;
    const label = cur ? 'Piano attuale' : !p.m ? 'Inizia gratis' : S.cfg.payments ? 'Attiva ' + p.name : 'Pagamenti in arrivo';
    return `<div class="plan${HOT[k] ? ' hot' : ''}"><div class="row" style="justify-content:space-between"><h3 style="font-size:22px">${p.name}</h3>${HOT[k] ? '<span class="tag pro">Più scelto</span>' : ''}</div>
      <div class="p">${p.m ? eur(price.toFixed(2)) + ' <small>/mese</small>' : 'Gratis'}</div>
      ${p.m && S.yr ? `<span class="note" style="color:inherit;opacity:.8">${eur((price * 12).toFixed(2))} all’anno</span>` : ''}
      <ul>${FEATURES[S.pp][k].map(f => `<li>${f}</li>`).join('')}</ul>
      <button class="${HOT[k] ? 'btn' : 'ghost'}" data-plan="${k}" ${cur || (p.m && !S.cfg.payments) ? 'disabled' : ''}>${label}</button></div>`;
  }).join('');
}
$('plans').onclick = e => {
  const b = e.target.closest('[data-plan]'); if (!b) return;
  const k = b.dataset.plan;
  if (k === 'free') return S.me?.user ? (location.hash = 'attivita') : openAuth('signup');
  if (S.me?.profile && S.me.profile.role !== S.pp) return toast(`Questo piano è per ${S.pp === 'brand' ? 'le aziende' : 'i creator'}`);
  if (S.me?.profile?.hasBilling && S.me.profile.plan !== 'free') return api('/portal', { method: 'POST' }).then(r => location.href = r.url).catch(handleErr);
  checkout({ plan: k, period: S.yr ? 'year' : 'month' });
};
$('b-m').onclick = () => { S.yr = false; renderPlans(); }; $('b-y').onclick = () => { S.yr = true; renderPlans(); };
$('pp-brand').onclick = () => { S.pp = 'brand'; renderPlans(); }; $('pp-creator').onclick = () => { S.pp = 'creator'; renderPlans(); };

// ---------- admin ----------
async function loadAdmin() {
  try {
    const r = await api('/admin');
    const PN = { brand: PLANS.brand, creator: PLANS.creator };
    $('admin').innerHTML = `<div class="kpis"><div><b>${r.stats.brands}</b>aziende</div><div><b>${r.stats.creators}</b>creator</div><div><b>${r.stats.open_proposals}</b>proposte aperte</div><div><b>${r.stats.applications}</b>candidature</div>
      ${r.subs.map(s => `<div><b>${s.n}</b>${esc(PN[s.role]?.[s.plan]?.name || s.plan)}</div>`).join('')}</div>
      <div class="two"><div class="box"><h3>Annunci sponsorizzati</h3>
        <form id="adf" class="dlg" style="padding:0"><label>Titolo<input id="ad-t" maxlength="80"></label><label>Testo<input id="ad-b" maxlength="200"></label><label>Link (https://…)<input id="ad-l" type="url"></label><label>Testo pulsante<input id="ad-x" maxlength="30" value="Scopri"></label><button class="btn">Aggiungi annuncio</button></form>
        ${r.ads.map(a => `<div class="li"><div><b>${esc(a.title)}</b><div class="note">${esc(a.link)}</div></div><button class="ghost" data-adt="${a.id}">${a.active ? 'Disattiva' : 'Attiva'}</button></div>`).join('')}</div>
      <div class="box"><h3>Segnalazioni</h3>${r.reports.map(x => `<div class="li"><div><b>${x.kind === 'proposal' ? 'Proposta' : 'Profilo'} ${esc(x.target)}</b><div class="note">${esc(x.reason)}</div></div><button class="ghost" data-hide="${esc(x.kind)}" data-target="${esc(x.target)}">Nascondi</button></div>`).join('') || '<p class="note">Nessuna segnalazione.</p>'}</div></div>`;
    $('adf').onsubmit = async ev => { ev.preventDefault(); try { await api('/admin/ads', { method: 'POST', body: { title: $('ad-t').value, body: $('ad-b').value, link: $('ad-l').value, label: $('ad-x').value } }); toast('Annuncio aggiunto'); loadAdmin(); } catch (e) { handleErr(e); } };
    $('admin').querySelectorAll('[data-adt]').forEach(b => b.onclick = async () => { await api(`/admin/ads/${b.dataset.adt}/toggle`, { method: 'POST' }).catch(handleErr); loadAdmin(); });
    $('admin').querySelectorAll('[data-hide]').forEach(b => b.onclick = async () => { await api('/admin/hide', { method: 'POST', body: { kind: b.dataset.hide, target: b.dataset.target } }).catch(handleErr); toast('Nascosto'); });
  } catch (e) { $('admin').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
}

// ---------- navigazione ----------
const VIEWS = ['proposte', 'creator', 'pubblica', 'attivita', 'messaggi', 'piani', 'admin', 'termini', 'privacy', 'cookie'];
const PRIVATE = { pubblica: 1, attivita: 1, messaggi: 1, admin: 1 };
function route() {
  const [h, query] = (location.hash || '#proposte').slice(1).split('?');
  const v = VIEWS.includes(h) ? h : 'proposte';
  if (PRIVATE[v] && !S.me?.user) { openAuth('login'); }
  else if (PRIVATE[v] && !S.me?.profile) { openProfile(); }
  document.querySelectorAll('.view').forEach(x => x.classList.toggle('on', x.id === 'v-' + v));
  document.querySelectorAll('nav a').forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + v));
  $('hero').hidden = !['proposte', 'creator'].includes(v);
  if (v === 'attivita') { loadActivity(); if (query?.includes('ok=')) toast('Pagamento ricevuto: l’attivazione può richiedere qualche secondo'); }
  if (v === 'messaggi') loadMessages();
  if (v === 'piani') renderPlans();
  if (v === 'admin') loadAdmin();
}
function refresh() { loadStats(); loadProposals(); loadCreators(); renderPlans(); route(); }

$('qform').onsubmit = e => { e.preventDefault(); S.q = $('q').value.trim(); loadProposals(); loadCreators(); if (!['#proposte', '#creator'].includes(location.hash)) location.hash = 'proposte'; };
$('sort').onchange = loadProposals; $('plat1').onchange = loadProposals; $('plat2').onchange = loadCreators;
$('btn-profile').onclick = openProfile;
chips('fcat1', 'cat1', loadProposals); chips('fcat2', 'cat2', loadCreators);
addEventListener('hashchange', route);

(async () => {
  try {
    const cb = await handleAuthCallback();
    if (cb?.type === 'recovery') {
      dlg(`<h3>Scegli una nuova password</h3><form id="rp" class="dlg" style="padding:0"><label>Nuova password<input id="rp-p" type="password" autocomplete="new-password" minlength="8" required></label><span class="err" id="rp-e" role="alert"></span><button class="btn">Salva password</button></form>`);
      $('rp').onsubmit = async ev => { ev.preventDefault(); if ($('rp-p').value.length < 8) return $('rp-e').textContent = 'Almeno 8 caratteri'; try { await updateUser({ password: $('rp-p').value }); closeDlg(); toast('Password aggiornata'); } catch { $('rp-e').textContent = 'Non è stato possibile salvarla, riprova'; } };
    } else if (cb?.type === 'confirmation') toast('Email confermata, benvenuto su PONTE');
  } catch { /* nessun callback o Identity non attivo */ }
  try { S.cfg = await api('/config'); } catch { }
  await loadMe();
  refresh();
  if (S.me?.user && !S.me.profile) openProfile();
  onAuthChange(async ev => { if (ev === 'logout' || ev === 'login') { await loadMe(); refresh(); } });
})();
